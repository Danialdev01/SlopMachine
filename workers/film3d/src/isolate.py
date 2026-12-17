"""Fail closed Linux launcher. Run from a fresh private folder; the only argument is the licensed kit folder."""
import ctypes as c
import os
import resource as r
import socket
import sys


def need(ok, what):
    if not ok:
        print(f'Error: isolation failed: {what}', file=sys.stderr, flush=True)
        sys.exit(1)


need(os.getuid() != 0, 'must not run as root')
root = os.path.realpath(os.path.dirname(__file__) + '/..')
audio = os.path.realpath(root + '/../hyperframes/src')
words = os.path.realpath(root + '/../../contracts/film')
kit = os.path.realpath(sys.argv[1])
scratch = os.getcwd()
need((os.stat('.').st_mode & 0o077) == 0, 'the work folder must be private')
# Laravel may place the narration there first. Nothing else, and no links.
need(all(n.startswith('line-') and n.endswith('.mp3') and os.path.isfile(n) and not os.path.islink(n) for n in os.listdir()), 'the work folder must be empty')
lib = c.CDLL(None, use_errno=True)


def check(value):
    need(value >= 0, f'system call ({c.get_errno()})')
    return value


check(lib.prctl(38, 1, 0, 0, 0))
# Landlock ABI 3 covers truncate as well as creation, execution and reads.
need(check(lib.syscall(444, 0, 0, 1)) >= 3, 'Landlock ABI 3 is required')
rights = c.c_uint64((1 << 15) - 1)
rules = check(lib.syscall(444, c.byref(rights), 8, 0))
READ = 12
for path in [root, audio, words, kit, scratch, '/usr', '/lib', '/lib64', '/bin', '/etc/ssl/openssl.cnf', '/etc/fonts', '/etc/ld.so.cache', '/etc/localtime', '/etc/passwd', '/etc/nsswitch.conf', '/proc/self', '/proc/cpuinfo', '/proc/meminfo', '/proc/stat', '/sys/devices/system/cpu', '/dev/null', '/dev/urandom', '/dev/random', '/dev/zero', '/var/cache/fontconfig']:
    if not os.path.exists(path):
        continue
    fd = os.open(path, os.O_PATH)
    allowed = (rights.value & ~1) if path == scratch else (READ if path in (kit, audio, words) else 13 if os.path.isdir(path) else (6 if path == '/dev/null' else 4))
    rule = (c.c_uint64 * 2)(allowed, fd)
    check(lib.syscall(445, rules, 1, c.byref(rule), 0))
    os.close(fd)
check(lib.syscall(446, rules, 0))
os.close(rules)

sec = c.CDLL('libseccomp.so.2')
sec.seccomp_init.restype = c.c_void_p
ctx = c.c_void_p(sec.seccomp_init(0x7fff0000))
# Permit only AF_UNIX, for Chromium's pipes.
for name in [b'socket', b'ptrace', b'io_uring_setup', b'process_vm_readv', b'process_vm_writev']:
    cmp = (c.c_uint64 * 3)(1 << 32, 1, 0)  # argument 0, SCMP_CMP_NE, AF_UNIX
    check(sec.seccomp_rule_add_array(ctx, 0x50001, sec.seccomp_syscall_resolve_name(name), int(name == b'socket'), c.byref(cmp)))
check(sec.seccomp_load(ctx))
# CPU seconds are counted per process, across all its threads: six cores for the three hours a video may take.
for kind, limit in [(r.RLIMIT_CPU, 64800), (r.RLIMIT_FSIZE, 1 << 30), (r.RLIMIT_NOFILE, 2048), (r.RLIMIT_NPROC, 4096), (r.RLIMIT_CORE, 0)]:
    hard = r.getrlimit(kind)[1]
    limit = limit if hard == r.RLIM_INFINITY else min(limit, hard)
    r.setrlimit(kind, (limit, limit))
# Check both barriers in every job before processing input.
try:
    socket.socket(socket.AF_INET, socket.SOCK_STREAM)
except PermissionError:
    pass
else:
    need(False, 'network barrier unavailable')
try:
    os.open('/etc/hosts', os.O_RDONLY)
except PermissionError:
    pass
else:
    need(False, 'path barrier unavailable')
os.umask(0o077)
os.execve('/usr/local/bin/node', ['node', '--max-old-space-size=768', root + '/src/render.mjs'],
          dict(PATH='/usr/local/bin:/usr/bin:/bin', HOME=scratch, TMPDIR='/proc/self/cwd', LANG='C.UTF-8', TZ='UTC', OPENBLAS_NUM_THREADS='1'))
