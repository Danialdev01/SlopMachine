# Soundtrack for the lighthouse demo: a sparse music-box score (celesta, glock, plucks) + effects from earshot's bank + synthesized beds.
# Every time comes from voice/cues.json (node tools/dump_cues.mjs) and voice/cam_moves.json (node tools/camspeed.mjs), so sound
# follows the picture. With no voice take yet (voice/voice_tight.wav missing) it builds music, effects and beds only.
# Run with earshot's venv python:  <venv>/python tools/mix.py <project root>
# Writes voice/stems/*.wav and public/mix.wav (48 kHz stereo: voice centre, instruments and whooshes panned, beds decorrelated).
import json, subprocess, re, sys, wave, os
import numpy as np
from earshot.forge import bank

SR = 48000
ROOT = sys.argv[1]
CUE = json.load(open(ROOT + "/voice/cues.json"))
DUR = CUE["duration"]
N = int(DUR * SR)
os.makedirs(ROOT + "/voice/stems", exist_ok=True)
rng = np.random.default_rng(11)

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
    tmp = ROOT + "/voice/_m.wav"; write_wav(tmp, y)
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


T, C = CUE["anchors"], CUE["cuts"] + [DUR]
MOVES = json.load(open(ROOT + "/voice/cam_moves.json"))
tt = np.arange(N) / SR
music, fx = np.zeros((N, 2)), np.zeros((N, 2))
PAN = {"mallet/glock": -0.5, "mallet/celesta": 0.5, "pluck/kalimba_soft": -0.1, "mallet/pluck": 0.35}
def note(t, p, inst="mallet/glock", g=0.0): place(music, snd(inst, pitch=p), t, g, pan=PAN.get(inst, 0.0))
CH = {"G": ["D5", "G5", "B5", "G5"], "C": ["C5", "E5", "G5", "E5"], "D": ["D5", "F#5", "A5", "F#5"], "Em": ["E5", "G5", "B5", "G5"], "Am": ["C5", "E5", "A5", "E5"]}
BASS = {"G": "G3", "C": "C3", "D": "D3", "Em": "E3", "Am": "A3"}
def arp(t0, t1, prog, step, inst, g, skip=(), bass_g=-10):
    t, k = t0, 0
    while t < t1 - 0.02:
        ch = prog[(k // 4) % len(prog)]
        if k % 4 == 0: note(t, BASS[ch], "pluck/kalimba_soft", bass_g)
        if (k % 8) not in skip: note(t, CH[ch][k % 4], inst, g)
        t += step; k += 1

# score: a light lilt under the hook, a question on "candy", thinned out for the "what if" (S4), back on the answer
arp(0.0, C[2] - 0.05, ["G", "C", "G", "D"], 0.22, "mallet/celesta", -13, skip=(1, 5))
for k, p in enumerate(["G5", "B5", "D6", "C#6"]): note(T["candy"] + k * 0.09, p, "mallet/glock", -13)
arp(C[2], C[3] - 0.05, ["Em", "C", "Am", "D"], 0.3, "mallet/pluck", -14, skip=(1, 3, 5, 7))
note(T["identical"], "E5", "mallet/celesta", -14); note(T["identical"] + 0.35, "E5", "mallet/celesta", -16)
arp(C[4], DUR - 0.5, ["G", "D", "Em", "C"], 0.22, "mallet/celesta", -13, skip=(1, 5))
for k, p in enumerate(["D6", "G6"]): note(T["knows"] + k * 0.12, p, "mallet/glock", -12)
note(T["exactly"] + 0.2, "G3", "pluck/kalimba_soft", -6)

# effects: a whoosh on each fast camera move, the oar knocking in its notch on "exactly", a swish on the cut out to sea
for m in MOVES: place(fx, snd("whoosh_fast/tight" if m["s"] < 0.6 else "whoosh_big/deep"), m["t"], -18 + 6 * m["s"], "peak")
place(fx, snd("knock/wood", pitch="D4"), T["exactly"] + 0.18, -16, "peak")
note(T["useless"], "A4", "mallet/celesta", -12)                     # the dead lamp: one muted note, no ding (a ding read as a snare hit)
place(fx, snd("swish/flick"), C[3], -16, "peak")                       # the cut out to sea

# beds, one per place: lapping water and gulls on the boat (S1, S2, S6), wind at the lantern (S3), a far surf hush (S4, S5)
def win(a, b, ramp=0.08): return np.clip((tt - a) / ramp, 0, 1) * np.clip((b - tt) / ramp, 0, 1)
def colored(n, center, width):
    b = np.fft.rfft(rng.standard_normal(n)); f = np.fft.rfftfreq(n, 1 / SR)
    b *= 1 / np.sqrt(np.maximum(f, 20)) * np.exp(-((np.log(np.maximum(f, 1) / center)) ** 2) / width)
    y = np.fft.irfft(b, n); return y / np.abs(y).max()
def colored2(center, width): return np.stack([colored(N, center, width), colored(N, center, width)], axis=1)
boat = win(-1, C[2]) + win(C[5], DUR + 1)
lap = colored2(500, 0.6) * (0.5 + 0.5 * np.sin(2 * np.pi * tt / 2.3) ** 4)[:, None] * boat[:, None]
wind = colored2(800, 0.5) * (0.6 + 0.4 * np.abs(np.sin(tt * 0.9)))[:, None] * win(C[2], C[3])[:, None]
surf = colored2(300, 0.8) * (0.6 + 0.4 * np.sin(2 * np.pi * tt / 4.0) ** 2)[:, None] * win(C[3], C[5])[:, None]
gulls = np.zeros((N, 2))
for (a, b) in ((0.3, C[1]), (C[5], DUR - 0.5)):
    for k in range(3):
        t0 = rng.uniform(a, b); n = int(0.22 * SR); x = np.arange(n) / SR
        f0 = rng.uniform(1300, 1700); y = np.sin(2 * np.pi * np.cumsum(f0 - 500 * x / x[-1]) / SR) * np.sin(np.pi * x / x[-1]) ** 1.5
        i = int(t0 * SR); aa = (rng.uniform(-0.6, 0.6) + 1) * np.pi / 4
        if i + n < N: gulls[i:i + n, 0] += y * np.cos(aa); gulls[i:i + n, 1] += y * np.sin(aa)
amb = lap + wind * 10 ** (-5 / 20) + surf * 10 ** (-4 / 20) + gulls * 0.04

vpath = ROOT + "/voice/voice_tight.wav"
voice = np.zeros((N, 2))
if os.path.exists(vpath):
    v = read_wav(vpath, "highpass=f=70,acompressor=threshold=-24dB:ratio=3:attack=5:release=80:makeup=1")
    voice[: min(N, len(v))] = v[:N, None]; voice *= 10 ** ((-14.0 - lufs(voice)[0]) / 20)
music *= 10 ** ((-32.0 - lufs(music)[0]) / 20)
fx *= 10 ** ((-32.0 - lufs(fx)[0]) / 20)
amb *= 10 ** ((-40.0 - lufs(amb)[0]) / 20)
bed = music + fx + amb
bed *= 10 ** ((-14.0 - 16.5 - lufs(bed)[0]) / 20)          # 16.5 LU under the voice
mix = voice + bed
mix *= np.clip((DUR - tt) / 0.4, 0, 1)[:, None]
write_wav(ROOT + "/voice/mix_prelimit.wav", mix)
gain_db = 0.0
for _ in range(4):
    af = f"volume={gain_db}dB,aresample=192000,alimiter=limit=0.74:attack=3:release=60:level=false,aresample=48000"
    mix = read_wav(ROOT + "/voice/mix_prelimit.wav", af, ch=2)[:N]
    I = lufs(mix)[0]
    if abs(I + 14.0) < 0.2: break
    gain_db += -14.0 - I
os.makedirs(ROOT + "/public", exist_ok=True)
for name, y in [("voice", voice), ("music", music), ("fx", fx), ("amb", amb), ("bed", bed)]: write_wav(ROOT + f"/voice/stems/{name}.wav", y)
write_wav(ROOT + "/public/mix.wav", mix)
Im, LRA, TP = lufs(mix)
print(json.dumps({"dur": DUR, "voice": os.path.exists(vpath), "mix_LUFS": Im, "mix_LRA": LRA, "mix_truepeak_dBFS": TP, "whooshes": len(MOVES)}))
