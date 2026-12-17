// Who stands where, with which face, at time t.
// ACTING.md: one strong face per phrase, changed on its word and held, with a head tilt.
// LOOK_MOTION.md: dead still between accents; every action is a slow wind-up, a short fast move, then a hold (act()).
// Ids carry the shot number, so the motion filter never blends poses across a cut. Nobody speaks on screen: the narrator
// carries every line, so mouths stay shut.
import { CharSpec, FEET, PX } from './draw';
import { SAILOR, KEEPER } from './chars';
import { T, V3, shotNo, clamp, lerp, boatPt, FLOOR_Y, keeperPos } from './cues';

// air: off the ground; lie: fallen flat; ground: feet on the terrain; deck: feet on the dory's floorboards (checked by
// tools/overlap_check.ts)
export type Actor = { id: string; spec: CharSpec; pos: V3; facing: 1 | -1; roll?: number; s?: number; noShadow?: boolean; lie?: boolean; air?: boolean; ground?: boolean; pivot?: number; deck?: 'boat' | 'gallery' };

type F = Partial<CharSpec>;
const MOOD: Record<string, F> = {
  deadpan: { eyes: 'half', mouth: 'line', brow: 0.05, headRot: 0.12, headDY: 2, look: 0 },
  intent: { eyes: 'half', mouth: 'line', brow: 0.5, headRot: 0.05, headDY: 3, look: 0.6 },
  puzzled: { eyes: 'dot', mouth: 'squiggle', brow: -0.45, headRot: 0.2, headDY: 4, look: 0 },
  grin: { eyes: 'arc', mouth: 'grin', brow: -0.3, headRot: -0.14, headDY: -3, look: 0 },
  smug: { eyes: 'half', mouth: 'smirk', brow: 0.25, headRot: -0.16, headDY: -2, look: 0.45 },
  bored: { eyes: 'line', mouth: 'line', brow: -0.1, headRot: 0.16, headDY: 3, look: 0 },
};
const face = (m: string, extra: F = {}): F => ({ ...MOOD[m], ...extra });
// breathing only: a 1 px rise every ~3 s, nothing else (LOOK_MOTION rule 1)
const life = (t: number, ph: number, k = 1): F => ({ __life: true, headDY: k * 1.0 * Math.sin(t * 2.1 + ph) } as F);
const mix = (base: CharSpec, ...fs: F[]): CharSpec => {
  const out = { ...base } as Record<string, unknown>;
  const adds: F[] = [];
  for (const f of fs) { if ((f as Record<string, unknown>).__life) { adds.push(f); continue; } for (const [k, v] of Object.entries(f)) out[k] = v; }
  for (const f of adds) for (const [k, v] of Object.entries(f)) if (k !== '__life') out[k] = ((out[k] as number | undefined) ?? 0) + (v as number);
  return out as CharSpec;
};
// the face that is current at t: [start time, mood, extra]
const beats = (t: number, list: [number, string, F?][]): F => { let cur: F = {}; for (const [a, m, x] of list) if (t >= a) cur = face(m, x ?? {}); return cur; };
const ease = (x: number) => { const u = clamp(x); return u * u * (3 - 2 * u); };
// act(t, at, wind, hit): an eased wind-up back to -0.18 over `wind` s ending at `at`, then a fast eased-out move to 1 in `hit` s
const act = (t: number, at: number, wind = 0.3, hit = 0.14) => t < at - wind ? 0 : t < at ? -0.18 * ease((t - (at - wind)) / wind) : -0.18 + 1.18 * (1 - (1 - clamp((t - at) / hit)) ** 3);

// where a card's mitten is in the world (the limb maths of draw.ts: shoulders at body x 90/166, y 220, arm 80 px; body x 128 is
// the card centre line, FEET the soles), on the card that faces the camera
export const handWorld = (a: Actor, cam: V3, side: 'L' | 'R', fwd = 0.03): V3 => {
  const sp = a.spec as unknown as { armL: number; armR: number; bodyY?: number };
  const [hx, hy] = side === 'L' ? [90 + Math.sin(-sp.armL) * 80, 220 + Math.cos(-sp.armL) * 80 + (sp.bodyY ?? 0)] : [166 + Math.sin(sp.armR) * 80, 220 + Math.cos(sp.armR) * 80 + (sp.bodyY ?? 0)];
  const yaw = Math.atan2(cam[0] - a.pos[0], cam[2] - a.pos[2]); const s = a.s ?? 1;
  const right = ((hx - 128) / PX) * s, up = ((FEET - hy) / PX) * s;
  return [a.pos[0] + Math.cos(yaw) * right + Math.sin(yaw) * fwd, a.pos[1] + up, a.pos[2] - Math.sin(yaw) * right + Math.cos(yaw) * fwd];
};

// sculling: the right hand works the oar handle across the stern, the left rests on the loom. A slow work cycle (S1), or one
// stroke on a word (S6); `u` 0..1 is where the handle is in its sweep.
const SCULL = (u: number): F => ({ armR: lerp(0.95, 1.35, u), bendR: lerp(30, 12, u), armL: lerp(0.55, 0.75, u), bendL: 30, lean: lerp(0.04, 0.1, u) });
export const scullU = (t: number) => { const c = (t % 1.7) / 1.7; return c < 0.5 ? ease(c / 0.5) : 1 - ease((c - 0.5) / 0.5); };

export function castAt(t: number, _cam: V3): Actor[] {
  const n = shotNo(t);
  const out: Actor[] = [];
  const id = (s: string) => s + n;
  const onBoat = (l: [number, number]): V3 => boatPt(t, [l[0], FLOOR_Y, l[1]]);
  switch (n) {
    case 1: { // the hook, wide: he sculls toward the striped tower, small in the frame
      out.push({ id: id('sailor'), pos: onBoat([0, 1.45]), facing: 1, deck: 'boat', spec: mix(SAILOR,
        // he glances up at the towers on "height" (the face first, a one-frame change, then held)
        beats(t, [[0, 'intent', { look: -0.3 }], [T.height, 'intent', { look: -0.55, headRot: 0.14, headDY: -3 }]]), SCULL(scullU(t)), life(t, 0.3)) });
      break;
    }
    case 2: { // "So why is one painted like a candy cane?": the oar shipped, he looks up at the tower; puzzled on "candy" (the face
      // first), then the hand goes up to scratch under the sou'wester 12 frames later
      const sc = act(t, T.candy + 0.4, 0.3, 0.16);
      out.push({ id: id('sailor'), pos: onBoat([0.15, 1.4]), facing: 1, deck: 'boat', spec: mix(SAILOR,
        beats(t, [[0, 'deadpan', { look: -0.5, brow: 0.2 }], [T.candy, 'puzzled', { look: -0.6 }]]),
        { armR: lerp(0.25, 2.75, sc), bendR: lerp(20, 95, sc), armL: 0.3 }, life(t, 0.3)) });
      break;
    }
    case 3: { // the keeper polishes the lantern glass at noon (by day the lamp is out and the curtains keep the sun off the lens)
      const w = (t * 0.9) % 1, wipe = w < 0.5 ? ease(w / 0.5) : 1 - ease((w - 0.5) / 0.5);
      out.push({ id: id('keeper'), pos: keeperPos(), facing: 1, deck: 'gallery', spec: mix(KEEPER,
        // bored at the glass, then a flat look out to sea on "noon"
        beats(t, [[0, 'bored', { look: -0.6 }], [T.noon, 'bored', { look: 0.5, headRot: -0.12 }]]),
        { propR: 'towel', armR: lerp(1.9, 2.3, wipe), bendR: 40, armL: 0.3 }, life(t, 1.1)) });
      break;
    }
    case 6: { // "One look, and a sailor knows exactly where he is.": still on "look", a grin on "knows", one stroke on "exactly"
      const st = act(t, T.exactly, 0.32, 0.18);
      out.push({ id: id('sailor'), pos: onBoat([0, 1.5]), facing: 1, deck: 'boat', spec: mix(SAILOR,
        beats(t, [[0, 'intent', { look: -0.4 }], [T.knows, 'grin', { look: -0.2 }]]), SCULL(st), life(t, 0.3)) });
      break;
    }
  }
  return out;
}
