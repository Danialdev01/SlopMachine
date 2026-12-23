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
        for bad in ["nope", [], {}, {**body, "parts": 9}, {**body, "parts": True}, {**body, "extra": 1}, {**body, "manifest": {"job": "../../etc", "build": BUILD}}]:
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
        assert service.film_env("cpu") == {}
        for device in ("L4", "T4"):
            assert service.film_env(device)["FILM_GPU"] == device
            gpu = {**body, "job": str(uuid.uuid4()), "hardware": device}
            assert http.post("/films", json={**gpu, "parts": 2}).status_code == 422
            assert http.post("/films", json=gpu).status_code == 202 and backend.kind == device
        assert backend.started == 2
        backend.started = 0
        for bad in [{}, {**body, "hardware": "A100"}, {**body, "parts": 9}, {**body, "parts": True}, {**body, "job": "../x"}, {**body, "request": {"mode": "other"}}, {**body, "voices": {"../a.mp3": ""}}, {**body, "extra": 1}]:
            assert http.post("/films", json=bad).status_code == 422, bad
        for only, parts in [([1, 1], 2), ([0], 2), ([0, 1, 2, 3, 4], 6), ([True, 1], 2)]:
            bad = {**body, "parts": parts, "request": {"mode": "stills", "only": only}}
            assert http.post("/films", json=bad).status_code == 422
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


def still_contract():
    request = {"mode": "stills", "only": [8, 1, 5, 7, 2], "sheet": True}
    assert service.split_count(request) == 1
    for count in (2, 3, 4):
        assert service.split_count(dict(request, parts=count)) == count
    assert service.split_count(dict(request, parts=2, backend="orbital")) == 2
    assert service.split_count(dict(request, only=list(range(9)), parts=8)) == 8
    assert service.split_count(dict(mode="video", backend="orbital", parts=8, film={"shots": [{}]*4})) == 8
    with tempfile.TemporaryDirectory() as root:
        store = Path(root)
        backend = Backend(store, film_fake)
        http = TestClient(service.build_api(store, BUILD, backend))
        job = str(uuid.uuid4())
        assert http.post("/films", json={"job": job, "request": request, "parts": 2}).status_code == 202
        folder = store / job
        assert json.loads((folder / "request.json").read_text())["parts"] == 2
        (folder / "progress-0.json").write_text('{"done": 2, "total": 3, "step": "frames"}')
        assert service.merged_progress(folder) == {"step": "frames", "done": 2, "total": 5}
    entry = {"stills": True, "parts": ["a", "b"]}
    stopped = []
    def report(indices):
        files = [{"shot": i, "file": f"shot-{i}.jpg", "sha256": str(i)} for i in indices]
        return {"state": "succeeded", "files": [f["file"] for f in files], "seconds": 1.2, "output": {"ok": True, "files": files}}
    done = {"a": report([8, 5, 2])}
    timed = []
    def poll():
        result = service.split_poll(entry, done.get, None, stopped.append, None)
        if result:
            timed.append([(c["part"], c["seconds"]) for c in result.pop("containers")])
        return result
    assert poll() is None
    done["b"] = report([1, 7])
    assert poll() == dict(report([1, 2, 5, 7, 8]), hardware="cpu", seconds=2.4)
    del done["a"]
    done["b"] = {"state": "failed", "error": "drawing failed", "seconds": 3}
    assert poll() == dict(done["b"], uncertain=True) and stopped == ["a"]
    assert timed == [[(0, 1.2), (1, 1.2)], [(0, None), (1, 3)]], timed
    print("PASS parallel stills contract")


def split_contract():
    shot = lambda n: {"line": "x" * n}
    assert service.split_count({"mode": "stills", "film": {"shots": [shot(400)] * 4}}) == 1
    assert service.split_count({"mode": "video", "film": {"shots": [shot(400)]}}) == 1, "one shot is one range"
    assert service.split_count({"mode": "video", "film": {"shots": [shot(60)] * 3}}) == 2, "about 12 s: two containers"
    assert service.split_count({"mode": "video", "film": {"shots": [shot(120)] * 6}}) == 4
    for parts in (1, 3, 8):
        assert service.split_count({"mode": "video", "parts": parts, "film": {"shots": [shot(120)] * 6}}) == parts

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
    assert [(c["part"], c["seconds"]) for c in result["containers"]] == [(0, 100.0), (1, 90.0), (2, 95.0), ("join", 20.0)], result
    assert result["state"] == "succeeded" and result["seconds"] == 305.0 and result["files"] == ["film.mp4", "cover.jpg"], result
    done, stopped = {"p0": {"state": "failed", "seconds": 7.0, "error": "Shot 1 failed"}}, []
    entry = {"parts": ["p0", "p1"], "join": None, "seconds": 0}
    result = service.split_poll(entry, done.get, lambda: "j", stopped.append, saved.append)
    assert [c["state"] for c in result.pop("containers")] == ["failed", "stopped"]
    assert result == {"state": "failed", "seconds": 7.0, "uncertain": True, "error": "Shot 1 failed"} and stopped == ["p1"], (result, stopped)

    with tempfile.TemporaryDirectory() as root:
        folder = Path(root)
        assert service.merged_progress(folder) is None
        (folder / "progress-0.json").write_text('{"done": 10, "total": 40, "step": "frames"}')
        (folder / "progress-1.json").write_text('{"done": 5, "total": 38, "step": "frames"}')
        assert service.merged_progress(folder) == {"done": 15, "total": 78, "step": "frames"}
        (folder / "progress.json").write_text('{"done": 78, "total": 78, "step": "finishing"}')
        assert service.merged_progress(folder)["step"] == "finishing"
    print("PASS split contract")


def capture_retry():
    from unittest.mock import patch
    deadlines = []
    def run(args, **options):
        deadlines.append(options["timeout"])
        output = Path(options["cwd"]) / "hf-3.bin"
        assert not output.exists()
        output.write_bytes(b"partial" if len(deadlines) == 1 else b"complete")
        return subprocess.CompletedProcess(args, int(len(deadlines) == 1), b"{}", b"Page.captureScreenshot timed out")
    with tempfile.TemporaryDirectory() as root, patch.object(service.subprocess, "run", run):
        folder = Path(root)
        (folder / "request.json").write_text("{}")
        report = service.run_worker(folder, WORKER, index=3, count=8)
        assert report["state"] == "succeeded" and (folder / "hf-3.bin").read_bytes() == b"complete"
        assert len(deadlines) == 2 and deadlines[1] < deadlines[0]
    print("PASS bounded Chromium retry")


def signed_dispatch():
    from unittest.mock import MagicMock, patch
    with tempfile.TemporaryDirectory() as root:
        job = str(uuid.uuid4())
        folder = Path(root) / job
        folder.mkdir()
        (folder / "request.json").write_text(json.dumps({"parts": 8}))
        entries = {}
        registry = MagicMock()
        registry.put.side_effect = entries.__setitem__
        registry.get.side_effect = entries.get
        worker = MagicMock()
        worker.spawn.side_effect = lambda job, index, count: MagicMock(object_id=str(index))
        with patch.multiple(service, STORE=Path(root), render=worker, volume=MagicMock(), calls=registry):
            backend = service.ModalBackend()
            backend.start(job)
            assert entries[job]["parts"] == list(map(str, range(8)))
            backend.result = lambda job, call: {"state": "succeeded", "seconds": 2}
            assert backend.poll(job) is None
            worker.spawn.assert_called_with(job, "join", 8)
            assert backend.poll(job)["seconds"] == 18 and worker.spawn.call_count == 9
    print("PASS signed dispatch")


def film_split_real(count=2):
    """A two-shot explainer film drawn in parts and joined, as the Modal functions would."""
    engine = Path(os.environ.get("EXPLAINER_ROOT") or service.ENGINE)
    scene = (service.HERE.parent / "film3d/tests/fixtures/explainer-scene.js").read_text()
    film = json.loads((service.HERE.parent / "film3d/tests/fixtures/short.en.json").read_text())
    film = {**film, "shots": film["shots"][:2]}
    with tempfile.TemporaryDirectory() as root:
        folder = Path(root)
        (folder / "request.json").write_text(json.dumps({"mode": "video", "film": film, "backend": "explainer", "scene": scene, "width": 1080, "height": 1920, "fps": 24, "browsers": 1}))
        parts = [service.run_film(folder, service.PROJECT, {"explainer": engine}, node="node", mode="video-part", part=(i, count)) for i in range(count)]
        assert all(p["state"] == "succeeded" and p["output"]["parts"] for p in parts), parts
        assert (folder / "parts" / "cover.jpg").is_file() and (folder / "progress-1.json").is_file()
        joined = service.run_film(folder, service.PROJECT, {"explainer": engine}, node="node", mode="video-join", part=(0, count))
        assert joined["state"] == "succeeded" and "film.mp4" in joined["files"] and "cover.jpg" in joined["files"], joined
        print("PASS film split", [p["seconds"] for p in parts], joined["seconds"], "s", joined["output"]["frames"], "frames")


def eight_stills():
    engine = Path(os.environ.get("EXPLAINER_ROOT") or service.ENGINE)
    fixtures = service.HERE.parent / "film3d/tests/fixtures"
    film = json.loads((fixtures / "short.en.json").read_text())
    film["shots"] = film["shots"][:2] * 4
    with tempfile.TemporaryDirectory() as root:
        folder = Path(root)
        request = {"mode": "stills", "film": film, "backend": "explainer", "scene": (fixtures / "explainer-scene.js").read_text(),
                   "width": 1080, "height": 1920, "fps": 24, "only": list(reversed(range(8)))}
        (folder / "request.json").write_text(json.dumps(request))
        reports = [service.run_film(folder, service.PROJECT, {"explainer": engine}, node="node", mode="stills", part=(i, 8)) for i in range(8)]
        result = service.split_poll({"parts": list(range(8)), "stills": True}, reports.__getitem__, None, None, None)
        assert result["state"] == "succeeded", result
        assert [f["shot"] for f in result["output"]["files"]] == list(range(8))
        assert all((folder / f"shot-{i}.jpg").is_file() for i in range(8))
        print("PASS eight stills")


def film_real():
    """Draws two stills and a two-shot film with the explainer fixture scene, as the Modal function would."""
    engine = Path(os.environ.get("EXPLAINER_ROOT") or service.ENGINE)
    scene = (service.HERE.parent / "film3d/tests/fixtures/explainer-scene.js").read_text()
    film = json.loads((service.HERE.parent / "film3d/tests/fixtures/short.en.json").read_text())
    film = {**film, "shots": film["shots"][:2]}
    with tempfile.TemporaryDirectory() as root:
        folder = Path(root)
        request = {"mode": "stills", "film": film, "backend": "explainer", "scene": scene, "width": 1080,
                   "height": 1920, "fps": 24, "parts": 2, "only": [1, 0]}
        (folder / "request.json").write_text(json.dumps(request))
        for i in range(2):
            result = service.run_film(folder, service.PROJECT, {"explainer": engine}, node="node", mode="stills", part=(i, 2))
            assert result.get("files") == [f"shot-{1-i}.jpg"], result
            assert result["output"]["files"][0]["shot"] == 1-i
        assert service.merged_progress(folder) == {"done": 2, "total": 2, "step": "frames"}
        print("PASS split stills render")
    for mode in ["stills", "video"]:
        with tempfile.TemporaryDirectory() as root:
            folder = Path(root)
            (folder / "request.json").write_text(json.dumps({"mode": mode, "film": film, "backend": "explainer", "scene": scene, "width": 1080, "height": 1920, "fps": 24}))
            result = service.run_film(folder, service.PROJECT, {"explainer": engine}, node="node")
            assert result["state"] == "succeeded", result
            names = ["shot-0.jpg", "shot-1.jpg"] if mode == "stills" else ["film.mp4"]
            assert all(n in result["files"] and (folder / n).stat().st_size > 1000 for n in names), result
            print("PASS film", mode, result["seconds"], "s", result["files"])


def real(count=1):
    raw = subprocess.run(["/usr/local/bin/node", str(WORKER / "tests" / "input.mjs"), "flat_cartoon", "preview"], capture_output=True, check=True, cwd=WORKER)
    request = json.loads(raw.stdout)
    job = request["manifest"]["job"] = str(uuid.uuid4())
    with tempfile.TemporaryDirectory() as root:
        store = Path(root)
        def work(folder):
            if count == 1:
                return service.run_worker(folder, WORKER)
            for index in range(count):
                part = service.run_worker(folder, WORKER, index=index, count=count)
                assert part["state"] == "succeeded", part
            return service.run_worker(folder, WORKER, index="join", count=count)
        request["parts"] = count
        http = TestClient(service.build_api(store, BUILD, Backend(store, work)))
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
def orbital_contract():
    assert service.FILM_KITS["orbital"].name == "orbital"
    assert "orbital" in service.FILM_BACKENDS.split(",") or not (service.ORBITAL / "film.js").is_file(), "a server with the Orbital kit lists it"
    with tempfile.TemporaryDirectory() as root:
        folder = Path(root)
        (folder / "request.json").write_text(json.dumps({"mode": "stills", "backend": "orbital", "film": {}}))
        result = service.run_film(folder, service.PROJECT, {"orbital": folder / "missing"}, node="node")
        assert result["state"] == "failed" and "orbital template" in result["error"], result
    print("PASS orbital contract")


film_contract()
still_contract()
split_contract()
capture_retry()
signed_dispatch()
orbital_contract()
if "--eight-stills" in sys.argv:
    eight_stills()
if "--eight" in sys.argv:
    film_split_real(8)
if "--film" in sys.argv:
    film_real()
    film_split_real()
if "--signed-eight" in sys.argv:
    real(8)
if "--render" in sys.argv:
    real()
