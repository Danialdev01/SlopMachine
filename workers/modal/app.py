"""SlopMachine renders on Modal.

Runs the same HyperFrames worker as the studio server, on cloud CPU. Deploy from the project root:

    modal deploy workers/modal/app.py

The web address accepts only requests with a Modal proxy token. The render container has no network
access. Requests and results pass through a private volume and are deleted after the studio has
downloaded them, or after a day.
"""

import json
import os
import re
import shutil
import subprocess
import tempfile
import threading
import time
from pathlib import Path

import modal

HERE = Path(__file__).resolve().parent
PROJECT = HERE.parent.parent
WORKER = HERE.parent / "hyperframes"
REMOTE_WORKER = Path("/opt/hyperframes")
STORE = Path("/jobs")
NODE = "22.24.0"
SECONDS = 1200
MAX_REQUEST = 64 << 20
MAX_FILE = 128 << 20
KEEP_SECONDS = 24 * 3600
JOB = re.compile(r"[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}")
FILE = re.compile(r"out\.mp4|cover\.png|voice-[0-9]{1,2}\.raw")

# Films from the New video page: workers/film3d, with the explainer-video engine and, when present, the licensed 3D kit.
# Both are read from this computer at deploy time and live only in the owner's private Modal image.
FILM_ROOT = Path("/opt/studio")
FILM_FILE = re.compile(r"shot-[0-9]{1,2}\.jpg|film\.mp4|cover\.jpg")
VOICE_FILE = re.compile(r"line-[0-9]{1,3}\.mp3")
FILM_SECONDS = {"stills": 1200, "video": 7200}
# A video is drawn by up to eight containers at once, then joined. Parts hand their files over in the job's parts folder.
PART_FILE = re.compile(r"part-[0-9]{3}\.mp4|cover\.jpg")
FILM_CPUS = 8
SPLIT_SHORT = 20  # estimated seconds under which two containers are enough
FILM_KITS = {"explainer": FILM_ROOT / "explainer", "3d": FILM_ROOT / "kit", "orbital": FILM_ROOT / "orbital"}
ENGINE = Path(os.environ.get("EXPLAINER_ROOT") or PROJECT / "storage/app/explainer-video")
KIT = Path(os.environ.get("FILM_3D_KIT") or PROJECT / "docs/external/master-animated-shorts") / "references/source/src"
ORBITAL = Path(os.environ.get("ORBITAL_KIT") or PROJECT / "docs/external/orbital") / "assets"
if modal.is_local():
    FILM_BACKENDS = ",".join(name for name, ok in [("explainer", (ENGINE / "core/runtime/stage.js").is_file()), ("3d", (KIT / "draw.ts").is_file()), ("orbital", (ORBITAL / "film.js").is_file())] if ok)
else:
    FILM_BACKENDS = os.environ.get("FILM_BACKENDS", "")

app = modal.App("slopmachine-render")
volume = modal.Volume.from_name("slopmachine-render-jobs", create_if_missing=True)
calls = modal.Dict.from_name("slopmachine-render-calls", create_if_missing=True)

worker_image = (
    modal.Image.debian_slim(python_version="3.13")
    .apt_install("chromium", "ffmpeg", "ca-certificates", "curl", "xz-utils")
    .run_commands(
        f"cd /tmp && curl -fsSLO https://nodejs.org/dist/v{NODE}/node-v{NODE}-linux-x64.tar.xz"
        f" && curl -fsSL https://nodejs.org/dist/v{NODE}/SHASUMS256.txt | grep ' node-v{NODE}-linux-x64.tar.xz$' | sha256sum -c -"
        f" && tar -xJf node-v{NODE}-linux-x64.tar.xz -C /usr/local --strip-components=1 && rm node-v{NODE}-linux-x64.tar.xz"
    )
    .add_local_dir(WORKER, str(REMOTE_WORKER), copy=True, ignore=["node_modules", "tests", "Dockerfile", ".*"])
    .run_commands(f"cd {REMOTE_WORKER} && npm ci --omit=dev --ignore-scripts --no-audit --no-fund")
)
web_image = (
    modal.Image.debian_slim(python_version="3.13")
    .pip_install("fastapi==0.121.0")
    .env({"FILM_BACKENDS": FILM_BACKENDS})
    .add_local_file(WORKER / "src" / "compiler.mjs", "/root/compiler.mjs")
)
film_image = (
    modal.Image.debian_slim(python_version="3.13")
    .apt_install("chromium", "ffmpeg", "ca-certificates", "curl", "xz-utils", "fonts-dejavu-core")
    .run_commands(
        f"cd /tmp && curl -fsSLO https://nodejs.org/dist/v{NODE}/node-v{NODE}-linux-x64.tar.xz"
        f" && curl -fsSL https://nodejs.org/dist/v{NODE}/SHASUMS256.txt | grep ' node-v{NODE}-linux-x64.tar.xz$' | sha256sum -c -"
        f" && tar -xJf node-v{NODE}-linux-x64.tar.xz -C /usr/local --strip-components=1 && rm node-v{NODE}-linux-x64.tar.xz"
    )
    .env({"FILM_BACKENDS": FILM_BACKENDS})
    .add_local_dir(HERE.parent / "film3d", str(FILM_ROOT / "workers/film3d"), copy=True, ignore=["node_modules", "tests", "**/__pycache__", ".*"])
    .add_local_dir(WORKER / "src", str(FILM_ROOT / "workers/hyperframes/src"), copy=True)
    .add_local_file(PROJECT / "contracts/film/vocabulary.v1.json", str(FILM_ROOT / "contracts/film/vocabulary.v1.json"), copy=True)
    .run_commands(f"cd {FILM_ROOT}/workers/film3d && npm ci --ignore-scripts --no-audit --no-fund")
)
if modal.is_local() and "explainer" in FILM_BACKENDS.split(","):
    film_image = film_image.add_local_dir(ENGINE, str(FILM_KITS["explainer"]), copy=True, ignore=["node_modules", "docs", ".git", ".*"]).run_commands(
        f"cd {FILM_KITS['explainer']} && npm ci --ignore-scripts --no-audit --no-fund")
if modal.is_local() and "3d" in FILM_BACKENDS.split(","):
    film_image = film_image.add_local_dir(KIT, str(FILM_KITS["3d"]), copy=True)
if modal.is_local() and "orbital" in FILM_BACKENDS.split(","):
    # The worker bundles film.js with its own three.js; the offline preview and the kit's own scripts are not needed.
    film_image = film_image.add_local_dir(ORBITAL, str(FILM_KITS["orbital"]), copy=True, ignore=["Preview.html", "player.html", "node_modules", "package*.json", "*.mjs", "*.py"])


def build_version(compiler: Path) -> str:
    """The renderer version the studio must match."""
    return re.search(r"export const BUILD='([^']+)'", compiler.read_text())[1]


def run_worker(folder: Path, worker: Path, node: str = "/usr/local/bin/node", index=None, count=1) -> dict:
    """Render folder/request.json. Keeps only the files named in the contract."""
    request = (folder / "request.json").read_bytes()
    env = {}
    if count > 1:
        env = {"HF_PART_COUNT": str(count), "HF_PART_INDEX": str(index)}
    drawing = count > 1 and index != "join"
    if not drawing:
        (folder / "request.json").unlink()  # Only the final encoder signs the report.
    started = time.monotonic()
    with tempfile.TemporaryDirectory() as scratch:
        if index == "join":
            for i in range(count):
                name = f"hf-{i}.bin"
                shutil.copyfile(folder / name, Path(scratch) / name)
        # A stalled Chromium compositor can recover in a fresh browser. Never extend the reservation.
        for attempt in range(2):
            remaining = SECONDS - 30 - (time.monotonic() - started)
            if remaining <= 0:
                raise TimeoutError("HyperFrames worker deadline exceeded")
            process = subprocess.run(
                [node, "--max-old-space-size=1024", str(worker / "src" / "render.mjs")],
                cwd=scratch, input=request, capture_output=True, timeout=remaining,
                env={"PATH": "/usr/local/bin:/usr/bin:/bin", "HOME": scratch, "TMPDIR": scratch, "LANG": "C.UTF-8", "TZ": "UTC", **env},
            )
            if (attempt or not drawing or process.returncode == 0
                    or b"Page.captureScreenshot timed out" not in process.stderr
                    or time.monotonic() - started >= SECONDS - 90):
                break
            print(f"Retrying HyperFrames part {index} after a Chromium capture timeout")
            (Path(scratch) / f"hf-{index}.bin").unlink(missing_ok=True)
        seconds = round(time.monotonic() - started, 1)
        if process.returncode != 0:
            print(process.stderr.decode("utf-8", "replace")[-4000:])  # Visible only in the owner's Modal logs.
            return {"state": "failed", "seconds": seconds}
        if drawing:
            name = f"hf-{index}.bin"
            shutil.copyfile(Path(scratch) / name, folder / name)
            return {"state": "succeeded", "seconds": seconds}
        files = []
        for path in sorted(Path(scratch).iterdir()):
            if FILE.fullmatch(path.name) and path.is_file() and not path.is_symlink() and path.stat().st_size <= MAX_FILE:
                shutil.copyfile(path, folder / path.name)
                files.append(path.name)
    return {"state": "succeeded", "seconds": seconds, "files": files, "envelope": json.loads(process.stdout)}


def split_count(request: dict) -> int:
    """Older clients retain their original split policy."""
    if request.get("mode") == "stills":
        only = request.get("only")
        if not isinstance(only, list):
            return 1
        return min(request.get("parts", 1), 8, max(1, len(only)))
    shots = (request.get("film") or {}).get("shots") or []
    if request.get("mode") != "video" or not shots:
        return 1
    if "parts" in request:
        return request["parts"]
    if len(shots) < 2 or request.get("backend") == "orbital":
        return 1
    seconds = sum(len(str(s.get("line", ""))) for s in shots if isinstance(s, dict)) / 15  # about 15 characters a second spoken
    return 2 if seconds < SPLIT_SHORT else 4


gpu_image = film_image.apt_install(
    "libglvnd0", "libgl1", "libegl1", "libgles2", "libvulkan1", "vulkan-tools", "libx11-6"
).env({"NVIDIA_DRIVER_CAPABILITIES": "compute,utility,graphics,video,display"})


def film_env(hardware):
    if hardware == "cpu":
        return {}
    keys = ("LD_LIBRARY_PATH", "NVIDIA_DRIVER_CAPABILITIES", "NVIDIA_VISIBLE_DEVICES",
            "CUDA_VISIBLE_DEVICES", "VK_ICD_FILENAMES", "VK_DRIVER_FILES", "__EGL_VENDOR_LIBRARY_FILENAMES")
    return {"FILM_GPU": hardware, **{key: os.environ[key] for key in keys if key in os.environ}}


def run_film(folder: Path, root: Path, kits: dict, node: str = "/usr/local/bin/node", save=lambda: None, mode: str | None = None, part: tuple | None = None, hardware="cpu", limit=None) -> dict:
    """Draw folder/request.json with workers/film3d. Copies progress to the folder as it changes and keeps only contract files.

    `mode` "video-part" with `part` (index, count) draws one share of a video into folder/parts; "video-join" joins those parts.
    """
    request = json.loads((folder / "request.json").read_bytes())
    if mode:
        request["mode"] = mode
    if part and mode == "stills":
        # Keep the full timeline and sheet, partition just the original shot indices.
        request["only"] = request["only"][part[0]::part[1]]
    elif part:
        request["part"] = {"index": part[0], "count": part[1]}
    backend, mode = request.get("backend") or "3d", request.get("mode")
    kit = kits.get(backend)
    base = str(mode).split("-")[0]
    if base not in FILM_SECONDS or not kit or not Path(kit).is_dir():
        return {"hardware": hardware, "state": "failed", "seconds": 0, "error": f"This Modal app cannot draw the {backend} template. Deploy workers/modal/app.py again from a server that has it."}
    request["kit"] = str(kit)
    request.pop("parts", None)
    request["browsers"] = 4 if base == "stills" else max(1, FILM_CPUS // 3)  # SwiftShader uses several cores per browser
    request.pop("small", None)
    shared = folder / "parts"
    out_folder, keep, progress_name = (shared, PART_FILE, f"progress-{part[0]}.json") if mode == "video-part" else (folder, FILM_FILE, "progress.json")
    if part and mode == "stills":
        progress_name = f"progress-{part[0]}.json"
    started = time.monotonic()
    with tempfile.TemporaryDirectory() as scratch:
        os.chmod(scratch, 0o700)
        inputs = [p for p in folder.iterdir() if VOICE_FILE.fullmatch(p.name)]
        if mode == "video-join" and shared.is_dir():
            inputs += [p for p in shared.iterdir() if PART_FILE.fullmatch(p.name)]
        for path in inputs:
            if path.is_file() and not path.is_symlink():
                shutil.copyfile(path, Path(scratch) / path.name)
        process = subprocess.Popen(
            [node, "--max-old-space-size=2048", str(root / "workers/film3d/src/render.mjs")], cwd=scratch,
            stdin=subprocess.PIPE, stdout=subprocess.PIPE, stderr=subprocess.PIPE,
            env={"PATH": "/usr/local/bin:/usr/bin:/bin", "HOME": scratch, "TMPDIR": scratch, "LANG": "C.UTF-8", "TZ": "UTC", **film_env(hardware)},
        )
        out = {}
        reader = threading.Thread(target=lambda: out.update(zip(("stdout", "stderr"), process.communicate(json.dumps(request).encode()))), daemon=True)
        reader.start()
        seen = b""
        while reader.is_alive():
            reader.join(5)
            progress = Path(scratch) / "progress.json"
            try:
                text = progress.read_bytes()
            except OSError:
                text = seen
            if text != seen:
                seen = text
                (folder / progress_name).write_bytes(text)
                save()
            if time.monotonic() - started > (limit or FILM_SECONDS[base]) - 60:
                process.kill()
        seconds = round(time.monotonic() - started, 1)
        if process.returncode != 0:
            errors = [line for line in out.get("stderr", b"").decode("utf-8", "replace").splitlines() if line.startswith("Error")]
            print(out.get("stderr", b"").decode("utf-8", "replace")[-4000:])
            message = errors[-1][6:].strip() if errors else ("The render took too long." if process.returncode < 0 else f"The renderer stopped ({process.returncode}).")
            return {"hardware": hardware, "state": "failed", "seconds": seconds, "error": message[:300], "log": out.get("stderr", b"").decode("utf-8", "replace")[-20000:]}
        result = json.loads(out["stdout"].decode().strip().splitlines()[-1])
        files = []
        out_folder.mkdir(mode=0o700, exist_ok=True)
        for path in sorted(Path(scratch).iterdir()):
            if keep.fullmatch(path.name) and path.is_file() and not path.is_symlink() and path.stat().st_size <= MAX_FILE * 4:
                shutil.copyfile(path, out_folder / path.name)
                files.append(path.name)
    return {"hardware": hardware, "state": "succeeded", "seconds": seconds, "files": files, "output": result}


def containers(results: list, name: str = "") -> list:
    """How long each container drew, so the studio's film log can show which one held up the film."""
    return [{"part": name or i, "state": r.get("state") if r else "stopped", "seconds": r.get("seconds") if r else None,
             "performance": (r.get("output") or {}).get("performance") if r else None} for i, r in enumerate(results)]


def split_poll(entry: dict, result, spawn_join, cancel, save) -> dict | None:
    """Advance a split film job. Stills return a combined manifest directly. `result(call)` is a finished call's report or None while it runs.

    When every part has succeeded the join starts; its report comes back with every container's seconds added up.
    A failed part stops the others and fails the video with its error.
    """
    if entry.get("join") is None:
        results = [result(call) for call in entry["parts"]]
        spent = sum(float(r.get("seconds") or 0) for r in results if r)
        failed = next((r for r in results if r and r.get("state") != "succeeded"), None)
        if failed:
            for call, r in zip(entry["parts"], results):
                if r is None:
                    cancel(call)
            return {**failed, "containers": containers(results), "seconds": round(spent, 1), "uncertain": any(r is None or r.get("uncertain") for r in results)}
        if any(r is None for r in results):
            return None
        if entry.get("stills"):
            files = sorted((f for r in results for f in r["output"]["files"]), key=lambda f: f["shot"])
            return {"hardware": "cpu", "state": "succeeded", "seconds": round(spent, 1),
                    "files": sorted(name for r in results for name in r["files"]),
                    "output": {"ok": True, "files": files}, "containers": containers(results)}
        entry["containers"] = containers(results)
        entry["seconds"], entry["join"] = spent, spawn_join()
        save(entry)
        return None
    report = result(entry["join"])
    if report is None:
        return None
    return {**report, "containers": [*entry.get("containers", []), *containers([report], "join")], "hardware": "cpu", "seconds": round(float(report.get("seconds") or 0) + float(entry.get("seconds") or 0), 1)}


def merged_progress(folder: Path):
    """The join's progress, or the parts' frames added up while they draw."""
    try:
        return json.loads((folder / "progress.json").read_text())
    except (OSError, ValueError):
        pass
    done = total = 0
    found = False
    for path in folder.glob("progress-*.json"):
        try:
            p = json.loads(path.read_text())
        except (OSError, ValueError):
            continue
        found = True
        if p.get("step") == "frames":
            done, total = done + int(p.get("done") or 0), total + int(p.get("total") or 0)
    if found and (folder / "still-count").exists():
        total = int((folder / "still-count").read_text())
    return {"done": done, "total": total, "step": "frames"} if found else None


def sweep(store: Path, now: float) -> None:
    """Delete jobs the studio never collected."""
    for folder in store.iterdir():
        if JOB.fullmatch(folder.name) and now - folder.stat().st_mtime > KEEP_SECONDS:
            shutil.rmtree(folder, ignore_errors=True)


def build_api(store: Path, build: str, backend):
    """HTTP routes. `backend` starts, polls and cancels jobs and syncs the store."""
    from fastapi import FastAPI, Request
    from fastapi.responses import FileResponse, JSONResponse

    api = FastAPI(docs_url=None, redoc_url=None, openapi_url=None)

    def error(status: int, message: str):
        return JSONResponse({"error": message}, status)

    @api.get("/health")
    def health():
        return {"ok": True, "build": build, "max_parts": {"stills": 8, "video": 8, "hyperframes": 8}, "films": [b for b in os.environ.get("FILM_BACKENDS", "").split(",") if b]}

    @api.post("/films")
    async def submit_film(request: Request):
        raw = bytearray()
        async for chunk in request.stream():
            raw += chunk
            if len(raw) > MAX_REQUEST:
                return error(413, "The request is too large.")
        try:
            body = json.loads(raw)
            job, film, voices = body["job"], body["request"], body.get("voices") or {}
            hardware = body.get("hardware", "cpu")
            valid = (hardware in ("cpu", "L4", "T4") and (hardware == "cpu" or body.get("parts", 1) == 1)
                     and set(body) <= {"job", "request", "voices", "parts", "hardware"} and type(body.get("parts", 1)) is int
                     and 1 <= body.get("parts", 1) <= 8 and JOB.fullmatch(job) and isinstance(film, dict)
                     and film.get("mode") in FILM_SECONDS and isinstance(voices, dict) and all(VOICE_FILE.fullmatch(n) for n in voices))
            if valid and film["mode"] == "stills" and body.get("parts", 1) > 1:
                only = film.get("only")
                valid = (isinstance(only, list) and 2 <= body["parts"] <= min(8, len(only))
                         and all(type(i) is int and i >= 0 for i in only) and len(set(only)) == len(only))
        except (ValueError, KeyError, TypeError):
            valid = None
        if not valid:
            return error(422, "Send one film request.")
        if not backend.known(job):
            import base64
            folder = store / job
            folder.mkdir(mode=0o700, parents=True, exist_ok=True)
            film.pop("parts", None)
            if "parts" in body:
                film["parts"] = body["parts"]
            (folder / "request.json").write_text(json.dumps(film))
            if film["mode"] == "stills" and split_count(film) > 1:
                (folder / "still-count").write_text(str(len(film["only"])))
            for name, data in voices.items():
                (folder / name).write_bytes(base64.b64decode(data, validate=True))
            backend.start(job, "film" if hardware == "cpu" else hardware)
        return JSONResponse({"id": job}, 202)

    @api.get("/films/{job}")
    def film_status(job: str):
        if not JOB.fullmatch(job) or not backend.known(job):
            return error(404, "Unknown film.")
        result = backend.poll(job)
        if result is not None:
            return result
        backend.refresh()
        return JSONResponse({"state": "running", "progress": merged_progress(store / job)}, 202)

    @api.get("/films/{job}/files/{name}")
    def film_file(job: str, name: str):
        if not JOB.fullmatch(job) or not FILM_FILE.fullmatch(name) or not backend.known(job):
            return error(404, "Unknown file.")
        backend.refresh()
        path = store / job / name
        return FileResponse(path) if path.is_file() else error(404, "Unknown file.")

    @api.delete("/films/{job}")
    def remove_film(job: str):
        if not JOB.fullmatch(job):
            return error(404, "Unknown film.")
        backend.cancel(job)
        shutil.rmtree(store / job, ignore_errors=True)
        backend.commit()
        return {"ok": True}

    @api.post("/renders")
    async def submit(request: Request):
        raw = bytearray()
        async for chunk in request.stream():
            raw += chunk
            if len(raw) > MAX_REQUEST:
                return error(413, "The request is too large.")
        try:
            body = json.loads(raw)
            manifest, job = body["manifest"], body["manifest"]["job"]
            valid = (set(body) <= {"manifest", "secret", "cache", "parts"} and isinstance(body["secret"], str)
                     and type(body.get("parts", 1)) is int and 1 <= body.get("parts", 1) <= 8 and JOB.fullmatch(job))
        except (ValueError, KeyError, TypeError):
            valid = None
        if not valid:
            return error(422, "Send one render manifest.")
        if manifest.get("build") != build:
            return error(409, f"This app runs {build}.")
        if not backend.known(job):
            folder = store / job
            folder.mkdir(mode=0o700, parents=True, exist_ok=True)
            (folder / "request.json").write_bytes(raw)
            backend.start(job)
        return JSONResponse({"id": job}, 202)

    @api.get("/renders/{job}")
    def status(job: str):
        if not JOB.fullmatch(job) or not backend.known(job):
            return error(404, "Unknown render.")
        result = backend.poll(job)
        return JSONResponse({"state": "running"}, 202) if result is None else result

    @api.get("/renders/{job}/files/{name}")
    def download(job: str, name: str):
        if not JOB.fullmatch(job) or not FILE.fullmatch(name) or not backend.known(job):
            return error(404, "Unknown file.")
        backend.refresh()
        path = store / job / name
        return FileResponse(path) if path.is_file() else error(404, "Unknown file.")

    @api.delete("/renders/{job}")
    def remove(job: str):
        if not JOB.fullmatch(job):
            return error(404, "Unknown render.")
        backend.cancel(job)
        shutil.rmtree(store / job, ignore_errors=True)
        backend.commit()
        return {"ok": True}

    return api


@app.function(image=worker_image, cpu=4.0, memory=4096, timeout=SECONDS, retries=0, max_containers=8,
              block_network=True, single_use_containers=True, volumes={str(STORE): volume})
def render(job: str, index=None, count=1) -> dict:
    volume.reload()
    result = run_worker(STORE / job, REMOTE_WORKER, index=index, count=count)
    volume.commit()
    return result


@app.function(image=film_image, cpu=float(FILM_CPUS), memory=16384, timeout=FILM_SECONDS["video"], retries=0, max_containers=4,
              block_network=True, single_use_containers=True, volumes={str(STORE): volume})
def film(job: str) -> dict:
    volume.reload()
    result = run_film(STORE / job, FILM_ROOT, FILM_KITS, save=volume.commit)
    volume.commit()
    return result


@app.function(image=film_image, cpu=float(FILM_CPUS), memory=16384, timeout=FILM_SECONDS["stills"], retries=0, max_containers=8,
              block_network=True, single_use_containers=True, volumes={str(STORE): volume})
def still_part(job: str, index: int, count: int) -> dict:
    volume.reload()
    result = run_film(STORE / job, FILM_ROOT, FILM_KITS, save=volume.commit, mode="stills", part=(index, count))
    volume.commit()
    return result


@app.function(image=film_image, cpu=float(FILM_CPUS), memory=16384, timeout=1800, retries=0, max_containers=8,
              block_network=True, single_use_containers=True, volumes={str(STORE): volume})
def film_part(job: str, index: int, count: int) -> dict:
    """One share of a split video. The web function starts the parts and the join; these containers stay offline."""
    volume.reload()
    result = run_film(STORE / job, FILM_ROOT, FILM_KITS, save=volume.commit, mode="video-part", part=(index, count), limit=1800)
    volume.commit()
    return result


@app.function(image=film_image, cpu=4.0, memory=8192, timeout=1800, retries=0, max_containers=4,
              block_network=True, single_use_containers=True, volumes={str(STORE): volume})
def film_join(job: str, count: int) -> dict:
    volume.reload()
    result = run_film(STORE / job, FILM_ROOT, FILM_KITS, save=volume.commit, mode="video-join", part=(0, count))
    volume.commit()
    return result


GPU_OPTIONS = dict(image=gpu_image, cpu=8.0, memory=16384, startup_timeout=120, timeout=1200,
                   retries=0, max_containers=1, block_network=True, single_use_containers=True)


def gpu_film(job, hardware):
    started = time.monotonic()
    volume.reload()
    report = run_film(STORE / job, FILM_ROOT, FILM_KITS, save=volume.commit, hardware=hardware, limit=1200)
    volume.commit()
    report["seconds"] = round(time.monotonic() - started, 1)
    print(json.dumps({key: report[key] for key in ("hardware", "seconds", "state")}))
    return report


@app.function(gpu="L4", volumes={str(STORE): volume}, **GPU_OPTIONS)
def film_l4(job: str):
    return gpu_film(job, "L4")


@app.function(gpu="T4", volumes={str(STORE): volume}, **GPU_OPTIONS)
def film_t4(job: str):
    return gpu_film(job, "T4")


class ModalBackend:
    def known(self, job):
        return calls.contains(job)

    def commit(self):
        volume.commit()

    def refresh(self):
        volume.reload()

    def start(self, job, kind="render"):
        sweep(STORE, time.time())
        self.commit()
        if kind in ("L4", "T4"):
            worker = film_l4 if kind == "L4" else film_t4
            calls.put(job, worker.spawn(job).object_id)
            return
        if kind in ("film", "render"):
            request = json.loads((STORE / job / "request.json").read_text())
            signed = kind == "render"
            count = request.get("parts", 1) if signed else split_count(request)
            if count > 1:
                stills = not signed and request["mode"] == "stills"
                worker = render if signed else (still_part if stills else film_part)
                parts = []
                try:
                    for i in range(count):
                        parts.append(worker.spawn(job, i, count).object_id)
                    calls.put(job, {"parts": parts, "signed": signed, "stills": stills, "join": None, "seconds": 0})
                except Exception:
                    for call in parts:
                        self.stop(job, call)
                    raise
                return
        calls.put(job, (film if kind == "film" else render).spawn(job).object_id)

    @staticmethod
    def result(job, call):
        try:
            return modal.FunctionCall.from_id(call).get(timeout=0)
        except TimeoutError:
            return None
        except Exception as problem:  # Timed out, crashed, cancelled or expired.
            print(f"Render {job} ended: {type(problem).__name__}")
            return {"state": "failed", "uncertain": True, "seconds": SECONDS, "error": "The Modal job stopped before it finished."}

    def poll(self, job):
        entry = calls.get(job)
        if isinstance(entry, dict):
            def join():
                count = len(entry["parts"])
                return (render.spawn(job, "join", count) if entry.get("signed") else film_join.spawn(job, count)).object_id
            return split_poll(entry, lambda call: self.result(job, call), join,
                              lambda call: self.stop(job, call), lambda changed: calls.put(job, changed))
        return self.result(job, entry)

    @staticmethod
    def stop(job, call):
        try:
            modal.FunctionCall.from_id(call).cancel(terminate_containers=True)
        except Exception as problem:
            print(f"Cancel {job}: {type(problem).__name__}")

    def cancel(self, job):
        entry = calls.pop(job, None)
        for call in ([*entry["parts"], entry.get("join")] if isinstance(entry, dict) else [entry]):
            if call:
                self.stop(job, call)


@app.function(image=web_image, cpu=0.25, memory=512, max_containers=1, scaledown_window=60, volumes={str(STORE): volume})
@modal.concurrent(max_inputs=8)
@modal.asgi_app(requires_proxy_auth=True)
def web():
    return build_api(STORE, build_version(Path("/root/compiler.mjs")), ModalBackend())
