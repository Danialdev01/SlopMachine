"""Container images. Used only where the app is deployed.

The paid pack is read from SZ_WORKSPACE (default workspace/sz-test) and goes only into the owner's private Modal image.
npm runs inside the image build, so the computer that deploys needs only Python and the modal package.
"""

import hashlib
import os
from pathlib import Path

import modal

HERE = Path(__file__).resolve().parent
NODE = "24.24.0"
NODE_SHA256 = "e18f625c59096773a08eabc889e41a9b44a265478ca3ad36441b66f8216dde17"  # node-v24.24.0-linux-x64.tar.xz
REMOTE = "/opt/studio"
# Lets the Vulkan loader find NVIDIA's driver when Modal provides the library without its description file.
NVIDIA_ICD = '{"file_format_version":"1.0.0","ICD":{"library_path":"libGLX_nvidia.so.0","api_version":"1.3.0"}}'


CODE = ("app.py", "audio.py", "bundles.py", "images.py", "pack_preload.mjs", "render_part.mjs", "studio.py", "tuning.json", "work.py", "node/package-lock.json")
PACK = ("engine", "tools", "look_pack")


def workspace() -> Path:
    root = Path(os.environ.get("SZ_WORKSPACE") or HERE.parent / "workspace/sz-test").expanduser().resolve()
    missing = [name for name in ("engine/index.html", "engine/main.js", "engine/core/Montserrat.ttf", "tools/render.mjs", "tools/framecheck.mjs", "tools/lookcheck.mjs", "tools/sheet.mjs") if not (root / name).is_file()]
    if missing:
        raise SystemExit(f"The skill pack in {root} is incomplete. Missing: {', '.join(missing)}. Set SZ_WORKSPACE to the folder with the unpacked pack.")
    return root


def build_id(root: Path, gpu: bool) -> str:
    """Changes when the pack, our render code or the use of graphics cards changes."""
    digest = hashlib.sha256(b"gpu" if gpu else b"cpu")
    files = [(p.relative_to(root), p) for name in PACK for p in sorted((root / name).rglob("*")) if p.is_file() and not p.name.startswith(".")] + [(n, HERE / n) for n in CODE]
    for name, path in files:
        digest.update(f"{name}\0{path.stat().st_size}\0".encode() + path.read_bytes())
    return digest.hexdigest()[:12]


def web_image(env: dict) -> modal.Image:
    return sources(modal.Image.debian_slim(python_version="3.13").pip_install("fastapi==0.168.4").env(env), "studio", "bundles")


def sources(image: modal.Image, *modules) -> modal.Image:
    return image.add_local_file(HERE / "tuning.json", "/root/tuning.json").add_local_python_source(*modules)


def render_image(env: dict, gpu: bool = False) -> modal.Image:
    root = workspace()
    archive = f"node-v{NODE}-linux-x64.tar.xz"
    image = (
        modal.Image.debian_slim(python_version="3.13")
        .apt_install("chromium", "ffmpeg", "ca-certificates", "curl", "xz-utils", "fonts-dejavu-core", "fonts-liberation")
        .pip_install("numpy==2.4.6")
        .run_commands(
            f"cd /tmp && curl -fsSLO https://nodejs.org/dist/v{NODE}/{archive} && echo '{NODE_SHA256}  {archive}' | sha256sum -c -"
            f" && tar -xJf {archive} -C /usr/local --strip-components=1 && rm {archive}")
    )
    if gpu:
        image = (
            image.apt_install("libglvnd0", "libgl1", "libegl1", "libgles2", "libvulkan1", "vulkan-tools", "libx11-6", "libxext6")
            .run_commands(f"mkdir -p /etc/vulkan/icd.d && echo '{NVIDIA_ICD}' > /etc/vulkan/icd.d/nvidia_icd.json")
            .env({"NVIDIA_DRIVER_CAPABILITIES": "all"})
        )
    for name in ("package.json", "package-lock.json"):
        image = image.add_local_file(HERE / "node" / name, f"{REMOTE}/{name}", copy=True)
    image = image.run_commands(f"cd {REMOTE} && npm ci --omit=dev --ignore-scripts --no-audit --no-fund")
    for name in PACK:
        if (root / name).is_dir():
            image = image.add_local_dir(root / name, f"{REMOTE}/{name}", copy=True, ignore=["**/.*"])
    image = image.env(env)
    for name in ("render_part.mjs", "pack_preload.mjs"):
        image = image.add_local_file(HERE / name, f"{REMOTE}/{name}")
    return sources(image, "studio", "bundles", "work", "audio")
