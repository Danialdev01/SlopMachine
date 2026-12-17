"""Fail closed Linux launcher. Run from a fresh private scratch directory."""
import ctypes as c
import os
import resource as r
import socket

assert os.getuid() != 0
root = os.path.realpath(os.path.dirname(__file__) + '/..')
scratch = os.getcwd()
assert os.listdir() == [] and (os.stat('.').st_mode & 0o077) == 0
lib = c.CDLL(None, use_errno=True)

def check(value):
    if value < 0:
        raise OSError(c.get_errno(), 'isolation failed')
    return value

check(lib.prctl(38, 1, 0, 0, 0))
# Landlock ABI 3 covers truncate as well as creation, execution and reads.
assert check(lib.syscall(444, 0, 0, 1)) >= 3
rights = c.c_uint64((1 << 15) - 1)
rules = check(lib.syscall(444, c.byref(rights), 8, 0))
for path in [root, scratch, '/usr', '/lib','/lib64','/bin','/etc/ssl/openssl.cnf','/etc/fonts','/etc/ld.so.cache','/etc/localtime','/etc/passwd','/etc/nsswitch.conf','/proc/self','/proc/cpuinfo','/proc/meminfo','/proc/stat','/sys/devices/system/cpu','/dev/null','/dev/urandom','/dev/random','/dev/zero','/var/cache/fontconfig']:
    if not os.path.exists(path):
        continue
    fd = os.open(path, os.O_PATH)
    allowed = (rights.value & ~1) if path == scratch else (13 if os.path.isdir(path) else (6 if path == '/dev/null' else 4))
    rule = (c.c_uint64 * 2)(allowed, fd)
    check(lib.syscall(445, rules, 1, c.byref(rule), 0))
    os.close(fd)
check(lib.syscall(446, rules, 0))
os.close(rules)

sec = c.CDLL('libseccomp.so.2')
sec.seccomp_init.restype = c.c_void_p
ctx = c.c_void_p(sec.seccomp_init(0x7fff0000))
# Permit only AF_UNIX for Chromium pipes.
for name in [b'socket', b'ptrace', b'io_uring_setup', b'process_vm_readv', b'process_vm_writev']:
    cmp = (c.c_uint64 * 3)(1 << 32, 1, 0) # arg 0, SCMP_CMP_NE, AF_UNIX
    check(sec.seccomp_rule_add_array(ctx, 0x50001, sec.seccomp_syscall_resolve_name(name), int(name == b'socket'), c.byref(cmp)))
check(sec.seccomp_load(ctx))
for kind, limit in [(r.RLIMIT_CPU, 1000), (r.RLIMIT_FSIZE, 128<<20), (r.RLIMIT_NOFILE, 512), (r.RLIMIT_NPROC, 4096), (r.RLIMIT_CORE, 0)]:
    r.setrlimit(kind, (limit, limit))
# Check both barriers in every job before processing input.
try:
    socket.socket(socket.AF_INET, socket.SOCK_STREAM)
except PermissionError:
    pass
else:
    raise RuntimeError('network barrier unavailable')
try:
    os.open('/etc/hosts', os.O_RDONLY)
except PermissionError:
    pass
else:
    raise RuntimeError('path barrier unavailable')
os.umask(0o077)
os.execve('/usr/local/bin/node', ['node','--max-old-space-size=384', root+'/src/render.mjs'],
          dict(PATH='/usr/local/bin:/usr/bin:/bin', HOME=scratch, TMPDIR='/proc/self/cwd', LANG='C.UTF-8', TZ='UTC', OPENBLAS_NUM_THREADS='1'))
