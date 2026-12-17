// "The Tree That Watched Back": word-anchored timing, the sets' coordinates, the palettes, the camera path and its focus.
// Times are seconds of public/voice.wav (ElevenLabs alignment mapped through the pause trims and the 1.14x stretch).
import words from './words.json';
export const FPS = 30;

const W = words as { w: string; s: number; e: number }[];
const s = (i: number) => W[i].s;
const e = (i: number) => W[i].e;
export const DURATION = Math.round((e(245) + 0.55) * 30) / 30;
export const T = {
  peek: s(7), sandbags: s(10), helmet: s(14), and1: s(15), job: s(18), peeking: s(20),
  so1: s(21), mirror: s(25), shot1: s(29), glove: s(31), shot2: s(32), pan: s(34), shot3: s(36), your: s(37), lunch: s(38),
  out: s(39), high: s(43), one: s(46), dead: s(47), tree1: s(48),
  but1: s(49), climb1: s(50), dawn: s(53), target: s(56), practice: s(57),
  so2: s(58), leave: s(60), alone: s(63), build: s(65), twin: s(67),
  night: s(68), crawl: s(72), copy: s(75), knot: s(77), crack: s(78), scorch: s(80), mark: s(81),
  then: s(82), rivet: s(84), steel: s(86), tube: s(87), bolt: s(88), ladder: s(90), wrap: s(93), iron: s(96), bark: s(97), painted: s(98), hand: s(100),
  but2: s(101), sniper: s(103), checks: s(106), every: s(109), single: s(110), morning: s(111), move: s(112), branch: s(114), know: s(117),
  so3: s(118), moonless: s(121), saw: s(124), down: s(128), stroke: s(130), cannon: s(132), blast: s(133), and3: s(134), stand: s(135), twin2: s(137), hole: s(141),
  at: s(142), sunrise: s(143), scope: s(145), stops: s(146), crow: s(149), lands: s(151), ironB: s(154), branchB: s(155),
  scope2: s(156), moves: s(158), but3: s(160), walking: s(161), day: s(165), suicide: s(167),
  so4: s(168), tunnel: s(170), poppies: s(173), straight: s(174), roots: s(177),
  climb: s(178), ladder2: s(181), open: s(182), slot: s(185), raise: s(186), spyglass: s(188), finally: s(190), look: s(192),
  but4: s(193), lens: s(195), flashes: s(196), sun: s(199), bullet: s(202), rings: s(203), barkB: s(206),
  so5: s(207), cover: s(209), mesh: s(215), seeOut: s(216), out2: s(218), nobody: s(219), in: s(221),
  now: s(222), everything: s(225), guns: s(227), soup: s(229),
  and2: s(230), own: s(232), deadT: s(233), with: s(235), slot2: s(237), eye: s(240), staring: s(241), yours: s(245), end: e(245),
};

export const clamp = (x: number, a = 0, b = 1) => Math.min(b, Math.max(a, x));
export const lerp = (a: number, b: number, u: number) => a + (b - a) * u;
export const smooth = (u: number) => { const x = clamp(u); return x * x * (3 - 2 * x); };
export const prog = (t: number, a: number, b: number) => clamp((t - a) / (b - a));
export const sprog = (t: number, a: number, b: number) => smooth(prog(t, a, b));
export const tri = (t: number, a: number, m: number, b: number) => t < a || t > b ? 0 : t < m ? (t - a) / (m - a) : (b - t) / (b - m);
export type V3 = [number, number, number];
export const lerp3 = (a: V3, b: V3, u: number): V3 => [lerp(a[0], b[0], u), lerp(a[1], b[1], u), lerp(a[2], b[2], u)];
export const rnd = (i: number) => { const x = Math.sin(i * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x); };
// hard cuts land between two frames, never on one
export const cutAt = (t: number) => (Math.floor(t * FPS) + 0.5) / FPS;
export const S_H = 0.92, S_M = 0.95, S_S = 0.94;

// ---------- the sets (metres) ----------
// FRONT (x -300..300): the French line runs along x at z 0 (floor y -1.8, fire step y -0.72 on the enemy side, parapet top +0.55).
// East is -z: no-man's-land, the dead tree, the German wire and line at z -56, their guns and kitchen behind, a ruined village.
export const TR = { floor: -1.8, z0: -0.66, z1: 0.66, step: -0.72, stepZ0: -0.66, stepZ1: -0.26, par: 0.55, parZ: -1.75, x0: -16, x1: 16 };
export const TREE: V3 = [3.0, 0, -26];
export const TREE_H = 6.6;
export const SLOT_Y = 4.62;           // the observation slot, facing east (-z)
export const SLOT: V3 = [TREE[0], SLOT_Y, TREE[2] - 0.43];
export const THEIRS: V3 = [-15.5, 0, -45];   // their dead tree (it has a slot too)
// their tree is turned so its slot (local +z) stares straight at ours
export const THEIR_RY = Math.atan2(TREE[0] - THEIRS[0], TREE[2] - THEIRS[2]);
export const THEIR_SLOT: V3 = [THEIRS[0] + 0.44 * Math.sin(THEIR_RY), 4.3, THEIRS[2] + 0.44 * Math.cos(THEIR_RY)];
export const GER = { z: -56, parZ: -54.3 };
export const SN: V3 = [-7, -0.72, -55.7];      // the sniper on their fire step
export const LOOP: V3 = [-7, 0.6, -54.75];     // his loophole in the steel plate
export const GUNS: V3[] = [[-30, 0, -96], [-17, 0, -101]];
export const KITCHEN: V3 = [-4, 0, -80];
// WORKSHOP (x 200): a tall barn behind the lines at night
export const WS = { x0: 194, x1: 207, z0: -8, z1: 2, h: 8.5 };
export const TUBE_LYING = { x0: 197.2, x1: 202.8, y: 0.95, z: -1.6, r: 0.4 };
export const TWIN_STAND: V3 = [203.6, 0, -5.2];
// CUTAWAY (x 300): the section through the ground under the poppies; cut face at z 0, the tree halved on the cut
export const CW_ = { x0: 278, x1: 322, y0: -7, z0: -14, tunY0: -3.25, tunY1: -1.95, tunX0: 282, tree: 300 };

// ---------- story state ----------
// the swap: the real tree saws through and falls (shot 11); the twin is hauled upright (shot 12). Before so3 the real tree stands.
export const realFall = (t: number) => sprog(t, T.blast + 0.12, T.and3 - 0.02);
export const twinUp = (t: number) => sprog(t, T.stand - 0.1, T.hole - 0.05);
export const isTwin = (t: number) => t >= T.and3 - 0.06; // from the raise on, the tree at TREE is the iron twin
export const sawStrokes = () => [T.saw + 0.02, T.down - 0.06, T.stroke + 0.02, T.cannon + 0.02, T.blast + 0.02];
export const meshOn = (t: number) => t >= T.cover + 0.25;
export const slotOpen = (t: number) => sprog(t, T.open, T.slot + 0.1);
// the cutaway tunnel's head: digging from the trench end toward the tree
export const tunHead = (t: number) => lerp(288.5, 299.6, sprog(t, T.so4 - 0.2, T.roots + 0.1));
export const decoy = (t: number) => {
  // which object is on the stick and how high (0 down .. 1 over the parapet), plus whether it was just shot
  const segs: [string, number, number][] = [['mirror', T.mirror - 0.25, T.shot1], ['glove', T.glove - 0.25, T.shot2], ['pan', T.pan - 0.25, T.shot3], ['tin', T.your - 0.55, T.lunch + 0.06]];
  for (const [k, a, hit] of segs) if (t >= a - 0.05 && t < hit + 0.55) return { k, up: sprog(t, a, a + 0.28), hit: t >= hit, dt: t - hit };
  return null;
};

// ---------- palette ----------
export type Pal = { sun: string; sunI: number; hemiTop: string; hemiBot: string; hemi: number; zen: string; hor: string; fog: string; elev: number; az: number; exp: number; stars: number; cover: number; belly: string; fogNear: number; fogFar: number };
const morning: Pal = { sun: '#FFEFD6', sunI: 3.0, hemiTop: '#B9CDF0', hemiBot: '#5A5030', hemi: 1.05, zen: '#3F7CC8', hor: '#D8DEE2', fog: '#D8DEE2', elev: 0.5, az: 2.3, exp: 1.0, stars: 0, cover: 0.42, belly: '#B0B8C6', fogNear: 30, fogFar: 420 };
const dawn: Pal = { sun: '#FFB27A', sunI: 2.4, hemiTop: '#8C94C0', hemiBot: '#4A3A30', hemi: 0.9, zen: '#4A5C92', hor: '#F2B88E', fog: '#E8B494', elev: 0.07, az: 2.75, exp: 1.05, stars: 0, cover: 0.35, belly: '#A88CA0', fogNear: 20, fogFar: 320 };
const golden: Pal = { sun: '#FFB868', sunI: 2.6, hemiTop: '#8EA4D0', hemiBot: '#5A4428', hemi: 0.95, zen: '#4A6AA8', hor: '#F2C994', fog: '#EEC89A', elev: 0.13, az: 0.35, exp: 1.02, stars: 0, cover: 0.38, belly: '#B49AA0', fogNear: 30, fogFar: 380 };
const flareNight: Pal = { sun: '#8FA6E0', sunI: 0.35, hemiTop: '#2C3C70', hemiBot: '#1A1418', hemi: 0.55, zen: '#070B1C', hor: '#1C2846', fog: '#141C32', elev: 0.7, az: 1.0, exp: 1.15, stars: 1, cover: 0.25, belly: '#202838', fogNear: 15, fogFar: 160 };
const shop: Pal = { sun: '#FFD8A0', sunI: 0.15, hemiTop: '#5A6480', hemiBot: '#2A1E16', hemi: 0.5, zen: '#0A0E1C', hor: '#1A2238', fog: '#1A1612', elev: 0.9, az: 0.3, exp: 1.0, stars: 1, cover: 0.2, belly: '#202838', fogNear: 20, fogFar: 90 };
const mist: Pal = { sun: '#FFE4C0', sunI: 2.2, hemiTop: '#C4CCD8', hemiBot: '#5A5444', hemi: 1.2, zen: '#6E8CB6', hor: '#E4DED2', fog: '#E0DAD0', elev: 0.22, az: 2.6, exp: 1.0, stars: 0, cover: 0.6, belly: '#BCBCC4', fogNear: 12, fogFar: 190 };
const moonless: Pal = { sun: '#6878B0', sunI: 0.22, hemiTop: '#1E2A50', hemiBot: '#120E12', hemi: 0.5, zen: '#03050C', hor: '#0E1426', fog: '#0A0E1A', elev: 0.8, az: 1.0, exp: 1.2, stars: 1, cover: 0.3, belly: '#141A28', fogNear: 10, fogFar: 120 };
const sunrise: Pal = { sun: '#FFAE62', sunI: 2.8, hemiTop: '#98A6CC', hemiBot: '#4E3E2C', hemi: 0.95, zen: '#4C66A0', hor: '#F6C08A', fog: '#F0BE90', elev: 0.09, az: 2.85, exp: 1.02, stars: 0, cover: 0.32, belly: '#B094A0', fogNear: 25, fogFar: 340 };
const noon: Pal = { sun: '#FFF2DC', sunI: 3.1, hemiTop: '#BCD0F2', hemiBot: '#58502E', hemi: 1.1, zen: '#3A7ACC', hor: '#D4DEE8', fog: '#D4DEE8', elev: 0.78, az: 2.2, exp: 0.98, stars: 0, cover: 0.45, belly: '#B4BCCA', fogNear: 35, fogFar: 460 };
const cutPal: Pal = { ...noon, elev: 0.7, az: 0.9, fogNear: 40, fogFar: 300 };
// through the spyglass we look toward the sun; swing it round behind the right shoulder so the guns and their tree are lit
const spyPal: Pal = { ...noon, az: 0.75, elev: 0.62, hemi: 1.25 };
export const PALS = { morning, dawn, golden, flareNight, shop, mist, moonless, sunrise, noon, cutPal };

// ---------- shots ----------
// cut times: shot n starts at CUT[n-1]
export const CUTS_T = () => [0, cutAt(T.and1 - 0.05), cutAt(T.so1 - 0.05), cutAt(T.out - 0.05), cutAt(T.but1 - 0.05), cutAt(T.so2 - 0.05), cutAt(T.night - 0.05),
  cutAt(T.then - 0.05), cutAt(T.wrap - 0.05), cutAt(T.but2 - 0.05), cutAt(T.move - 0.05), cutAt(T.so3 - 0.05), cutAt(T.and3 - 0.05), cutAt(T.at - 0.05),
  cutAt(T.crow - 0.05), cutAt(T.but3 - 0.05), cutAt(T.so4 - 0.05), cutAt(T.climb - 0.05), cutAt(T.raise - 0.05), cutAt(T.but4 - 0.05), cutAt(T.rings - 0.12),
  cutAt(T.so5 - 0.05), cutAt(T.seeOut - 0.05), cutAt(T.nobody - 0.05), cutAt(T.now - 0.05), cutAt(T.and2 - 0.05), cutAt(T.staring - 0.05), cutAt(T.yours - 0.05)];
// 1 peek & helmet, 2 the job, 3 decoys, 4 the dead tree, 5 scope at dawn, 6 the twin sketch, 7 night measuring, 8 riveting, 9 painting,
// 10 the sniper, 11 scope: one branch, 12 sawing, 13 the raise, 14 sniper at sunrise, 15 scope: the crow, 16 by day, 17 tunnel,
// 18 the climb, 19 spyglass, 20 the glint, 21 the ricochet, 22 the mesh, 23 seeing out, 24 nobody sees in, 25 guns & soup,
// 26 their tree, 27 the shock, 28 two trees
let CUT: number[] | null = null;
export const shotNo = (t: number) => { if (!CUT) CUT = CUTS_T(); let n = 1; for (let i = 0; i < CUT.length; i++) if (t >= CUT[i]) n = i + 1; return n; };
const PAL_OF: Record<number, Pal> = {
  1: morning, 2: morning, 3: morning, 4: morning, 5: dawn, 6: golden, 7: flareNight, 8: shop, 9: shop, 10: mist, 11: mist, 12: moonless, 13: moonless,
  14: sunrise, 15: sunrise, 16: noon, 17: cutPal, 18: cutPal, 19: noon, 20: noon, 21: noon, 22: noon, 23: noon, 24: noon, 25: spyPal, 26: spyPal, 27: noon, 28: noon,
};
export const palette = (t: number): Pal => PAL_OF[shotNo(t)] ?? noon;
export const palKey = (t: number) => { const p = palette(t); return Object.keys(PALS).find((k) => (PALS as Record<string, Pal>)[k] === p) ?? 'noon'; };
export const sunDir = (t: number): V3 => { const pal = palette(t); return [Math.sin(pal.az) * Math.cos(pal.elev), Math.sin(pal.elev), Math.cos(pal.az) * Math.cos(pal.elev)]; };
// shots that are seen through glass: a sniper's scope (reticle) or the scout's brass spyglass
export const povOf = (t: number): 'scope' | 'spy' | null => { const n = shotNo(t); return n === 5 || n === 11 || n === 15 || n === 20 || n === 24 ? 'scope' : n === 25 || n === 26 ? 'spy' : null; };

// ---------- camera ----------
// fd: focus distance (default: distance to the look point), ap: blur strength (max circle of confusion, px at 1080 wide)
type Key = { t: number; p: V3; l: V3; f: number; r?: number; cut?: boolean; fd?: number; ap?: number };
const C = () => CUTS_T();
const K = (): Key[] => {
  const c = C();
  const H = [0, TR.step, -0.44] as V3;
  return [
    // S1 out on the parapet among the poppies, looking back at his face as he rises; the helmet goes on "helmet"
    { t: 0, p: [0.95, 0.78, -2.95], l: [0.05, 0.58, -0.42], f: 52, r: 0.02, cut: true, ap: 16 },
    { t: T.peek, p: [0.7, 0.72, -2.55], l: [0.02, 0.62, -0.42], f: 50, r: 0.015, ap: 16 },
    { t: T.helmet, p: [0.55, 0.69, -2.25], l: [0.0, 0.66, -0.42], f: 48, r: 0.0, ap: 18 },
    { t: c[1] - 0.002, p: [0.5, 0.7, -2.1], l: [0.0, 0.58, -0.42], f: 50, r: -0.02, ap: 18 },
    // S2 in the trench: him against the boards with the holed helmet, the sign and the tally behind
    { t: c[1], p: [2.25, -0.6, 0.45], l: [0.0, -0.62, 0.05], f: 56, cut: true, ap: 12 },
    { t: c[2] - 0.002, p: [1.85, -0.56, 0.4], l: [0.0, -0.58, 0.06], f: 52, r: 0.02, ap: 13 },
    // S3 low in the trench looking up the parapet: the stick goes up into the sky four times
    { t: c[2], p: [2.3, -1.25, 0.45], l: [-0.2, 0.15, -0.25], f: 62, cut: true, ap: 10 },
    { t: T.shot1 + 0.05, p: [2.2, -1.2, 0.43], l: [-0.15, 0.2, -0.25], f: 60, r: 0.01, ap: 10 },
    { t: T.shot3 + 0.05, p: [2.1, -1.18, 0.42], l: [-0.15, 0.15, -0.25], f: 58, r: -0.015, ap: 10 },
    { t: c[3] - 0.002, p: [1.8, -1.05, 0.38], l: [-0.1, -0.25, -0.15], f: 52, r: 0.02, ap: 12 },
    // S4 crane up over the sandbags past the periscope: no-man's-land, the wire, the one dead tree
    { t: c[3], p: [1.05, 0.1, -0.35], l: [1.4, 0.75, -6.0], f: 56, cut: true, ap: 9 },
    { t: T.one, p: [0.95, 0.88, -0.9], l: [2.6, 2.6, -20], f: 50, fd: 25.5, ap: 9 },
    { t: c[4] - 0.002, p: [0.9, 1.02, -1.1], l: [2.9, 3.0, -24], f: 46, fd: 25.2, ap: 9 },
    // S5 SCOPE at dawn: the sniper's view of a man up the tree
    { t: c[4], p: [LOOP[0] + 0.02, LOOP[1], LOOP[2] + 0.2], l: [3.05, 2.35, -26.2], f: 6.2, cut: true, fd: 31.5, ap: 10 },
    { t: c[5] - 0.002, p: [LOOP[0] + 0.02, LOOP[1], LOOP[2] + 0.2], l: [3.15, 2.9, -26.3], f: 5.0, fd: 31.5, ap: 10 },
    // S6 golden hour in the trench: the sly face and the sketch; push in
    { t: c[5], p: [-1.45, -0.9, 0.5], l: [0.05, -0.55, 0.25], f: 64, cut: true, ap: 12 },
    { t: c[6] - 0.002, p: [-1.3, -0.86, 0.46], l: [0.05, -0.55, 0.25], f: 62, r: -0.02, ap: 13 },
    // S7 night at the tree under a drifting flare: he crawls in, kneels, measures; the lens climbs the trunk on knot, crack, scorch
    { t: c[6], p: [0.2, 0.32, -21.6], l: [2.4, 0.45, -25.6], f: 58, cut: true, ap: 11 },
    { t: T.copy, p: [0.8, 0.45, -22.7], l: [2.7, 0.8, -25.8], f: 56, ap: 11 },
    { t: T.knot, p: [1.2, 1.5, -23.3], l: [3.0, 2.5, -26], f: 54, ap: 12 },
    { t: T.crack, p: [1.3, 2.4, -23.4], l: [3.0, 3.6, -26], f: 54, ap: 12 },
    { t: T.scorch, p: [1.5, 3.6, -23.4], l: [3.0, 5.0, -26], f: 54, ap: 12 },
    { t: c[7] - 0.002, p: [1.6, 4.0, -23.2], l: [3.0, 5.6, -26], f: 56, r: 0.02, ap: 12 },
    // S8 the barn: dolly along the tube on its trestles, sparks at the seam, the ladder being bolted inside
    { t: c[7], p: [196.0, 1.35, 0.4], l: [199.4, 1.0, -1.6], f: 58, cut: true, ap: 12 },
    { t: T.ladder, p: [197.6, 1.75, 0.2], l: [200.4, 0.95, -1.6], f: 56, ap: 12 },
    { t: c[8] - 0.002, p: [198.4, 1.85, 0.05], l: [201.0, 0.95, -1.6], f: 56, r: 0.02, ap: 12 },
    // S9 the finished twin standing in the barn, painted by hand; tilt up it
    { t: c[8], p: [201.2, 0.7, -1.4], l: [203.8, 1.4, -4.85], f: 58, cut: true, ap: 12 },
    { t: c[9] - 0.002, p: [201.6, 1.1, -1.9], l: [203.9, 2.6, -4.95], f: 60, r: -0.02, ap: 12 },
    // S10 the sniper, misty morning: three-quarter on his face behind the plate; push in on "every single morning"
    { t: c[9], p: [-5.2, 0.42, -55.48], l: [-7.05, 0.5, -55.72], f: 54, cut: true, ap: 13 },
    { t: T.morning, p: [-5.45, 0.44, -55.5], l: [-7.05, 0.52, -55.72], f: 50, r: 0.02, ap: 14 },
    { t: c[10] - 0.002, p: [-5.6, 0.45, -55.52], l: [-7.05, 0.52, -55.72], f: 48, r: 0.03, ap: 14 },
    // S11 SCOPE: on the tree; a branch twitches; the reticle snaps to it on "know"
    { t: c[10], p: [LOOP[0], LOOP[1], LOOP[2] + 0.2], l: [3.0, 3.4, -26], f: 9.5, cut: true, fd: 31.5, ap: 9 },
    { t: T.branch, p: [LOOP[0], LOOP[1], LOOP[2] + 0.2], l: [3.2, 3.9, -26], f: 8.0, fd: 31.5, ap: 9 },
    { t: c[11] - 0.002, p: [LOOP[0], LOOP[1], LOOP[2] + 0.2], l: [3.6, 4.2, -26], f: 6.0, fd: 31.5, ap: 10 },
    // S12 the moonless night: two men saw at the base, lit only by the gun flashes behind the lines
    { t: c[11], p: [5.6, 0.55, -21.4], l: [3.0, 1.1, -26], f: 58, cut: true, ap: 12 },
    { t: c[12] - 0.002, p: [5.2, 0.8, -22.2], l: [2.6, 1.8, -26.2], f: 56, r: 0.03, ap: 12 },
    // S13 wide and low: the twin hauled up on its ropes into the same hole
    { t: c[12], p: [8.6, 0.55, -18.2], l: [2.6, 2.3, -26.2], f: 58, cut: true, fd: 5.6, ap: 7 },
    { t: c[13] - 0.002, p: [8.0, 0.7, -19.2], l: [2.8, 2.8, -26.2], f: 56, fd: 5.2, ap: 7 },
    // S14 sunrise: the sniper's face at the plate, suspicion; "stops": the squint
    { t: c[13], p: [-8.75, 0.48, -55.48], l: [-7.0, 0.52, -55.72], f: 50, cut: true, ap: 13 },
    { t: c[14] - 0.002, p: [-8.45, 0.5, -55.5], l: [-7.02, 0.54, -55.72], f: 46, r: -0.02, ap: 14 },
    // S15 SCOPE: the crow lands on the iron branch; the scope moves on
    { t: c[14], p: [LOOP[0], LOOP[1], LOOP[2] + 0.2], l: [2.2, 4.5, -26], f: 6.5, cut: true, fd: 31.8, ap: 9 },
    { t: T.moves, p: [LOOP[0], LOOP[1], LOOP[2] + 0.2], l: [2.3, 4.5, -26], f: 6.5, fd: 31.8, ap: 9 },
    { t: c[15] - 0.002, p: [LOOP[0], LOOP[1], LOOP[2] + 0.2], l: [10.5, 3.2, -26], f: 6.5, fd: 31.8, ap: 9 },
    // S16 by day: low among the poppies on the parapet, him climbing out toward the lens; the bullet at his boot
    { t: c[15], p: [-0.85, 0.4, -3.75], l: [0.1, 0.95, -0.6], f: 58, cut: true, ap: 15 },
    { t: c[16] - 0.002, p: [-0.7, 0.42, -3.4], l: [0.1, 0.9, -0.6], f: 54, r: 0.03, ap: 16 },
    // S17 THE CUTAWAY: tracking along the tunnel under the poppies to the roots
    { t: c[16], p: [288.8, -1.6, 5.4], l: [290.8, -2.3, -0.8], f: 54, cut: true, ap: 8 },
    { t: T.roots, p: [296.8, -1.2, 6.2], l: [299.0, -1.9, -0.8], f: 56, ap: 8 },
    { t: c[17] - 0.002, p: [297.6, -1.0, 6.6], l: [299.6, -1.4, -0.8], f: 56, ap: 8 },
    // S18 the climb: crane up the halved tree with him on the ladder; the slot slides open
    { t: c[17], p: [301.8, 0.4, 4.6], l: [300.0, 1.4, -0.5], f: 56, cut: true, ap: 8 },
    { t: T.open, p: [301.6, 3.2, 3.6], l: [300.0, 4.1, -0.5], f: 54, ap: 9 },
    { t: c[18] - 0.002, p: [301.2, 3.9, 3.0], l: [300.0, 4.45, -0.5], f: 52, ap: 9 },
    // S19 INSIDE the tree: up close on his face in the slot's light, the brass spyglass comes up
    { t: c[18], p: [TREE[0] + 0.1, 4.5, TREE[2] - 0.33], l: [TREE[0] - 0.02, 4.3, TREE[2] + 0.2], f: 102, cut: true, ap: 11 },
    { t: c[19] - 0.002, p: [TREE[0] + 0.08, 4.5, TREE[2] - 0.32], l: [TREE[0] - 0.03, 4.34, TREE[2] + 0.2], f: 96, r: 0.02, ap: 12 },
    // S20 SCOPE at noon: drifting along the tree, the glint flashes in the slot, the reticle snaps onto it, the shot
    { t: c[19], p: [LOOP[0], LOOP[1], LOOP[2] + 0.2], l: [3.6, 4.0, -26], f: 7.0, cut: true, fd: 31.6, ap: 9 },
    { t: T.flashes, p: [LOOP[0], LOOP[1], LOOP[2] + 0.2], l: [3.1, 4.5, -26.3], f: 5.0, fd: 31.6, ap: 9 },
    { t: T.sun, p: [LOOP[0], LOOP[1], LOOP[2] + 0.2], l: [3.0, 4.6, -26.4], f: 3.4, fd: 31.6, ap: 9 },
    { t: c[20] - 0.002, p: [LOOP[0], LOOP[1], LOOP[2] + 0.2], l: [3.0, 4.61, -26.4], f: 3.2, fd: 31.6, ap: 9 },
    // S21 inside: the round rings off the bark at the slot, ring eyes
    { t: c[20], p: [TREE[0] - 0.08, 4.46, TREE[2] - 0.33], l: [TREE[0] - 0.02, 4.5, TREE[2] + 0.2], f: 100, cut: true, ap: 12 },
    { t: c[21] - 0.002, p: [TREE[0] - 0.06, 4.54, TREE[2] - 0.33], l: [TREE[0] - 0.02, 4.5, TREE[2] + 0.2], f: 96, r: -0.03, ap: 12 },
    // S22 inside, looking at the slot: the painted mesh goes on, tacked with a hammer
    { t: c[21], p: [TREE[0] - 0.12, 4.52, TREE[2] + 0.14], l: [TREE[0] + 0.02, 4.6, TREE[2] - 0.43], f: 64, cut: true, fd: 0.55, ap: 10 },
    { t: c[22] - 0.002, p: [TREE[0] - 0.1, 4.55, TREE[2] + 0.06], l: [TREE[0] + 0.01, 4.61, TREE[2] - 0.43], f: 58, fd: 0.48, ap: 11 },
    // S23 his eye at the mesh: the wire blurs away as the focus racks out to no-man's-land
    { t: c[22], p: [SLOT[0] + 0.005, SLOT[1], SLOT[2] + 0.08], l: [-8, 1.0, -56], f: 40, cut: true, fd: 0.09, ap: 16 },
    { t: c[23] - 0.002, p: [SLOT[0] + 0.005, SLOT[1], SLOT[2] + 0.07], l: [-8, 1.0, -56], f: 38, fd: 33, ap: 16 },
    // S24 SCOPE: the reticle slides over the tree and the meshed slot, and does not stop
    { t: c[23], p: [LOOP[0], LOOP[1], LOOP[2] + 0.2], l: [-2.0, 4.5, -26], f: 6.0, cut: true, fd: 31.7, ap: 9 },
    { t: c[24] - 0.002, p: [LOOP[0], LOOP[1], LOOP[2] + 0.2], l: [8.5, 4.4, -26], f: 6.0, fd: 31.7, ap: 9 },
    // S25 SPYGLASS: the guns under their nets on "guns", the field kitchen on "soup"
    { t: c[24], p: [SLOT[0], SLOT[1], SLOT[2] - 0.05], l: [GUNS[0][0] + 0.3, 1.2, GUNS[0][2]], f: 7.0, cut: true, fd: 77, ap: 10 },
    { t: T.guns - 0.45, p: [SLOT[0], SLOT[1], SLOT[2] - 0.05], l: [GUNS[0][0] + 0.6, 1.2, GUNS[0][2]], f: 6.8, fd: 77, ap: 10 },
    { t: T.guns + 0.05, p: [SLOT[0], SLOT[1], SLOT[2] - 0.05], l: [GUNS[1][0] + 0.3, 1.2, GUNS[1][2]], f: 6.8, fd: 77.6, ap: 10 },
    { t: T.soup - 0.3, p: [SLOT[0], SLOT[1], SLOT[2] - 0.05], l: [GUNS[1][0] + 0.6, 1.2, GUNS[1][2]], f: 6.8, fd: 77.6, ap: 10 },
    { t: T.soup + 0.05, p: [SLOT[0], SLOT[1], SLOT[2] - 0.05], l: [KITCHEN[0] + 0.3, 1.2, KITCHEN[2]], f: 7.6, fd: 55, ap: 10 },
    { t: c[25] - 0.002, p: [SLOT[0], SLOT[1], SLOT[2] - 0.05], l: [KITCHEN[0] + 0.6, 1.2, KITCHEN[2]], f: 7.4, fd: 54.5, ap: 10 },
    // S26 SPYGLASS: across to their dead tree; zoom on its slot; the eye
    { t: c[25], p: [SLOT[0], SLOT[1], SLOT[2] - 0.05], l: [-10, 3.0, -62], f: 12, cut: true, fd: 26.5, ap: 10 },
    { t: T.deadT, p: [SLOT[0], SLOT[1], SLOT[2] - 0.05], l: [-15.0, 3.2, -45.2], f: 10, fd: 26.3, ap: 10 },
    { t: T.slot2, p: [SLOT[0], SLOT[1], SLOT[2] - 0.05], l: [THEIR_SLOT[0], THEIR_SLOT[1] - 0.05, THEIR_SLOT[2]], f: 3.6, fd: 26.3, ap: 10 },
    { t: c[26] - 0.002, p: [SLOT[0], SLOT[1], SLOT[2] - 0.05], l: [THEIR_SLOT[0], THEIR_SLOT[1], THEIR_SLOT[2]], f: 1.9, fd: 26.3, ap: 10 },
    // S27 inside: his face pulls back from the glass, ring eyes
    { t: c[26], p: [TREE[0] + 0.1, 4.52, TREE[2] - 0.33], l: [TREE[0] - 0.02, 4.48, TREE[2] + 0.2], f: 100, cut: true, ap: 12 },
    { t: c[27] - 0.002, p: [TREE[0] + 0.1, 4.54, TREE[2] - 0.32], l: [TREE[0] - 0.02, 4.49, TREE[2] + 0.2], f: 96, ap: 12 },
    // S28 between the two lines: the two dead trees facing each other across the poppies
    { t: c[27], p: [4.25, 4.75, -23.64], l: [-15.5, 3.4, -45], f: 30, cut: true, fd: 28.8, ap: 16 },
    { t: 99, p: [4.9, 4.95, -22.95], l: [-15.5, 3.4, -45], f: 32, fd: 29.7, ap: 16 },
  ];
};

// Monotone cubic: smooth velocity through keys, never overshoots a key.
const herm = (k: Key[], t: number, get: (k: Key) => number[]) => {
  if (t <= k[0].t) return get(k[0]);
  if (t >= k[k.length - 1].t) return get(k[k.length - 1]);
  let i = 0;
  while (t > k[i + 1].t) i++;
  const k1 = k[i], k2 = k[i + 1], dt = k2.t - k1.t, u = (t - k1.t) / dt;
  const p1 = get(k1), p2 = get(k2);
  const slope = (a: number, j: number) => { const A = k[a], B = k[a + 1]; return (get(B)[j] - get(A)[j]) / (B.t - A.t); };
  const tan = (idx: number, j: number) => {
    if (idx <= 0 || idx >= k.length - 1) return 0;
    const d0 = slope(idx - 1, j), d1 = slope(idx, j);
    if (d0 * d1 <= 0) return 0;
    return 2 / (1 / d0 + 1 / d1);
  };
  const h00 = 2 * u ** 3 - 3 * u ** 2 + 1, h10 = u ** 3 - 2 * u ** 2 + u, h01 = -2 * u ** 3 + 3 * u ** 2, h11 = u ** 3 - u ** 2;
  return p1.map((_, j) => h00 * p1[j] + h10 * tan(i, j) * dt + h01 * p2[j] + h11 * tan(i + 1, j) * dt);
};
let SHOTS: Key[][] | null = null;
const shots = () => { if (!SHOTS) { SHOTS = []; for (const k of K()) { if (k.cut || !SHOTS.length) SHOTS.push([]); SHOTS[SHOTS.length - 1].push(k); } } return SHOTS; };
const shotOf = (t: number) => { const S = shots(); let sh = S[0]; for (const x of S) if (x[0].t <= t) sh = x; return sh; };
export const shotStart = (t: number) => shotOf(t)[0].t;
const drift = (t: number, k: number): V3 => [Math.sin(t * 0.37) * 0.012 * k, Math.sin(t * 0.29 + 1) * 0.01 * k, 0];
// impacts: 4-frame jolts (the helmet, the decoys, the cannon, the ricochet)
const JOLTS = () => [T.helmet, T.shot1, T.shot2, T.shot3, T.lunch, ...sawStrokes().slice(1), T.rings, T.day];
export const camAt = (t: number) => {
  const sh = shotOf(t);
  const n = shotNo(t);
  const p = herm(sh, t, (x) => x.p) as V3;
  let l = herm(sh, t, (x) => x.l) as V3;
  const [f, r, ap] = herm(sh, t, (x) => [x.f, x.r ?? 0, x.ap ?? 12]);
  const hasFd = sh.some((x) => x.fd !== undefined);
  let fd = hasFd ? herm(sh, t, (x) => [x.fd ?? Math.hypot(x.l[0] - x.p[0], x.l[1] - x.p[1], x.l[2] - x.p[2])])[0] : Math.hypot(l[0] - p[0], l[1] - p[1], l[2] - p[2]);
  // a sniper's scope breathes; a hand-held spyglass wanders more
  const pov = povOf(t);
  if (pov) {
    const k = (pov === 'scope' ? 0.012 : 0.006) * Math.min(1, f / 7), d = Math.hypot(l[0] - p[0], l[1] - p[1], l[2] - p[2]);
    l = [l[0] + d * k * Math.sin(t * 1.3 + n), l[1] + d * k * 0.7 * Math.sin(t * 1.7 + 2 * n), l[2]];
  }
  // the rack focus (S23): near on the wire, then out to the field
  if (n === 23) fd = lerp(0.06, 33, sprog(t, T.seeOut + 0.1, T.out2 + 0.25));
  // the sniper fires (S20): the scope kicks up and settles
  if (n === 20 && t >= T.bullet) { const q = (t - T.bullet) * FPS; const k = 0.06 * Math.exp(-q * 0.25) * (1 + 0.3 * Math.sin(q * 0.9)); const d = Math.hypot(l[0] - p[0], l[1] - p[1], l[2] - p[2]); l = [l[0] + d * k * 0.3, l[1] + d * k, l[2]]; }
  let jy = 0;
  for (const at of JOLTS()) if (t >= at && t < at + 0.25) { const q = (t - at) * FPS; jy += 0.02 * Math.exp(-q * 0.5) * Math.cos(q * 2.2); }
  if (pov) jy *= 0.1;
  // punch-ins: the helmet, the ricochet, the eye
  const pk = (a: number, b: number) => (1 - Math.pow(1 - prog(t, a, a + 0.5), 3)) * (1 - sprog(t, b, b + 0.3));
  const punch = 0.12 * pk(T.helmet, T.and1 + 1) + 0.12 * pk(T.rings, T.so5 + 1) + 0.12 * pk(T.yours - 0.05, 99);
  const fP = (Math.atan(Math.tan((f * Math.PI) / 360) / (1 + punch)) * 360) / Math.PI;
  const d = drift(t, pov ? 0 : n === 19 || n === 21 || n === 22 || n === 27 ? 0.25 : 1);
  return { p: [p[0] + d[0], p[1] + d[1] + jy, p[2]] as V3, l, f: fP, r, fd, ap };
};
export type Where = 'front' | 'shop' | 'cut';
export const where = (p: V3): Where => (p[0] > 150 && p[0] < 250 ? 'shop' : p[0] > 250 && p[0] < 350 ? 'cut' : 'front');
// the camera is inside the iron tree (the shell must be closed and the room lit by the slot)
export const insideTree = (p: V3) => Math.hypot(p[0] - TREE[0], p[2] - TREE[2]) < 0.5 && p[1] > 0 && p[1] < TREE_H;
