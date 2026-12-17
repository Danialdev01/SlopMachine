// "Locked look" motion layer (from the 30 fps study). Stateless, so every frame can render on its own:
// the cast is sampled over the last ~1 s and filtered per frame.
//  - pose params (arms, look, roll): 2nd-order step response, damping 0.65 -> rise 2-3 f, peak ~5 f, ~7% overshoot,
//    settled by ~10 f (reference: gestures 3-12 f, settle x0.84/f, overshoot 8-12% on settles only)
//  - shock (eyes swap to 'ring'): whole sprite pops 1.0 -> 1.12 with an exponential ease-out over ~17 f, then holds
//  - blinks: every 2.3-5 s per character, [half, shut, shut, half], occasional double blink 15 f later, never near a swap
//  - walk: body bob of ~0.1 head height, lowest at full stride; crowd members bob ~5% head height on a 14 f cycle
// Expressions still swap on a single frame: the face enums are never filtered.
import { castAt, Actor } from './cast';
import { FPS, V3 } from './cues';

const ZETA = 0.65, WN = 0.75, N = 26;
const step = (k: number) => {
  const wd = WN * Math.sqrt(1 - ZETA * ZETA);
  return 1 - Math.exp(-ZETA * WN * k) * (Math.cos(wd * k) + (ZETA / Math.sqrt(1 - ZETA * ZETA)) * Math.sin(wd * k));
};
const KER = (() => { const h = Array.from({ length: N }, (_, k) => step(k + 1) - step(k)); const s = h.reduce((a, b) => a + b, 0); return h.map((x) => x / s); })();
const POPN = 32;
const POPK = (() => { const h = Array.from({ length: POPN }, (_, k) => 0.16 * 0.84 ** k); const s = h.reduce((a, b) => a + b, 0); return h.map((x) => x / s); })();

const hash = (s: string) => { let h = 2166136261; for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619); return (h >>> 0) / 4294967296; };
const rr = (a: number, b: number) => { const x = Math.sin(a * 12.9898 + b * 78.233) * 43758.5453; return x - Math.floor(x); };

// blink frame offset (0..3) if a blink covers frame f for this character, else -1
const blinkAt = (id: string, f: number) => {
  const seed = hash(id) * 1000;
  let start = Math.floor(rr(seed, 0) * 90);
  for (let n = 1; start <= f; n++) {
    if (f < start + 4) return f - start;
    if (rr(seed, n + 0.5) < 0.2 && f >= start + 15 && f < start + 19) return f - start - 15; // double blink
    start += 69 + Math.floor(rr(seed, n) * 81);
  }
  return -1;
};
const BLINK = ['half', 'line', 'line', 'half'] as const;
const OPEN = new Set(['dot', 'ring', 'half']);

export function castLook(t: number, cam: V3): Actor[] {
  const f = Math.round(t * FPS);
  const hist: Map<string, Actor>[] = [];
  for (let k = 0; k < POPN; k++) hist.push(new Map(castAt(t - k / FPS, cam).map((a) => [a.id, a])));
  const ahead: Map<string, Actor>[] = [];
  for (let k = 1; k <= 4; k++) ahead.push(new Map(castAt(t + k / FPS, cam).map((a) => [a.id, a])));
  const now = [...hist[0].values()];
  return now.map((a) => {
    const at = (k: number) => hist[k].get(a.id) ?? a;
    const spec = { ...a.spec };
    // filtered limbs and look (legs keep their own walk cycle)
    for (const key of ['armL', 'armR', 'look', 'bendL', 'bendR', 'lean', 'bodyX', 'bodyY', 'sq', 'headRot', 'headDX', 'headDY', 'legL', 'legR'] as const) {
      let v = 0;
      for (let k = 0; k < N; k++) v += KER[k] * ((at(k).spec[key] as number | undefined) ?? 0);
      (spec as Record<string, unknown>)[key] = v;
    }
    let roll = 0;
    for (let k = 0; k < N; k++) roll += KER[k] * (at(k).roll ?? 0);
    // shock pop
    let ring = 0;
    for (let k = 0; k < POPN; k++) ring += POPK[k] * (at(k).spec.eyes === 'ring' ? 1 : 0);
    const s = (a.s ?? 1) * (1 + 0.22 * ring);
    // blinks: only on open eyes, and only when the eyes are not about to change or just changed
    const b = blinkAt(a.id, f);
    if (b >= 0 && OPEN.has(spec.eyes as string)) {
      let steady = true;
      for (let k = 1; k <= 6; k++) if (at(k).spec.eyes !== a.spec.eyes) steady = false;
      for (const m of ahead) if ((m.get(a.id) ?? a).spec.eyes !== a.spec.eyes) steady = false;
      if (steady) spec.eyes = BLINK[b];
    }
    // walk bob (legs moving) and crowd bob (folk waving)
    const legV = Math.abs((a.spec.legL ?? 0) - (at(1).spec.legL ?? 0));
    const armV = Math.abs((a.spec.armR ?? 0) - (at(1).spec.armR ?? 0)) + Math.abs((a.spec.armL ?? 0) - (at(1).spec.armL ?? 0));
    let dy = 0;
    if (legV > 0.004 && !a.lie) dy += 0.065 * s * (1 - Math.min(1, Math.abs(a.spec.legL ?? 0) / 0.15));
    if (a.id.startsWith('folk') && armV > 0.01) dy += 0.035 * s * Math.abs(Math.sin((Math.PI * f) / 14 + hash(a.id) * 6.28));
    const pos: V3 = [a.pos[0], a.pos[1] + dy, a.pos[2]];
    return { ...a, spec, roll, s, pos };
  });
}
