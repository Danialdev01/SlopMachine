"""Offline checks. Needs modal, fastapi and httpx; never contacts Modal.

    python workers/modal/test_app.py            # HTTP contract
    python workers/modal/test_app.py --render   # also renders 15 s with the local worker
    python workers/modal/test_app.py --film     # also draws explainer stills, a short film and the same film in two parts with workers/film3d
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


def split_contract():
    shot = lambda n: {"line": "x" * n}
    assert service.split_count({"mode": "stills", "film": {"shots": [shot(400)] * 4}}) == 1
    assert service.split_count({"mode": "video", "film": {"shots": [shot(400)]}}) == 1, "one shot is one range"
    assert service.split_count({"mode": "video", "film": {"shots": [shot(60)] * 3}}) == 2, "about 12 s: two containers"
    assert service.split_count({"mode": "video", "film": {"shots": [shot(120)] * 6}}) == 4

    # Parts run, then one join; seconds add up; a failed part stops the others.
    done, spawned, stopped, saved = {}, [], [], []
    entry = {"parts": ["p0", "p1", "p2"], "join": None, "seconds": 0}
    poll = lambda: service.split_poll(entry, done.get, lambda: spawned.append("j") or "j", stopped.append, saved.append)
    assert poll() is None and not spawned
    done.update(p0={"state": "succeeded", "seconds": 100.0}, p1={"state": "succeeded", "seconds": 90.0})
    assert poll() is None and not spawned
    done["p2"] = {"state": "succeeded", "seconds": 95.0}
    assert poll() is None and spawned == ["j"] and saved and entry["join"] == "j"
    assert poll() is None and spawned == ["j"], "the join starts once"
    done["j"] = {"state": "succeeded", "seconds": 20.0, "files": ["film.mp4", "cover.jpg"]}
    result = poll()
    assert result["state"] == "succeeded" and result["seconds"] == 305.0 and result["files"] == ["film.mp4", "cover.jpg"], result
    done, stopped = {"p0": {"state": "failed", "seconds": 7.0, "error": "Shot 1 failed"}}, []
    entry = {"parts": ["p0", "p1"], "join": None, "seconds": 0}
    result = service.split_poll(entry, done.get, lambda: "j", stopped.append, saved.append)
    assert result == {"state": "failed", "seconds": 7.0, "error": "Shot 1 failed"} and stopped == ["p1"], (result, stopped)

    with tempfile.TemporaryDirectory() as root:
        folder = Path(root)
        assert service.merged_progress(folder) is None
        (folder / "progress-0.json").write_text('{"done": 10, "total": 40, "step": "frames"}')
        (folder / "progress-1.json").write_text('{"done": 5, "total": 38, "step": "frames"}')
        assert service.merged_progress(folder) == {"done": 15, "total": 78, "step": "frames"}
        (folder / "progress.json").write_text('{"done": 78, "total": 78, "step": "finishing"}')
        assert service.merged_progress(folder)["step"] == "finishing"
    print("PASS split contract")


def film_split_real():
    """A two-shot explainer film drawn as two parts and joined, as the Modal functions would."""
    engine = Path(os.environ.get("EXPLAINER_ROOT") or service.ENGINE)
    scene = (service.HERE.parent / "film3d/tests/fixtures/explainer-scene.js").read_text()
    film = json.loads((service.HERE.parent / "film3d/tests/fixtures/short.en.json").read_text())
    film = {**film, "shots": film["shots"][:2]}
    with tempfile.TemporaryDirectory() as root:
        folder = Path(root)
        (folder / "request.json").write_text(json.dumps({"mode": "video", "film": film, "backend": "explainer", "scene": scene, "width": 1080, "height": 1920, "fps": 24, "browsers": 1}))
        parts = [service.run_film(folder, service.PROJECT, {"explainer": engine}, node="node", mode="video-part", part=(i, 2)) for i in range(2)]
        assert all(p["state"] == "succeeded" for p in parts), parts
        assert (folder / "parts" / "cover.jpg").is_file() and (folder / "progress-1.json").is_file()
        joined = service.run_film(folder, service.PROJECT, {"explainer": engine}, node="node", mode="video-join", part=(0, 2))
        assert joined["state"] == "succeeded" and "film.mp4" in joined["files"] and "cover.jpg" in joined["files"], joined
        print("PASS film split", [p["seconds"] for p in parts], joined["seconds"], "s", joined["output"]["frames"], "frames")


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
split_contract()
if "--film" in sys.argv:
    film_real()
    film_split_real()
if "--render" in sys.argv:
    real()
