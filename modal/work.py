"""The work inside a container: drawing, checking, joining and finishing. Sound is in audio.py. Does not import Modal."""

import hashlib
import json
import os
import re
import shutil
import signal
import subprocess
import tempfile
import threading
import time
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

import bundles
import studio
from bundles import Wrong
from studio import FPS, HEIGHT, WIDTH, read_json, write_json

GPU_ENV = ("LD_LIBRARY_PATH", "NVIDIA_DRIVER_CAPABILITIES", "NVIDIA_VISIBLE_DEVICES", "VK_ICD_FILENAMES", "VK_DRIVER_FILES", "__EGL_VENDOR_LIBRARY_FILENAMES")
MAX_STARTS = 2  # Modal starts a crashed or moved container again, without a limit of its own


class Tools:
    """Where the programs are. Tests point it at this computer."""

    def __init__(self, workspace="/opt/studio", node="/usr/local/bin/node", chrome="/usr/bin/chromium"):
        self.workspace, self.node, self.chrome = Path(workspace), str(node), str(chrome)
        here = Path(__file__).parent
        self.script, self.preload = here / "render_part.mjs", here / "pack_preload.mjs"
        if not self.script.is_file():
            self.script, self.preload = self.workspace / "render_part.mjs", self.workspace / "pack_preload.mjs"


def run(root: Path, request: dict, index, attempt: int, *, tools: Tools | None = None, commit=lambda: None, began=None) -> dict:
    """Do one task of a request. Never raises: the result says what happened."""
    folder, tools = root / studio.place(request["area"], request["id"]), tools or Tools()
    task = request["last"] if index == "last" else request["tasks"][index]
    body = request["body"]

    def work(progress, limit):
        with tempfile.TemporaryDirectory() as scratch:
            job = Job(root, folder, body, Path(scratch), tools, progress, limit)
            if request["kind"] == "render":
                return job.join(len(request["tasks"])) if index == "last" else job.part(index, task)
            if request["kind"] == "stills":
                return job.sheet() if index == "last" else job.checks() if task.get("checks") else job.stills(task)
            if request["kind"] == "finish":
                return job.finish()
            import audio
            return job.keep(getattr(audio, request["kind"])(job.bundle(), body["input"], job.scratch))

    return guard(folder, studio.note_name(index, attempt), task["limit"], work, commit, began)


def guard(folder: Path, name: str, limit: float, work, commit=lambda: None, began=None) -> dict:
    """Runs `work(progress, seconds left)`, tells the volume that it is alive and keeps the total time within `limit`.

    Modal repeats a task whose container crashed or was moved to another machine. The note on the volume remembers the time already used.
    """
    clock, wall = time.monotonic(), time.time()
    if began is not None:  # the container has been running a little longer than this call
        wall -= clock - began
        clock = began
    note, before = folder / name, read_json(folder / name) or {}
    spent = before.get("spent", 0) + max(0, before.get("at", 0) - before.get("started", 0))
    state, starts, stop = {}, before.get("starts", 0) + 1, threading.Event()

    def save():
        write_json(note, {**state, "started": wall, "at": time.time(), "spent": spent, "starts": starts})
        try:
            commit()
        except Exception as problem:  # the next save tries again
            print(f"Progress was not saved: {type(problem).__name__}")

    def beat():
        seen, last = dict(state), time.monotonic()
        while not stop.wait(5):
            if state != seen or time.monotonic() - last > 20:
                seen, last = dict(state), time.monotonic()
                save()

    heart = threading.Thread(target=beat, daemon=True)
    bomb = threading.Timer(max(1, limit - spent + 60), os._exit, [1])  # if everything else hangs; the next start then ends at once
    bomb.daemon = True
    seconds = lambda: round(spent + time.monotonic() - clock, 1)
    try:
        if (read_json(folder / "status.json") or {}).get("state") in studio.FINISHED:
            raise Wrong("The work had already ended")
        if starts > MAX_STARTS or spent > limit - 10:
            raise Wrong("The container stopped early more than once" if starts > MAX_STARTS else f"It took longer than {round(limit)} seconds")
        save()
        heart.start()
        bomb.start()
        result = work(state.update, limit - spent - (time.monotonic() - clock))
        stop.set()
        heart.join()
        save()
        commit()
        return {"ok": True, "seconds": seconds(), **result}
    except Exception as problem:
        return {"ok": False, "seconds": seconds(), "error": str(problem)[:1500] or type(problem).__name__, "wrong": isinstance(problem, Wrong)}
    finally:
        stop.set()
        bomb.cancel()


# ---------------------------------------------------------------- programs

def execute(command: list, limit: float, env: dict, cwd: Path, each_second=lambda: None) -> tuple:
    """Run a program with everything it starts in its own process group. Returns (exit code, output). Raises when it takes too long."""
    with tempfile.TemporaryFile() as output:
        process = subprocess.Popen([str(x) for x in command], cwd=cwd, env=env, stdin=subprocess.DEVNULL, stdout=output, stderr=output, start_new_session=True)
        deadline, late = time.monotonic() + limit, False
        try:
            while process.poll() is None and not late:
                try:
                    process.wait(1)
                except subprocess.TimeoutExpired:
                    late = time.monotonic() > deadline
                each_second()
        finally:
            if process.poll() is None:
                process.terminate()  # render_part.mjs then closes Chrome and ffmpeg itself
                try:
                    process.wait(10)
                except subprocess.TimeoutExpired:
                    pass
            try:
                os.killpg(process.pid, signal.SIGKILL)
            except ProcessLookupError:
                pass
            process.wait()
        output.seek(0)
        text = output.read().decode(errors="replace")
    if late:
        raise RuntimeError(f"It took longer than {round(limit)} seconds")
    return process.returncode, text


def clean_env(home: Path, node: str, **more) -> dict:
    return {"PATH": f"{Path(node).parent}:/usr/local/bin:/usr/bin:/bin", "HOME": str(home), "TMPDIR": str(home), "LANG": "C.UTF-8", "TZ": "UTC", **more}


def render_frames(options: dict, script: Path, node: str, limit: float, on_progress=lambda state: None) -> dict:
    """Run render_part.mjs. Returns its last progress; raises with a clear message when it fails."""
    with tempfile.TemporaryDirectory() as scratch:
        progress, arguments, seen = Path(scratch) / "progress.json", Path(scratch) / "args.json", [None]
        arguments.write_text(json.dumps({**options, "progress": str(progress)}))
        env = clean_env(Path(scratch), node)
        if options.get("hardware") != "cpu":
            env.update({key: os.environ[key] for key in GPU_ENV if key in os.environ})

        def look():
            state = read_json(progress)
            if state and state != seen[0]:
                seen[0] = state
                on_progress(state)

        code, text = execute([node, script, arguments], limit, env, Path(scratch), look)
        if code:
            print(text[-4000:])
            errors = [line[7:] for line in text.splitlines() if line.startswith("ERROR: ")]
            message = errors[-1] if errors else f"The renderer stopped with code {code}"
            raise (Wrong if code in (2, 3, 4) else RuntimeError)(message[:1500])
        return read_json(progress)


def tool(command: list, limit: float = 300) -> str:
    result = subprocess.run([str(x) for x in command], capture_output=True, text=True, timeout=limit, stdin=subprocess.DEVNULL)
    if result.returncode:
        raise RuntimeError(f"{command[0]} failed: {result.stderr.strip()[-300:]}")
    return result.stdout


def checksum(path: Path) -> str:
    with path.open("rb") as file:
        return hashlib.file_digest(file, "sha256").hexdigest()


def film_checks(path: Path, frames: int, sound: bool) -> list:
    """What ffprobe says about a film, as [{name, ok, text}]."""
    streams = json.loads(tool(["ffprobe", "-v", "error", "-count_frames", "-show_entries",
                               "stream=codec_type,codec_name,pix_fmt,width,height,r_frame_rate,avg_frame_rate,nb_read_frames,duration", "-of", "json", path]))["streams"]
    film = next((s for s in streams if s["codec_type"] == "video"), {})
    voice = [s for s in streams if s["codec_type"] == "audio"]
    seconds = frames / FPS
    checks = [
        ("size", (film.get("width"), film.get("height")) == (WIDTH, HEIGHT), f"{film.get('width')} x {film.get('height')}, expected {WIDTH} x {HEIGHT}"),
        ("format", (film.get("codec_name"), film.get("pix_fmt")) == ("h264", "yuv420p"), f"{film.get('codec_name')} {film.get('pix_fmt')}, expected h264 yuv420p"),
        ("frame rate", film.get("r_frame_rate") == film.get("avg_frame_rate") == f"{FPS}/1", f"{film.get('avg_frame_rate')}, expected {FPS}/1"),
        ("frames", film.get("nb_read_frames") == str(frames), f"{film.get('nb_read_frames')} frames, expected {frames}"),
    ]
    if sound:
        length = float(voice[0].get("duration") or 0) if voice else 0
        checks += [("sound", len(voice) == 1, f"{len(voice)} sound tracks, expected 1"),
                   ("length", abs(length - seconds) <= 0.05, f"sound {length:.2f} s, picture {seconds:.2f} s")]
    else:
        checks.append(("streams", len(streams) == 1, f"{len(streams)} streams, expected 1"))
    return [{"name": name, "ok": ok, "text": text} for name, ok, text in checks]


def must_pass(checks: list, what: str) -> list:
    bad = [f"{check['name']}: {check['text']}" for check in checks if not check["ok"]]
    if bad:
        raise RuntimeError(f"{what} is wrong: " + "; ".join(bad))
    return checks


def shorten(text: str, size: int = 6000) -> str:
    """The lines that matter from a long check report."""
    text = re.sub(r"\x1b\[[0-9;]*m", "", text).strip()
    if len(text) <= size:
        return text
    lines = text.splitlines()
    kept = [line[:600] for i, line in enumerate(lines) if i >= len(lines) - 6 or re.search(r"FAIL|WARN|ISSUES|error|REVIEW|NOT LISTED", line, re.I)]
    text = "\n".join(kept)
    return text if len(text) <= size else text[:size // 2] + "\n…\n" + text[-size // 2:]


class Job:
    """One task with a scratch folder. Results go to `folder` on the volume."""

    def __init__(self, root, folder, body, scratch, tools, progress, limit):
        self.root, self.folder, self.body, self.scratch, self.tools, self.progress = root, folder, body, scratch, tools, progress
        self.deadline = time.monotonic() + limit - 20

    def left(self) -> float:
        return max(1.0, self.deadline - time.monotonic())

    def bundle(self) -> Path:
        return bundles.unpack(self.root / "bundles" / f"{self.body['bundle']}.tar.gz", self.scratch / "bundle")

    def keep(self, done: dict) -> dict:
        """Copy the finished files to the volume and describe them. `done` has `files` (paths) and maybe `result`."""
        files = []
        for path in done.pop("files"):
            shutil.copyfile(path, self.folder / path.name)
            files.append({"name": path.name, "sizeBytes": path.stat().st_size, "sha256": checksum(path)})
        return {**done, "files": files}

    def scene(self) -> tuple:
        """A workspace with the engine, the tools and, for an episode, its own folder. Returns (workspace, page)."""
        if not self.body.get("bundle"):
            return self.tools.workspace, "engine/index.html"
        workspace = self.scratch / "workspace"
        (workspace / "episodes").mkdir(parents=True)
        for name in ("engine", "tools", "node_modules", "look_pack"):
            if (self.tools.workspace / name).exists():
                (workspace / name).symlink_to(self.tools.workspace / name)
        episode = self.bundle()
        if not (episode / "index.html").is_file():
            raise Wrong("The bundle has no index.html")
        episode.rename(workspace / "episodes/film")
        return workspace, "episodes/film/index.html"

    def draw(self, quality: str, hardware: str, **options) -> dict:
        workspace, page = self.scene()
        return render_frames({"workspace": str(workspace), "page": page, "query": studio.QUALITIES[quality]["query"], "hardware": hardware, "chrome": self.tools.chrome, **options},
                             self.tools.script, self.tools.node, self.left(), self.progress)

    # --- renders

    def part(self, index: int, task: dict) -> dict:
        self.progress({"frames": 0, "total": task["frames"]})
        out = self.scratch / "part.mp4"
        self.draw(self.body["quality"], task["hardware"], **{"from": task["from"], "to": task["to"], "total": self.body["frames"], "out": str(out)})
        shutil.copyfile(out, self.folder / f"part-{index:02d}.mp4")
        return {}

    def join(self, count: int) -> dict:
        """Join the parts without re-encoding, check the film and write its checksum."""
        listing, out = self.scratch / "parts.txt", self.scratch / "video.mp4"
        parts = [self.folder / f"part-{i:02d}.mp4" for i in range(count)]
        missing = [p.name for p in parts if not p.is_file()]
        if missing:
            raise RuntimeError(f"Missing {', '.join(missing)}")
        listing.write_text("".join(f"file '{p.resolve()}'\n" for p in parts))
        tool(["ffmpeg", "-y", "-loglevel", "error", "-f", "concat", "-safe", "0", "-i", listing, "-c", "copy", "-movflags", "+faststart", out])
        must_pass(film_checks(out, self.body["frames"], sound=False), "The joined film")
        shutil.copyfile(out, self.folder / "video.mp4")
        for part in parts:
            part.unlink()
        return {"sizeBytes": out.stat().st_size, "sha256": checksum(out)}

    # --- stills

    def stills(self, task: dict) -> dict:
        self.progress({"frames": 0, "total": len(task["stills"])})
        names = [f"still-{i + 1:02d}.jpg" for i, _ in task["stills"]]
        self.draw(self.body["input"]["quality"], task["hardware"], times=[t for _, t in task["stills"]], names=names, jpegDir=str(self.scratch))
        for name in names:
            shutil.copyfile(self.scratch / name, self.folder / name)
        return {}

    def pack_tool(self, workspace: Path, *words, no_draw=False) -> tuple:
        chrome = {"CHROME_PATH": self.tools.chrome, "NODE_OPTIONS": f"--import={self.tools.preload.as_uri()}", "STUDIO_NO_DRAW": "1" if no_draw else "0"}
        home = Path(tempfile.mkdtemp(dir=self.scratch))
        return execute([self.tools.node, *words], self.left(), clean_env(home, self.tools.node, **chrome), workspace)

    def checks(self) -> dict:
        """The pack's frame and camera checks. They judge numbers, so the page runs without drawing."""
        workspace, page = self.scene()

        def frame():
            return "frame", self.pack_tool(workspace, "tools/framecheck.mjs", page, "--q", "s=.1&sm=256", no_draw=True)

        def camera():
            return "camera", self.pack_tool(workspace, "tools/render.mjs", page, "--q", "s=.1&sm=256", "--camcheck", "--allow-soft", no_draw=True)

        with ThreadPoolExecutor(2) as pool:
            done = [work.result() for work in [pool.submit(frame), pool.submit(camera)]]
        checks = [{"name": name, "ok": code == 0, "text": shorten(text)} for name, (code, text) in done]
        write_json(self.folder / "checks.json", checks)
        return {}

    def sheet(self) -> dict:
        """The contact sheet and the look check of all stills, with the pack's own tools."""
        times, rows, stills = self.body["input"]["times"], [], []
        for i, t in enumerate(times):
            named = self.scratch / f"{i + 1:02d} at {t:.2f} s.jpg"  # the sheet prints the file names
            shutil.copyfile(self.folder / f"still-{i + 1:02d}.jpg", named)
            stills.append(named)
        for i in range(0, len(stills), 6):
            rows.append(self.scratch / f"row-{i}.jpg")
            self.sheet_tool(rows[-1], *stills[i:i + 6])
        sheet = self.scratch / "sheet.jpg"
        if len(rows) == 1:
            rows[0].rename(sheet)
        else:
            pads = "".join(f"[{i}]pad=2160:640:0:0:white[r{i}];" for i in range(len(rows)))
            tool(["ffmpeg", "-y", "-loglevel", "error", *[x for row in rows for x in ("-i", row)], "-filter_complex",
                  pads + "".join(f"[r{i}]" for i in range(len(rows))) + f"vstack=inputs={len(rows)}", "-frames:v", "1", "-q:v", "3", sheet])
        result = {}
        if self.body["input"]["checks"]:
            code, text = self.pack_tool(self.tools.workspace, "tools/lookcheck.mjs", *stills)
            look = {"name": "look", "ok": code == 0, "text": shorten(text.replace(f"{self.scratch}/", ""))}
            result = {"checks": [*(read_json(self.folder / "checks.json") or []), look]}
        done = self.keep({"files": [sheet], "result": result})
        drawn = [self.folder / f"still-{i + 1:02d}.jpg" for i in range(len(times))]
        done["files"] = [{"name": p.name, "sizeBytes": p.stat().st_size, "sha256": checksum(p)} for p in drawn] + done["files"]
        return done

    def sheet_tool(self, out: Path, *stills) -> None:
        code, text = self.pack_tool(self.tools.workspace, "tools/sheet.mjs", out, *stills, "--h", "640")
        if code or not out.is_file():
            raise RuntimeError(f"The contact sheet failed: {text.strip()[-300:]}")

    # --- finish

    def finish(self) -> dict:
        """Put picture and sound together without drawing again, and take the thumbnail."""
        input = self.body["input"]
        picture = self.root / studio.place("render", input["render"]) / "video.mp4"
        sound = self.root / studio.place("job", input["mix"]) / "mix.wav"
        for path, name in ((picture, "picture"), (sound, "sound")):
            if not path.is_file():
                raise Wrong(f"The {name} was removed after 14 days")
        frames = int(json.loads(tool(["ffprobe", "-v", "error", "-select_streams", "v", "-show_entries", "stream=nb_frames", "-of", "json", picture]))["streams"][0]["nb_frames"])
        seconds, final, thumbnail = frames / FPS, self.scratch / "final.mp4", self.scratch / "thumbnail.jpg"
        tool(["ffmpeg", "-y", "-loglevel", "error", "-i", picture, "-i", sound, "-map", "0:v", "-map", "1:a", "-c:v", "copy", "-af", f"apad,atrim=0:{seconds:.6f}",
              "-c:a", "aac", "-b:a", "256k", "-ar", "48000", "-movflags", "+faststart", final])
        checks = must_pass(film_checks(final, frames, sound=True), "The finished film")
        # Half a frame early, so rounding never lands behind the last frame.
        moment = max(0.0, min(round(input["thumbnailTime"] * FPS), frames - 1) - 0.5) / FPS
        tool(["ffmpeg", "-y", "-loglevel", "error", "-ss", f"{moment:.3f}", "-i", picture, "-frames:v", "1", "-q:v", "2", thumbnail])
        if not thumbnail.is_file():
            raise RuntimeError("The thumbnail could not be made")
        import audio
        loudness, peak = audio.measure(final)
        checks += audio.level_checks(loudness, peak)
        return self.keep({"files": [final, thumbnail], "result": {"checks": checks, "duration": round(seconds, 3)}})
