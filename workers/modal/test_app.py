"""Offline checks. Needs modal, fastapi and httpx; never contacts Modal.

    python workers/modal/test_app.py            # HTTP contract
    python workers/modal/test_app.py --render   # also renders 15 s with the local worker
    python workers/modal/test_app.py --film     # also draws explainer stills and a short film with workers/film3d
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

    def start(self, job, kind="render"):
        self.kind = kind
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
        assert http.get("/health").json()["build"] == BUILD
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


def film_fake(folder):
    request = json.loads((folder / "request.json").read_text())
    assert request["mode"] == "stills" and (folder / "line-0.mp3").read_bytes() == b"mp3"
    (folder / "progress.json").write_text('{"done": 1, "total": 2, "step": "stills"}')
    (folder / "shot-0.jpg").write_bytes(b"jpg")
    return {"state": "succeeded", "seconds": 2.0, "files": ["shot-0.jpg"], "output": {"stills": [{"file": "shot-0.jpg"}]}}


def film_contract():
    import base64
    with tempfile.TemporaryDirectory() as root:
        store = Path(root)
        backend = Backend(store, film_fake)
        http = TestClient(service.build_api(store, BUILD, backend))
        job = str(uuid.uuid4())
        body = {"job": job, "request": {"mode": "stills", "film": {}}, "voices": {"line-0.mp3": base64.b64encode(b"mp3").decode()}}
        for bad in [{}, {**body, "job": "../x"}, {**body, "request": {"mode": "other"}}, {**body, "voices": {"../a.mp3": ""}}, {**body, "extra": 1}]:
            assert http.post("/films", json=bad).status_code == 422, bad
        assert http.get(f"/films/{job}").status_code == 404
        assert http.post("/films", json=body).status_code == 202 and backend.kind == "film"
        assert http.post("/films", json=body).status_code == 202 and backend.started == 1, "a repeated request starts one film"
        assert http.get(f"/films/{job}").status_code == 202
        result = http.get(f"/films/{job}").json()
        assert result["state"] == "succeeded" and result["files"] == ["shot-0.jpg"], result
        assert http.get(f"/films/{job}/files/shot-0.jpg").content == b"jpg"
        for name in ["request.json", "line-0.mp3", "progress.json", "..%2fx"]:
            assert http.get(f"/films/{job}/files/{name}").status_code == 404, name
        assert http.delete(f"/films/{job}").json() == {"ok": True} and not (store / job).exists()
    print("PASS film contract")


def film_real():
    """Draws two stills and a two-shot film with the explainer fixture scene, as the Modal function would."""
    engine = Path(os.environ.get("EXPLAINER_ROOT") or service.ENGINE)
    scene = (service.HERE.parent / "film3d/tests/fixtures/explainer-scene.js").read_text()
    film = json.loads((service.HERE.parent / "film3d/tests/fixtures/short.en.json").read_text())
    film = {**film, "shots": film["shots"][:2]}
    for mode in ["stills", "video"]:
        with tempfile.TemporaryDirectory() as root:
            folder = Path(root)
            (folder / "request.json").write_text(json.dumps({"mode": mode, "film": film, "backend": "explainer", "scene": scene, "width": 1080, "height": 1920, "fps": 24}))
            result = service.run_film(folder, service.PROJECT, {"explainer": engine}, node="node")
            assert result["state"] == "succeeded", result
            names = ["shot-0.jpg", "shot-1.jpg"] if mode == "stills" else ["film.mp4"]
            assert all(n in result["files"] and (folder / n).stat().st_size > 1000 for n in names), result
            print("PASS film", mode, result["seconds"], "s", result["files"])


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
film_contract()
if "--film" in sys.argv:
    film_real()
if "--render" in sys.argv:
    real()
