"""Supervise a dedicated worker group, including Chromium and FFmpeg."""
import os
import signal
import subprocess
import sys
import time
from pathlib import Path

def check_limits(pid):
    memory = 0
    threads = 0
    cpu = 0
    for proc in Path('/proc').glob('[0-9]*'):
        try:
            if os.getpgid(int(proc.name)) != pid:
                continue
            stats = (proc/'stat').read_text().rsplit(')', 1)[1].split()
            memory += int(stats[21]) * os.sysconf('SC_PAGE_SIZE')
            threads += int(stats[17])
            cpu += int(stats[11]) + int(stats[12])
        except (ProcessLookupError, FileNotFoundError, PermissionError):
            continue
    if memory > 2 << 30 or threads > 200 or cpu > 1000 * os.sysconf('SC_CLK_TCK'):
        raise RuntimeError('worker resource limit')
    total = 0
    for root, _, files in os.walk('.'):
        for name in files:
            try:
                total += os.lstat(os.path.join(root, name)).st_size
            except FileNotFoundError:
                continue
    if total > 384 << 20:
        raise RuntimeError('scratch limit')

def stop(*_):
    sys.exit(1)

def supervise(worker, timeout=1190):
    deadline = time.monotonic() + timeout
    try:
        while worker.poll() is None:
            if time.monotonic() > deadline:
                raise TimeoutError()
            check_limits(worker.pid)
            time.sleep(.25)
        return worker.returncode
    finally:
        try:
            os.killpg(worker.pid, signal.SIGKILL)
        except ProcessLookupError:
            pass
        worker.wait()

if __name__ == '__main__':
    signal.signal(signal.SIGTERM, stop)
    worker = subprocess.Popen(['/usr/bin/python3','-I',str(Path(__file__).with_name('isolate.py'))],
                              start_new_session=True)
    sys.exit(supervise(worker))
