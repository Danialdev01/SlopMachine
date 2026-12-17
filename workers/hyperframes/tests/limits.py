"""Unprivileged Linux isolation and cleanup checks, no outbound requests."""
import os
from pathlib import Path
import runpy
import subprocess
import tempfile
import unittest

root = Path(__file__).resolve().parents[1]
limits = runpy.run_path(str(root/'src/limits.py'))

class Limits(unittest.TestCase):
    def test_deadline_reaps_process(self):
        proc = subprocess.Popen(['/usr/bin/sleep','60'], start_new_session=True)
        with self.assertRaises(TimeoutError):
            limits['supervise'](proc, timeout=0)
        self.assertEqual(proc.returncode, -9)

    def test_disk_budget(self):
        with tempfile.TemporaryDirectory(dir=root) as scratch:
            previous = os.getcwd()
            try:
                os.chdir(scratch)
                # Sparse, so the probe does not consume the budget it tests.
                with open('oversize','wb') as f:
                    f.truncate((384<<20)+1)
                with self.assertRaisesRegex(RuntimeError, 'scratch limit'):
                    limits['check_limits'](-1)
            finally:
                os.chdir(previous)

    def test_real_isolation_barriers(self):
        # isolate.py tries AF_INET socket creation and /etc/hosts before exec.
        # Stop immediately before exec to avoid launching a browser here.
        with tempfile.TemporaryDirectory(dir=root) as scratch:
            probe = """import os,runpy,sys
def check(*args):
    assert 'APP_KEY' not in args[-1]
    for file in [sys.argv[1], '../escape']:
        try:
            fd=os.open(file,os.O_WRONLY|os.O_CREAT)
        except PermissionError:
            continue
        os.close(fd)
        raise AssertionError('write escaped scratch')
    print('barriers active')
os.execve=check
runpy.run_path(sys.argv[1])"""
            out = subprocess.check_output(['/usr/bin/python3','-I','-c',probe,str(root/'src/isolate.py')], cwd=scratch)
            self.assertEqual(out,b'barriers active\n')

if __name__ == '__main__':
    unittest.main()
