"""Uploaded bundles: a tar.gz with one episode, or the files of a sound job. Made partly by an AI, so nothing in them is trusted."""

import tarfile
import zlib
from pathlib import Path, PurePosixPath

MAX_BYTES = 200 * 1024 ** 2
MAX_UNPACKED = 600 * 1024 ** 2
MAX_FILES = 5000


class Wrong(RuntimeError):
    """The input is at fault. Trying again cannot help."""


def members(archive: tarfile.TarFile):
    """The files of an archive with their checked paths. Links, devices, absolute paths and .. are refused."""
    count = size = 0
    for item in archive:
        count, size = count + 1, size + max(0, item.size)
        if count > MAX_FILES or size > MAX_UNPACKED:
            raise Wrong("The bundle holds too much")
        path = PurePosixPath(item.name)
        if path.is_absolute() or ".." in path.parts or "\\" in item.name or "\0" in item.name:
            raise Wrong("The bundle has a file outside its folder")
        if item.isdir():
            continue
        if not item.isreg() or not path.parts:
            raise Wrong("The bundle may hold only normal files")
        yield item, path


def check(source: Path) -> None:
    """Read the whole archive once, so a broken or unsafe one is refused at upload."""
    try:
        with tarfile.open(source, "r:gz") as archive:
            if not sum(1 for _ in members(archive)):
                raise Wrong("The bundle is empty")
    except (tarfile.TarError, EOFError, OSError, zlib.error) as problem:
        raise Wrong("The bundle is not a tar.gz file") from problem


def unpack(source: Path, target: Path) -> Path:
    """Unpack into a new folder. Returns the folder that holds the files: `target`, or the only folder in it."""
    if not source.is_file():
        raise Wrong("The bundle is no longer stored")
    target.mkdir(parents=True)
    try:
        with tarfile.open(source, "r:gz") as archive:
            for item, path in members(archive):
                file = target.joinpath(*path.parts)
                file.parent.mkdir(parents=True, exist_ok=True)
                with file.open("xb") as out:  # x: a name that comes twice is an error
                    reader = archive.extractfile(item)
                    while chunk := reader.read(1 << 20):
                        out.write(chunk)
    except (tarfile.TarError, EOFError, OSError, zlib.error) as problem:
        raise Wrong("The bundle cannot be unpacked") from problem
    inside = list(target.iterdir())
    return inside[0] if len(inside) == 1 and inside[0].is_dir() else target
