import hashlib
import io
import tarfile

import pytest
from fastapi.testclient import TestClient

import bundles
import studio
from fakes import ID, OTHER, World, bundle

BODY = {"id": ID, "scene": "demo", "quality": "preview"}
EPISODE = {"id": ID, "scene": "episode", "bundle": "0" * 64, "frames": 300, "quality": "balanced", "parts": 12}
KEYS = {"id", "state", "hardware", "frames", "totalFrames", "seconds", "error", "sizeBytes", "sha256", "parts"}


@pytest.fixture
def world(tmp_path):
    return World(tmp_path)


@pytest.fixture
def client(world):
    return TestClient(studio.build_api(world.studio, "abc123"), raise_server_exceptions=False)


def is_error(response, status):
    return response.status_code == status and list(response.json()) == ["error"] and isinstance(response.json()["error"], str)


def put(client, data, sha=None):
    return client.put(f"/bundles/{sha or hashlib.sha256(data).hexdigest()}", content=data)


def test_health(client, tmp_path):
    assert client.get("/health").json() == {"build": "abc123", "gpu": False, "containers": 100, "qualities": ["preview", "balanced", "final"]}
    assert TestClient(studio.build_api(World(tmp_path, gpu=True).studio, "x")).get("/health").json()["containers"] == 10


def test_render_through_http(client, world):
    created = client.post("/renders", json=BODY)
    assert created.status_code == 202 and set(created.json()) == KEYS
    assert set(created.json()["parts"][0]) == {"index", "state", "frames", "total", "seconds"}
    assert client.post("/renders", json=BODY).status_code == 202 and len(world.backend.calls) == 10
    assert is_error(client.get(f"/renders/{ID}/video"), 409)
    world.finish_parts()
    assert client.get(f"/renders/{ID}").json()["state"] == "joining"
    world.finish_last()
    assert client.get(f"/renders/{ID}").json()["state"] == "done"
    video = client.get(f"/renders/{ID}/video")
    assert (video.status_code, video.content, video.headers["content-type"]) == (200, b"film", "video/mp4")
    (world.folder / ID / "video.mp4").unlink()
    assert is_error(client.get(f"/renders/{ID}/video"), 410)


def test_episode_needs_its_bundle_first(client, world):
    assert is_error(client.post("/renders", json=EPISODE), 422) and not world.backend.calls
    data = bundle({"film/index.html": b"x"})
    assert put(client, data).status_code == 200
    created = client.post("/renders", json={**EPISODE, "bundle": hashlib.sha256(data).hexdigest()}).json()
    assert (len(created["parts"]), created["totalFrames"]) == (12, 300)


@pytest.mark.parametrize("change", [{"quality": "ultra"}, {"scene": "film"}, {"id": "../etc"}, {"id": ID + "\n"}, {"id": 5}, {"query": "s=.25"}, {"scene": None}, {"parts": 101}, {"parts": 0}])
def test_bad_requests(client, world, change):
    assert is_error(client.post("/renders", json={**BODY, **change}), 422)
    assert not world.backend.calls


def test_broken_json_and_missing_fields(client):
    assert is_error(client.post("/renders", content=b"{", headers={"content-type": "application/json"}), 422)
    assert is_error(client.post("/renders", json={}), 422)


def test_conflict_and_cancel(client):
    client.post("/renders", json=BODY)
    assert is_error(client.post("/renders", json={**BODY, "quality": "balanced"}), 409)
    assert [client.delete(f"/renders/{ID}").json()["state"] for _ in range(2)] == ["cancelled"] * 2


def test_unknown(client):
    for area in ("renders", "jobs"):
        for response in (client.get(f"/{area}/{OTHER}"), client.delete(f"/{area}/{OTHER}"), client.get(f"/{area}/nonsense")):
            assert is_error(response, 404)
    assert is_error(client.get(f"/jobs/{OTHER}/files/mix.wav"), 404) and is_error(client.get("/nothing"), 404)
    assert is_error(client.put("/health"), 405)


def test_internal_error_is_json(client, world):
    client.post("/renders", json=BODY)

    def broken(calls):
        raise RuntimeError("secret detail")
    world.backend.poll = broken
    response = client.get(f"/renders/{ID}")
    assert is_error(response, 500) and "secret" not in response.text


# --- jobs

def test_job_through_http(client, world):
    data = bundle({"take.mp3": b"x"})
    put(client, data)
    body = {"id": ID, "kind": "voice", "bundle": hashlib.sha256(data).hexdigest(), "input": {"lines": [{"id": "a", "text": "Hi"}], "pauses": [{"word": 0, "seconds": 0.3}], "wordsPerMinute": 240}}
    created = client.post("/jobs", json=body)
    assert created.status_code == 202 and set(created.json()) == {"id", "kind", "state", "seconds", "hardware", "error", "result", "files"}
    (world.folder / "jobs" / ID / "vo.mp3").write_bytes(b"sound")
    world.backend.results["0"] = {"ok": True, "seconds": 2, "result": {"duration": 1.5}, "files": [{"name": "vo.mp3", "sizeBytes": 5, "sha256": "ab"}]}
    assert client.get(f"/jobs/{ID}").json()["state"] == "done"
    file = client.get(f"/jobs/{ID}/files/vo.mp3")
    assert (file.content, file.headers["content-type"]) == (b"sound", "audio/mpeg")
    assert is_error(client.get(f"/jobs/{ID}/files/status.json"), 404)


@pytest.mark.parametrize("kind, input", [
    ("stills", {"times": [], "quality": "preview", "checks": True}),
    ("stills", {"times": [-1], "quality": "preview", "checks": True}),
    ("stills", {"times": [1], "quality": "s=9", "checks": True}),
    ("voice", {"lines": [], "pauses": [], "wordsPerMinute": 240}),
    ("mix", {"duration": "long"}), ("mix", {"duration": 3, "extra": 1}),
    ("finish", {"render": "x", "mix": ID, "thumbnailTime": 1}), ("dance", {}),
])
def test_bad_jobs(client, world, kind, input):
    body = {"id": ID, "kind": kind, "input": input}
    assert is_error(client.post("/jobs", json={**body, **({} if kind == "finish" else {"bundle": world.add_bundle()})}), 422)
    assert not world.backend.calls


# --- bundles

def archive(*items):
    """A tar.gz of (name, type, link) entries."""
    data = io.BytesIO()
    with tarfile.open(fileobj=data, mode="w:gz") as tar:
        for name, kind, link in items:
            item = tarfile.TarInfo(name)
            item.type, item.linkname = kind, link
            tar.addfile(item)
    return data.getvalue()


def test_bundles_are_checked_and_stored_once(client, world):
    data = bundle({"film/index.html": b"x"})
    assert is_error(put(client, data, "0" * 64), 422) and is_error(put(client, data, "nonsense"), 422)
    assert put(client, data).status_code == 200 and put(client, data).status_code == 200
    assert [p.name for p in (world.folder / "bundles").iterdir()] == [f"{hashlib.sha256(data).hexdigest()}.tar.gz"]


@pytest.mark.parametrize("data", [
    b"", b"not an archive", bundle({}), bundle({"a": b"x"})[:-20],
    bundle({"../a": b"x"}), bundle({"/etc/a": b"x"}), bundle({"a/../../b": b"x"}), bundle({"a\\b": b"x"}),
    archive(("a", tarfile.SYMTYPE, "/etc/passwd")), archive(("a", tarfile.LNKTYPE, "b")), archive(("a", tarfile.FIFOTYPE, "")), archive(("a", tarfile.CHRTYPE, "")),
])
def test_unsafe_bundles_are_refused(client, world, data):
    assert is_error(put(client, data), 422) and not (world.folder / "bundles").exists()


def test_large_bundles_are_refused(client, monkeypatch):
    monkeypatch.setattr(bundles, "MAX_UNPACKED", 1000)
    assert is_error(put(client, bundle({"a": bytes(2000)})), 422)
    monkeypatch.setattr(bundles, "MAX_FILES", 2)
    assert is_error(put(client, bundle({str(i): b"" for i in range(3)})), 422)
    monkeypatch.setattr(bundles, "MAX_BYTES", 10)
    assert is_error(put(client, bundle({"a": b"x"})), 413)


def test_unpacking(tmp_path):
    (tmp_path / "a").write_bytes(bundle({"film/index.html": b"x", "film/core/a.js": b"y"}))
    assert (bundles.unpack(tmp_path / "a", tmp_path / "out") / "core/a.js").read_text() == "y"
    (tmp_path / "b").write_bytes(bundle({"vo.wav": b"x", "sfx/a.mp3": b"y"}))
    assert (bundles.unpack(tmp_path / "b", tmp_path / "flat") / "vo.wav").read_text() == "x"
    (tmp_path / "c").write_bytes(bundle({"a": b"x", "./a": b"y"}))
    with pytest.raises(bundles.Wrong):
        bundles.unpack(tmp_path / "c", tmp_path / "twice")
