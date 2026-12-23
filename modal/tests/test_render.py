"""Runs render_part.mjs and the jobs around it with a real browser. The quick tests use a tiny page of our own, the slow ones the real engine."""

import hashlib
import json
import shutil
import subprocess
import time

import pytest

import studio
import work
from fakes import ID, OTHER, World

PAGE = """<!doctype html><link rel="icon" href="data:,"><script>
const c = document.createElement('canvas'); c.width = 1080; c.height = 1920;
window.DUR = 4 / 30; window.RIG_ISSUES = [];
window.render = t => { const g = c.getContext('2d'); g.fillStyle = `hsl(${t * 900} 80%% 50%%)`; g.fillRect(0, 0, 1080, 1920); %s };
window.grab = () => c.toDataURL('image/jpeg', .9);
%s
</script>"""


def browsers():
    """Chrome processes started by render_part.mjs."""
    return subprocess.run(["pgrep", "-f", "user-data-dir=.*render-part-"], capture_output=True, text=True).stdout.split()


class Here:
    """Runs a Studio's tasks on this computer, one after another, when they are polled."""

    def __init__(self, world, tools, workspace):
        self.world, self.tools = world, work.Tools(workspace, tools["node"], tools["chromium"])
        world.backend.spawn = self.spawn
        self.done = []

    def spawn(self, request, index, attempt):
        name = f"{request['area']}-{index}-{attempt}"
        self.world.backend.results[name] = self.run(request, index, attempt)
        self.done.append(name)
        return name

    def run(self, request, index, attempt):
        return work.run(self.world.folder, request, index, attempt, tools=self.tools)


@pytest.fixture
def world(tmp_path):
    return World(tmp_path / "store")


@pytest.fixture
def site(tmp_path, workspace):
    root = tmp_path / "site"
    (root / "engine").mkdir(parents=True)
    for name in ("node_modules", "tools"):
        (root / name).symlink_to(workspace / name)

    def write(in_render="", at_end="window.READY = true;"):
        (root / "engine/index.html").write_text(PAGE % (in_render, at_end))
        return root
    return write


def request(world, tasks=((0, 2), (2, 4)), limit=120, hardware="cpu", frames=4):
    (world.folder / ID).mkdir(parents=True, exist_ok=True)
    return {"id": ID, "area": "render", "kind": "render", "hardware": hardware, "body": {"id": ID, "scene": "demo", "quality": "preview", "frames": frames, "parts": len(tasks)},
            "tasks": [{"from": a, "to": b, "frames": b - a, "hardware": hardware, "limit": limit} for a, b in tasks], "last": {"hardware": "small", "limit": 60}}


def test_two_parts_join_exactly(world, site, tools):
    here, job = Here(world, tools, site()), request(world)
    for index in (0, 1):
        assert here.run(job, index, 0)["ok"]
    note = json.loads((world.folder / ID / "task-1-0.json").read_text())
    assert (note["frames"], note["total"], note["starts"]) == (2, 2, 1) and "SwiftShader" in note["gpu"] and note["loadSeconds"] >= 0
    joined = here.run(job, "last", 0)
    assert joined["ok"], joined
    video = world.folder / ID / "video.mp4"
    assert (joined["sizeBytes"], joined["sha256"]) == (video.stat().st_size, hashlib.sha256(video.read_bytes()).hexdigest())
    assert not list(video.parent.glob("part-*.mp4")) and not browsers()


def test_join_refuses_a_wrong_frame_count_or_a_missing_part(world, site, tools):
    here, job = Here(world, tools, site()), request(world, tasks=((0, 2),))
    assert here.run(job, 0, 0)["ok"]
    assert "frames: 2 frames, expected 4" in here.run(job, "last", 0)["error"]
    assert "Missing part-01.mp4" in here.run(request(world), "last", 0)["error"]


@pytest.mark.parametrize("page, message", [
    (dict(at_end="throw new Error('broken scene');"), "broken scene"),
    (dict(at_end="import('./missing.js');"), "HTTP 404 /engine/missing.js"),
    (dict(at_end="console.error('shader failed'); window.READY = true;"), "shader failed"),
    (dict(in_render="window.RIG_ISSUES.push({ id: 'arm' });"), "rig problems at frame 0"),
    (dict(in_render="nothing.here();"), "nothing is not defined"),
    (dict(at_end="window.DUR = 1; window.READY = true;"), "30 frames, expected 4"),
])
def test_page_problems_stop_the_part_for_good(world, site, tools, page, message):
    result = Here(world, tools, site(**page)).run(request(world), 0, 0)
    assert not result["ok"] and message in result["error"] and result["wrong"]
    assert not list((world.folder / ID).glob("*.mp4")) and not browsers()


def test_a_gpu_part_refuses_software_graphics(world, site, tools):
    result = Here(world, tools, site()).run(request(world, hardware="T4"), 0, 0)
    assert not result["ok"] and ("no NVIDIA graphics" in result["error"] or "no WebGL" in result["error"])
    assert not browsers()


def test_time_limit_closes_chrome(world, site, tools):
    result = Here(world, tools, site(at_end="")).run(request(world, limit=27), 0, 0)
    assert "It took longer than" in result["error"] and not result["wrong"] and not browsers()


def test_an_ended_render_does_no_work(world, tools):
    job = request(world)
    studio.write_json(world.folder / ID / "status.json", {"state": "cancelled"})
    assert work.run(world.folder, job, 0, 0)["error"] == "The work had already ended"


# --- the guard

def test_a_restarted_container_keeps_the_time_limit(tmp_path):
    calls = []
    def task(progress, left):
        calls.append(left)
        return {}
    now = time.time()
    studio.write_json(tmp_path / "a.json", {"started": now - 90, "at": now - 50, "spent": 10, "starts": 1})
    result = work.guard(tmp_path, "a.json", 100, task)
    assert result["ok"] and 50 <= result["seconds"] < 55 and 45 < calls[0] <= 50
    assert not (third := work.guard(tmp_path, "a.json", 100, task))["ok"] and "more than once" in third["error"] and third["wrong"]
    studio.write_json(tmp_path / "b.json", {"started": now - 95, "at": now, "spent": 0, "starts": 1})
    assert "longer than 100" in work.guard(tmp_path, "b.json", 100, task)["error"] and len(calls) == 1


# --- stills and finish

def wait(world, area, id):
    while (status := world.studio.status(area, id))["state"] not in studio.FINISHED:
        pass
    return status


def test_stills_come_with_a_sheet(world, site, tools):
    page = {"index.html": (PAGE % ("", "window.READY = true;")).encode()}
    here = Here(world, tools, site())
    body = {"id": ID, "kind": "stills", "bundle": world.add_bundle({f"film/{k}": v for k, v in page.items()}), "input": {"times": [0, 0.1, 1 / 30, 0.05, 0.12, 0.02, 0.03], "quality": "preview", "checks": False}}
    world.studio.submit("job", body)
    done = wait(world, "job", ID)
    assert done["state"] == "done", done
    assert [f["name"] for f in done["files"]] == [*(f"still-{i:02d}.jpg" for i in range(1, 8)), "sheet.jpg"]
    assert done["result"] == {} and len(here.done) == 5
    sheet = tmp_size(world.folder / "jobs" / ID / "sheet.jpg")
    assert sheet == (2160, 1280) and tmp_size(world.folder / "jobs" / ID / "still-07.jpg") == (1080, 1920)
    assert world.studio.file("job", ID, "sheet.jpg")[:2] == b"\xff\xd8"


def tmp_size(path):
    stream = json.loads(work.tool(["ffprobe", "-v", "error", "-show_entries", "stream=width,height", "-of", "json", path]))["streams"][0]
    return stream["width"], stream["height"]


def test_finish_joins_picture_and_sound(world, tools, tmp_path):
    for folder in (world.folder / ID, world.folder / "jobs" / OTHER):
        folder.mkdir(parents=True)
    work.tool(["ffmpeg", "-y", "-loglevel", "error", "-f", "lavfi", "-i", "testsrc2=s=1080x1920:r=30", "-frames:v", "60", "-c:v", "libx264", "-preset", "ultrafast", "-pix_fmt", "yuv420p", world.folder / ID / "video.mp4"])
    work.tool(["ffmpeg", "-y", "-loglevel", "error", "-f", "lavfi", "-i", "sine=f=300:r=48000:d=1.7", "-af", "volume=6.5dB", "-ac", "2", world.folder / "jobs" / OTHER / "mix.wav"])
    for area, id in (("render", ID), ("job", OTHER)):
        world.store.put(f"request:{area}:{id}", {"id": id, "area": area})
        world.store.put(f"final:{area}:{id}", {"state": "done"})
    Here(world, tools, tmp_path)
    world.studio.submit("job", {"id": ID, "kind": "finish", "bundle": None, "input": {"render": ID, "mix": OTHER, "thumbnailTime": 99}})
    done = wait(world, "job", ID)
    assert done["state"] == "done", done
    assert [f["name"] for f in done["files"]] == ["final.mp4", "thumbnail.jpg"]
    checks = {c["name"]: c["ok"] for c in done["result"]["checks"]}
    assert set(checks) == {"size", "format", "frame rate", "frames", "sound", "length", "loudness", "true peak"}
    assert all(ok for name, ok in checks.items() if name not in ("loudness", "true peak")) and done["result"]["duration"] == 2
    assert tmp_size(world.folder / "jobs" / ID / "thumbnail.jpg") == (1080, 1920)


def test_finish_refuses_a_wrong_picture(world, tools, tmp_path):
    path = tmp_path / "small.mp4"
    work.tool(["ffmpeg", "-y", "-loglevel", "error", "-f", "lavfi", "-i", "testsrc2=s=540x960:r=25", "-frames:v", "5", "-pix_fmt", "yuv420p", path])
    bad = [c["name"] for c in work.film_checks(path, 6, sound=True) if not c["ok"]]
    assert bad == ["size", "frame rate", "frames", "sound", "length"]


def test_long_reports_keep_the_lines_that_matter():
    text = "\n".join([f"{i} s: ok" for i in range(3000)] + ["12 s: ← FAIL head", *["x"] * 3000, "FRAMECHECK: FAIL (1)"])
    short = work.shorten(text)
    assert "← FAIL head" in short and short.endswith("FRAMECHECK: FAIL (1)") and len(short) < 6100


# --- the real engine

def private_copy(workspace, target):
    """The engine workspace without anything rendered from it."""
    target.mkdir()
    for name in ("engine", "tools", "node_modules", "look_pack"):
        shutil.copytree(workspace / name, target / name)
    return target


@pytest.mark.slow
def test_a_real_episode(workspace, tmp_path, world, tools, monkeypatch):
    """A new episode as a bundle: two stills with all checks and two one-frame parts, at a tenth of the size."""
    root = private_copy(workspace, tmp_path / "workspace")
    subprocess.run([tools["node"], "tools/new-episode.mjs", "film", "--example", "town-square"], cwd=root, check=True, capture_output=True)
    folder = root / "episodes/film"
    sha = world.add_bundle({f"film/{p.relative_to(folder)}": p.read_bytes() for p in folder.rglob("*") if p.is_file()})
    shutil.rmtree(root / "episodes")
    monkeypatch.setitem(studio.QUALITIES, "preview", {**studio.QUALITIES["preview"], "query": "s=.1&sm=256"})
    here = Here(world, tools, root)
    world.studio.submit("job", {"id": ID, "kind": "stills", "bundle": sha, "input": {"times": [0.5, 1.5], "quality": "preview", "checks": True}})
    done = wait(world, "job", ID)
    print(json.dumps(done, indent=1)[:6000])
    assert done["state"] == "done", done
    checks = {c["name"]: c["text"] for c in done["result"]["checks"]}
    assert "FRAMECHECK" in checks["frame"] and "camera:" in checks["camera"] and "depth of field" in checks["camera"] and "LOOK CHECK" in checks["look"]

    frames = round(json.loads((root / "engine/examples/town-square/timeline.json").read_text())["dur"] * 30)
    for index, start in enumerate((30, 31)):
        job = request(world, tasks=((30, 31), (31, 32)), limit=900)
        job["body"].update(scene="episode", bundle=sha, frames=film_frames(here, sha, frames))
        result = here.run(job, index, 0)
        assert result["ok"], result
    job["body"]["frames"] = 2
    assert here.run(job, "last", 0)["ok"] and not browsers()


def film_frames(here, sha, guess):
    """The film may be a little longer than the voice; the renderer says how long."""
    job = request(here.world, tasks=((0, 1),), limit=900, frames=guess)
    job["body"].update(scene="episode", bundle=sha)
    if not hasattr(here, "frames"):
        result = here.run(job, 0, 1)
        here.frames = guess if result["ok"] else int(result["error"].split("The film has ")[1].split()[0])
    return here.frames
