import os
import shutil
import sys
from pathlib import Path

import pytest

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parent))

WORKSPACE = Path(os.environ.get("SZ_WORKSPACE") or HERE.parent.parent / "workspace/sz-test").resolve()


def pytest_configure(config):
    config.addinivalue_line("markers", "slow: draws real frames with software graphics; takes minutes")


@pytest.fixture
def workspace():
    if not (WORKSPACE / "engine/index.html").is_file():
        pytest.skip("the licensed engine workspace is not on this computer")
    return WORKSPACE


@pytest.fixture
def tools():
    found = {name: shutil.which(name) for name in ("node", "chromium", "ffmpeg", "ffprobe")}
    found["node"] = os.environ.get("NODE_PATH_24") or found["node"]
    found["chromium"] = os.environ.get("CHROME_PATH") or found["chromium"]
    if not all(found.values()):
        pytest.skip(f"not installed: {', '.join(k for k, v in found.items() if not v)}")
    return found


@pytest.fixture
def ffmpeg():
    if not shutil.which("ffmpeg"):
        pytest.skip("ffmpeg is not installed")
