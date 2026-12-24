"""Tests whether Modal's T4 machines can draw with their graphics card. One short, paid attempt. Run by worker/modal-setup.ts.

    python modal/probe.py RESULT.json

The result file gets {"ok": true, "gpu": bool, "result": "a sentence", "seconds", "report"} or the failure deploy.py describes.
"""

import json
import os
import re
import subprocess
import sys
import tempfile
import time
from pathlib import Path

import modal

import studio

LIMITS = studio.TUNING["probe"]
FRAME = 75  # the middle of the demo

app = modal.App("slopmachine-studio-probe")


def command(*words) -> str:
    try:
        result = subprocess.run(words, capture_output=True, text=True, timeout=20)
        return (result.stdout + result.stderr).strip()[-6000:]
    except Exception as problem:
        return f"{words[0]}: {type(problem).__name__}"


def look(jpeg: Path) -> dict:
    """Size of a frame and how much its brightness varies. A blank frame has no variation."""
    import work
    stream = json.loads(work.tool(["ffprobe", "-v", "error", "-show_entries", "stream=width,height", "-of", "json", jpeg]))["streams"][0]
    small = subprocess.run(["ffmpeg", "-loglevel", "error", "-i", str(jpeg), "-vf", "scale=108:192,format=gray", "-f", "rawvideo", "-"], capture_output=True, timeout=30, check=True).stdout
    mean = sum(small) / len(small)
    return {"width": stream["width"], "height": stream["height"], "variation": round((sum((x - mean) ** 2 for x in small) / len(small)) ** 0.5, 1)}


def passed(report: dict) -> bool:
    frames = report.get("frames", {})
    return "nvidia" in str(report.get("renderer")).lower() and all(
        name in frames and (frames[name]["width"], frames[name]["height"]) == (studio.WIDTH, studio.HEIGHT) and frames[name]["variation"] > 3
        for name in ("preview", "final"))


def sentence(report: dict) -> str:
    if passed(report):
        return f"A T4 graphics card drew both test pictures. One final picture took {report['frames']['final']['totalSeconds']:.0f} seconds with loading."
    renderer = report.get("renderer")
    if renderer and "nvidia" not in renderer.lower():
        return "Modal's graphics cards do not draw for this account, so ordinary processors draw the videos. Modal support can switch graphics on for some plans."
    return f"The test on a T4 graphics card failed, so ordinary processors draw the videos. {str(report.get('error') or 'The pictures were blank.')[:300]}"


def graphics(started: modal.Dict) -> dict:
    import work
    began = time.monotonic()
    started.put("started", True)
    icd = {str(p): p.read_text(errors="replace")[:1000] for folder in ("/etc/vulkan/icd.d", "/usr/share/vulkan/icd.d", "/usr/share/glvnd/egl_vendor.d", "/etc/glvnd/egl_vendor.d")
           for p in sorted(Path(folder).glob("*.json"))}
    report = {"nvidiaSmi": command("nvidia-smi"), "vulkan": command("vulkaninfo", "--summary"), "icd": icd,
              "libraries": [line.strip() for line in command("ldconfig", "-p").splitlines() if re.search(r"GLX_nvidia|EGL_nvidia|nvidia-glvkspirv|nvidia-glcore", line)],
              "capabilities": os.environ.get("NVIDIA_DRIVER_CAPABILITIES"), "renderer": None, "frames": {}, "error": None}
    for name in ("preview", "final"):
        left = LIMITS["seconds"] - 20 - (time.monotonic() - began)
        if left < 10:
            report["error"] = f"No time left for the {name} frame"
            break
        with tempfile.TemporaryDirectory() as folder:
            def note(state):
                report["renderer"] = state["gpu"] or report["renderer"]
            try:
                clock = time.monotonic()
                state = work.render_frames({"workspace": "/opt/studio", "from": FRAME, "to": FRAME + 1, "total": studio.DEMO_FRAMES, "query": studio.QUALITIES[name]["query"],
                                            "hardware": "T4", "jpegDir": folder}, Path("/opt/studio/render_part.mjs"), "/usr/local/bin/node", left, note)
                note(state)
                report["frames"][name] = {**look(Path(folder) / f"frame-{FRAME}.jpg"), "loadSeconds": state["loadSeconds"], "totalSeconds": round(time.monotonic() - clock, 1)}
            except Exception as problem:
                report["error"] = f"{name}: {problem}"
                break
    return {**report, "containerSeconds": round(time.monotonic() - began, 1)}


if modal.is_local():
    import images

    image = images.render_image({}, gpu=True)
else:
    image = modal.Image.debian_slim()
graphics = app.function(image=image, gpu="T4", cpu=(8, 8), memory=16384, timeout=LIMITS["seconds"], startup_timeout=LIMITS["startup"], retries=0, max_containers=1,
                        single_use_containers=True, scaledown_window=2)(graphics)


def wait(call, started, clock=time.monotonic) -> dict | None:
    """The report, or None when no machine became free in time. The call is always stopped when it is given up."""
    asked = clock()
    while True:
        try:
            return call.get(timeout=3)
        except TimeoutError:
            waited = clock() - asked
            idle = waited > LIMITS["queue"] and not started.get("started")
            if idle or waited > LIMITS["queue"] + LIMITS["seconds"] + 60:
                call.cancel(terminate_containers=True)
                if idle:
                    return None
                raise RuntimeError("Modal gave no answer in time") from None


def main() -> dict:
    from deploy import failure

    try:
        modal.Client.from_env().hello()
        with modal.enable_output(), app.run(), modal.Dict.ephemeral() as started:
            report = wait(graphics.spawn(started), started)
    except Exception as problem:
        return failure(problem)
    if report is None:
        return {"ok": True, "gpu": False, "seconds": 0, "result": "No T4 graphics card became free within two minutes, so ordinary processors draw the videos.", "report": None}
    return {"ok": True, "gpu": passed(report), "seconds": report["containerSeconds"], "result": sentence(report), "report": report}


if __name__ == "__main__":
    outcome = main()
    studio.write_json(Path(sys.argv[-1]), outcome)
    print(json.dumps(outcome, indent=1))
    sys.exit(0 if outcome["ok"] else 1)
