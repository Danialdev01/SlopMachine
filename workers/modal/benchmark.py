"""Private, prebuilt benchmark only. Never deploy or build from the runner."""
import json
import os
import tempfile
import time
from pathlib import Path

import modal
import app as worker

benchmark = modal.App("slopmachine-film-benchmark")
OPTIONS = {**worker.GPU_OPTIONS, "timeout": 420}
LOCK = worker.PROJECT / "storage/app/private/modal-film-benchmark.reserved"


def measure(request, hardware):
    with tempfile.TemporaryDirectory() as tmp:
        folder = Path(tmp)
        (folder / "request.json").write_text(json.dumps(request))
        report = worker.run_film(folder, worker.FILM_ROOT, worker.FILM_KITS, hardware=hardware, limit=420)
        if report["state"] == "succeeded":
            frames = report["output"]["frames"]
            if not 900 <= frames <= 1800:
                raise ValueError("Expected 30–60 seconds")
            return report, (folder / "film.mp4").read_bytes()
        return report, None


@benchmark.function(gpu="L4", **OPTIONS)
def probe_l4(request):
    return measure(request, "L4")


@benchmark.function(gpu="T4", **OPTIONS)
def probe_t4(request):
    return measure(request, "T4")


def reserve(budget, hardware, path):
    # Integer microdollars. Consume the entire remaining allowance even on an ambiguous failure.
    keys = ("prior_gross", "other_max", "per_second_max", "monthly_remaining", "checked_at")
    if any(type(budget.get(k)) is not int or budget[k] < 0 for k in keys):
        raise ValueError("Missing or invalid cost bounds")
    if hardware not in ("L4", "T4") or budget.get("hardware") != hardware:
        raise ValueError("Hardware mismatch")
    if budget.get("enforced_cap_verified") is not True or not 0 <= time.time() - budget["checked_at"] <= 60:
        raise ValueError("Require a fresh billing check and independent hard spending cap")
    rate = budget["per_second_max"]
    total = (OPTIONS["startup_timeout"] + OPTIONS["timeout"]) * rate + budget["other_max"]
    if not rate or not budget["other_max"] or total > min(1_000_000 - budget["prior_gross"], budget["monthly_remaining"]):
        raise ValueError("Unsafe benchmark allowance")
    path.parent.mkdir(parents=True, exist_ok=True)
    with path.open("x") as ledger:
        json.dump(budget, ledger)
        ledger.flush()
        os.fsync(ledger.fileno())


def run(request, hardware, budget):
    if (request.get("mode"), request.get("width"), request.get("height"), request.get("fps"),
            request.get("parts", 1)) != ("video", 1080, 1920, 30, 1):
        raise ValueError("Expected a single full HD portrait video at 30 fps")
    reserve(budget, hardware, LOCK)
    start = time.monotonic()
    fn = modal.Function.from_name("slopmachine-film-benchmark", "probe_" + hardware.lower())
    report, video = fn.spawn(request).get(timeout=600)
    report["wall_seconds"] = round(time.monotonic() - start, 2)
    if video:
        with LOCK.with_suffix(".mp4").open("xb") as output:
            output.write(video)
    return report


if __name__ == "__main__":
    import argparse
    parser = argparse.ArgumentParser()
    parser.add_argument("hardware", choices=["L4", "T4"])
    parser.add_argument("request", type=Path)
    parser.add_argument("budget", type=Path)
    parser.add_argument("--spend", required=True, action="store_true")
    args = parser.parse_args()
    print(json.dumps(run(json.loads(args.request.read_text()), args.hardware, json.loads(args.budget.read_text()))))
