"""Starts, follows and stops the work on Modal, and the web API. Does not import Modal, so it can be tested on any computer.

A render or a job is a list of tasks that run at the same time and, for some kinds, a last task that puts their results together.
work.py does the work inside the containers. app.py connects both to Modal.
"""

import json
import math
import os
import re
import shutil
import tempfile
import threading
import time
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

import bundles

FPS, WIDTH, HEIGHT = 30, 1080, 1920
DEMO_FRAMES = 139
MAX_LIMIT = 24 * 3600 - 600  # Modal stops everything after a day
TUNING = json.loads(Path(__file__).with_name("tuning.json").read_text())  # server/modal.ts reads the same file
QUALITIES = TUNING["qualities"]
QUEUE_SECONDS = 1800  # nothing has started yet: no free machine
SPAWN_SECONDS = 120  # a start that was cut off
KEEP_SECONDS = 14 * 24 * 3600
FINISHED = ("done", "failed", "cancelled")
UUID = re.compile(r"[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}")
SHA = re.compile(r"[0-9a-f]{64}")


def split(total: int, count: int) -> list:
    """Frame ranges [start, end) that cover every frame once."""
    size, extra = divmod(total, count)
    edges = [i * size + min(i, extra) for i in range(count + 1)]
    return [[edges[i], edges[i + 1]] for i in range(count)]


def draw_limit(quality: str, hardware: str, frames: int) -> int:
    """Seconds a container may spend on this many frames. server/modal.ts has the same formula."""
    speed, limit = QUALITIES[quality][hardware], TUNING["partLimit"]
    return math.ceil(limit["base"] + speed["load"] * limit["load"] + speed["frame"] * limit["frame"] * frames)


def redo_limit(tasks: int) -> int:
    """How many tasks of one render or job may run a second time."""
    return max(1, -(-tasks // 10))


def read_json(path: Path):
    try:
        return json.loads(path.read_text())
    except (OSError, ValueError):
        return None


def write_json(path: Path, value) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    temporary = path.with_name(f".{path.name}.{os.getpid()}.{threading.get_ident()}.tmp")
    temporary.write_text(json.dumps(value))
    os.replace(temporary, path)


def place(area: str, id: str) -> str:
    """The folder of a render or job on the volume."""
    return id if area == "render" else f"jobs/{id}"


def note_name(index, attempt: int) -> str:
    return f"task-{index}-{attempt}.json"


class Unknown(Exception):
    pass


class Conflict(Exception):
    pass


class Unavailable(Exception):
    pass


def plan(area: str, body: dict, gpu: bool) -> dict:
    """The tasks for a request. `hardware` is "cpu", "T4" or "small"."""
    drawer = "T4" if gpu else "cpu"
    seconds = TUNING["jobSeconds"]
    small = {"hardware": "small", "limit": seconds["last"]}
    if area == "render":
        tasks = [{"from": a, "to": b, "frames": b - a, "hardware": drawer, "limit": draw_limit(body["quality"], drawer, b - a)} for a, b in split(body["frames"], body["parts"])]
        if tasks[0]["limit"] > MAX_LIMIT:
            raise Unavailable("One container would need more than a day. Use more parts")
        return {"kind": "render", "hardware": drawer, "tasks": tasks, "last": small}
    kind = body["kind"]
    if kind != "stills":
        return {"kind": kind, "hardware": "small", "tasks": [{"hardware": "small", "limit": seconds[kind]}], "last": None}
    quality, times = body["input"]["quality"], list(enumerate(body["input"]["times"]))
    # Loading takes about as long as two preview frames, so more pictures per container would only be slower.
    speed = QUALITIES[quality][drawer]
    each = max(1, round(speed["load"] / speed["frame"]))
    tasks = [{"stills": times[i:i + each], "hardware": drawer, "limit": draw_limit(quality, drawer, len(times[i:i + each]))} for i in range(0, len(times), each)]
    if body["input"]["checks"]:
        tasks.append({"checks": True, "hardware": "cpu", "limit": seconds["checks"]})
    return {"kind": "stills", "hardware": drawer, "tasks": tasks, "last": small}


class Studio:
    """Starts, follows and stops renders and jobs.

    `store` is a shared key-value store with get(key) and put(key, value, skip_if_exists=False) -> bool. A put with
    skip_if_exists succeeds for one caller only, which is what makes starting, repeating and ending happen once.
    Keys, each followed by AREA:ID: request, call:..:INDEX:ATTEMPT, calls (all first calls), redo:..:INDEX and slot:..:N (second
    attempts), last (the claim to start the last task), final (the last status).

    `backend` has spawn(request, index, attempt) -> call id, where index is a number or "last", poll(calls) -> list of result
    dicts, None for calls that are not finished, cancel(call), refresh() and commit() for `folder`.
    """

    def __init__(self, store, backend, folder: Path, gpu=False, clock=time.time):
        self.store, self.backend, self.folder, self.gpu, self.clock = store, backend, Path(folder), gpu, clock
        self.files = threading.RLock()  # the volume cannot refresh while a file on it is open

    # --- bundles

    def bundle_path(self, sha: str) -> Path:
        return self.folder / "bundles" / f"{sha}.tar.gz"

    def has_bundle(self, sha: str) -> bool:
        with self.files:
            if not self.bundle_path(sha).is_file():
                self._refresh()
            return self.bundle_path(sha).is_file()

    def keep_bundle(self, sha: str, source: Path | None) -> None:
        """Store a checked file, or only mark a stored one as used just now."""
        path = self.bundle_path(sha)
        if source:
            bundles.check(source)
        with self.files:
            if source:
                path.parent.mkdir(parents=True, exist_ok=True)
                temporary = path.with_name(f".{sha}.{threading.get_ident()}.tmp")
                shutil.copyfile(source, temporary)
                os.replace(temporary, path)
            else:
                os.utime(path, (self.clock(), self.clock()))
            self.backend.commit()

    # --- requests

    def submit(self, area: str, body: dict) -> dict:
        id = body["id"]
        found = self._find(area, id)
        if found is None:
            if body.get("bundle") and not self.has_bundle(body["bundle"]):
                raise Unavailable("The bundle is not stored. Send it first")
            if body.get("kind") == "finish":
                self._ready_to_finish(body["input"])
            request = {"id": id, "area": area, "created": self.clock(), "body": body, **plan(area, body, self.gpu)}
            if self.store.put(f"request:{area}:{id}", request, skip_if_exists=True):
                self._start(request)
                return self.status(area, id)
            found = self.store.get(f"request:{area}:{id}")
        if found["body"] != body:
            raise Conflict("This id already belongs to different work")
        return self.status(area, id)

    def status(self, area: str, id: str) -> dict:
        request = self._find(area, id)
        if request is None:
            raise Unknown(f"Unknown {area}")
        final = self._final(area, id)
        if final:
            return final
        key, age = f"{area}:{id}", self.clock() - request["created"]
        blank = [{"result": None, "attempt": 0, "before": 0.0} for _ in request["tasks"]]
        calls = self._calls(request)
        if None in calls:
            if age > SPAWN_SECONDS:
                return self._finish(request, "failed", "Starting the work was interrupted")
            return self._view(request, blank, "queued")

        tasks = [{**task, "result": result} for task, result in zip(blank, self.backend.poll(calls))]
        for i, task in enumerate(tasks):
            if not task["result"] or task["result"]["ok"]:
                continue
            problem = self._again(request, i, task)
            if problem:
                return self._finish(request, "failed", problem, tasks)
        if any(task["result"] is None for task in tasks):
            started = any(task["result"] or task["attempt"] for task in tasks) or any(self._notes(request, tasks))
            longest = max(task["limit"] for task in request["tasks"])
            queue = QUEUE_SECONDS + longest  # another render may be using the machines
            if not started and age > queue:
                return self._finish(request, "failed", "Modal had no free machine", tasks)
            if age > queue + 2 * longest + 900:
                return self._finish(request, "failed", "The work took too long", tasks)
            return self._view(request, tasks, "running" if started else "queued")
        if request["last"] is None:
            return self._finish(request, "done", None, tasks, tasks[0]["result"])
        return self._last(request, tasks, key)

    def cancel(self, area: str, id: str) -> dict:
        request = self._find(area, id)
        if request is None:
            raise Unknown(f"Unknown {area}")
        final = self._final(area, id)
        if final:
            if final["state"] != "done":
                self._stop(request)  # a repeated call also repairs a cancellation that was cut off
            return final
        tasks = None
        calls = self._calls(request)
        if None not in calls:
            try:  # so finished tasks keep their real time and frame count
                tasks = [self._second(request, i, result) for i, result in enumerate(self.backend.poll(calls))]
            except Exception as problem:
                print(f"Reading {id} before cancelling failed: {type(problem).__name__}")
        return self._finish(request, "cancelled", None, tasks)

    def file(self, area: str, id: str, name: str) -> bytes | None:
        """A result; None when it was cleaned up. Read whole, so no file on the volume stays open during a download."""
        status = self.status(area, id)
        if status["state"] != "done":
            raise Conflict(f"The {area} is {status['state']}, not done")
        if name not in (["video.mp4"] if area == "render" else [file["name"] for file in status["files"]]):
            raise Unknown("Unknown file")
        with self.files:
            path = self.folder / place(area, id) / name
            if not path.is_file():
                self._refresh()
            return path.read_bytes() if path.is_file() else None

    def clean(self) -> int:
        """Remove files older than 14 days. The small status.json of each piece of work stays, so an old id can never start again."""
        removed = 0
        with self.files:
            self._refresh()
            folders = [f for f in [*self.folder.glob("*"), *self.folder.glob("jobs/*")] if UUID.fullmatch(f.name) and f.is_dir()]
            old = []
            for folder in folders:
                created = ((read_json(folder / "status.json") or {}).get("request") or {}).get("created", folder.stat().st_mtime)
                if self.clock() - created > KEEP_SECONDS:
                    old += [path for path in folder.iterdir() if path.name != "status.json"]
            old += [path for path in self.folder.glob("bundles/*") if self.clock() - path.stat().st_mtime > KEEP_SECONDS]
            for path in old:
                path.unlink()
                removed += 1
            if removed:
                self.backend.commit()
        return removed

    # --- steps

    def _ready_to_finish(self, input):
        for area, id, name in (("render", input["render"], "the picture"), ("job", input["mix"], "the sound")):
            final = self._find(area, id) and self.status(area, id)
            if not final or final["state"] != "done":
                raise Unavailable(f"Finish needs {name}, which is not done")

    def _start(self, request):
        key, calls = f"{request['area']}:{request['id']}", []
        try:
            self._save(request, None)
            for i in range(len(request["tasks"])):
                if self.store.get(f"final:{key}"):
                    break
                calls.append(self.backend.spawn(request, i, 0))
                self.store.put(f"call:{key}:{i}:0", calls[-1])
            else:
                self.store.put(f"calls:{key}", calls)
        except Exception as problem:
            print(f"{key} did not start: {type(problem).__name__}: {problem}")
            self._finish(request, "failed", "Modal could not start the work")
        if self.store.get(f"final:{key}"):  # cancelled while starting
            self._stop(request)

    def _again(self, request, i, task) -> str | None:
        """Give a failed task its only second attempt and update `task`. Returns why the whole work must fail, or None."""
        key, first = f"{request['area']}:{request['id']}", task["result"]
        name = "The work" if len(request["tasks"]) == 1 else f"Part {i + 1}"
        failed = f"{name} failed: {first.get('error') or 'unknown error'}"
        if first.get("wrong"):  # the scene or the input is at fault, so it would fail again
            return failed
        if self.store.put(f"redo:{key}:{i}", {"at": self.clock(), "seconds": first.get("seconds")}, skip_if_exists=True):
            if not any(self.store.put(f"slot:{key}:{n}", i, skip_if_exists=True) for n in range(redo_limit(len(request["tasks"])))):
                return failed + ". Too many parts failed"
            print(f"{key}: {failed}. Trying it once more")
            try:
                self.store.put(f"call:{key}:{i}:1", self.backend.spawn(request, i, 1))
            except Exception as problem:
                print(f"{key} did not repeat a part: {type(problem).__name__}")
                return failed
            if self.store.get(f"final:{key}"):  # cancelled meanwhile
                self._stop(request)
        task.update(self._second(request, i, first))
        if task["attempt"] == 0:  # claimed by somebody, but the call is not there
            if self.clock() - self.store.get(f"redo:{key}:{i}")["at"] > SPAWN_SECONDS:
                return failed
            task["result"] = None
        elif task["result"] and not task["result"]["ok"]:
            return f"{name} failed twice: {task['result'].get('error') or 'unknown error'}"
        return None

    def _second(self, request, i, first) -> dict:
        """A task with the result of its second attempt, when it has one."""
        task = {"result": first, "attempt": 0, "before": 0.0}
        if first and not first["ok"]:
            call = self.store.get(f"call:{request['area']}:{request['id']}:{i}:1")
            if call:
                return {"result": self.backend.poll([call])[0], "attempt": 1, "before": self._seconds(request, i, 0, first)}
        return task

    def _last(self, request, tasks, key):
        def failed(reason, last=None):
            return self._finish(request, "failed", reason, tasks, last)
        if self.store.put(f"last:{key}", self.clock(), skip_if_exists=True):
            try:
                self.store.put(f"call:{key}:last:0", self.backend.spawn(request, "last", 0))
            except Exception as problem:
                print(f"{key} did not start its last step: {type(problem).__name__}: {problem}")
                return failed("Modal could not start the last step")
            if self.store.get(f"final:{key}"):  # cancelled while the last step was starting
                self._stop(request)
                return self._final(request["area"], request["id"])
            return self._view(request, tasks, "joining")
        began, call = self.store.get(f"last:{key}") or 0, self.store.get(f"call:{key}:last:0")
        if call is None:
            return failed("The last step was interrupted") if self.clock() - began > SPAWN_SECONDS else self._view(request, tasks, "joining")
        result = self.backend.poll([call])[0]
        if result is None:
            if self.clock() - began > QUEUE_SECONDS + request["last"]["limit"]:
                return failed("The last step took too long")
            return self._view(request, tasks, "joining")
        if not result["ok"]:
            return failed(f"The last step failed: {result.get('error') or 'unknown error'}", result)
        return self._finish(request, "done", None, tasks, result)

    def _finish(self, request, state, error, tasks=None, last=None):
        """Record the last status. The first caller wins; everyone gets the recorded one."""
        area, id = request["area"], request["id"]
        tasks = tasks or [{"result": None, "attempt": 0, "before": 0.0} for _ in request["tasks"]]
        view = self._view(request, tasks, state, error, last)
        first = self.store.put(f"final:{area}:{id}", view, skip_if_exists=True)
        if state != "done":
            self._stop(request, tasks)
        if not first:
            return self._final(area, id)
        try:
            self._save(request, view)
        except Exception as problem:  # the store has it; the file is the long-term copy
            print(f"Status of {id} was not saved: {type(problem).__name__}")
        return view

    def _stop(self, request, tasks=None):
        key = f"{request['area']}:{request['id']}"
        open_tasks = [i for i in range(len(request["tasks"])) if not (tasks and tasks[i]["result"])]
        for call in self._many([f"call:{key}:{i}:{attempt}" for i in [*open_tasks, "last"] for attempt in (0, 1)]):
            if call:
                try:
                    self.backend.cancel(call)
                except Exception as problem:
                    print(f"Cancelling {call} failed: {type(problem).__name__}")

    # --- reading

    def _many(self, keys):
        with ThreadPoolExecutor(16) as pool:
            return list(pool.map(self.store.get, keys))

    def _calls(self, request):
        key = f"{request['area']}:{request['id']}"
        return self.store.get(f"calls:{key}") or self._many([f"call:{key}:{i}:0" for i in range(len(request["tasks"]))])

    def _find(self, area, id):
        """The stored request. The volume copy covers entries Modal dropped after a week without use."""
        return self.store.get(f"request:{area}:{id}") or (self._saved(area, id) or {}).get("request")

    def _final(self, area, id):
        final = self.store.get(f"final:{area}:{id}")
        if final is None:
            final = (self._saved(area, id) or {}).get("view")
        return final

    def _saved(self, area, id):
        with self.files:
            path = self.folder / place(area, id) / "status.json"
            if not path.is_file():
                self._refresh()
            return read_json(path)

    def _save(self, request, view):
        with self.files:
            write_json(self.folder / place(request["area"], request["id"]) / "status.json", {"request": request, "state": view and view["state"], "view": view})
            self.backend.commit()

    def _refresh(self):
        try:
            self.backend.refresh()
        except Exception as problem:  # older progress is better than none
            print(f"The volume was not refreshed: {type(problem).__name__}")

    def _notes(self, request, tasks):
        with self.files:
            self._refresh()
            folder = self.folder / place(request["area"], request["id"])
            return [read_json(folder / note_name(i, task["attempt"])) for i, task in enumerate(tasks)]

    def _seconds(self, request, i, attempt, result, note=None) -> float:
        """How long an attempt ran. One that was stopped or crashed cannot tell, so its last sign of life counts."""
        if result and result.get("seconds") is not None:
            return result["seconds"]
        note = note or read_json(self.folder / place(request["area"], request["id"]) / note_name(i, attempt))
        if not note:
            return 0.0
        end = note["at"] if result else self.clock()
        limit = (request["last"] if i == "last" else request["tasks"][i])["limit"]
        return min(limit + 120.0, note["spent"] + max(0.0, end - note["started"]))

    def _view(self, request, tasks, state, error=None, last=None):
        parts, notes, render = [], self._notes(request, tasks), request["area"] == "render"
        for i, (task, note) in enumerate(zip(tasks, notes)):
            total, note, result = request["tasks"][i].get("frames", 0), note or {}, task["result"]
            if result:
                part_state = "done" if result["ok"] else "failed"
            else:
                part_state = "cancelled" if state in FINISHED else "running" if note else "queued"
            seconds = task["before"] + self._seconds(request, i, task["attempt"], result, note)
            parts.append({"index": i, "state": part_state, "frames": total if part_state == "done" else note.get("frames", 0), "total": total, "seconds": round(seconds, 1)})
        last = last or {}
        extra = last.get("seconds") or 0 if request["last"] else 0
        view = {"id": request["id"], "state": state, "hardware": request["hardware"], "seconds": round(sum(p["seconds"] for p in parts) + extra, 1), "error": error}
        if render:
            return {**view, "frames": sum(p["frames"] for p in parts), "totalFrames": request["body"]["frames"], "sizeBytes": last.get("sizeBytes"), "sha256": last.get("sha256"), "parts": parts}
        return {**view, "state": "running" if state == "joining" else state, "kind": request["kind"], "result": last.get("result"), "files": last.get("files") or []}


# ---------------------------------------------------------------- HTTP

def build_api(studio: Studio, build: str):
    import hashlib
    from typing import Annotated, Literal

    from fastapi import FastAPI, Request, Response
    from fastapi.concurrency import run_in_threadpool
    from fastapi.exceptions import RequestValidationError
    from fastapi.responses import JSONResponse
    from pydantic import BaseModel, ConfigDict, Field, ValidationError
    from starlette.exceptions import HTTPException

    Id = Annotated[str, Field(pattern=f"^{UUID.pattern}$")]
    Sha = Annotated[str, Field(pattern=f"^{SHA.pattern}$")]
    Quality = Literal["preview", "balanced", "final"]
    Time = Annotated[float, Field(ge=0, le=600)]

    class Model(BaseModel):
        model_config = ConfigDict(extra="forbid", strict=True, allow_inf_nan=False)

    class Demo(Model):
        id: Id
        scene: Literal["demo"]
        quality: Quality
        parts: Annotated[int, Field(ge=1, le=100)] = 10

    class Episode(Model):
        id: Id
        scene: Literal["episode"]
        bundle: Sha
        frames: Annotated[int, Field(ge=1, le=9000)]
        quality: Quality
        parts: Annotated[int, Field(ge=1, le=100)]

    class Stills(Model):
        times: Annotated[list[Time], Field(min_length=1, max_length=60)]
        quality: Quality
        checks: bool

    class Line(Model):
        id: Annotated[str, Field(min_length=1, max_length=40)]
        text: Annotated[str, Field(min_length=1, max_length=2000)]

    class Pause(Model):
        word: Annotated[int, Field(ge=0)]
        seconds: Annotated[float, Field(ge=0, le=3)]

    class Voice(Model):
        lines: Annotated[list[Line], Field(min_length=1, max_length=100)]
        pauses: Annotated[list[Pause], Field(max_length=50)] = []
        wordsPerMinute: Annotated[float, Field(ge=80, le=400)]

    class Mix(Model):
        duration: Annotated[float, Field(gt=0, le=600)]

    class Finish(Model):
        render: Id
        mix: Id
        thumbnailTime: Time

    INPUTS = {"stills": Stills, "voice": Voice, "mix": Mix, "finish": Finish}

    class Job(Model):
        id: Id
        kind: Literal["stills", "voice", "mix", "finish"]
        bundle: Sha | None = None
        input: dict

    api = FastAPI(docs_url=None, redoc_url=None, openapi_url=None)

    def error(status, message):
        return JSONResponse({"error": message}, status)

    @api.exception_handler(ValidationError)
    @api.exception_handler(RequestValidationError)
    def invalid(_, problem):
        first = problem.errors()[0]
        return error(422, f"{'.'.join(str(x) for x in first['loc'] if x != 'body') or 'body'}: {first['msg']}")

    api.add_exception_handler(HTTPException, lambda _, problem: error(problem.status_code, str(problem.detail)))
    api.add_exception_handler(Unknown, lambda _, problem: error(404, str(problem)))
    api.add_exception_handler(Conflict, lambda _, problem: error(409, str(problem)))
    api.add_exception_handler(Unavailable, lambda _, problem: error(422, str(problem)))
    api.add_exception_handler(bundles.Wrong, lambda _, problem: error(422, str(problem)))
    api.add_exception_handler(Exception, lambda _, problem: error(500, "The render service had an internal error"))

    def known(id):
        if not UUID.fullmatch(id):
            raise Unknown("Unknown id")
        return id

    def send(area, id, name, media):
        data = studio.file(area, known(id), name)
        return error(410, "The file was removed after 14 days") if data is None else Response(data, media_type=media)

    @api.get("/health")
    def health():
        return {"build": build, "gpu": studio.gpu, "containers": TUNING["containers"]["T4" if studio.gpu else "cpu"], "qualities": list(QUALITIES)}

    @api.put("/bundles/{sha}")
    async def bundle(sha: str, request: Request):
        if not SHA.fullmatch(sha):
            return error(422, "The address must end with the SHA-256 of the bundle")
        if await run_in_threadpool(studio.has_bundle, sha):
            await run_in_threadpool(studio.keep_bundle, sha, None)
            return {"sha256": sha}
        digest, size = hashlib.sha256(), 0
        with tempfile.TemporaryDirectory() as scratch:
            path = Path(scratch) / "bundle"
            with path.open("wb") as out:
                async for chunk in request.stream():
                    size += len(chunk)
                    if size > bundles.MAX_BYTES:
                        return error(413, "The bundle is too large")
                    digest.update(chunk)
                    out.write(chunk)
            if digest.hexdigest() != sha:
                return error(422, "The bundle arrived damaged")
            await run_in_threadpool(studio.keep_bundle, sha, path)
        return {"sha256": sha}

    @api.post("/renders", status_code=202)
    def submit(body: Annotated[Demo | Episode, Field(discriminator="scene")]):
        values = body.model_dump()
        return studio.submit("render", {"frames": DEMO_FRAMES, **values})

    @api.get("/renders/{id}")
    def status(id: str):
        return studio.status("render", known(id))

    @api.delete("/renders/{id}")
    def cancel(id: str):
        return studio.cancel("render", known(id))

    @api.get("/renders/{id}/video")
    def video(id: str):
        return send("render", id, "video.mp4", "video/mp4")

    @api.post("/jobs", status_code=202)
    def submit_job(body: Job):
        values = {**body.model_dump(), "input": INPUTS[body.kind].model_validate(body.input).model_dump()}
        if (body.bundle is None) != (body.kind == "finish"):
            return error(422, "bundle: every kind except finish needs one")
        return studio.submit("job", values)

    @api.get("/jobs/{id}")
    def job_status(id: str):
        return studio.status("job", known(id))

    @api.delete("/jobs/{id}")
    def cancel_job(id: str):
        return studio.cancel("job", known(id))

    @api.get("/jobs/{id}/files/{name}")
    def job_file(id: str, name: str):
        kinds = {"jpg": "image/jpeg", "mp3": "audio/mpeg", "wav": "audio/wav", "mp4": "video/mp4", "json": "application/json"}
        return send("job", id, name, kinds.get(name.rsplit(".", 1)[-1], "application/octet-stream"))

    return api
