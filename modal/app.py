"""Film renders and sound on Modal. worker/modal-setup.ts deploys it with deploy.py.

The web address accepts only requests with a Modal proxy token. The other containers have no internet access.
"""

import os
import time

BEGAN = time.monotonic()  # close to when this container started to cost money

from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

import modal

import studio

NAME = "slopmachine-studio"
STORE = Path("/renders")
GPU_ENABLED = os.environ.get("GPU_ENABLED") == "1"  # read when deploying, then fixed in the images
CONTAINERS = studio.TUNING["containers"]

app = modal.App(NAME)
volume = modal.Volume.from_name(f"{NAME}-files", create_if_missing=True, version=2)  # version 2 allows many containers to save at once
state = modal.Dict.from_name(f"{NAME}-state", create_if_missing=True)

if modal.is_local():
    import images

    env = {"GPU_ENABLED": "1" if GPU_ENABLED else "0", "STUDIO_BUILD": images.build_id(images.workspace(), GPU_ENABLED)}
    web_image, cpu_image = images.web_image(env), images.render_image(env)
    gpu_image = images.render_image(env, gpu=True) if GPU_ENABLED else None
else:
    web_image = cpu_image = gpu_image = modal.Image.debian_slim()

# One task per container and no second tries by Modal: studio.py decides about those. The CPU limit keeps the price fixed.
# The timeouts are only the last line: work.py stops each task at its own limit. Scenes are written by an AI, so nothing here has internet.
alone = dict(volumes={str(STORE): volume}, retries=0, block_network=True, single_use_containers=True, scaledown_window=2, min_containers=0)


def do(request, index, attempt):
    import work
    return work.run(STORE, request, index, attempt, commit=volume.commit, began=BEGAN)


@app.function(image=cpu_image, cpu=(8, 8), memory=16384, timeout=24 * 3600, max_containers=CONTAINERS["cpu"], **alone)
def cpu_task(request: dict, index: int, attempt: int) -> dict:
    return do(request, index, attempt)


if GPU_ENABLED:
    @app.function(image=gpu_image, gpu="T4", cpu=(8, 8), memory=16384, timeout=24 * 3600, max_containers=CONTAINERS["T4"], **alone)
    def gpu_task(request: dict, index: int, attempt: int) -> dict:
        return do(request, index, attempt)


@app.function(image=cpu_image, cpu=(2, 2), memory=4096, timeout=1200, max_containers=10, **alone)
def small_task(request: dict, index, attempt: int) -> dict:
    volume.reload()  # the parts may have been saved after this container started
    return do(request, index, attempt)


class ModalBackend:
    def spawn(self, request, index, attempt):
        task = request["last"] if index == "last" else request["tasks"][index]
        function = small_task if task["hardware"] == "small" else cpu_task if task["hardware"] == "cpu" else gpu_task
        return function.spawn(request, index, attempt).object_id

    def poll(self, calls):
        with ThreadPoolExecutor(min(32, len(calls))) as pool:
            return list(pool.map(self.result, calls))

    @staticmethod
    def result(call):
        problems = modal.exception
        try:
            return modal.FunctionCall.from_id(call).get(timeout=0)
        except TimeoutError:  # Python's own: not finished yet. Modal's timeouts are a different class.
            return None
        except problems.FunctionTimeoutError:
            return {"ok": False, "error": "It reached the time limit", "wrong": True}
        except (problems.ConnectionError, problems.ServiceError, problems.InternalError, problems.ResourceExhaustedError, problems.ClientClosed, OSError) as problem:
            print(f"Asking about {call} failed, trying again at the next poll: {type(problem).__name__}")
            return None
        except (Exception, problems.InputCancellation) as problem:  # crashed, out of memory, stopped or expired
            print(f"{call} ended: {type(problem).__name__}: {problem}")
            return {"ok": False, "error": f"The container stopped early ({type(problem).__name__})"}

    def cancel(self, call):
        modal.FunctionCall.from_id(call).cancel(terminate_containers=True)

    def refresh(self):
        volume.reload()

    def commit(self):
        volume.commit()


def make_studio():
    return studio.Studio(state, ModalBackend(), STORE, GPU_ENABLED)


@app.function(image=web_image, cpu=0.5, memory=1024, timeout=150, max_containers=1, scaledown_window=60, volumes={str(STORE): volume})
@modal.concurrent(max_inputs=20)
@modal.asgi_app(requires_proxy_auth=True)
def api():
    return studio.build_api(make_studio(), os.environ["STUDIO_BUILD"])


@app.function(image=web_image, cpu=0.125, memory=256, timeout=300, max_containers=1, schedule=modal.Period(days=1), volumes={str(STORE): volume})
def clean():
    print(f"Removed {make_studio().clean()} old files")
