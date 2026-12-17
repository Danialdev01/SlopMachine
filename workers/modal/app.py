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
import time
from pathlib import Path

import modal

HERE = Path(__file__).resolve().parent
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
    .add_local_file(WORKER / "src" / "compiler.mjs", "/root/compiler.mjs")
)


def build_version(compiler: Path) -> str:
    """The renderer version the studio must match."""
    return re.search(r"export const BUILD='([^']+)'", compiler.read_text())[1]


def run_worker(folder: Path, worker: Path, node: str = "/usr/local/bin/node") -> dict:
    """Render folder/request.json. Keeps only the files named in the contract."""
    request = (folder / "request.json").read_bytes()
    (folder / "request.json").unlink()  # Holds the signing key.
    started = time.monotonic()
    with tempfile.TemporaryDirectory() as scratch:
        process = subprocess.run(
            [node, "--max-old-space-size=1024", str(worker / "src" / "render.mjs")],
            cwd=scratch, input=request, capture_output=True, timeout=SECONDS - 30,
            env={"PATH": "/usr/local/bin:/usr/bin:/bin", "HOME": scratch, "TMPDIR": scratch, "LANG": "C.UTF-8", "TZ": "UTC"},
        )
        seconds = round(time.monotonic() - started, 1)
        if process.returncode != 0:
            print(process.stderr.decode("utf-8", "replace")[-4000:])  # Visible only in the owner's Modal logs.
            return {"state": "failed", "seconds": seconds}
        files = []
        for path in sorted(Path(scratch).iterdir()):
            if FILE.fullmatch(path.name) and path.is_file() and not path.is_symlink() and path.stat().st_size <= MAX_FILE:
                shutil.copyfile(path, folder / path.name)
                files.append(path.name)
    return {"state": "succeeded", "seconds": seconds, "files": files, "envelope": json.loads(process.stdout)}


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
        return {"ok": True, "build": build}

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
            valid = set(body) <= {"manifest", "secret", "cache"} and isinstance(body["secret"], str) and JOB.fullmatch(job)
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


@app.function(image=worker_image, cpu=4.0, memory=4096, timeout=SECONDS, retries=0, max_containers=2,
              block_network=True, single_use_containers=True, volumes={str(STORE): volume})
def render(job: str) -> dict:
    volume.reload()
    result = run_worker(STORE / job, REMOTE_WORKER)
    volume.commit()
    return result


class ModalBackend:
    def known(self, job):
        return calls.contains(job)

    def commit(self):
        volume.commit()

    def refresh(self):
        volume.reload()

    def start(self, job):
        sweep(STORE, time.time())
        self.commit()
        calls.put(job, render.spawn(job).object_id)

    def poll(self, job):
        try:
            return modal.FunctionCall.from_id(calls.get(job)).get(timeout=0)
        except TimeoutError:
            return None
        except Exception as problem:  # Timed out, crashed, cancelled or expired.
            print(f"Render {job} ended: {type(problem).__name__}")
            return {"state": "failed", "seconds": SECONDS}

    def cancel(self, job):
        call = calls.pop(job, None)
        if call:
            try:
                modal.FunctionCall.from_id(call).cancel(terminate_containers=True)
            except Exception as problem:
                print(f"Cancel {job}: {type(problem).__name__}")


@app.function(image=web_image, cpu=0.25, memory=512, max_containers=1, scaledown_window=60, volumes={str(STORE): volume})
@modal.concurrent(max_inputs=8)
@modal.asgi_app(requires_proxy_auth=True)
def web():
    return build_api(STORE, build_version(Path("/root/compiler.mjs")), ModalBackend())
