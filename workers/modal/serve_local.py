"""Serve the Modal routes on 127.0.0.1 with the local worker, for the Laravel end-to-end test only."""

import sys
import tempfile
import threading
from pathlib import Path

import uvicorn

import app as service

# Films run the checked-out workers/film3d with this server's engine and kit.
FILM_KITS = {"explainer": service.ENGINE, "3d": service.KIT}


class Threads:
    """Same interface as ModalBackend, one thread per render."""

    def __init__(self, store):
        self.store, self.results = store, {}

    def known(self, job): return job in self.results
    def commit(self): pass
    def refresh(self): pass
    def cancel(self, job): self.results.pop(job, None)
    def poll(self, job): return self.results[job]

    def start(self, job, kind="render"):
        self.results[job] = None

        def work():
            folder = self.store / job
            self.results[job] = service.run_film(folder, service.PROJECT, FILM_KITS, node="node") if kind == "film" else service.run_worker(folder, service.WORKER)

        threading.Thread(target=work, daemon=True).start()


with tempfile.TemporaryDirectory() as root:
    api = service.build_api(Path(root), service.build_version(service.WORKER / "src" / "compiler.mjs"), Threads(Path(root)))
    uvicorn.run(api, host="127.0.0.1", port=int(sys.argv[1]), log_level="warning")
