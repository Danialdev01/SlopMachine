"""Deploys app.py and says where it is. Run by worker/modal-setup.ts.

    python modal/deploy.py --build RESULT.json    only works out the build id; contacts nobody
    python modal/deploy.py RESULT.json            deploys

The result file gets {"ok": true, "build", "url"} or {"ok": false, "kind", "error"}, where kind is "token", "pack", "network",
"budget" or "build". Everything printed is only for the log.
"""

import os
import sys
from pathlib import Path


def main(only_build: bool) -> dict:
    import images

    try:
        root = images.workspace()
    except SystemExit as problem:
        return {"ok": False, "kind": "pack", "error": str(problem)}
    build = images.build_id(root, os.environ.get("GPU_ENABLED") == "1")
    if only_build:
        return {"ok": True, "build": build}

    import modal

    try:
        modal.Client.from_env().hello()
        import app
        with modal.enable_output():
            app.app.deploy()
        url = app.api.get_web_url() or modal.Function.from_name(app.NAME, "api").get_web_url()
        return {"ok": True, "build": build, "url": url}
    except Exception as problem:
        return failure(problem)


def failure(problem: BaseException) -> dict:
    import modal

    kinds = modal.exception
    kind = ("token" if isinstance(problem, (kinds.AuthError, kinds.PermissionDeniedError)) else "budget" if isinstance(problem, kinds.ResourceExhaustedError)
            else "network" if isinstance(problem, (kinds.ConnectionError, OSError)) else "build")
    return {"ok": False, "kind": kind, "error": f"{type(problem).__name__}: {problem}"[:2000]}


if __name__ == "__main__":
    from studio import write_json

    target = Path(sys.argv[-1])
    outcome = main("--build" in sys.argv)
    write_json(target, outcome)
    sys.exit(0 if outcome["ok"] else 1)
