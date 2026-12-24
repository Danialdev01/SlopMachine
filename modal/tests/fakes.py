"""Stand-ins for Modal's Dict, Volume and function calls."""

import hashlib
import io
import tarfile
import threading

import studio

ID = "11111111-2222-4333-8444-555555555555"
OTHER = ID.replace("1", "7")


class Store:
    def __init__(self):
        self.data, self.lock = {}, threading.Lock()

    def get(self, key, default=None):
        with self.lock:
            return self.data.get(key, default)

    def put(self, key, value, *, skip_if_exists=False):
        with self.lock:
            if skip_if_exists and key in self.data:
                return False
            self.data[key] = value
            return True


class Backend:
    """Calls are named INDEX or INDEX+ATTEMPT, for example "3", "3+1" and "last"."""

    def __init__(self):
        self.calls, self.cancelled, self.results = [], [], {}
        self.lock, self.on_spawn = threading.Lock(), lambda name: None

    def spawn(self, request, index, attempt):
        name = f"{index}+{attempt}" if attempt else str(index)
        self.on_spawn(name)
        with self.lock:
            self.calls.append(name)
        return name

    def poll(self, calls):
        return [self.results.get(call) for call in calls]

    def cancel(self, call):
        self.cancelled.append(call)

    def refresh(self):
        pass

    def commit(self):
        pass


def bundle(files: dict) -> bytes:
    """A tar.gz of {name: bytes}, with a folder like the Codex service makes it."""
    data = io.BytesIO()
    with tarfile.open(fileobj=data, mode="w:gz") as archive:
        for name, content in files.items():
            item = tarfile.TarInfo(name)
            item.size = len(content)
            archive.addfile(item, io.BytesIO(content))
    return data.getvalue()


class World:
    """A Studio with a clock the test moves."""

    def __init__(self, folder, gpu=False):
        self.now, self.folder, self.store, self.backend, self.gpu = 1_000_000.0, folder, Store(), Backend(), gpu
        self.studio = self.another()

    def another(self):
        """A second web container on the same store and volume."""
        return studio.Studio(self.store, self.backend, self.folder, self.gpu, clock=lambda: self.now)

    def body(self, quality="preview", parts=10):
        return {"id": ID, "scene": "demo", "quality": quality, "frames": 139, "parts": parts}

    def begin(self, **more):
        return self.studio.submit("render", self.body(**more))

    def status(self):
        return self.studio.status("render", ID)

    def note(self, index, frames=0, attempt=0):
        studio.write_json(self.folder / ID / studio.note_name(index, attempt), {"started": self.now, "at": self.now, "spent": 0, "frames": frames, "total": 14})

    def finish_parts(self, count=10, seconds=100.0):
        for i in range(count):
            self.backend.results[str(i)] = {"ok": True, "seconds": seconds}

    def finish_last(self):
        (self.folder / ID / "video.mp4").write_bytes(b"film")
        self.backend.results["last"] = {"ok": True, "seconds": 5.0, "sizeBytes": 4, "sha256": "ab"}

    def add_bundle(self, files=None) -> str:
        data = bundle(files or {"film/index.html": b"x"})
        sha = hashlib.sha256(data).hexdigest()
        self.studio.bundle_path(sha).parent.mkdir(parents=True, exist_ok=True)
        self.studio.bundle_path(sha).write_bytes(data)
        return sha
