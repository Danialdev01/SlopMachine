"""Checks the Modal definitions without contacting Modal."""

import json
import os
import subprocess
import sys
from pathlib import Path

import pytest

import images

MODAL = Path(images.__file__).parent


def fake_pack(root):
    for name in ("engine/index.html", "engine/main.js", "engine/core/Montserrat.ttf", "tools/render.mjs", "tools/framecheck.mjs", "tools/lookcheck.mjs", "tools/sheet.mjs", "look_pack/a.jpg"):
        (root / name).parent.mkdir(parents=True, exist_ok=True)
        (root / name).write_text("x")
    return root


def run(*words, workspace, **env):
    keep = {k: v for k, v in os.environ.items() if not k.startswith("MODAL_")}
    return subprocess.run([sys.executable, *map(str, words)], cwd=MODAL, capture_output=True, text=True, timeout=60,
                          env={**keep, "MODAL_CONFIG_PATH": "/nonexistent", "SZ_WORKSPACE": str(workspace), "GPU_ENABLED": "0", **env})


SHOW = "import app; print(sorted(app.app.registered_functions), app.make_studio().gpu)"


def test_graphics_cards_need_the_switch(tmp_path):
    root = fake_pack(tmp_path)
    off, on = run("-c", SHOW, workspace=root), run("-c", SHOW, workspace=root, GPU_ENABLED="1")
    assert off.stdout.strip() == "['api', 'clean', 'cpu_task', 'small_task'] False", off.stderr
    assert on.stdout.strip() == "['api', 'clean', 'cpu_task', 'gpu_task', 'small_task'] True", on.stderr


def test_every_container_that_runs_a_scene_has_no_internet(tmp_path):
    code = """
import json, modal
seen = {}
class App:
    def __init__(self, name): pass
    def function(self, **options):
        def keep(f):
            seen[getattr(f, '__name__', 'api')] = [options.get('block_network'), options.get('retries'), options.get('single_use_containers')]
            return f
        return keep
modal.App = App
import app
print(json.dumps(seen))
"""
    result = run("-c", code, workspace=fake_pack(tmp_path), GPU_ENABLED="1")
    assert result.returncode == 0, result.stderr
    seen = json.loads(result.stdout)
    assert all(seen[name] == [True, 0, True] for name in ("cpu_task", "gpu_task", "small_task"))


def test_build_id_follows_the_pack_and_the_hardware(tmp_path):
    root = fake_pack(tmp_path)

    def build(**env):
        result = run("deploy.py", "--build", tmp_path / "result.json", workspace=root, **env)
        assert result.returncode == 0, result.stderr
        return json.loads((tmp_path / "result.json").read_text())["build"]
    first = build()
    assert build() == first and build(GPU_ENABLED="1") != first
    (root / "tools/render.mjs").write_text("y")
    assert build() != first


def test_deploy_explains_what_is_missing(tmp_path):
    for words in (["--build"], []):
        assert run("deploy.py", *words, tmp_path / "r.json", workspace=tmp_path).returncode == 1
        answer = json.loads((tmp_path / "r.json").read_text())
        assert answer["kind"] == "pack" and "engine/index.html" in answer["error"]


def test_deploy_names_the_kind_of_failure(tmp_path):
    code = """
import deploy
from modal import exception as e
print([deploy.failure(p)['kind'] for p in (e.AuthError('x'), e.PermissionDeniedError('x'), e.ResourceExhaustedError('x'), e.ConnectionError('x'), e.InvalidError('x'), ValueError('x'))])
"""
    result = run("-c", code, workspace=tmp_path)
    assert result.stdout.strip() == "['token', 'token', 'budget', 'network', 'build', 'build']", result.stderr


def test_deploy_reports_the_address(tmp_path):
    """deploy.main with Modal's own calls replaced; app.deploy fills in the address the same way."""
    code = """
import modal, deploy
class Client:
    def hello(self): pass
modal.Client.from_env = staticmethod(lambda: Client())
import app
deployed = []
app.app.deploy = lambda: deployed.append(1)
app.api = type('Api', (), {'get_web_url': staticmethod(lambda: 'https://me--studio.modal.run')})
print(deploy.main(False), deployed)
"""
    result = run("-c", code, workspace=fake_pack(tmp_path))
    assert "'url': 'https://me--studio.modal.run'" in result.stdout and result.stdout.strip().endswith("[1]"), result.stderr


def test_node_packages_are_pinned():
    lock = json.loads((MODAL / "node/package-lock.json").read_text())["packages"]
    wanted = json.loads((MODAL / "node/package.json").read_text())["dependencies"]
    assert {name: lock[f"node_modules/{name}"]["version"] for name in wanted} == wanted
    assert all(entry.get("integrity") for name, entry in lock.items() if name)


def test_call_results(tmp_path):
    code = """
import app, modal
from modal import exception as e
class Call:
    def __init__(self, problem): self.problem = problem
    def get(self, timeout):
        assert timeout == 0
        if self.problem: raise self.problem
        return {'ok': True}
app.modal.FunctionCall.from_id = lambda problem: Call(problem)
ask = app.ModalBackend().poll
print([r and r['ok'] for r in ask([None, TimeoutError(), e.ServiceError('x'), e.FunctionTimeoutError('x'), e.OutputExpiredError(), e.RemoteError('x'), e.InputCancellation()])])
"""
    result = run("-c", code, workspace=fake_pack(tmp_path))
    assert result.stdout.splitlines()[-1] == "[True, None, None, False, False, False, False]", result.stderr


# --- probe

@pytest.fixture
def probe(tmp_path, monkeypatch):
    monkeypatch.setenv("SZ_WORKSPACE", str(fake_pack(tmp_path / "ws")))
    sys.modules.pop("probe", None)
    import probe
    return probe


def test_probe_verdict(probe):
    good = {"width": 1080, "height": 1920, "variation": 40, "totalSeconds": 61}
    report = {"renderer": "ANGLE (NVIDIA, Vulkan 1.3 (Tesla T4))", "frames": {"preview": good, "final": good}}
    assert probe.passed(report) and "61 seconds" in probe.sentence(report)
    software = {**report, "renderer": "ANGLE (Google, SwiftShader)"}
    assert not probe.passed(software) and "do not draw" in probe.sentence(software)
    assert not probe.passed({**report, "frames": {"preview": good}})
    assert not probe.passed({**report, "frames": {"preview": good, "final": {**good, "variation": 0}}})


def test_probe_gives_up_and_always_stops_the_call(probe):
    class Call:
        cancelled = 0
        def get(self, timeout):
            raise TimeoutError
        def cancel(self, terminate_containers):
            self.cancelled += 1
    ticks = lambda: iter(range(0, 10_000, 50)).__next__
    call = Call()
    assert probe.wait(call, {}, ticks()) is None and call.cancelled == 1
    with pytest.raises(RuntimeError, match="no answer"):
        probe.wait(call, {"started": True}, ticks())
    assert call.cancelled == 2


def test_probe_measures_blank_frames(probe, tmp_path, tools):
    for name, source in (("blank", "color=black:"), ("real", "testsrc=")):
        subprocess.run(["ffmpeg", "-loglevel", "error", "-f", "lavfi", "-i", f"{source}size=1080x1920", "-frames:v", "1", str(tmp_path / f"{name}.jpg")], check=True)
    assert probe.look(tmp_path / "blank.jpg")["variation"] < 1
    assert probe.look(tmp_path / "real.jpg")["variation"] > 3
