// Geometry builders for the camouflage-tree short. Everything is built once and cached by key.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { rng, fbm2 } from './nature';
import { TRUNK_V0, TRUNK_VH } from './tex2';

const GEOS = new Map<string, unknown>();
export const memo = <T,>(key: string, make: () => T): T => { if (!GEOS.has(key)) GEOS.set(key, make()); return GEOS.get(key) as T; };
const sm = (x: number) => { const u = Math.min(1, Math.max(0, x)); return u * u * (3 - 2 * u); };

// ---------- the shattered trunk ----------
// u runs round the trunk; u = 0.12 faces +z (the French line, where the knot / crack / scorch are painted), u = 0.62 faces -z.
export const A0 = Math.PI / 2 - 2 * Math.PI * 0.12;
export const angOfU = (u: number) => 2 * Math.PI * u + A0;
export type TrunkP = {
  seed: number; h: number; r0: number; flare: number; lean: [number, number]; spikes: number; y0?: number; cols?: number; dy?: number;
  hole?: { u: number; y: number; hu: number; hy: number }; half?: boolean; radius?: number; noTop?: boolean; noise?: number;
  pad?: { u: number; y: number; r: number }; // force the bark to a known radius round the slot, so the cameras can sit on it
};
export const trunkRadius = (P: TrunkP, a: number, y: number) => {
  if (P.radius) return P.radius;
  const yy = Math.max(0, y);
  const base = P.r0 * (1 - 0.28 * Math.min(1, yy / P.h)) + P.flare * Math.exp(-yy / 0.45);
  const buttress = P.flare * 0.9 * Math.pow(Math.max(0, Math.sin(5 * a + P.seed)), 2) * Math.exp(-yy / 0.3);
  const n = (P.noise ?? 0.07) * (fbm2(Math.cos(a) * 1.6 + P.seed, Math.sin(a) * 1.6 + y * 1.1, 3) - 0.5) * 2;
  let rr = (base + buttress) * (1 + n);
  if (P.pad) {
    let da = Math.abs(a - angOfU(P.pad.u)) % (2 * Math.PI); if (da > Math.PI) da = 2 * Math.PI - da;
    const w = sm(1 - da / 0.55) * sm(1 - Math.abs(y - P.pad.y) / 0.35);
    rr += (P.pad.r - rr) * w;
  }
  return rr;
};
export const trunkLean = (P: TrunkP, y: number): [number, number] => { const k = Math.pow(Math.max(0, y) / P.h, 1.4); return [P.lean[0] * k, P.lean[1] * k]; };
// top of the trunk at angle u: a jagged crown of splinters
const topAt = (P: TrunkP, u: number, spk: { c: number; w: number; h: number }[]) => {
  let m = 0;
  for (const s of spk) { const d = Math.min(Math.abs(u - s.c), 1 - Math.abs(u - s.c)); m = Math.max(m, s.h * Math.max(0, 1 - d / s.w)); }
  return P.h - 0.95 + m + 0.08 * fbm2(u * 31, P.seed, 2);
};
export const trunkGeo = (key: string, P: TrunkP) => memo('trunk' + key, () => {
  const r = rng(P.seed);
  const cols = P.cols ?? 64;
  const spk = Array.from({ length: P.spikes }, () => ({ c: r(), w: 0.03 + r() * 0.07, h: 0.35 + r() * 0.75 }));
  const y0 = P.y0 ?? -0.3;
  let ys: number[] = [];
  const top = P.noTop ? P.h : P.h + 0.2;
  for (let y = y0; y < top + 0.001; y += P.dy ?? 0.1) ys.push(y);
  if (P.hole) ys.push(P.hole.y - P.hole.hy, P.hole.y + P.hole.hy);
  ys.sort((a, b) => a - b); ys = ys.filter((y, i) => i === 0 || y - ys[i - 1] > 0.012);
  const pos: number[] = [], uv: number[] = [], idx: number[] = [];
  const R = ys.length;
  for (let j = 0; j < R; j++) for (let i = 0; i <= cols; i++) {
    const u = i / cols, a = angOfU(u);
    let y = ys[j];
    let rr = trunkRadius(P, a, y);
    if (!P.radius && !P.noTop) {
      const yt = topAt(P, u % 1, spk);
      rr *= 1 - 0.6 * sm((y - (yt - 0.45)) / 0.45);
      if (y > yt) y = yt;
    }
    const [lx, lz] = trunkLean(P, y);
    pos.push(lx + Math.cos(a) * rr, y, lz + Math.sin(a) * rr);
    uv.push(u, (y - TRUNK_V0) / TRUNK_VH);
  }
  for (let j = 0; j < R - 1; j++) for (let i = 0; i < cols; i++) {
    const uc = (i + 0.5) / cols, yc = (ys[j] + ys[j + 1]) / 2;
    if (P.hole && Math.abs(uc - P.hole.u) < P.hole.hu && Math.abs(yc - P.hole.y) < P.hole.hy) continue;
    if (P.half && Math.sin(angOfU(uc)) > 0.001) continue;
    const a = j * (cols + 1) + i, b = a + 1, c = a + cols + 1, d = c + 1;
    idx.push(a, c, b, b, c, d);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx); g.computeVertexNormals();
  return g;
});
// the slot's edges in the hollow twin: a short box tunnel between the bark and the steel
export const slotFrame = (key: string, P: TrunkP, inner: number) => memo('slotf' + key, () => {
  const h = P.hole!; const parts: THREE.BufferGeometry[] = [];
  const a0 = angOfU(h.u - h.hu), a1 = angOfU(h.u + h.hu);
  const rOut = trunkRadius(P, angOfU(h.u), h.y) + 0.03;
  const quad = (p: THREE.Vector3[]) => { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p.flatMap((v) => [v.x, v.y, v.z]), 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 1, 0, 1, 1, 0, 1], 2)); g.setIndex([0, 1, 2, 0, 2, 3]); g.computeVertexNormals(); return g; };
  const [lx, lz] = trunkLean(P, h.y);
  const V = (a: number, rr: number, y: number) => new THREE.Vector3(lx + Math.cos(a) * rr, y, lz + Math.sin(a) * rr);
  const yb = h.y - h.hy, yt = h.y + h.hy;
  parts.push(quad([V(a0, inner, yb), V(a1, inner, yb), V(a1, rOut, yb), V(a0, rOut, yb)]));
  parts.push(quad([V(a0, rOut, yt), V(a1, rOut, yt), V(a1, inner, yt), V(a0, inner, yt)]));
  parts.push(quad([V(a0, inner, yt), V(a0, inner, yb), V(a0, rOut, yb), V(a0, rOut, yt)]));
  parts.push(quad([V(a1, rOut, yt), V(a1, rOut, yb), V(a1, inner, yb), V(a1, inner, yt)]));
  return mergeGeometries(parts)!;
});

// a tapered, knobbly limb swept along a curve, ending in a broken jagged tip
export const limbGeo = (key: string, pts: [number, number, number][], r0: number, r1: number, seed: number, vOff = 0.3) => memo('limb' + key, () => {
  const curve = new THREE.CatmullRomCurve3(pts.map((p) => new THREE.Vector3(...p)));
  const segs = 24, rad = 10; const L = curve.getLength();
  const pos: number[] = [], uv: number[] = [], idx: number[] = [];
  const frames = curve.computeFrenetFrames(segs, false);
  const r = rng(seed);
  const jag = Array.from({ length: rad + 1 }, () => r());
  for (let j = 0; j <= segs; j++) {
    const s = j / segs; const c = curve.getPointAt(s);
    const N = frames.normals[j], B = frames.binormals[j];
    for (let i = 0; i <= rad; i++) {
      const a = (i / rad) * Math.PI * 2;
      let rr = (r0 + (r1 - r0) * s) * (1 + 0.12 * (fbm2(i * 0.7 + seed, s * 6, 2) - 0.5));
      let cc = c.clone();
      if (j === segs) { rr *= 0.35 + 0.6 * jag[i % rad]; cc = curve.getPointAt(1).add(curve.getTangentAt(1).multiplyScalar(-0.06 + 0.12 * jag[i % rad])); }
      pos.push(cc.x + (Math.cos(a) * N.x + Math.sin(a) * B.x) * rr, cc.y + (Math.cos(a) * N.y + Math.sin(a) * B.y) * rr, cc.z + (Math.cos(a) * N.z + Math.sin(a) * B.z) * rr);
      uv.push(i / rad * 0.25, vOff + s * L * 0.12);
    }
  }
  for (let j = 0; j < segs; j++) for (let i = 0; i < rad; i++) { const a = j * (rad + 1) + i, b = a + 1, c2 = a + rad + 1, d = c2 + 1; idx.push(a, b, c2, b, d, c2); }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx); g.computeVertexNormals(); return g;
});
// the jagged cap of pale splintered wood inside the broken crown
export const crownCap = (key: string, P: TrunkP) => memo('cap' + key, () => {
  const y = P.h - 0.95, n = 40, pos: number[] = [0, y + 0.15, 0], uv: number[] = [0.5, 0.5], idx: number[] = [];
  const r = rng(P.seed + 5);
  for (let i = 0; i <= n; i++) { const a = angOfU(i / n), rr = trunkRadius(P, a, y) * 0.93; const [lx, lz] = trunkLean(P, y); pos.push(lx + Math.cos(a) * rr, y + (r() - 0.5) * 0.12, lz + Math.sin(a) * rr); uv.push(0.5 + Math.cos(a) * 0.5, 0.5 + Math.sin(a) * 0.5); }
  for (let i = 1; i <= n; i++) idx.push(0, i + 1, i);
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx); g.computeVertexNormals(); return g;
});

// ---------- sandbags: pillow boxes ----------
export const sandbagGeo = () => memo('sandbag', () => {
  const g = new THREE.BoxGeometry(1, 1, 1, 8, 3, 5);
  const p = g.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < p.count; i++) {
    let x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    const nx = 2 * x, ny = 2 * y, nz = 2 * z;
    const e = Math.pow(Math.max(Math.abs(nx), Math.abs(nz) * 0.9), 3);
    y *= 1 - 0.5 * e;
    x *= 1 + 0.05 * (1 - ny * ny); z *= 1 + 0.12 * (1 - ny * ny);
    // the tied end is pinched
    if (nx > 0.7) { const k = (nx - 0.7) / 0.3; y *= 1 - 0.35 * k; z *= 1 - 0.3 * k; }
    p.setXYZ(i, x, y, z);
  }
  g.computeVertexNormals(); return g;
});

// ---------- wire ----------
export const tubeMerge = (paths: THREE.Vector3[][], r: number, segPerM = 14) => {
  const parts: THREE.BufferGeometry[] = [];
  for (const pts of paths) {
    if (pts.length < 2) continue;
    const c = new THREE.CatmullRomCurve3(pts); const L = c.getLength();
    parts.push(new THREE.TubeGeometry(c, Math.max(2, Math.ceil(L * segPerM)), r, 3, false));
  }
  return mergeGeometries(parts)!;
};
// a belt of barbed wire: screw pickets in two rows, three strands each, criss-cross aprons, a concertina coil between
export type WireBelt = { x0: number; x1: number; zA: number; zB: number; seed: number; yAt: (x: number, z: number) => number; r?: number };
export const wireBelt = (key: string, W: WireBelt) => memo('wire' + key, () => {
  const r = rng(W.seed);
  const pick: { x: number; z: number; h: number; lx: number; lz: number }[] = [];
  const rowsZ = [W.zA, W.zB];
  for (const z0 of rowsZ) for (let x = W.x0; x <= W.x1; x += 2.4 + r() * 0.6) {
    if (r() < 0.05) continue; // a picket blown away
    pick.push({ x: x + (r() - 0.5) * 0.3, z: z0 + (r() - 0.5) * 0.3, h: 1.0 + r() * 0.25, lx: (r() - 0.5) * 0.25, lz: (r() - 0.5) * 0.2 });
  }
  const top = (p: typeof pick[0], k: number) => new THREE.Vector3(p.x + p.lx * k, W.yAt(p.x, p.z) + p.h * k, p.z + p.lz * k);
  const strands: THREE.Vector3[][] = [];
  const rows = [pick.filter((p) => Math.abs(p.z - W.zA) < 0.5), pick.filter((p) => Math.abs(p.z - W.zB) < 0.5)];
  for (const row of rows) for (const k of [0.3, 0.62, 0.95]) for (let i = 0; i < row.length - 1; i++) {
    if (r() < 0.07) continue; // cut by shellfire
    const a = top(row[i], k), b = top(row[i + 1], k); const m = a.clone().lerp(b, 0.5); m.y -= 0.06 + r() * 0.12;
    strands.push([a, m, b]);
  }
  // criss-cross between the rows
  for (let i = 0; i < Math.min(rows[0].length, rows[1].length) - 1; i++) {
    strands.push([top(rows[0][i], 0.95), top(rows[1][i + 1], 0.3)]);
    strands.push([top(rows[1][i], 0.95), top(rows[0][i + 1], 0.3)]);
  }
  // concertina: a loose coil running between the rows, sagging where it was trampled
  const coil: THREE.Vector3[] = []; const zc = (W.zA + W.zB) / 2;
  for (let x = W.x0; x <= W.x1; x += 0.06) {
    const ph = (x / 0.34) * Math.PI * 2, R = 0.38 * (0.75 + 0.25 * Math.sin(x * 0.4 + W.seed)); const sag = 0.6 + 0.4 * Math.sin(x * 0.23 + W.seed * 2);
    coil.push(new THREE.Vector3(x + Math.sin(ph) * 0.05, W.yAt(x, zc) + R * sag * (1 + Math.cos(ph)), zc + Math.sin(ph) * R));
  }
  for (let i = 0; i < coil.length; i += 300) strands.push(coil.slice(Math.max(0, i - 1), i + 300));
  const wr = W.r ?? 0.005;
  const wire = tubeMerge(strands, wr, 10);
  // barbs: little crossed spikes along the straight strands
  const barbs: THREE.Matrix4[] = []; const ob = new THREE.Object3D();
  for (const s of strands.slice(0, strands.length - Math.ceil(coil.length / 300))) {
    const c = new THREE.CatmullRomCurve3(s); const L = c.getLength();
    for (let d = 0.08; d < L; d += 0.14) { const p = c.getPointAt(d / L); ob.position.copy(p); ob.rotation.set(r() * 6, r() * 6, r() * 6); ob.scale.setScalar(1); ob.updateMatrix(); barbs.push(ob.matrix.clone()); }
  }
  const posts = pick.map((p) => ({ base: new THREE.Vector3(p.x, W.yAt(p.x, p.z) - 0.05, p.z), top: top(p, 1.0) }));
  return { wire, barbs, posts };
});
export const barbGeo = () => memo('barb', () => { const a = new THREE.BoxGeometry(0.045, 0.004, 0.004); const b = new THREE.BoxGeometry(0.004, 0.045, 0.004); b.rotateX(0.6); return mergeGeometries([a, b])!; });
// a screw picket: a rod with a corkscrew foot and three eyelets
export const picketGeo = () => memo('picket', () => {
  const rod = new THREE.CylinderGeometry(0.011, 0.013, 1, 6); rod.translate(0, 0.5, 0);
  const eyes = [0.3, 0.62, 0.95].map((y) => { const t = new THREE.TorusGeometry(0.025, 0.006, 4, 8); t.translate(0.03, y, 0); return t; });
  return mergeGeometries([rod, ...eyes].map((g) => g.index ? g.toNonIndexed() : g))!;
});

// ---------- the Adrian helmet (3D: flies off in shot 1, hangs on pegs in shot 2) ----------
export const adrianGeo = () => memo('adrian', () => {
  // dome + brim lathe (profile in metres), a comb ridge on top, the grenade badge as a small plate
  const prof: THREE.Vector2[] = [];
  for (let i = 0; i <= 14; i++) { const a = (i / 14) * Math.PI / 2; prof.push(new THREE.Vector2(Math.sin(a) * 0.105 + 0.0001, Math.cos(a) * 0.1 + 0.03)); }
  prof.reverse();
  prof.push(new THREE.Vector2(0.112, 0.028), new THREE.Vector2(0.16, 0.012), new THREE.Vector2(0.172, 0.0), new THREE.Vector2(0.168, -0.008), new THREE.Vector2(0.11, 0.012));
  const lathe = new THREE.LatheGeometry(prof, 32); lathe.scale(0.92, 1, 1.12);
  const comb = new THREE.BoxGeometry(0.012, 0.03, 0.2, 1, 1, 6); const cp = comb.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < cp.count; i++) { const z = cp.getZ(i); cp.setY(i, cp.getY(i) + 0.125 - 400 * Math.pow(z * 0.5, 2) * 0.9); } comb.computeVertexNormals();
  return mergeGeometries([lathe.toNonIndexed(), comb.toNonIndexed()])!;
});
// the coal-scuttle Stahlhelm
export const stahlGeo = () => memo('stahl', () => {
  const prof: THREE.Vector2[] = [];
  for (let i = 0; i <= 12; i++) { const a = (i / 12) * Math.PI / 2; prof.push(new THREE.Vector2(Math.sin(a) * 0.11 + 0.0001, Math.cos(a) * 0.1 + 0.05)); }
  prof.reverse(); prof.push(new THREE.Vector2(0.118, 0.04), new THREE.Vector2(0.13, -0.02), new THREE.Vector2(0.145, -0.06), new THREE.Vector2(0.14, -0.065), new THREE.Vector2(0.11, 0.0));
  const g = new THREE.LatheGeometry(prof, 28); g.scale(1, 1, 1.15); return g;
});

// a spoked wooden wheel (field guns, the kitchen, the limber)
export const wheelGeo = (R: number, spokes = 12) => memo('wheel' + R + spokes, () => {
  const parts: THREE.BufferGeometry[] = [];
  const tyre = new THREE.TorusGeometry(R, 0.035, 6, 36); parts.push(tyre.toNonIndexed());
  const felloe = new THREE.TorusGeometry(R - 0.05, 0.03, 5, 36); felloe.scale(1, 1, 1.4); parts.push(felloe.toNonIndexed());
  const hub = new THREE.CylinderGeometry(0.09, 0.11, 0.22, 12); hub.rotateX(Math.PI / 2); parts.push(hub.toNonIndexed());
  for (let i = 0; i < spokes; i++) { const s = new THREE.CylinderGeometry(0.018, 0.024, R - 0.1, 6); s.translate(0, (R - 0.1) / 2 + 0.06, 0); s.rotateZ((i / spokes) * Math.PI * 2); parts.push(s.toNonIndexed()); }
  return mergeGeometries(parts)!;
});

// a camouflage net sagging between four poles
export const netGeo = (w: number, d: number, sag: number, seed: number) => memo('net' + w + d + seed, () => {
  const g = new THREE.PlaneGeometry(w, d, 16, 12); g.rotateX(-Math.PI / 2);
  const p = g.attributes.position as THREE.BufferAttribute; const r = rng(seed);
  for (let i = 0; i < p.count; i++) { const x = p.getX(i) / (w / 2), z = p.getZ(i) / (d / 2); p.setY(i, -sag * (1 - x * x) * (1 - z * z) - 0.2 * Math.max(Math.abs(x), Math.abs(z)) ** 6 * 2 + (r() - 0.5) * 0.08); }
  g.computeVertexNormals(); return g;
});

// a ruined wall: an extruded outline with a jagged top and window / door holes (UVs in metres)
export const ruinWallGeo = (key: string, w: number, h: number, seed: number, holes: [number, number, number, number, boolean?][], thick = 0.5, gable = 0) => memo('ruin' + key, () => {
  const r = rng(seed); const s = new THREE.Shape();
  s.moveTo(0, 0); s.lineTo(w, 0);
  const n = Math.max(4, Math.round(w * 1.5));
  for (let i = n; i >= 0; i--) {
    const x = (i / n) * w; const gb = gable ? gable * (1 - Math.abs(x / w - 0.5) * 2) : 0;
    const broken = 0.66 + 0.34 * Math.abs(Math.sin(i * 1.7 + seed)) * (0.6 + 0.4 * r());
    s.lineTo(x, Math.max(0.6, (h + gb) * broken + (r() - 0.5) * 0.4));
  }
  s.closePath();
  for (const [x, y, hw, hh, arch] of holes) {
    const p = new THREE.Path(); p.moveTo(x, y); p.lineTo(x + hw, y); p.lineTo(x + hw, y + hh);
    if (arch) p.absarc(x + hw / 2, y + hh, hw / 2, 0, Math.PI, false); else p.lineTo(x, y + hh);
    p.lineTo(x, y); s.holes.push(p);
  }
  const g = new THREE.ExtrudeGeometry(s, { depth: thick, bevelEnabled: false, curveSegments: 6 });
  return g;
});
