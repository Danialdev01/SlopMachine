# Shrink every real silence (measured, not aligned) to a target, cutting from its middle, then time-stretch.
# Word times from the ElevenLabs alignment are mapped through the cuts and the stretch.
# python tools/tighten3.py voice/take_v1.mp3 voice/take_v1_alignwords.json voice/voice_tight.wav TEMPO
import json, subprocess, re, wave, sys
import numpy as np
SR = 48000
src, wj, out, tempo = sys.argv[1], sys.argv[2], sys.argv[3], float(sys.argv[4])
raw = subprocess.run(["ffmpeg", "-v", "quiet", "-i", src, "-ac", "1", "-ar", str(SR), "-f", "f32le", "-"], capture_output=True).stdout
a = np.frombuffer(raw, np.float32).copy()
W = json.load(open(wj))
log = subprocess.run(["ffmpeg", "-hide_banner", "-i", src, "-af", "silencedetect=n=-36dB:d=0.06", "-f", "null", "-"], capture_output=True, text=True).stderr
st = [float(x) for x in re.findall(r"silence_start: ([\d.]+)", log)]
en = [float(x) for x in re.findall(r"silence_end: ([\d.]+)", log)]
# longer pauses (seconds, before tempo) before these word indices: the turn, the reveal, the closer
LONG = {118: 0.30, 222: 0.24, 230: 0.22, 156: 0.18, 37: 0.14, 149: 0.12, 39: 0.08, 21: 0.06, 58: 0.06, 101: 0.06, 160: 0.06, 193: 0.06}
GUARD = 0.02  # keep a little air next to speech so consonants are never clipped
cuts = []
for s0, e0 in zip(st, en):
    if s0 < W[0]['s'] - 0.05 or s0 > W[-1]['e']: continue
    nxt = next((i for i, w in enumerate(W) if w['s'] >= s0 - 0.08), len(W) - 1)
    prev = W[nxt - 1]['w'] if nxt > 0 else ''
    tg = LONG.get(nxt, 0.09 if prev and prev[-1] in '.!?:"' else 0.04)
    lo, hi = s0 + GUARD, e0 - GUARD
    if hi - lo > tg:
        m = (lo + hi) / 2; cuts.append((m - (hi - lo - tg) / 2, m + (hi - lo - tg) / 2))
head = max(0, W[0]['s'] - 0.05)
keep, cur = [], head
for c0, c1 in cuts:
    keep.append((cur, c0)); cur = c1
keep.append((cur, min(len(a) / SR, W[-1]['e'] + 0.35)))
fade = int(0.006 * SR); seg = []
for s, e in keep:
    x = a[int(s * SR):int(e * SR)].copy()
    if len(x) > 2 * fade: x[:fade] *= np.linspace(0, 1, fade); x[-fade:] *= np.linspace(1, 0, fade)
    seg.append(x)
y = np.concatenate(seg)
tmp = out.replace('.wav', '_pre.wav')
with wave.open(tmp, "wb") as f:
    f.setnchannels(1); f.setsampwidth(2); f.setframerate(SR)
    f.writeframes((np.clip(y, -1, 1) * 32767).astype(np.int16).tobytes())
subprocess.run(["ffmpeg", "-v", "error", "-y", "-i", tmp, "-af", f"atempo={tempo}", out], check=True)
print("cuts", len(cuts), "tight", round(len(y) / SR, 2), "-> stretched", round(len(y) / SR / tempo, 2))
def mapt(t):
    cut = sum(min(c1, max(t, c0)) - c0 for c0, c1 in cuts if t > c0)
    return round((t - head - cut) / tempo, 3)
json.dump([{'w': w['w'], 's': mapt(w['s']), 'e': mapt(w['e'])} for w in W], open(out.replace('.wav', '_final.json'), 'w'), indent=0)

