"""Supervise one film3d job: pass the request on, bound its time, memory and scratch space, and leave nothing running."""
import json
import os
import signal
import subprocess
import sys
import threading
import time
from pathlib import Path

GB = 1 << 30
MEMORY, THREADS, SCRATCH = 7 * GB, 900, 2 * GB
WALL = {'stills': 1200, 'video': 10800}
REQUEST = 4 << 20


def usage(group):
    """Memory (shared pages counted once per process tree as PSS) and threads of every process in the group."""
    memory = threads = 0
    for proc in Path('/proc').glob('[0-9]*'):
        try:
            if os.getpgid(int(proc.name)) != group:
                continue
            stats = (proc / 'stat').read_text().rsplit(')', 1)[1].split()
            threads += int(stats[17])
            try:
                memory += next(int(line.split()[1]) * 1024 for line in (proc / 'smaps_rollup').read_text().splitlines() if line.startswith('Pss:'))
            except (PermissionError, StopIteration, OSError):
                memory += int(stats[21]) * os.sysconf('SC_PAGE_SIZE')
        except (ProcessLookupError, FileNotFoundError, PermissionError):
            continue
    return memory, threads


def scratch():
    total = 0
    for root, _, files in os.walk('.'):
        for name in files:
            try:
                total += os.lstat(os.path.join(root, name)).st_size
            except FileNotFoundError:
                continue
    return total


def supervise(worker, seconds, memory=MEMORY, threads=THREADS, space=SCRATCH):
    deadline = time.monotonic() + seconds
    try:
        while worker.poll() is None:
            if time.monotonic() > deadline:
                raise RuntimeError('time limit reached')
            used, count = usage(worker.pid)
            if used > memory or count > threads:
                raise RuntimeError('memory limit reached' if used > memory else 'thread limit reached')
            if scratch() > space:
                raise RuntimeError('scratch limit reached')
            time.sleep(.5)
        return worker.returncode
    finally:
        try:
            os.killpg(worker.pid, signal.SIGKILL)
        except ProcessLookupError:
            pass
        worker.wait()


def stop(*_):
    sys.exit(1)


def main():
    signal.signal(signal.SIGTERM, stop)
    body = sys.stdin.buffer.read(REQUEST + 1)
    if len(body) > REQUEST:
        raise RuntimeError('the request is too large')
    try:
        request = json.loads(body)
        mode, kit = request['mode'], request['kit']
    except (ValueError, KeyError, TypeError):
        raise RuntimeError('the request is not valid JSON with a mode and a kit') from None
    if mode not in WALL:
        raise RuntimeError('mode must be stills or video')
    # The 3D template reads the licensed kit, Orbital its own licensed film; the explainer backend the explainer-video engine.
    marker, missing = {'explainer': ('core/runtime/stage.js', 'the explainer-video engine was not found'),
                       'orbital': ('film.js', 'the Orbital kit was not found')}.get(request.get('backend'), ('draw.ts', 'the 3D kit was not found'))
    if not isinstance(kit, str) or not os.path.isabs(kit) or not os.path.isfile(os.path.join(kit, marker)):
        raise RuntimeError(missing)
    worker = subprocess.Popen(['/usr/bin/python3', '-I', str(Path(__file__).with_name('isolate.py')), os.path.realpath(kit)],
                              stdin=subprocess.PIPE, start_new_session=True)

    def feed():
        try:
            with worker.stdin as pipe:
                pipe.write(body)
        except BrokenPipeError:
            pass
    threading.Thread(target=feed, daemon=True).start()
    return supervise(worker, WALL[mode])


if __name__ == '__main__':
    try:
        sys.exit(main())
    except RuntimeError as problem:
        print(f'Error: {problem}', file=sys.stderr, flush=True)
        sys.exit(1)
