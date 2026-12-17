// Who stands where, wearing which face and pose, at time t (locked look v3: one strong face per phrase, changed on its word,
// held, with a 7-17 degree head tilt; mouths only move on a character's own sound, and nobody speaks here: the narrator does).
// Ids carry the shot number so the motion filter never blends a pose across a hard cut.
import { CharSpec, FEET, PX } from './draw';
import { SCOUT, SCOUT_HOLED, SCOUT_BARE, MATE, MATE_CAP, SNIPER, COOK, GUNNER } from './chars';
import { T, V3, S_H, S_M, S_S, TREE, TR, SN, GUNS, KITCHEN, TWIN_STAND, CW_, shotNo, prog, sprog, lerp, decoy, sawStrokes, tunHead, clamp } from './cues';
import { hAt } from './front';

export type Actor = { id: string; spec: CharSpec; pos: V3; facing: 1 | -1; roll?: number; s?: number; noShadow?: boolean; lie?: boolean };

const life = (t: number, ph: number, k: number) => ({
  bodyX: k * (4 * Math.sin(t * 4.3 + ph) + 2 * Math.sin(t * 7.1 + ph * 2)),
  lean: k * (0.018 * Math.sin(t * 3.4 + ph) + 0.01 * Math.sin(t * 6.3 + ph)),
  headRot: k * (0.045 * Math.sin(t * 3.9 + ph + 1) + 0.02 * Math.sin(t * 8.2 + ph)),
  headDY: k * 1.5 * Math.sin(t * 6.6 + ph),
});
const add = (sp: CharSpec, d: Partial<CharSpec>) => { for (const [k, v] of Object.entries(d)) (sp as Record<string, unknown>)[k] = ((sp as unknown as Record<string, number>)[k] ?? 0) + (v as number); };
const set = (sp: CharSpec, d: Partial<CharSpec>) => Object.assign(sp, d);
const after = (t: number, a: number) => t >= a;

// where a hand / the eyes are in the world, for props held in 3D (body space -> card -> world)
const bodyT = (s: CharSpec, x: number, y: number): [number, number] => {
  const lean = s.lean ?? 0, bx = s.bodyX ?? 0, by0 = s.bodyY ?? 0, sq = s.sq ?? 0;
  const lx = (x - 128) * (1 - sq * 0.5), ly = (y - 300) * (1 + sq);
  return [128 + bx + lx * Math.cos(lean) - ly * Math.sin(lean), 300 + by0 + lx * Math.sin(lean) + ly * Math.cos(lean)];
};
export const cardToWorld = (a: Actor, cam: V3, bx: number, by: number, dz = 0.02): V3 => {
  const s = a.s ?? 1; const yaw = Math.atan2(cam[0] - a.pos[0], cam[2] - a.pos[2]);
  const rx = Math.cos(yaw), rz = -Math.sin(yaw), fx = Math.sin(yaw), fz = Math.cos(yaw);
  const u = ((bx - 128) / PX) * s, v = ((FEET - by) / PX) * s;
  return [a.pos[0] + rx * u + fx * dz, a.pos[1] + v, a.pos[2] + rz * u + fz * dz];
};
export const handAt = (a: Actor, cam: V3, side: 'R' | 'L'): V3 => {
  const sp = a.spec; const arm = side === 'R' ? sp.armR : sp.armL;
  const [sx, sy] = bodyT(sp, side === 'R' ? 166 : 90, 220);
  const hx = sx + (side === 'R' ? 1 : -1) * Math.sin(arm) * 80, hy = sy + Math.cos(arm) * 80;
  return cardToWorld(a, cam, hx, hy, 0.04);
};
export const eyeAt = (a: Actor, cam: V3): V3 => { const sp = a.spec; const [x, y] = bodyT(sp, 128 + (sp.headDX ?? 0), 112 + (sp.headDY ?? 0)); return cardToWorld(a, cam, x + 20, y + 4, 0.05); };

// the scout's place inside the tree, on the landing (shots 19, 21, 27)
export const IN_POS: V3 = [TREE[0] - 0.02, 3.14, TREE[2] + 0.19];

export function castAt(t: number, _cam: V3): Actor[] {
  const A: Actor[] = [];
  const n = shotNo(t);
  const push = (id: string, spec: CharSpec, pos: V3, extra: Partial<Actor> = {}) => A.push({ id: id + '_' + n, spec, pos, facing: 1, ...extra });

  if (n === 1) {
    // on the fire step, rising into the peek; "helmet": the helmet goes, ring eyes, then he drops
    const up = sprog(t, T.peek - 0.5, T.peek + 0.15), down = sprog(t, T.helmet + 0.35, T.helmet + 0.7);
    const h: CharSpec = { ...SCOUT, eyes: 'half', mouth: 'line', brow: 0.1, look: 0.0, armL: 0.25, armR: 0.25, headRot: 0.1 };
    if (after(t, T.peek)) set(h, { eyes: 'dot', mouth: 'line', brow: 0.3, look: Math.sin((t - T.peek) * 2.6) * 0.6, headRot: -0.12 });
    if (after(t, T.sandbags)) set(h, { eyes: 'dot', mouth: 'smirk', brow: 0.2, look: 0.45, headRot: 0.14 });
    if (after(t, T.helmet)) Object.assign(h, { ...SCOUT_BARE, eyes: 'ring', mouth: 'o', brow: 0.7, look: 0, headRot: -0.2, sweat: true, armL: 0.6, armR: 0.5 });
    add(h, life(t, 0.3, 0.5));
    push('h', h, [0.05, TR.step - 0.32 + 0.32 * up - 0.75 * down, -0.42], { s: S_H });
  } else if (n === 2) {
    // in the trench: the holed helmet back on, deadpan; "peeking": thumb up at the parapet
    const h: CharSpec = { ...SCOUT_HOLED, eyes: 'half', mouth: 'line', brow: -0.3, look: 0.35, armL: 0.25, armR: 0.3, headRot: 0.16 };
    if (after(t, T.job)) set(h, { eyes: 'half', mouth: 'squiggle', brow: 0.45, look: 0.55, headRot: -0.14 });
    if (after(t, T.peeking - 0.05)) set(h, { armR: 2.75, bendR: 50, eyes: 'half', mouth: 'smirk', brow: 0.5, headRot: 0.2, look: 0.6 });
    add(h, life(t, 0.6, 0.4));
    push('h', h, [0.02, TR.floor, 0.14], { s: S_H });
    // his mate asleep sitting on the fire step down the trench
    const m: CharSpec = { ...MATE_CAP, eyes: 'line', mouth: 'open', brow: 0.1, headRot: 0.3, headDY: 5, lean: 0.08, armL: 0.2, armR: 0.2, bodyY: 46 };
    push('m', m, [-2.3, TR.step, -0.42], { s: S_M });
  } else if (n === 3) {
    // the decoys on a stick: hope on the way up, the flinch on the shot, deadpan after; the lunch tin covers him in beans
    const d = decoy(t);
    const h: CharSpec = { ...SCOUT_HOLED, eyes: 'dot', mouth: 'smile', brow: 0.35, look: -0.3, armL: 2.7, armR: 2.55, bendL: 25, bendR: 25, headRot: -0.2, headDY: -4 };
    if (d && d.hit && d.dt < 0.22) set(h, { eyes: 'ring', mouth: 'o', brow: 0.8, sq: -0.06, headRot: 0.16 });
    else if (d && d.hit) set(h, { eyes: 'half', mouth: 'line', brow: -0.35, look: 0.5, headRot: 0.12 });
    if (d && d.k === 'tin' && d.hit) set(h, { beans: 1, eyes: 'line', mouth: d.dt < 0.22 ? 'o' : 'squiggle', brow: -0.2 });
    if (d && d.k === 'pan' && !d.hit) set(h, { mouth: 'grin', brow: 0.5 });
    add(h, life(t, 0.2, 0.35));
    push('h', h, [0.75, TR.floor, 0.14], { s: S_H });
  } else if (n === 5) {
    // dawn, through the sniper's scope: a man halfway up the dead tree; "target": the bark explodes beside him
    const climb = sprog(t, T.but1, T.target - 0.2);
    const reach = Math.sin(t * 5.5);
    const h: CharSpec = { ...SCOUT, eyes: 'dot', mouth: 'line', brow: 0.2, armL: 2.7 + 0.25 * reach, armR: 2.5 - 0.25 * reach, bendL: 30, bendR: 30, legL: 0.25 * reach, legR: -0.25 * reach, headRot: 0.12, look: -0.4 };
    if (after(t, T.target)) set(h, { eyes: 'ring', mouth: 'o', brow: 0.8, sweat: true, armL: 2.9, armR: 2.9, legL: 0.1, legR: -0.1, headRot: -0.18, look: 0.6 });
    push('m', h, [TREE[0] - 0.3, lerp(0.75, 1.55, climb), TREE[2] - 0.66], { s: S_M, noShadow: false });
  } else if (n === 6) {
    // golden hour: the sly face over the sketch; his mate leans in; "twin": the grin
    const h: CharSpec = { ...SCOUT_HOLED, eyes: 'half', mouth: 'smirk', brow: 0.4, look: 0.45, armL: 1.25, armR: 0.35, bendL: 70, headRot: 0.15 };
    if (after(t, T.alone)) set(h, { eyes: 'half', mouth: 'smirk', brow: 0.6, look: -0.4, headRot: -0.17 });
    if (after(t, T.twin)) set(h, { eyes: 'arc', mouth: 'grin', brow: 0.5, look: 0, headRot: 0.2, armR: 1.4, bendR: 60 });
    add(h, life(t, 0.9, 0.4));
    push('h', h, [0.05, TR.floor, 0.08], { s: S_H });
    const m: CharSpec = { ...MATE_CAP, eyes: 'dot', mouth: 'line', brow: 0.2, look: 0.6, headRot: 0.2, lean: 0.06, armL: 0.25, armR: 0.25 };
    if (after(t, T.twin + 0.15)) set(m, { eyes: 'ring', mouth: 'o', brow: 0.7, headRot: -0.15 });
    push('m', m, [0.65, TR.floor, 0.3], { s: S_M });
  } else if (n === 7) {
    // night under the flare: he kneels at the trunk with the notebook; his mate holds the measuring pole up the bark
    const h: CharSpec = { ...SCOUT_HOLED, eyes: 'half', mouth: 'line', brow: -0.35, look: -0.5, armL: 1.3, bendL: 80, armR: 1.1 + 0.1 * Math.sin(t * 9), bendR: 60, bodyY: 62, headRot: -0.12 };
    if (after(t, T.copy)) set(h, { eyes: 'dot', look: -0.2, headDY: -6, headRot: 0.14, brow: 0.2 });
    if (after(t, T.knot)) set(h, { eyes: 'half', mouth: 'smirk', brow: -0.2, look: -0.5, headRot: -0.1, headDY: 0 });
    add(h, life(t, 0.4, 0.3));
    push('h', h, [TREE[0] - 0.7, 0, TREE[2] + 0.85], { s: S_H });
    const m: CharSpec = { ...MATE_CAP, eyes: 'dot', mouth: 'line', brow: 0.1, look: 0.5, armR: 2.95, bendR: 10, armL: 2.6, bendL: 30, headRot: 0.18 };
    add(m, life(t, 1.4, 0.4));
    push('m', m, [TREE[0] + 0.45, 0, TREE[2] + 0.72], { s: S_M });
  } else if (n === 8) {
    // the barn: his mate rivets the seam (hammer up, hammer down on each word), he slides the ladder into the tube
    const beats = [T.rivet, T.steel, T.tube, T.bolt];
    let swing = 0; for (const b of beats) swing = Math.max(swing, 1 - clamp(Math.abs(t - b) / 0.18));
    const m: CharSpec = { ...MATE_CAP, eyes: 'half', mouth: 'teeth', brow: -0.4, look: -0.4, armR: 2.9 - 1.7 * swing, bendR: 30, armL: 1.0, bendL: 40, sweat: true, lean: 0.06 * swing, headRot: -0.13 };
    push('m', m, [199.6, 0, -0.95], { s: S_M });
    const push2 = sprog(t, T.bolt - 0.2, T.ladder + 0.5);
    const h: CharSpec = { ...SCOUT_BARE, eyes: 'dot', mouth: 'grin', brow: 0.4, look: -0.5, armL: 1.55, armR: 1.5, bendL: 20, bendR: 20, lean: -0.12 * push2, headRot: 0.15 };
    if (after(t, T.ladder)) set(h, { eyes: 'arc', mouth: 'grin', headRot: -0.15 });
    add(h, life(t, 2.1, 0.4));
    push('h', h, [lerp(204.6, 203.0, push2), 0, -1.25], { s: S_H });
  } else if (n === 9) {
    // painting the twin by hand: he works the raw bottom with a brush, his mate dabs higher up from the stepladder
    const st = Math.sin(t * 7);
    const h: CharSpec = { ...SCOUT_BARE, eyes: 'arc', mouth: 'smile', brow: 0.3, look: -0.6, armL: 2.0 + 0.35 * st, bendL: 30, armR: 0.3, headRot: -0.12, turn: -0.3 };
    if (after(t, T.hand)) set(h, { eyes: 'half', mouth: 'smirk', brow: 0.55, look: 0.3, headRot: 0.18, turn: 0 });
    add(h, life(t, 0.8, 0.4));
    push('h', h, [TWIN_STAND[0] + 0.8, 0, TWIN_STAND[2] + 0.7], { s: S_H });
    const m: CharSpec = { ...MATE_CAP, eyes: 'half', mouth: 'line', brow: -0.2, look: -0.7, armL: 2.4 + 0.3 * Math.sin(t * 6 + 1), bendL: 40, armR: 0.4, headRot: -0.15, turn: -0.35 };
    push('m', m, [TWIN_STAND[0] + 1.12, 1.2, TWIN_STAND[2] + 0.32], { s: S_M });
  } else if (n === 10 || n === 14) {
    // the sniper behind his plate: coffee; "checks": eye to the scope. Sunrise (14): "stops": the long suspicious squint
    const sp: CharSpec = { ...SNIPER, eyes: 'half', mouth: 'line', brow: -0.35, look: 0.5, armL: 1.6, bendL: 60, armR: 1.45, bendR: 50, headRot: -0.1, headDX: 6 };
    if (n === 10) {
      set(sp, { propL: 'mug', armL: 1.9, bendL: 80, eyes: 'half', mouth: 'line', look: -0.3, headRot: 0.12 });
      if (after(t, T.checks - 0.1)) set(sp, { propL: undefined, armL: 1.6, bendL: 60, eyes: 'half', look: 0.6, brow: -0.5, headRot: -0.16 });
      if (after(t, T.morning)) set(sp, { eyes: 'dot', brow: -0.6, mouth: 'line', headRot: -0.2 });
    } else {
      if (after(t, T.scope)) set(sp, { eyes: 'half', brow: -0.5, look: 0.6, headRot: -0.14 });
      if (after(t, T.stops)) set(sp, { eyes: 'line', mouth: 'squiggle', brow: -0.75, look: 0.7, headRot: 0.2, headDY: 3 });
    }
    add(sp, life(t, 1.1, 0.25));
    push('s', sp, SN, { s: S_S });
    // down the trench, a comrade eating from a tin
    const g: CharSpec = { ...GUNNER, eyes: 'half', mouth: 'chew', chewPh: t * 9, brow: 0, look: 0.3, armR: 1.7, bendR: 70, armL: 1.2, bendL: 60, headRot: 0.12 };
    push('g', g, n === 10 ? [-10.2, TR.floor, -56.15] : [-3.4, TR.floor, -56.15], { s: S_S });
  } else if (n === 12) {
    // a moonless night: the two of them saw through the trunk at the cannon's beat; the tree goes; ring eyes up at it
    const strokes = sawStrokes(); let k = 0; for (let i = 0; i < strokes.length; i++) if (t >= strokes[i]) k = i + 1;
    const ph = k % 2 ? 1 : -1, local = clamp((t - (strokes[Math.max(0, k - 1)] ?? 0)) / 0.25);
    const pull = ph * (2 * local - 1);
    const h: CharSpec = { ...SCOUT_HOLED, eyes: 'dot', mouth: 'teeth', brow: -0.45, look: 0.6, armR: 1.35 + 0.25 * pull, armL: 1.2 + 0.25 * pull, bendR: 30, bendL: 30, bodyY: 70, sweat: true, headRot: 0.13 };
    const m: CharSpec = { ...MATE_CAP, eyes: 'dot', mouth: 'teeth', brow: -0.45, look: -0.6, armR: 1.2 - 0.25 * pull, armL: 1.35 - 0.25 * pull, bendR: 30, bendL: 30, bodyY: 70, sweat: true, headRot: -0.13 };
    if (after(t, T.blast + 0.1)) { set(h, { eyes: 'ring', mouth: 'o', brow: 0.7, look: -0.2, headRot: -0.2, armR: 0.5, armL: 0.5, headDY: -6 }); set(m, { eyes: 'ring', mouth: 'o', brow: 0.7, look: -0.4, headRot: 0.2, armR: 0.5, armL: 0.5, headDY: -6 }); }
    push('h', h, [TREE[0] - 1.0, 0, TREE[2] + 0.35], { s: S_H });
    push('m', m, [TREE[0] + 1.0, 0, TREE[2] + 0.35], { s: S_M });
  } else if (n === 13) {
    // hauling the twin up on two ropes: strain; "hole": it drops in, relief
    const st = 0.1 * Math.sin(t * 6);
    const h: CharSpec = { ...SCOUT_HOLED, eyes: 'line', mouth: 'teeth', brow: -0.5, look: -0.6, armL: 2.0 + st, armR: 1.85 + st, bendL: 15, bendR: 15, lean: 0.18, legL: 0.2, legR: -0.12, sweat: true, headRot: 0.15 };
    const m: CharSpec = { ...MATE_CAP, eyes: 'line', mouth: 'teeth', brow: -0.5, look: -0.6, armL: 2.05 - st, armR: 1.9 - st, bendL: 15, bendR: 15, lean: 0.2, legL: 0.2, legR: -0.1, sweat: true, headRot: -0.13 };
    if (after(t, T.hole)) { set(h, { eyes: 'arc', mouth: 'smile', brow: 0.4, lean: 0, armL: 0.6, armR: 0.5, legL: 0.05, legR: -0.05, headRot: -0.16 }); set(m, { eyes: 'arc', mouth: 'grin', brow: 0.4, lean: 0, armL: 0.5, armR: 0.7, legL: 0.05, legR: -0.05, headRot: 0.16 }); }
    push('h', h, [5.9, hAt(5.9, -22.3), -22.3], { s: S_H });
    push('m', m, [4.55, hAt(4.55, -23.4), -23.4], { s: S_M });
  } else if (n === 16) {
    // by day: up over the bags, crawling out; "day": the bullet kicks the dirt by his boot; "suicide": he slides back in
    const back = sprog(t, T.suicide - 0.1, T.suicide + 0.4);
    const h: CharSpec = { ...SCOUT_HOLED, eyes: 'dot', mouth: 'smile', brow: 0.4, look: 0.3, armL: 1.6, armR: 1.4, bendL: 30, bendR: 20, lean: 0.25, headRot: 0.12 };
    if (after(t, T.day)) set(h, { eyes: 'ring', mouth: 'o', brow: 0.8, sweat: true, lean: -0.05, armL: 2.6, armR: 2.5, headRot: -0.2, look: -0.2 });
    if (after(t, T.suicide)) set(h, { eyes: 'half', mouth: 'squiggle', brow: -0.3, sweat: true, headRot: 0.16, look: 0.5 });
    push('h', h, [0.15, lerp(0.05, -0.85, back), lerp(-0.98, -0.55, back)], { s: S_H });
  } else if (n === 17) {
    // the tunnel: he picks at the clay face, crouched; his mate drags the spoil back; "roots": the roots hang in his face
    const H = tunHead(t);
    const sw = Math.sin(t * 6.5);
    const h: CharSpec = { ...SCOUT_BARE, eyes: 'half', mouth: 'teeth', brow: -0.4, look: 0.6, armR: 1.9 + 0.6 * sw, bendR: 40, armL: 1.6 + 0.4 * sw, bendL: 40, bodyY: 60, lean: 0.12, sweat: true, headRot: 0.12, mud: true };
    if (after(t, T.poppies)) set(h, { eyes: 'dot', mouth: 'smile', brow: 0.3, look: 0.2, headRot: -0.14 });
    if (after(t, T.roots - 0.05)) set(h, { eyes: 'ring', mouth: 'o', brow: 0.6, armR: 0.6, armL: 0.5, headRot: 0.18, look: 0.3 });
    push('h', h, [H - 0.55, CW_.tunY0, -0.42], { s: S_H * 0.86 });
    const m: CharSpec = { ...MATE_CAP, eyes: 'line', mouth: 'line', brow: -0.3, look: -0.6, armL: 1.1, armR: 1.0, bendL: 20, bodyY: 64, lean: -0.15, sweat: true, headRot: -0.12, mud: true };
    push('m', m, [Math.max(CW_.tunX0 + 1.0, H - 2.6), CW_.tunY0, -0.5], { s: S_M * 0.86 });
  } else if (n === 18) {
    // the climb up the ladder inside the halved twin; "open": the slot, "slot": the light on his face
    const y = lerp(-1.2, 3.14, sprog(t, T.climb, T.open - 0.1));
    const ph = Math.sin(t * 8);
    const h: CharSpec = { ...SCOUT_BARE, eyes: 'dot', mouth: 'line', brow: 0.3, look: -0.2, armL: 2.8 + 0.2 * ph, armR: 2.6 - 0.2 * ph, bendL: 25, bendR: 25, legL: 0.2 * ph, legR: -0.2 * ph, headRot: 0.1 };
    if (after(t, T.open - 0.05)) set(h, { armR: 2.9, armL: 0.4, legL: 0.05, legR: -0.05, eyes: 'dot', mouth: 'smile', look: -0.4, headRot: -0.12 });
    if (after(t, T.slot)) set(h, { eyes: 'arc', mouth: 'grin', brow: 0.5, armR: 0.5, headRot: 0.15 });
    push('h', h, [CW_.tree, y, -0.1], { s: S_H, noShadow: true });
  } else if (n === 19 || n === 21 || n === 27) {
    // inside the twin, face in the slot's light
    const h: CharSpec = { ...SCOUT_BARE, eyes: 'dot', mouth: 'line', brow: 0.3, look: 0, armL: 0.4, armR: 0.3, headRot: 0.1 };
    if (n === 19) {
      set(h, { eyes: 'dot', mouth: 'smile', brow: 0.4, armR: lerp(0.3, 2.35, sprog(t, T.raise, T.raise + 0.4)), bendR: 70, armL: lerp(0.4, 2.1, sprog(t, T.raise + 0.1, T.raise + 0.5)), bendL: 70 });
      if (after(t, T.look - 0.05)) set(h, { eyes: 'half', mouth: 'grin', brow: 0.6, headRot: -0.15 });
    } else if (n === 21) {
      set(h, { eyes: 'ring', mouth: 'o', brow: 0.85, sweat: true, armR: 1.2, armL: 1.0, bendR: 40, bendL: 40, lean: -0.1, headRot: -0.2, headDY: -6 });
      if (after(t, T.barkB)) set(h, { eyes: 'dot', mouth: 'squiggle', brow: 0.5, headRot: 0.15, headDY: 0, lean: -0.04 });
    } else {
      set(h, { eyes: 'ring', mouth: 'o', brow: 0.9, sweat: true, armR: 1.6, armL: 1.2, bendR: 60, bendL: 40, headRot: -0.16, headDY: -8, lean: -0.08 });
    }
    add(h, life(t, 0.5, 0.25));
    // smaller inside the tube (and up on the ammunition box), so a 9:16 frame holds head and shoulders
    push('h', h, [IN_POS[0], IN_POS[1] + 0.3, IN_POS[2]], { s: S_H * 0.76, noShadow: true });
  } else if (n === 25) {
    // through the spyglass: gunners lounging at the guns; the cook ladling soup into a mess tin for a short queue
    GUNS.forEach((g, i) => {
      const sp: CharSpec = { ...GUNNER, eyes: 'half', mouth: i ? 'yawn' : 'line', brow: 0, look: 0.3, armL: i ? 2.8 : 0.3, armR: i ? 2.9 : 1.6, bendR: 60, headRot: i ? 0.2 : -0.1 };
      push('g' + i, sp, [g[0] + 2.0, hAt(g[0] + 2.0, g[2] + 1.6), g[2] + 1.6], { s: S_S });
    });
    const c: CharSpec = { ...COOK, eyes: 'arc', mouth: 'smile', brow: 0.3, look: -0.4, armR: 1.9 + 0.3 * Math.sin(t * 5), bendR: 50, armL: 0.4, headRot: 0.14 };
    push('c', c, [KITCHEN[0] + 1.0, hAt(KITCHEN[0] + 1.0, KITCHEN[2] + 0.9), KITCHEN[2] + 0.9], { s: S_S });
    [[-0.2, 1.8], [-0.9, 2.4], [-1.5, 3.0]].forEach(([dx, dz], i) => {
      const q: CharSpec = { ...(i % 2 ? GUNNER : SNIPER), hat: 'cap', hatCol: '#5A5E52', eyes: i ? 'half' : 'dot', mouth: i ? 'line' : 'smile', brow: 0.2, look: 0.6, armR: 1.5, bendR: 60, propR: i === 0 ? 'cup' : undefined, headRot: (i - 1) * 0.12 };
      push('q' + i, q, [KITCHEN[0] + dx, hAt(KITCHEN[0] + dx, KITCHEN[2] + dz), KITCHEN[2] + dz], { s: S_S * 0.97 });
    });
  }
  return A;
}

// the stick's top and the object on it (shot 3), from the scout's raised hands
export const stickTop = (t: number): V3 => { const d = decoy(t); const up = d ? d.up : 0; return [0.6, lerp(0.15, 1.18, up), -0.45]; };
export const _p = prog;
