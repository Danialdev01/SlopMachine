# Soundtrack for the WW1 example film: a sly pluck score that adds a layer on every "So..." and trips on every
# "But...", effects from earshot's bank plus synthesized ones (rifle cracks, the pan's clang, the saw, the cannon, the crow,
# the ricochet's whine, the flare's hiss), and beds per set (the field by day and night, the barn, the tunnel, inside the tree).
# Timing comes from the picture: run `npx tsx tools/dump_cues.ts` first (writes ../voice/cues.json).
# Run:  python tools/mix.py <app root>     Writes ../voice/stems/*.wav and public/mix.wav (48 kHz stereo).
import json, subprocess, re, sys, wave, os
import numpy as np
from earshot.forge import bank

SR = 48000
ROOT = sys.argv[1]
VOICE_DIR = os.path.normpath(ROOT + "/../voice")
CUE = json.load(open(VOICE_DIR + "/cues.json", encoding="utf-8"))
T = CUE["T"]; CUTS = CUE["cuts"]; DUR = CUE["dur"]; SAW = CUE["saw"]
N = int(DUR * SR)
os.makedirs(VOICE_DIR + "/stems", exist_ok=True)
rng = np.random.default_rng(7)

def read_wav(p, af=None, ch=1):
    cmd = ["ffmpeg", "-v", "quiet", "-i", p] + (["-af", af] if af else []) + ["-ac", str(ch), "-ar", str(SR), "-f", "f32le", "-"]
    y = np.frombuffer(subprocess.run(cmd, capture_output=True).stdout, np.float32).astype(np.float64)
    return y.reshape(-1, 2) if ch == 2 else y

def write_wav(p, y):
    y = np.asarray(y)
    if y.ndim == 1: y = np.repeat(y[:, None], 2, axis=1)
    d = (np.clip(y, -1, 1) * 32767).astype(np.int16)
    with wave.open(p, "wb") as f:
        f.setnchannels(2); f.setsampwidth(2); f.setframerate(SR); f.writeframes(d.tobytes())

def lufs(y):
    tmp = VOICE_DIR + "/_m.wav"; write_wav(tmp, y)
    out = subprocess.run(["ffmpeg", "-nostats", "-i", tmp, "-af", "ebur128=peak=true", "-f", "null", "-"], capture_output=True, text=True).stderr
    I = float(re.findall(r"I:\s+(-?[\d.]+) LUFS", out)[-1]); LRA = float(re.findall(r"LRA:\s+([\d.]+) LU", out)[-1])
    tp = re.findall(r"Peak:\s+(-?[\d.inf]+) dBFS", out)
    return I, LRA, float(tp[-1]) if tp else None

cache = {}
def snd(sid, pitch=None, dur=None, seed=None):
    k = (sid, pitch, dur, seed)
    if k not in cache:
        y, meta = bank.render(sid, seed=seed, dur=dur, pitch=pitch, peak_db=-1.0, checks=False)
        y = np.asarray(y, np.float64)
        if y.ndim == 2: y = y.mean(axis=1)
        cache[k] = y
    return cache[k]

def place(buf, y, t, gain_db=0.0, align="onset", pan=0.0):
    y = y * 10 ** (gain_db / 20)
    if align == "peak": t -= np.argmax(np.abs(y)) / SR
    if align == "end": t -= len(y) / SR
    i = int(round(t * SR))
    if i < 0: y = y[-i:]; i = 0
    j = min(N, i + len(y))
    if j <= i: return
    a = (pan + 1) * np.pi / 4
    buf[i:j, 0] += y[: j - i] * np.cos(a) * np.sqrt(2)
    buf[i:j, 1] += y[: j - i] * np.sin(a) * np.sqrt(2)

C = lambda n: CUTS[n - 1]                              # start of shot n
CE = lambda n: CUTS[n] if n < len(CUTS) else DUR       # end of shot n
tt = np.arange(N) / SR

# ---------------- music ----------------
music = np.zeros((N, 2))
sub = np.zeros(N)
PAN = {"mallet/glock": -0.5, "mallet/celesta": 0.5, "mallet/marimba": 0.2, "pluck/kalimba_soft": -0.1, "pluck/kalimba": 0.15, "mallet/pluck": 0.35}
NOTE_I = {"C": 0, "C#": 1, "D": 2, "Eb": 3, "E": 4, "F": 5, "F#": 6, "G": 7, "Ab": 8, "A": 9, "Bb": 10, "B": 11}
def freq(p): return 440.0 * 2 ** ((NOTE_I[p[:-1]] + 12 * (int(p[-1]) + 1) - 69) / 12)
SUB_T = np.arange(int(2.2 * SR)) / SR
def note(t, p, inst="mallet/glock", g=0.0):
    if inst == "pluck/kalimba_soft" and freq(p) < freq("C3"): p = p[:-1] + "3"
    place(music, snd(inst, pitch=p), t, g, pan=PAN.get(inst, 0.0))
    if inst == "pluck/kalimba_soft" and int(p[-1]) <= 3:
        f = freq(p) / 2
        y = (np.sin(2 * np.pi * f * SUB_T) + 0.25 * np.sin(4 * np.pi * f * SUB_T)) * (1 - np.exp(-SUB_T / 0.02)) * np.exp(-SUB_T / 0.5)
        y *= 10 ** (g / 20)
        i = int(round(t * SR)); j = min(N, i + len(y))
        if j > i: sub[i:j] += y[: j - i]
CH = {"Dm": ["D5", "F5", "A5", "F5"], "Bb": ["D5", "F5", "Bb5", "F5"], "Gm": ["D5", "G5", "Bb5", "G5"], "A7": ["C#5", "E5", "G5", "E5"],
      "F": ["C5", "F5", "A5", "F5"], "C": ["C5", "E5", "G5", "E5"], "Am": ["C5", "E5", "A5", "E5"], "Eb": ["Eb5", "G5", "Bb5", "G5"]}
BASS = {"Dm": "D3", "Bb": "Bb3", "Gm": "G3", "A7": "A3", "F": "F3", "C": "C3", "Am": "A3", "Eb": "Eb3"}
def arp(t0, t1, prog_, step, inst, g, skip=(), bass=True, bass_g=-6.0, up8=False):
    t, k = t0, 0
    while t < t1 - 0.02:
        ch = prog_[(k // 4) % len(prog_)]
        if k % 4 == 0 and bass: note(t, BASS[ch], "pluck/kalimba_soft", bass_g)
        if (k % 8) not in skip:
            p = CH[ch][k % 4]
            note(t, p[:-1] + str(int(p[-1]) + 1) if up8 else p, inst, g)
        t += step; k += 1
def run(t0, notes, step, inst, g):
    for k, p in enumerate(notes): note(t0 + k * step, p, inst, g)
def stab(t, g=-9):          # the "But...": a sour little cluster and a low thud
    for p in ["E4", "Bb4", "C#5"]: note(t, p, "mallet/marimba", g)
    note(t, "D3", "pluck/kalimba_soft", g + 2)
def chord(t, ps, inst="mallet/celesta", g=-12):
    for p in ps: note(t, p, inst, g)

MAIN = ["Dm", "Bb", "Gm", "A7"]
SLY = ["Dm", "A7", "Dm", "Gm"]
# 1-2: the hook - a dry, tiptoeing pluck (he peeks); "job": a smug glock note
arp(0.05, C(3) - 0.05, MAIN, 0.3, "mallet/pluck", -12, skip=(3, 7), bass_g=-10)
note(T["job"] + 0.05, "A6", "mallet/glock", -15)
# 3 (so1): the decoys - the marimba joins; each decoy goes up on a hopeful little run and the music ducks on the shot
arp(C(3), C(4) - 0.05, MAIN, 0.22, "mallet/marimba", -12, skip=(3, 7), bass_g=-9)
for k, a in enumerate((T["mirror"], T["glove"], T["pan"], T["your"])):
    run(a - 0.2, ["D5", "F5", "A5"], 0.06, "mallet/glock", -17)
# 4: over the bags, the one dead tree - sparse celesta, a low note on "tree"
for k, p in enumerate(["A5", "F5", "D5", "E5", "F5"]): note(C(4) + 0.3 + k * 0.55, p, "mallet/celesta", -15)
note(T["tree1"], "D3", "pluck/kalimba_soft", -8)
# 5 (but1): the stumble, then a slow dawn pulse under the scope
stab(C(5) + 0.03)
t0 = C(5) + 0.5
while t0 < CE(5) - 0.2: note(t0, "A2", "pluck/kalimba_soft", -11); t0 += 0.62
# 6 (so2): the sly idea - pluck and marimba; a glock run up on "twin"
arp(C(6), C(7) - 0.05, SLY, 0.24, "mallet/marimba", -12, skip=(3, 7), bass_g=-9)
arp(C(6), C(7) - 0.05, SLY, 0.48, "mallet/pluck", -15, skip=(1, 3, 5, 7), bass=False, up8=True)
run(T["twin"] + 0.02, ["D6", "F6", "A6", "D7"], 0.07, "mallet/glock", -14)
# 7: night under the flare - hush; a celesta note on knot, crack, scorch, mark
for k, a in enumerate((T["copy"], T["knot"], T["crack"], T["scorch"], T["mark"])): note(a + 0.03, ["D5", "F5", "A5", "C6", "D6"][k], "mallet/celesta", -14)
# 8-9 (then): the barn - the build: marimba + celesta, the bass on every hammer; a glock wink on "hand"
arp(C(8), C(10) - 0.05, MAIN, 0.2, "mallet/marimba", -12, skip=(3, 7), bass_g=-8)
arp(C(8), C(10) - 0.05, MAIN, 0.4, "mallet/celesta", -16, skip=(1, 3, 5, 7), bass=False)
run(T["hand"] + 0.05, ["A6", "D7"], 0.1, "mallet/glock", -14)
# 10 (but2): the sniper - a stumble, then a cold two-note tick under him
stab(C(10) + 0.03)
t0, k = C(10) + 0.5, 0
while t0 < CE(10) - 0.1: note(t0, "D3" if k % 2 == 0 else "Eb3", "pluck/kalimba_soft", -11); t0 += 0.5; k += 1
# 11: the scope finds the branch - a high held celesta, a low note on "know"
for k in range(4): note(C(11) + 0.2 + k * 0.45, "A6", "mallet/celesta", -19)
note(T["know"] + 0.02, "D3", "pluck/kalimba_soft", -7)
# 12 (so3): the moonless night - the music thins to a low pulse in time with the saw
for a in SAW: note(a, "D3", "pluck/kalimba_soft", -9)
# 13: the raise - a rising arp while they haul; "hole": a warm relief chord
arp(C(13), T["hole"] - 0.08, ["Dm", "F", "Gm", "A7"], 0.22, "mallet/marimba", -13, skip=(3, 7), bass_g=-9)
chord(T["hole"] + 0.05, ["F4", "A4", "C5", "F5"], "mallet/celesta", -11)
# 14: sunrise, the sniper squints - a sour held pair on "stops"
for k in range(3): note(C(14) + 0.3 + k * 0.7, ["F5", "E5", "D5"][k], "mallet/celesta", -16)
chord(T["stops"] + 0.02, ["D5", "Eb5"], "mallet/celesta", -15)
# 15: the crow - a cheeky pluck figure; the scope moves on
run(T["lands"] + 0.25, ["A5", "F5", "A5", "D6"], 0.12, "mallet/pluck", -14)
# 16 (but3): the stumble; "suicide": a sliding comic fall
stab(C(16) + 0.03)
run(T["suicide"], ["A5", "G5", "F5", "E5", "D5"], 0.07, "mallet/marimba", -13)
# 17-18 (so4): the tunnel and the climb - the build again, all layers; the slot opens on a bright chord
arp(C(17), C(19) - 0.05, SLY, 0.18, "mallet/marimba", -12, skip=(3, 7), bass_g=-8)
arp(C(17), C(19) - 0.05, SLY, 0.36, "mallet/glock", -18, skip=(1, 3, 5, 7), bass=False, up8=True)
chord(T["open"] + 0.05, ["D5", "F5", "A5", "D6"], "mallet/celesta", -12)
# 19: the spyglass - a glassy run on "finally"
run(T["finally"], ["D6", "E6", "F6", "A6"], 0.08, "mallet/celesta", -14)
# 20 (but4): the stumble; silence under the glint until the shot
stab(C(20) + 0.03)
# 21: after the ricochet - a dazed descending celesta
for k, p in enumerate(["A5", "G5", "F5", "E5"]): note(T["rings"] + 0.5 + k * 0.28, p, "mallet/celesta", -15)
# 22-24 (so5): the fix - the build, triumphant; a smug two-note on "in"
arp(C(22), C(25) - 0.05, MAIN, 0.18, "mallet/marimba", -11, skip=(3, 7), bass_g=-8)
arp(C(22), C(25) - 0.05, MAIN, 0.36, "mallet/celesta", -15, skip=(1, 5), bass=False)
chord(T["seeOut"] + 0.03, ["D5", "F5", "A5", "D6"], "mallet/celesta", -12)
run(T["in"] + 0.05, ["A5", "D6"], 0.14, "mallet/glock", -13)
# 25: their guns, their soup - the arp, lighter, mocking
arp(C(25), C(26) - 0.05, ["Dm", "A7"], 0.24, "mallet/pluck", -13, skip=(3, 7), bass_g=-10)
# 26 (and2): their own dead tree - the music drains to one low pulse; "eye": a cold cluster
t0 = C(26) + 0.3
while t0 < T["eye"] - 0.1: note(t0, "D3", "pluck/kalimba_soft", -10); t0 += 0.7
chord(T["eye"] + 0.02, ["D4", "Eb4", "A4"], "mallet/celesta", -11)
# 27-28: "staring right back" - the hook's arp, slow and cold, and it stops on "yours"
arp(C(27), T["yours"] - 0.05, MAIN, 0.42, "mallet/celesta", -14, skip=(1, 5), bass_g=-10)
chord(T["yours"] + 0.05, ["D4", "A4", "D5"], "mallet/celesta", -12)
# a small room on the instruments, widened
ir_n = int(1.2 * SR); LL = 1 << int(np.ceil(np.log2(N + ir_n)))
dry = music.copy()
for c in range(2):
    ir = rng.standard_normal(ir_n) * np.exp(-np.arange(ir_n) / (0.3 * SR)); ir[0] = 6; ir /= np.abs(ir).sum() / 6
    music[:, c] = 0.76 * dry[:, c] + 0.24 * np.fft.irfft(np.fft.rfft(dry[:, c], LL) * np.fft.rfft(ir, LL), LL)[:N]
mid_, side_ = (music[:, 0] + music[:, 1]) / 2, (music[:, 0] - music[:, 1]) / 2
music = np.stack([mid_ + 2.0 * side_, mid_ - 2.0 * side_], axis=1)

# ---------------- effects ----------------
fx = np.zeros((N, 2))
def env_noise(dur, lo, hi, atk, dec, seed=0):
    n = int(dur * SR); r = np.random.default_rng(seed)
    b = np.fft.rfft(r.standard_normal(n)); f = np.fft.rfftfreq(n, 1 / SR); b *= (f > lo) * (f < hi)
    y = np.fft.irfft(b, n); y /= np.abs(y).max() + 1e-9
    x = np.arange(n) / SR
    return y * (1 - np.exp(-x / atk)) * np.exp(-x / dec)
def boom(t, g, seed=0, dur=1.6, lo=30, hi=900, dec=0.35, pan=0.0): place(fx, env_noise(dur, lo, hi, 0.004, dec, seed), t, g, pan=pan)
def crack(t, g, seed=0, far=0.0, pan=0.0):
    # a rifle shot: the supersonic snap, the thump, a rolling tail across the field; "far" dulls and softens it
    hi = 7000 - 4500 * far
    place(fx, env_noise(0.12, 700, hi, 0.0006, 0.012, seed), t, g, pan=pan)
    place(fx, env_noise(0.3, 40, 320, 0.002, 0.06, seed + 1), t + 0.01, g - 3, pan=pan)
    place(fx, env_noise(1.2, 150, 2200 - 1200 * far, 0.02, 0.4, seed + 2) * 0.35, t + 0.06 + 0.1 * far, g - 2, pan=-pan * 0.5)
def clang(t, g, f0=520, dec=0.9, pan=0.0):
    n = int(2.0 * SR); x = np.arange(n) / SR
    y = sum(a * np.sin(2 * np.pi * f0 * m * x + m) * np.exp(-x / (dec / (1 + 0.6 * k))) for k, (m, a) in enumerate([(1, 1), (2.76, 0.6), (5.4, 0.35), (8.93, 0.2), (13.3, 0.1)]))
    y = y * (1 - np.exp(-x / 0.001)); y /= np.abs(y).max()
    place(fx, y, t, g, pan=pan); place(fx, snd("impact/metal"), t, g - 4, "peak", pan=pan)
def shatter(t, g, pan=0.0):
    place(fx, env_noise(0.5, 2500, 12000, 0.001, 0.12, 300), t, g, pan=pan)
    for k in range(9): place(fx, snd("tap/glass"), t + 0.03 + k * 0.045 + 0.02 * (k % 3), g - 6 - k, pan=pan + 0.1 * (k % 3 - 1))
def splat(t, g, pan=0.0):
    place(fx, env_noise(0.4, 120, 1800, 0.003, 0.09, 310), t, g, pan=pan); place(fx, snd("drip/bloop"), t + 0.02, g - 4, pan=pan); place(fx, snd("pro_pop/bloop"), t + 0.08, g - 8, pan=pan)
def caw(t, g, pan=0.0, seed=0):
    # a crow: two harsh, nasal "kraa"s - a buzzy falling tone through a nasal formant, roughened with noise
    for k in range(2):
        d = 0.32 - 0.06 * k; n = int(d * SR); x = np.arange(n) / SR
        f0 = np.linspace(640, 520, n) * (1 + 0.04 * np.sin(2 * np.pi * 31 * x))
        ph = 2 * np.pi * np.cumsum(f0) / SR
        y = sum(np.sin(m * ph) / m ** 0.6 for m in range(1, 14))
        y *= 1 + 0.5 * np.random.default_rng(seed + k).standard_normal(n)
        b = np.fft.rfft(y); f = np.fft.rfftfreq(n, 1 / SR); b *= np.exp(-((f - 1500) / 900) ** 2) + 0.4 * np.exp(-((f - 3000) / 700) ** 2)
        y = np.fft.irfft(b, n); y /= np.abs(y).max()
        y *= np.sin(np.pi * x / d) ** 0.5
        place(fx, y, t + k * 0.42, g, pan=pan)
def wings(t, g, n=4, pan=0.0):
    for k in range(n): place(fx, snd("swipe/cloth"), t + k * 0.11, g - k, pan=pan)
def creak(t, g, d=0.6, f=320, seed=3, pan=0.0):
    n = int(d * SR); x = np.arange(n) / SR
    y = np.sin(2 * np.pi * np.cumsum(f + 80 * np.sin(2 * np.pi * 3 * x)) / SR) * (np.random.default_rng(seed).random(n) < 0.35) * np.sin(np.pi * x / x[-1])
    place(fx, y, t, g, pan=pan)
def rasp(t, d, g, seed=0, up=True):
    # one saw stroke: teeth (an 18-30 Hz chatter) on bright noise, pitch of the chatter rising through the stroke
    n = int(d * SR); x = np.arange(n) / SR
    y = env_noise(d, 1200, 7000, 0.02, 10, seed) * (0.5 + 0.5 * np.sign(np.sin(2 * np.pi * np.cumsum(np.linspace(18, 30, n) if up else np.linspace(30, 18, n)) / SR)))
    y *= np.sin(np.pi * x / d) ** 0.7
    place(fx, y, t, g)
def whine(t, g, pan=0.0):
    n = int(0.7 * SR); x = np.arange(n) / SR
    f = 3400 * np.exp(-x * 1.4) + 900
    y = np.sin(2 * np.pi * np.cumsum(f * (1 + 0.02 * np.sin(2 * np.pi * 40 * x))) / SR) * np.exp(-x / 0.3) * (1 - np.exp(-x / 0.003))
    place(fx, y, t, g, pan=pan)

# a soft swish on every hard cut
for t0 in CUTS[1:]: place(fx, snd("swish/soft"), t0 - 0.1, -24, pan=0.2)
# 1: he peeks; the helmet is shot off - crack, the ping off the steel, the helmet clatters down behind
crack(T["helmet"] - 0.02, -6, 10, far=0.3, pan=-0.3)
clang(T["helmet"], -8, 1450, 0.35, pan=0.1)
place(fx, snd("whoosh_fast/whip"), T["helmet"] + 0.03, -16, pan=0.3)
for k in range(3): place(fx, snd("knock/plastic"), T["helmet"] + 0.6 + k * 0.16, -14 - 3 * k, pan=0.4)
# 3: the decoys - a mirror, a glove, a frying pan, his lunch; each one up on the stick (a swish), each one shot
for a in (T["mirror"], T["glove"], T["pan"], T["your"]): place(fx, snd("swish/stick"), a - 0.2, -18, pan=0.2)
for k, a in enumerate((T["shot1"], T["shot2"], T["shot3"], T["lunch"])): crack(a - 0.02, -8, 20 + 3 * k, far=0.35, pan=-0.3)
shatter(T["shot1"], -9, 0.2)
place(fx, snd("pro_pop/thup"), T["shot2"], -10, pan=0.2); place(fx, snd("swipe/cloth"), T["shot2"] + 0.04, -14, pan=0.2)
clang(T["shot3"], -7, 420, 1.4, pan=0.2)
splat(T["lunch"], -8, 0.1)
# 5: dawn, the scope - the bark explodes beside him on "target"
crack(T["target"] - 0.03, -9, 40, far=0.0)
place(fx, snd("knock/wood", pitch="E4"), T["target"], -9, "peak"); place(fx, env_noise(0.5, 400, 5000, 0.002, 0.12, 41), T["target"] + 0.01, -14)
# 6: the sketch - a pencil scratch, the paper
place(fx, snd("swipe/paper"), C(6) + 0.4, -18, pan=-0.2)
for k in range(4): place(fx, env_noise(0.12, 2500, 9000, 0.01, 0.05, 60 + k), T["build"] + k * 0.18, -22, pan=-0.2)
# 7: the flare pops and hisses overhead (in the beds); the measuring pole knocks the bark; pencil on the notebook
place(fx, snd("pop/2"), C(7) + 0.05, -14, pan=-0.4)
for k, a in enumerate((T["knot"], T["crack"], T["scorch"])): place(fx, snd("knock/wood", pitch="C5"), a, -16, pan=0.2); place(fx, env_noise(0.15, 2500, 9000, 0.01, 0.06, 70 + k), a + 0.2, -22, pan=-0.2)
# 8: the barn - a hammer clang on every rivet, sparks; the ladder sliding into the tube
for k, a in enumerate((T["rivet"], T["steel"], T["tube"], T["bolt"])):
    clang(a, -8, 880 + 60 * (k % 2), 0.5, pan=-0.2); place(fx, env_noise(0.25, 3000, 10000, 0.002, 0.06, 80 + k), a + 0.01, -18, pan=-0.2)
place(fx, snd("swipe/glide"), T["ladder"], -12, pan=0.3); place(fx, snd("knock/double"), T["ladder"] + 0.5, -16, pan=0.3)
# 9: brushes on the steel
t0 = C(9) + 0.2
while t0 < CE(9) - 0.2: place(fx, snd("swish/soft"), t0, -20, pan=0.1); t0 += 0.43
# 10: the sniper - his coffee down, the shutter on "checks"
place(fx, snd("tap/table"), C(10) + 0.3, -16, pan=-0.2)
place(fx, snd("toggle/latch"), T["checks"] - 0.1, -12, pan=0.2)
# 11: the branch twitches; the scope snaps onto it on "know"
place(fx, snd("click/snap"), T["branch"], -14); place(fx, snd("toggle/micro"), T["know"] - 0.05, -14)
# 12: the saw strokes on the cannon's beat; the guns behind the lines; the blast; the tree goes over
for k, a in enumerate(SAW):
    nxt = SAW[k + 1] if k + 1 < len(SAW) else a + 0.5
    rasp(a, min(0.5, nxt - a - 0.03), -13, 90 + k, up=k % 2 == 0)
    boom(a + 0.02, -10 - (k % 2), 95 + k, 2.0, 25, 600, 0.6)
boom(T["blast"], -4, 99, 2.6, 22, 900, 0.8)
place(fx, snd("impact/blast"), T["blast"], -10, "peak"); place(fx, snd("cut_hit/sub"), T["blast"], -6)
creak(T["blast"] + 0.12, -14, 0.5, 180, 7)
place(fx, snd("whoosh_big/deep"), T["and3"] - 0.45, -14); boom(T["and3"] - 0.1, -8, 101, 1.2, 30, 400, 0.25)
# 13: the ropes creak as they haul; the twin drops into the hole on "hole"
for k in range(5): creak(C(13) + 0.2 + k * 0.55, -18, 0.45, 260 + 30 * k, 10 + k, pan=-0.3 + 0.15 * k)
for k, a in enumerate((T["stand"] + 0.3, T["twin2"] + 0.2, T["hole"] - 0.3)): boom(a, -14, 110 + k, 1.8, 25, 500, 0.5, pan=0.3)
place(fx, snd("cut_hit/kick"), T["hole"], -8); boom(T["hole"] + 0.01, -10, 115, 0.8, 30, 300, 0.15)
# 14: sunrise - the sniper's scope squeaks as he leans in
place(fx, snd("toggle/micro"), T["scope"], -16)
# 15: the crow flaps in and lands on the iron branch: a caw; it shifts its feet on the metal
wings(T["crow"] - 0.2, -14, 4, pan=0.4)
place(fx, snd("tap/knuckle"), T["lands"] + 0.02, -14, pan=0.2)
caw(T["lands"] + 0.25, -10, pan=0.25, seed=3)
# 16: up over the bags; the round kicks the dirt by his boot; he slides back in
place(fx, snd("swipe/cloth"), C(16) + 0.2, -16)
crack(T["day"] - 0.02, -7, 130, far=0.4, pan=-0.4); place(fx, snd("cut_hit/kick"), T["day"], -12); place(fx, env_noise(0.6, 200, 4000, 0.002, 0.15, 131), T["day"] + 0.01, -12)
place(fx, snd("swipe/glide"), T["suicide"], -12); place(fx, snd("knock/desk"), T["suicide"] + 0.42, -14)
# 17: the tunnel - the pick into the clay, the spoil dragged; "roots": a soft rustle
t0, k = C(17) + 0.15, 0
while t0 < T["roots"] - 0.1:
    place(fx, snd("knock/desk"), t0, -14, pan=0.3); place(fx, env_noise(0.18, 80, 1500, 0.004, 0.06, 140 + k), t0 + 0.02, -16, pan=0.3); t0 += 0.48; k += 1
place(fx, snd("swipe/velvet"), T["roots"], -14)
# 18: the climb - a creak per rung, the slot's shutter slides open
for k in range(6): place(fx, snd("tap/knuckle"), C(18) + 0.15 + k * 0.32, -15 - 0.5 * k, pan=-0.1)
place(fx, snd("swipe/glide"), T["open"], -10); place(fx, snd("toggle/latch"), T["open"] + 0.35, -13)
# 19: the spyglass draws out
place(fx, snd("pro_zip/up"), T["raise"] + 0.25, -14); place(fx, snd("click/soft"), T["spyglass"] + 0.3, -16)
# 20: the glint in the slot - a shimmer; the shot from the sniper's side, loud
place(fx, snd("shimmer/m2"), T["flashes"] - 0.05, -14)
place(fx, snd("pro_hover_tick/glass"), T["sun"], -16)
crack(T["bullet"] - 0.01, -3, 200, far=0.0)
# 21: the ricochet: a hard ring off the bark plate, the whine away, chips pattering down
clang(T["rings"], -6, 1900, 0.5); whine(T["rings"] + 0.04, -10, pan=0.4)
for k in range(10): place(fx, env_noise(0.03, 1500, 7000, 0.001, 0.012, 210 + k) * 0.5, T["rings"] + 0.15 + k * 0.07, -20, pan=-0.3 + 0.06 * k)
# 22: the mesh goes over the slot and is tacked on at the corners
place(fx, snd("swipe/paper"), T["cover"] - 0.05, -14)
for a in (T["cover"] + 0.38, T["cover"] + 0.62, T["mesh"] - 0.05, T["mesh"] + 0.2): place(fx, snd("knock/wood", pitch="G5"), a, -12, "peak")
# 23: seeing out - an airy shimmer; 24: the scope slides past
place(fx, snd("pro_shimmer/m1"), T["seeOut"], -16)
place(fx, snd("whoosh_fast/sleeve"), C(24) + 0.3, -18)
# 25: their guns (distant shots under the nets), their soup (a bubbling pot, the ladle on the rim)
for k in range(2): boom(T["guns"] + 0.2 + k * 0.7, -14, 250 + k, 2.0, 25, 500, 0.6, pan=-0.4)
for k in range(8): place(fx, snd("drip/bubble"), T["soup"] - 0.1 + k * 0.13, -18 - (k % 3), pan=0.2)
place(fx, snd("tap/glass"), T["soup"] + 0.5, -16, pan=0.2)
# 26: their own dead tree; the slot; the eye - a sub drop and a reverse swell into it
place(fx, snd("reverse_swell/dark"), T["eye"], -12, "end")
place(fx, snd("sub_drop/long"), T["eye"], -8)
# 27: he pulls back from the glass - a breath, the spyglass knocks the steel
place(fx, snd("reverse_swell/breath"), T["staring"], -16, "end"); place(fx, snd("tap/knuckle"), T["staring"] + 0.35, -16)
# 28: the two trees across the poppies; the crow, once, far off
caw(C(28) + 0.25, -20, pan=-0.5, seed=9)

# ---------------- beds ----------------
def win(a, b, ramp=0.05): return np.clip((tt - a) / ramp, 0, 1) * np.clip((b - tt) / ramp, 0, 1)
def shots(ns): return sum(win(C(n), CE(n)) for n in ns)
def colored(n, center, width):
    b = np.fft.rfft(rng.standard_normal(n)); f = np.fft.rfftfreq(n, 1 / SR)
    b *= 1 / np.sqrt(np.maximum(f, 20)) * np.exp(-((np.log(np.maximum(f, 1) / center)) ** 2) / width)
    y = np.fft.irfft(b, n); return y / np.abs(y).max()
def colored2(center, width): return np.stack([colored(N, center, width), colored(N, center, width)], axis=1)
DAY = [1, 2, 3, 4, 6, 16, 28]; SCOPE = [5, 11, 15, 20, 24, 25, 26]; NIGHT = [7, 12, 13]; MORN = [10, 14]; BARN = [8, 9]; TUN = [17]; CLIMB = [18]; TREEIN = [19, 21, 22, 23, 27]
# the field: wind over the grass, gusting; heard dull and far through the glass and through the bark
wind = colored2(650, 0.5) * (0.6 + 0.4 * np.abs(np.sin(tt * 0.6)))[:, None] * (shots(DAY + MORN + CLIMB) + 0.6 * shots(SCOPE) + 0.35 * shots(TREEIN))[:, None]
# the guns far off, always somewhere: a low rumble (more at night)
rumble = colored2(55, 0.6) * (0.5 * shots(DAY + MORN + SCOPE + TREEIN + CLIMB) + 1.0 * shots(NIGHT))[:, None]
far_guns = np.zeros((N, 2))
for k in range(26):
    a = rng.uniform(0, DUR); y = env_noise(1.6, 25, 300, 0.01, 0.45, 500 + k)
    i = int(a * SR); j = min(N, i + len(y)); aa = (rng.uniform(-0.8, 0.8) + 1) * np.pi / 4
    far_guns[i:j, 0] += y[: j - i] * np.cos(aa); far_guns[i:j, 1] += y[: j - i] * np.sin(aa)
far_guns *= (shots(DAY + MORN + SCOPE + NIGHT + CLIMB) + 0.5 * shots(TREEIN))[:, None]
# larks by day, high and twittering
larks = np.zeros((N, 2))
for k in range(60):
    t0 = rng.uniform(0, DUR); n = int(rng.uniform(0.04, 0.09) * SR); x = np.arange(n) / SR
    f0 = rng.uniform(3000, 5200); y = np.sin(2 * np.pi * np.cumsum(f0 + rng.uniform(-1200, 1200) * x / x[-1]) / SR) * np.sin(np.pi * x / x[-1]) ** 2
    for r in range(rng.integers(2, 6)):
        i = int((t0 + r * 0.09) * SR); aa = (rng.uniform(-0.7, 0.7) + 1) * np.pi / 4
        if i + n < N: larks[i:i + n, 0] += y * np.cos(aa); larks[i:i + n, 1] += y * np.sin(aa)
larks *= (shots(DAY + MORN + CLIMB) + 0.4 * shots(SCOPE))[:, None]
# night: crickets (a pulsing 4.5 kHz chirp) and the flare's hiss in 7
crick = np.zeros(N)
for c0 in (4300, 4700):
    crick += np.sin(2 * np.pi * c0 * tt) * (np.sin(2 * np.pi * 28 * tt) > 0.3) * (np.sin(2 * np.pi * (0.9 + c0 / 9000) * tt) > 0)
crickets = np.stack([crick, np.roll(crick, 900)], axis=1) * shots(NIGHT)[:, None]
hiss = colored2(5500, 0.4) * (0.7 + 0.3 * np.sin(2 * np.pi * 7 * tt))[:, None] * win(C(7) + 0.1, CE(7))[:, None]
# the barn: room tone, the forge's roar and crackle
room = colored2(140, 0.4) * (shots(BARN) + 0.7 * shots(TUN))[:, None]
forge = colored2(300, 0.6) * (0.8 + 0.2 * np.sin(2 * np.pi * 0.7 * tt))[:, None] * shots(BARN)[:, None]
crackle = np.zeros((N, 2))
for k in range(90):
    a = rng.uniform(C(8), CE(9)); y = env_noise(0.02, 1500, 8000, 0.0005, 0.004, 600 + k)
    i = int(a * SR); j = min(N, i + len(y)); crackle[i:j] += y[: j - i, None] * rng.uniform(0.3, 1)
# inside the tree: a hollow, resonant steel tube
tube = (np.sin(2 * np.pi * 92 * tt) * 0.3 + colored(N, 180, 0.15))[:, None] * np.ones((1, 2)) * shots(TREEIN)[:, None]
# the tunnel: close, damp - drips
drips = np.zeros((N, 2))
for k in range(6):
    a = C(17) + 0.4 + k * 0.5; place(drips, snd("drip/tiny"), a, -6, pan=0.3)
drips *= shots(TUN)[:, None]
amb = (wind * 10 ** (-6 / 20) + rumble * 10 ** (-6 / 20) + far_guns * 10 ** (-10 / 20) + larks * 0.05 + crickets * 0.02 + hiss * 10 ** (-12 / 20)
       + room * 10 ** (-10 / 20) + forge * 10 ** (-8 / 20) + crackle * 0.25 + tube * 10 ** (-14 / 20) + drips)

# ---------------- levels ----------------
v = read_wav(ROOT + "/public/voice.wav", "highpass=f=70,acompressor=threshold=-24dB:ratio=3:attack=5:release=80:makeup=1")
voice = np.zeros((N, 2)); voice[: min(N, len(v))] = v[:N, None]
voice *= 10 ** ((-14.0 - lufs(voice)[0]) / 20)
music *= 10 ** ((-32.0 - lufs(music)[0]) / 20)
sub *= np.sqrt(np.mean(music ** 2) / max(np.mean(sub ** 2), 1e-20)) * 10 ** (3.0 / 20)
music += sub[:, None]
fx *= 10 ** ((-30.0 - lufs(fx)[0]) / 20)
amb *= 10 ** ((-38.0 - lufs(amb)[0]) / 20)
bed = music + fx + amb
bed *= 10 ** ((-14.0 - 15.0 - lufs(bed)[0]) / 20)
mix = voice + bed
mix *= np.clip((DUR - tt) / 0.4, 0, 1)[:, None]
write_wav(VOICE_DIR + "/mix_prelimit.wav", mix)
gain_db = 0.0
for _ in range(4):
    af = f"volume={gain_db}dB,aresample=192000,alimiter=limit=0.74:attack=3:release=60:level=false,aresample=48000"
    mix = read_wav(VOICE_DIR + "/mix_prelimit.wav", af, ch=2)[:N]
    I = lufs(mix)[0]
    if abs(I + 14.0) < 0.2: break
    gain_db += -14.0 - I
for name, y in [("voice", voice), ("music", music), ("fx", fx), ("amb", amb), ("bed", bed)]:
    write_wav(VOICE_DIR + f"/stems/{name}.wav", y)
write_wav(ROOT + "/public/mix.wav", mix)
Im, LRA, TP = lufs(mix)
print(json.dumps({"dur": DUR, "voice_LUFS": round(lufs(voice)[0], 2), "bed_LUFS": round(lufs(bed)[0], 2), "mix_LUFS": Im, "mix_LRA": LRA,
                  "mix_truepeak_dBFS": TP}))
