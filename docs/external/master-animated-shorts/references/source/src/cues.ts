// THE CONTRACT: timing, layout, palettes and the camera. Every other file reads its numbers from here.
// Demo short: "The Lighthouse in Pyjamas" (lighthouse daymarks). Six shots, about 14 s, Type C beats (hook, the weird part,
// the reason, the closer). The words come from src/words.json (placeholder timings from tools/make_words.mjs until a real
// voice take replaces them); cuts, faces and camera moves are tied to words, never to fixed seconds.
import words from './words.json';

export const FPS = 30;
const WD = words as { w: string; s: number; e: number }[];
const s = (i: number) => WD[i].s, e = (i: number) => WD[i].e;
export const DURATION = Math.round((e(WD.length - 1) + 0.6) * FPS) / FPS;   // the last word lands 0.6 s before the end

// word anchors (index into words.json)
export const T = {
  height: s(6), candy: s(15), noon: s(20), useless: s(24), identical: s(29), pattern: s(35), look: s(37), knows: s(41), exactly: s(42),
};
// first word of each shot
const SHOT_WORDS = [0, 8, 17, 25, 30, 36];

// ---------- maths ----------
export const clamp = (x: number, a = 0, b = 1) => Math.min(b, Math.max(a, x));
export const lerp = (a: number, b: number, u: number) => a + (b - a) * u;
export const smooth = (u: number) => { const x = clamp(u); return x * x * (3 - 2 * x); };
export const prog = (t: number, a: number, b: number) => clamp((t - a) / (b - a));
export const sprog = (t: number, a: number, b: number) => smooth(prog(t, a, b));
export type V3 = [number, number, number];
export const rnd = (i: number) => { const x = Math.sin(i * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x); };
export const cutAt = (t: number) => (Math.floor(t * FPS) + 0.5) / FPS;   // cuts land between frames

// ---------- cuts ----------
let CUTS_: number[] | null = null;
export const CUTS = () => (CUTS_ ??= SHOT_WORDS.map((i) => (i === 0 ? 0 : cutAt(s(i) - 0.08))));
export const shotNo = (t: number) => { const c = CUTS(); let n = 1; for (let i = 0; i < c.length; i++) if (t >= c[i]) n = i + 1; return n; };
export const cutOf = (n: number) => (n > CUTS().length ? DURATION : CUTS()[n - 1]);

// ---------- the place: a barrier-island cape, late morning ----------
// Sea level is y = 0. The beach rises from the waterline at z = -55 to a dune ridge at z = -68, then a flat sandy plain where
// the two towers stand (real proportions of an 1870s first-order coast tower: 50 m to the gallery, 8.6 m across at the base,
// 5.6 m at the top). Tower A is bare red brick; tower B wears the black-and-white spiral.
export const TOWER = { h: 48, r0: 4.3, r1: 2.8, base: 4.6 };
export const TOWER_A: V3 = [-15, 0, -94];
export const TOWER_B: V3 = [16, 0, -102];
export const PLAIN_Y = 2.6;   // the sandy plain round the towers
const dune = (x: number, z: number) => 1.6 * Math.exp(-(((z + 68) / 4.2) ** 2)) * (0.75 + 0.25 * Math.sin(x * 0.11 + 1.3) + 0.12 * Math.sin(x * 0.37));
export const groundY = (x: number, z: number) => {
  if (z > -46) return -1.2;                                         // seabed under the near water (never seen)
  const beach = lerp(-1.2, 1.4, sprog(z, -46, -62));                // the wet and dry beach
  const plain = lerp(beach, PLAIN_Y, sprog(z, -60, -76));
  const lump = 0.25 * Math.sin(x * 0.09 + z * 0.05) + 0.18 * Math.sin(x * 0.23 - z * 0.17);
  const back = sprog(z, -150, -190) * 7;                            // the maritime forest ridge behind
  let y = plain + dune(x, z) + (z < -76 ? lump : 0) + back;
  for (const T0 of [TOWER_A, TOWER_B]) { const d = Math.hypot(x - T0[0], z - T0[2]); y = lerp(PLAIN_Y + 0.05, y, sprog(d, 9, 16)); }   // a level pad round each tower
  return y;
};
export const at = (x: number, z: number, dy = 0): V3 => [x, groundY(x, z) + dy, z];

// ---------- the sea and the boat ----------
// a long gentle swell; the sea shader uses the same formula, so the dory rides the surface you see
export const swell = (x: number, z: number, t: number) => 0.06 * Math.sin(0.35 * x + 0.9 * t) + 0.05 * Math.sin(0.27 * z - 0.7 * t + 1) + 0.03 * Math.sin(0.5 * (x + z) + 1.3 * t);
// the dory heads for tower B, sculled slowly; its frame: yaw about y (bow = local -z), heave and a little pitch and roll
export const BOAT_YAW = Math.atan2(-(TOWER_B[0] - 4), -(TOWER_B[2] - 10));
export const boatAt = (t: number) => {
  const d = 0.5 * t;                                                    // 0.5 m/s toward the tower
  const x = 4 - Math.sin(BOAT_YAW) * d, z = 10 - Math.cos(BOAT_YAW) * d;
  const y = swell(x, z, t);
  const pitch = (swell(x - Math.sin(BOAT_YAW) * 2, z - Math.cos(BOAT_YAW) * 2, t) - swell(x + Math.sin(BOAT_YAW) * 2, z + Math.cos(BOAT_YAW) * 2, t)) / 4;
  const roll = (swell(x + Math.cos(BOAT_YAW) * 0.8, z - Math.sin(BOAT_YAW) * 0.8, t) - swell(x - Math.cos(BOAT_YAW) * 0.8, z + Math.sin(BOAT_YAW) * 0.8, t)) / 1.6;
  return { p: [x, y, z] as V3, yaw: BOAT_YAW, pitch, roll };
};
// a point in the boat's frame -> world (local z toward the stern, y up from the waterline)
export const boatPt = (t: number, l: V3): V3 => {
  const b = boatAt(t), c = Math.cos(b.yaw), sn = Math.sin(b.yaw);
  const y = b.p[1] + l[1] - b.pitch * l[2] + b.roll * l[0];
  return [b.p[0] + c * l[0] + sn * l[2], y, b.p[2] - sn * l[0] + c * l[2]];
};
export const FLOOR_Y = 0.04;   // the dory's floorboards above the waterline (the hull bottom is 0.18 m lower)
// where the sculling oar pivots: the notch cut in the top of the transom
export const NOTCH: V3 = [0.06, 0.8, 2.58];

// ---------- times of day ----------
export type Tod = 'day' | 'backlit';
export const todOf = (n: number): Tod => (n === 4 ? 'backlit' : 'day');
export type Pal = { sun: string; sunI: number; hemiTop: string; hemiBot: string; hemi: number; zen: string; hor: string; fog: string; elev: number; az: number; exp: number; fogNear: number; fogFar: number; cover: number; belly: string; cloud: string; amb: string; ambI: number; sea: string; seaFar: string };
// az: angle of the direction TO the sun about y, from +z toward +x. Late morning, the sun high on the lens side and to the right,
// so both towers are side-lit and the spiral reads (S1, S2, S3, S5, S6). S4 ("Without paint, they look identical.") is the
// counterfactual: tower B is shown unpainted, the sun behind both, two matching shapes in the sea haze.
const PALS: Record<Tod, Pal> = {
  day: { sun: '#FFF0D2', sunI: 3.1, hemiTop: '#8C9CFF', hemiBot: '#6A5A8C', hemi: 1.05, zen: '#2E62C2', hor: '#D8E6F0', fog: '#C4D4E0', elev: 0.78, az: 1.05, exp: 1.85, fogNear: 60, fogFar: 520, cover: 0.32, belly: '#C8CCDC', cloud: '#F6F4F0', amb: '#DCDCFF', ambI: 0.5, sea: '#1E6E8E', seaFar: '#6FA4BE' },
  backlit: { sun: '#FFE6B8', sunI: 3.0, hemiTop: '#6A74C8', hemiBot: '#3A3058', hemi: 0.55, zen: '#3A5AA8', hor: '#F0D8B4', fog: '#A8A0A8', elev: 0.16, az: Math.PI - 0.1, exp: 1.3, fogNear: 60, fogFar: 640, cover: 0.25, belly: '#D8C8B4', cloud: '#F8E8D0', amb: '#C4BCFF', ambI: 0.4, sea: '#2A5A78', seaFar: '#C8C4B8' },
};
export const palette = (t: number): Pal => PALS[todOf(shotNo(t))];
export const sunDir = (t: number): V3 => { const p = palette(t); return [Math.sin(p.az) * Math.cos(p.elev), Math.sin(p.elev), Math.cos(p.az) * Math.cos(p.elev)]; };

// the lantern of tower B (gallery deck height, lens centre)
export const GALLERY_Y = PLAIN_Y + TOWER.base + TOWER.h;
export const GALLERY_DECK = GALLERY_Y + 0.17;   // the top of the gallery's iron deck plate (lighthouse.tsx): where the keeper's feet go
export const LENS: V3 = [TOWER_B[0], GALLERY_Y + 1.9, TOWER_B[2]];
// the keeper on tower B's gallery in S3, polishing the lantern glass (radius on the deck, angle about the tower from +z)
export const KEEPER_ANG = 0.55, KEEPER_R = 3.15;
export const keeperPos = (): V3 => [TOWER_B[0] + Math.sin(KEEPER_ANG) * KEEPER_R, GALLERY_DECK, TOWER_B[2] + Math.cos(KEEPER_ANG) * KEEPER_R];

// ---------- camera ----------
// Keys per shot (cut: true opens a shot). Monotone Hermite through a shot's keys. f = vertical fov (deg), ap = depth-of-field
// aperture (px of blur), fd = focus distance (defaults to the look point). Positions near the boat follow it (B()).
type Key = { t: number; p: V3; l: V3; f: number; r?: number; cut?: boolean; fd?: number; ap?: number; near?: number };
const K = (): Key[] => {
  const c = (n: number) => cutOf(n), end = (n: number) => cutOf(n + 1);
  const B = (t: number, l: V3) => boatPt(t, l);
  const lensOf = (ang: number, r: number, dy: number): V3 => [LENS[0] + Math.sin(ang) * r, LENS[1] + dy, LENS[2] + Math.cos(ang) * r];
  return [
    // S1 the hook: low over the water behind the dory, both towers across the cape; the lens rises and pushes in
    { t: c(1), p: [2.2, 1.6, 26], l: [1, 17, -96], f: 52, cut: true, ap: 6, fd: 70 },
    { t: end(1), p: [3.0, 3.4, 20.5], l: [1.5, 19, -96], f: 48, ap: 6, fd: 70 },
    // S2 "So why is one painted like a candy cane?": behind the stern, the sailor big in front, tower B over his shoulder
    { t: c(2), p: B(c(2), [1.05, 1.2, 5.3]), l: B(c(2), [0.05, 1.5, -1.0]), f: 44, cut: true, ap: 12, fd: 3.9 },
    { t: T.candy, p: B(T.candy, [0.95, 1.12, 4.85]), l: B(T.candy, [-0.15, 1.6, -1.0]), f: 42, ap: 12, fd: 3.5 },
    { t: end(2), p: B(end(2), [0.85, 1.06, 4.5]), l: B(end(2), [-0.25, 1.7, -1.0]), f: 40, ap: 12, fd: 3.2 },
    // S3 "at noon, a lamp is useless": round the lantern of tower B against the bright sky; the keeper polishing the glass
    { t: c(3), p: lensOf(0.15, 9.5, 1.2), l: [LENS[0] + 1.0, LENS[1] - 0.6, LENS[2] + 1.6], f: 50, cut: true, ap: 10, fd: 8.6 },
    { t: end(3), p: lensOf(0.62, 8.2, 0.4), l: [LENS[0] + 1.4, LENS[1] - 0.7, LENS[2] + 1.4], f: 48, ap: 10, fd: 7.6 },
    // S4 "Without paint, they look identical." (tower B drawn bare): long lens from far out, the sun behind the towers: two dark shapes in the glare
    { t: c(4), p: [-2.5, 2.4, 236], l: [0.5, 25, -98], f: 17.5, cut: true, ap: 6, fd: 330 },
    { t: end(4), p: [-1.0, 2.8, 230], l: [0.5, 26, -98], f: 16, ap: 6, fd: 325 },
    // S5 "So each one wears a pattern.": a fast swoop across the plain, past tower A to tower B, front-lit, the spiral huge
    { t: c(5), p: [-26, 7, -58], l: [-15, 22, -94], f: 58, cut: true, ap: 8, fd: 38 },
    { t: c(5) + 0.55, p: [-6, 11, -66], l: [12, 30, -102], f: 58, ap: 8, fd: 38 },
    { t: end(5), p: [2, 13, -70], l: [16, 34, -102], f: 56, ap: 8, fd: 35 },
    // S6 "One look, and a sailor knows exactly where he is.": behind the stern again; he grins and sculls for the striped tower
    { t: c(6), p: B(c(6), [0.95, 1.3, 5.1]), l: B(c(6), [-0.3, 1.4, -0.5]), f: 44, cut: true, ap: 12, fd: 3.7 },
    { t: DURATION, p: B(DURATION, [0.7, 1.2, 4.45]), l: B(DURATION, [-0.35, 1.55, -0.5]), f: 40, ap: 12, fd: 3.0 },
  ];
};
let KEYS: Key[] | null = null;
const keys = () => (KEYS ??= K());
// monotone cubic Hermite through the keys of one shot (eases in and out at the shot ends)
const herm = (ks: Key[], t: number, get: (k: Key) => number) => {
  if (t <= ks[0].t) return get(ks[0]);
  if (t >= ks[ks.length - 1].t) return get(ks[ks.length - 1]);
  let i = 0; while (i < ks.length - 2 && t > ks[i + 1].t) i++;
  const k0 = ks[i], k1 = ks[i + 1], h = k1.t - k0.t, u = (t - k0.t) / h;
  const d = (j: number) => {
    if (j <= 0 || j >= ks.length - 1) return 0;
    const a = (get(ks[j]) - get(ks[j - 1])) / (ks[j].t - ks[j - 1].t), b = (get(ks[j + 1]) - get(ks[j])) / (ks[j + 1].t - ks[j].t);
    return a * b <= 0 ? 0 : (2 * a * b) / (a + b);
  };
  const m0 = d(i) * h, m1 = d(i + 1) * h, u2 = u * u, u3 = u2 * u;
  return (2 * u3 - 3 * u2 + 1) * get(k0) + (u3 - 2 * u2 + u) * m0 + (-2 * u3 + 3 * u2) * get(k1) + (u3 - u2) * m1;
};
const shotOf = (t: number) => { const ks = keys(); let a = 0; for (let i = 0; i < ks.length; i++) if (ks[i].cut && ks[i].t <= t) a = i; let b = ks.length; for (let i = a + 1; i < ks.length; i++) { if (ks[i].cut) { b = i; break; } } return ks.slice(a, b); };
export const shotStart = (t: number) => shotOf(t)[0].t;
export const camAt = (t: number) => {
  const ks = shotOf(t);
  const gg = (f: (k: Key) => number) => herm(ks, t, f);
  const p: V3 = [gg((k) => k.p[0]), gg((k) => k.p[1]), gg((k) => k.p[2])];
  const l: V3 = [gg((k) => k.l[0]), gg((k) => k.l[1]), gg((k) => k.l[2])];
  // the boat shots ride the swell with the boat (keys are sampled at their own times; this adds the in-between heave)
  const n = shotNo(t);
  if (n === 2 || n === 6) { const dy = boatAt(t).p[1] - herm(ks, t, (k) => boatAt(k.t).p[1]); p[1] += dy * 0.85; l[1] += dy; }
  const dist = Math.hypot(l[0] - p[0], l[1] - p[1], l[2] - p[2]);
  return { p, l, f: gg((k) => k.f), r: gg((k) => k.r ?? 0), ap: gg((k) => k.ap ?? 10), fd: gg((k) => k.fd ?? dist), near: ks[0].near ?? 0.05 };
};
