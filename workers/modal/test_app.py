"""Offline checks. Needs modal, fastapi and httpx; never contacts Modal.

    python workers/modal/test_app.py            # HTTP contract
    python workers/modal/test_app.py --render   # also renders 15 s with the local worker
"""

import hashlib
import hmac
import json
import os
import subprocess
import sys
import tempfile
import time
import uuid
from pathlib import Path

from fastapi.testclient import TestClient

import app as service

WORKER = service.WORKER
BUILD = service.build_version(WORKER / "src" / "compiler.mjs")


class Backend:
    """Same interface as ModalBackend. Runs on demand in this process."""

    def __init__(self, store, work):
        self.store, self.work, self.jobs, self.started = store, work, {}, 0

    def known(self, job): return job in self.jobs
    def commit(self): pass
    def refresh(self): pass
    def cancel(self, job): self.jobs.pop(job, None)

    def start(self, job):
        self.started += 1
        self.jobs[job] = None

    def poll(self, job):
        if self.jobs[job] is None:
            self.jobs[job] = "running"
            return None
        if self.jobs[job] == "running":
            self.jobs[job] = self.work(self.store / job)
        return self.jobs[job]


def fake(folder):
    (folder / "request.json").unlink()
    (folder / "out.mp4").write_bytes(b"video")
    return {"state": "succeeded", "seconds": 1.5, "files": ["out.mp4"], "envelope": {"result": "{}", "signature": "x"}}


def contract():
    with tempfile.TemporaryDirectory() as root:
        store = Path(root)
        backend = Backend(store, fake)
        http = TestClient(service.build_api(store, BUILD, backend))
        job = str(uuid.uuid4())
        body = {"manifest": {"job": job, "build": BUILD}, "secret": "s", "cache": {}}
        assert http.get("/health").json() == {"ok": True, "build": BUILD}
        assert http.get("/docs").status_code == 404
        for bad in ["nope", [], {}, {**body, "extra": 1}, {**body, "manifest": {"job": "../../etc", "build": BUILD}}]:
            assert http.post("/renders", json=bad).status_code == 422, bad
        assert http.post("/renders", json={**body, "manifest": {"job": job, "build": "old"}}).status_code == 409
        assert http.get(f"/renders/{job}").status_code == 404
        assert http.post("/renders", json=body).status_code == 202
        assert http.post("/renders", json=body).status_code == 202 and backend.started == 1, "a repeated request starts one render"
        assert http.get(f"/renders/{job}").status_code == 202
        assert http.get(f"/renders/{job}").json()["state"] == "succeeded"
        assert not (store / job / "request.json").exists(), "the signing key is removed"
        assert http.get(f"/renders/{job}/files/out.mp4").content == b"video"
        for name in ["request.json", "..%2f..%2fetc%2fpasswd", "cover.png"]:
            assert http.get(f"/renders/{job}/files/{name}").status_code == 404, name
        assert http.delete(f"/renders/{job}").json() == {"ok": True}
        assert not (store / job).exists() and http.get(f"/renders/{job}").status_code == 404
        old = store / str(uuid.uuid4())
        old.mkdir()
        os.utime(old, (0, 0))
        kept = store / str(uuid.uuid4())
        kept.mkdir()
        service.sweep(store, time.time())
        assert not old.exists() and kept.exists()
    print("PASS HTTP contract")


def real():
    raw = subprocess.run(["/usr/local/bin/node", str(WORKER / "tests" / "input.mjs"), "flat_cartoon", "preview"], capture_output=True, check=True, cwd=WORKER)
    request = json.loads(raw.stdout)
    job = request["manifest"]["job"] = str(uuid.uuid4())
    with tempfile.TemporaryDirectory() as root:
        store = Path(root)
        http = TestClient(service.build_api(store, BUILD, Backend(store, lambda folder: service.run_worker(folder, WORKER))))
        assert http.post("/renders", json=request).status_code == 202
        http.get(f"/renders/{job}")
        result = http.get(f"/renders/{job}").json()
        assert result["state"] == "succeeded", result
        envelope = result["envelope"]
        assert hmac.compare_digest(hmac.new(request["secret"].encode(), envelope["result"].encode(), "sha256").hexdigest(), envelope["signature"])
        report = json.loads(envelope["result"])
        video = http.get(f"/renders/{job}/files/out.mp4").content
        assert hashlib.sha256(video).hexdigest() == report["video"]
        print("PASS real render", result["seconds"], "s", report["loudness"], result["files"])


contract()
if "--render" in sys.argv:
    real()
