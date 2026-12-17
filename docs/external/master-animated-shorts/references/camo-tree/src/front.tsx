// FRONT: the French trench (z 0), no-man's-land with its craters, poppies and wire, the one dead tree (and its iron twin),
// their dead tree, the German line (z -56) with the sniper's plate, their guns under nets, their field kitchen, a ruined village,
// skeleton tree lines, a balloon over the French rear, far ridges. Sets brief:
//  1. what happened: two years of shelling flattened everything taller than a man; only stumps and one dead tree are left.
//  2. who lives here: men in holes, ours and theirs, 55 m apart, each side watching the other's every stick.
//  3. season: late spring, 1916: poppies and tired grass on the churned clay, rainwater in the shell holes.
//  4. the joke: a chalk tally of lost helmets, and a row of holed helmets hanging under it.
import React, { useMemo } from 'react';
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { rng, fbm2, makeGrass } from './nature';
import { V3, T, TREE, TREE_H, SLOT_Y, THEIRS, THEIR_RY, GER, LOOP, GUNS, KITCHEN, shotNo, isTwin, realFall, twinUp, tri, clamp, sprog, prog, lerp, camAt, povOf, where } from './cues';
import { trunkGeo, limbGeo, crownCap, slotFrame, sandbagGeo, wireBelt, barbGeo, picketGeo, adrianGeo, stahlGeo, wheelGeo, netGeo, ruinWallGeo, memo, TrunkP } from './geo';
import { sackTex, wickerTex, plankTex, mudTex, fieldTex, barkTrunkTex, barkTwinTex, ironTex, steelTex, poppyTex, puffTex, netTex, boardTex, eyeTex, ct } from './tex2';
// petal colour across the bowl (u round, v out): a black blotch at the base of each petal, scarlet going crimson at the rim
const petalTex = () => ct('petal', 256, 64, (g, r) => {
  const gr = g.createLinearGradient(0, 0, 0, 64); gr.addColorStop(0, '#1A0808'); gr.addColorStop(0.22, '#2A0A08'); gr.addColorStop(0.32, '#D8281C'); gr.addColorStop(0.8, '#E8402A'); gr.addColorStop(1, '#A8140E');
  g.fillStyle = gr; g.fillRect(0, 0, 256, 64);
  g.strokeStyle = 'rgba(120,10,8,0.35)'; for (let i = 0; i < 60; i++) { const x = r() * 256; g.lineWidth = 1 + r() * 1.5; g.beginPath(); g.moveTo(x, 14); g.lineTo(x + (r() - 0.5) * 8, 64); g.stroke(); }
  g.fillStyle = 'rgba(255,120,90,0.18)'; for (let i = 0; i < 4; i++) g.fillRect(i * 64 + 26, 20, 12, 44);
});
import { tm, stoneTex, tileTex, gunTex, canvasTex, rustTex, bluedTex, stockTex, timberTex, splinterTex, sackGTex, tinTex, ringsTex } from './tex3';

const sm = (x: number) => { const u = clamp(x); return u * u * (3 - 2 * u); };

// ---------- the trees ----------
export const TREE_P: TrunkP = { seed: 11, h: TREE_H, r0: 0.53, flare: 0.24, lean: [0, 0], spikes: 5, pad: { u: 0.62, y: SLOT_Y, r: 0.43 } };
export const TWIN_P: TrunkP = { ...TREE_P, hole: { u: 0.62, y: SLOT_Y, hu: 0.034, hy: 0.04 } };
export const INNER_P: TrunkP = { ...TWIN_P, radius: 0.36, noTop: true, h: 5.1, y0: -0.3 };
export const THEIR_P: TrunkP = { seed: 23, h: 6.1, r0: 0.5, flare: 0.26, lean: [0, 0], spikes: 6, pad: { u: 0.12, y: 4.3, r: 0.44 }, hole: { u: 0.12, y: 4.3, hu: 0.045, hy: 0.05 } };
export const THEIR_IN: TrunkP = { ...THEIR_P, radius: 0.36, noTop: true, h: 5.0 };
type Limb = [string, [number, number, number][], number, number];
export const LIMBS_OURS: Limb[] = [
  ['crow', [[-0.3, 4.1, 0], [-0.9, 4.32, -0.03], [-1.5, 4.62, 0.0], [-2.15, 4.98, 0.06]], 0.12, 0.035],
  ['stub', [[0.3, 3.5, 0.04], [0.7, 3.8, 0.12], [1.05, 4.18, 0.1]], 0.09, 0.035],
  ['front', [[0.05, 2.2, 0.32], [0.15, 2.42, 0.62], [0.2, 2.5, 0.84]], 0.08, 0.04],
  ['high', [[-0.2, 5.25, -0.12], [-0.45, 5.65, -0.28], [-0.62, 6.05, -0.36]], 0.075, 0.02],
  ['low', [[0.0, 1.35, -0.36], [0.08, 1.42, -0.62], [0.12, 1.5, -0.8]], 0.07, 0.035],
];
const LIMBS_THEIRS: Limb[] = [
  ['l', [[-0.25, 3.7, 0], [-0.8, 4.0, 0.05], [-1.4, 4.5, 0.1]], 0.1, 0.03],
  ['r', [[0.28, 2.9, 0.0], [0.8, 3.3, -0.1], [1.3, 3.5, -0.15]], 0.09, 0.03],
  ['h', [[0.15, 5.0, 0.1], [0.4, 5.6, 0.2]], 0.07, 0.02],
];
export const CROW_PERCH: V3 = [TREE[0] - 1.1, 4.52, TREE[2] - 0.02];

export const barkMat = (twin: boolean, half = false) => tm(twin ? 'barkTwin' + half : 'barkReal', twin ? barkTwinTex(half) : barkTrunkTex(), { rough: twin ? 0.7 : 0.95, metal: twin ? 0.15 : 0, bump: 3.2 });
const limbMat = (twin: boolean) => tm(twin ? 'limbTwin' : 'limbReal', twin ? barkTwinTex() : barkTrunkTex(), { rough: twin ? 0.7 : 0.95, metal: twin ? 0.15 : 0, bump: 2.5 });

// one shattered tree: the trunk, its limbs, the splintered crown; `twin` makes it the hollow iron copy with the slot
export const DeadTree: React.FC<{ P: TrunkP; limbs: Limb[]; twin: boolean; k: string; twitch?: number; half?: boolean; paintHalf?: boolean; shadow?: boolean }> = ({ P, limbs, twin, k, twitch = 0, half = false, paintHalf = false, shadow = true }) => {
  const trunk = trunkGeo(k + (half ? 'H' : ''), half ? { ...P, half: true } : P);
  const mat = barkMat(twin, paintHalf);
  return (
    <group>
      <mesh geometry={trunk} material={half ? tm('barkHalf' + twin, twin ? barkTwinTex() : barkTrunkTex(), { rough: 0.8, bump: 3, side: THREE.DoubleSide }) : mat} castShadow={shadow} receiveShadow />
      {!half && <mesh geometry={crownCap(k, P)} material={tm('splinter', splinterTex(), { rough: 0.9, bump: 3 })} castShadow={shadow} />}
      {limbs.filter(([n]) => !half || n !== 'front').map(([n, pts, r0, r1], i) => (
        <group key={n} position={pts[0]} rotation={[0, 0, n === 'stub' ? twitch : 0]}>
          <mesh geometry={limbGeo(k + n, pts.map((p) => [p[0] - pts[0][0], p[1] - pts[0][1], p[2] - pts[0][2]] as [number, number, number]), r0, r1, 31 + i * 7)} material={twin ? limbMat(true) : limbMat(false)} castShadow={shadow} receiveShadow />
        </group>
      ))}
    </group>
  );
};

// ---------- terrain ----------
type Cr = [number, number, number, number];
export const CRATERS: Cr[] = (() => {
  const r = rng(99); const out: Cr[] = [];
  let g = 0;
  while (out.length < 64 && g++ < 4000) {
    const x = -44 + r() * 88, z = -3.0 - r() * 51; const R = 1.0 + r() * 2.6, d = 0.3 + r() * 0.35 * R;
    if (Math.hypot(x - TREE[0], z - TREE[2]) < R + 3.2) continue;
    if (Math.hypot(x - THEIRS[0], z - THEIRS[2]) < R + 2.5) continue;
    if (z < -47 && z > -59) continue;
    if (Math.abs(x) < 4.5 && z > -10) continue;
    if (out.some(([a, b, R2]) => Math.hypot(a - x, b - z) < (R + R2) * 0.8)) continue;
    out.push([x, z, R, d]);
  }
  for (let i = 0; i < 26; i++) { const x = -44 + r() * 88, z = -62 - r() * 66, R = 1.2 + r() * 3, d = 0.35 + r() * 0.3 * R; if (Math.hypot(x - KITCHEN[0], z - KITCHEN[2]) < R + 6 || GUNS.some((gp) => Math.hypot(x - gp[0], z - gp[2]) < R + 6)) continue; out.push([x, z, R, d]); }
  return out;
})();
const pp = (z: number) => 0.12 * sm((z + 2.1) / 1.3);      // French parapet mound (z <= -0.66)
const pd = (z: number) => 0.32 * sm((2.7 - z) / 1.2);      // French parados (z >= 0.66)
const gp = (z: number) => 0.35 * sm((-53.6 - z) / 1.2);    // German parapet (z >= -55.34)
const gd = (z: number) => 0.3 * sm((z + 58.4) / 1.2);      // German parados (z <= -56.66)
const crater = (x: number, z: number) => {
  let h = 0;
  for (const [cx, cz, R, d] of CRATERS) {
    const dx = x - cx, dz = z - cz; if (Math.abs(dx) > R * 1.6 || Math.abs(dz) > R * 1.6) continue;
    const r = Math.hypot(dx, dz);
    if (r < R) h -= d * (1 - (r / R) ** 2);
    h += d * 0.32 * Math.exp(-(((r - R) / (0.28 * R)) ** 2));
  }
  return h;
};
export const hAt = (x: number, z: number) => {
  const kF = sm((Math.abs(z) - 0.7) / 3), kG = sm((Math.abs(z - GER.z) - 0.7) / 3);
  let h = kF * kG * (0.45 * (fbm2(x * 0.04 + 3, z * 0.04, 3) - 0.5) + 0.1 * (fbm2(x * 0.4, z * 0.4, 2) - 0.5));
  const xkF = 1 - sm((Math.abs(x) - 16) / 1.5), xkG = 1 - sm((x < -5 ? -x - 30 : x - 20) / 1.5);
  if (z <= -0.66 && z > -2.3) h += pp(z) * xkF;
  if (z >= 0.66 && z < 2.8) h += pd(z) * xkF;
  if (z >= -55.34 && z < -53.4) h += gp(z) * xkG;
  if (z <= -56.66 && z > -58.6) h += gd(z) * xkG;
  h += crater(x, z) * kF * kG;
  h *= sm((Math.hypot(x - TREE[0], z - TREE[2]) - 0.5) / 2.5) * sm((Math.hypot(x - THEIRS[0], z - THEIRS[2]) - 0.5) / 2.5);
  return h;
};
const C = (s: string) => new THREE.Color(s);
const OLIVE = C('#6A6C44'), DRY = C('#8C8258'), MUD = C('#5A4836'), WET = C('#3A2E24'), CHALK = C('#9A9280');
const colAt = (x: number, z: number, y: number) => {
  const n = fbm2(x * 0.09, z * 0.09, 3);
  const c = OLIVE.clone().lerp(DRY, clamp(n * 1.4 - 0.2));
  const churn = 1 - sm((Math.abs(z) - 0.8) / 4) * sm((Math.abs(z - GER.z) - 0.8) / 4);
  c.lerp(MUD, clamp(churn * 0.85 + 0.25 * (fbm2(x * 0.3, z * 0.3, 2) - 0.3)));
  if (y < -0.08) c.lerp(WET, clamp(-y * 1.2)); else if (y > 0.1 && Math.abs(z) > 3) c.lerp(CHALK, clamp((y - 0.1) * 0.8) * 0.5);
  return c;
};
const gridGeo = (key: string, x0: number, x1: number, z0: number, z1: number, dx: number, h: (x: number, z: number) => number, col: (x: number, z: number, y: number) => THREE.Color, uvs = 5) => memo('grid' + key, () => {
  if (z1 < z0) [z0, z1] = [z1, z0];
  const nx = Math.max(1, Math.round((x1 - x0) / dx)), nz = Math.max(1, Math.round((z1 - z0) / dx));
  const pos: number[] = [], cols: number[] = [], uv: number[] = [], idx: number[] = [];
  for (let j = 0; j <= nz; j++) for (let i = 0; i <= nx; i++) {
    const x = x0 + ((x1 - x0) * i) / nx, z = z0 + ((z1 - z0) * j) / nz, y = h(x, z);
    pos.push(x, y, z); const c = col(x, z, y); cols.push(c.r, c.g, c.b); uv.push(x / uvs, z / uvs);
  }
  for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) { const a = j * (nx + 1) + i, b = a + 1, c = a + nx + 1, d = c + 1; idx.push(a, c, b, b, c, d); }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(cols, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx); g.computeVertexNormals(); return g;
});
const NEAR = { x0: -45, x1: 45, z0: -132, z1: 22 };
export const hFar = (x: number, z: number) => {
  const inNear = x > NEAR.x0 + 0.5 && x < NEAR.x1 - 0.5 && z > NEAR.z0 + 0.5 && z < NEAR.z1 - 0.5;
  const d = Math.hypot(x * 0.8, (z + 40) * 0.9);
  let h = 0.9 * (fbm2(x * 0.02, z * 0.02, 3) - 0.5) + 26 * sm((d - 230) / 300) * (0.45 + 0.9 * fbm2(x * 0.005 + 7, z * 0.005, 4));
  // the village sits on a low rise; its ground is flat
  h *= 1 - 0.8 * sm(1 - Math.hypot(x + 10, z + 172) / 45);
  // under the near grids it must sink below the trench floor (-1.8), or it shows as a dark false floor inside the trench
  return inNear ? Math.min(h, hAt(x, z)) - 2.6 : h;
};
const FAR_C = C('#727048'), FAR_D = C('#8A845C'), FAR_W = C('#5E6A44');
const colFar = (x: number, z: number, y: number) => { const n = fbm2(x * 0.012, z * 0.012, 3); return FAR_C.clone().lerp(FAR_D, clamp(n * 1.5 - 0.3)).lerp(FAR_W, clamp(y / 30)); };

const groundMat = () => tm('field', fieldTex(), { vc: true, rough: 0.97, bump: 1.6 });
const Terrain: React.FC = () => (
  <group>
    {/* no-man's-land, ours to theirs, at half-metre resolution */}
    <mesh geometry={gridGeo('nml', NEAR.x0, NEAR.x1, -0.66, -55.34, 0.5, hAt, colAt)} material={groundMat()} receiveShadow />
    {/* behind our trench, and the strips beside it past the traverses */}
    <mesh geometry={gridGeo('rear', NEAR.x0, NEAR.x1, 0.66, NEAR.z1, 0.5, hAt, colAt)} material={groundMat()} receiveShadow />
    <mesh geometry={gridGeo('sideL', NEAR.x0, -16, -0.66, 0.66, 0.5, hAt, colAt)} material={groundMat()} receiveShadow />
    <mesh geometry={gridGeo('sideR', 16, NEAR.x1, -0.66, 0.66, 0.5, hAt, colAt)} material={groundMat()} receiveShadow />
    {/* behind their trench to the guns and the kitchen */}
    <mesh geometry={gridGeo('grear', NEAR.x0, NEAR.x1, -56.66, NEAR.z0, 1.0, hAt, colAt)} material={groundMat()} receiveShadow />
    <mesh geometry={gridGeo('gsideL', NEAR.x0, -30, -55.34, -56.66, 0.5, hAt, colAt)} material={groundMat()} receiveShadow />
    <mesh geometry={gridGeo('gsideR', 20, NEAR.x1, -55.34, -56.66, 0.5, hAt, colAt)} material={groundMat()} receiveShadow />
    {/* everything else out to the ridges */}
    <mesh geometry={gridGeo('far', -700, 700, -760, 640, 7, hFar, colFar, 9)} material={groundMat()} receiveShadow />
    {/* rainwater in the shell holes */}
    {CRATERS.filter((_, i) => i % 3 === 0).map(([x, z, R, d], i) => (
      <mesh key={i} position={[x, -d * 0.62, z]} rotation={[-Math.PI / 2, 0, 0]}>
        <circleGeometry args={[R * Math.sqrt(0.38) * 0.98, 28]} />
        <meshStandardMaterial color="#3E4440" roughness={0.06} metalness={0.2} envMapIntensity={1.4} />
      </mesh>
    ))}
  </group>
);

// ---------- grass, poppies, cornflowers ----------
// a poppy head: four crumpled petals forming an open, lobed bowl around the dark seed head
export const poppyCup = () => memo('poppyCup', () => {
  const segA = 28, segR = 6, pos: number[] = [], uv: number[] = [], idx: number[] = [];
  for (let j = 0; j <= segR; j++) for (let i = 0; i <= segA; i++) {
    const a = (i / segA) * Math.PI * 2, u = j / segR;
    const lobe = 1 + 0.16 * Math.cos(4 * a + 0.4) + 0.05 * Math.sin(9 * a);
    const r = (0.012 + 0.046 * Math.pow(u, 0.8)) * lobe;
    const y = 0.034 * Math.pow(u, 0.7) - 0.01 * u * u * (1 - Math.cos(4 * a + 0.4)) * 0.5 + 0.004 * Math.sin(7 * a) * u;
    pos.push(Math.cos(a) * r, y, Math.sin(a) * r); uv.push(i / segA, u);
  }
  for (let j = 0; j < segR; j++) for (let i = 0; i < segA; i++) { const a = j * (segA + 1) + i, b = a + 1, c = a + segA + 1, d = c + 1; idx.push(a, c, b, b, c, d); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx); g.computeVertexNormals(); return g;
});
const SPOTS: [number, number, number, number][] = [[0.6, -3.2, 4.5, 0.34], [TREE[0], TREE[2] + 2, 7.5, 0.3], [-7, -52.5, 4, 0.06], [THEIRS[0], THEIRS[2], 4, 0.07], [-0.4, 2.6, 3, 0.05]];
const placeNear = (r: () => number): [number, number] | null => {
  const u = r(); let acc = 0;
  for (const [x, z, R, w] of SPOTS) { acc += w; if (u < acc) { const a = r() * 6.283, d = Math.sqrt(r()) * R; return okGround(x + Math.cos(a) * d, z + Math.sin(a) * d); } }
  return okGround(-42 + r() * 84, -2 - r() * 52);
};
const okGround = (x: number, z: number): [number, number] | null => {
  if (Math.abs(z) < 0.75 && Math.abs(x) < 16.6) return null;
  if (z < -55.2 && z > -56.8 && x > -30.6 && x < 20.6) return null;
  if (Math.hypot(x - TREE[0], z - TREE[2]) < 0.62 || Math.hypot(x - THEIRS[0], z - THEIRS[2]) < 0.6) return null;
  const y = hAt(x, z); if (y < -0.32) return null; // drowned crater bottoms
  return [x, z];
};
// keep flowers off the lens: every low outdoor camera position of the cut (shot 1's foreground blur is wanted, so it is left alone)
const lensPath = () => memo('lensPath', () => {
  const out: [number, number][] = [];
  for (let t = 0; t < 72; t += 1 / 15) {
    if (shotNo(t) === 1 || povOf(t)) continue;
    const c = camAt(t); if (where(c.p) !== 'front' || c.p[1] > hAt(c.p[0], c.p[2]) + 1.6) continue;
    out.push([c.p[0], c.p[2]]);
  }
  return out;
});
const nearLens = (x: number, z: number, r = 0.55) => lensPath().some(([px, pz]) => (px - x) ** 2 + (pz - z) ** 2 < r * r);
// the sniper's field of fire: a wedge from the loophole toward the tree (the scope pans about 14 degrees either side)
const inFire = (x: number, z: number, reach = 12) => {
  const dx = x - LOOP[0], dz = z - LOOP[2], s = Math.hypot(dx, dz); if (s > reach || s < 0.01) return false;
  const a0 = Math.atan2(TREE[0] - LOOP[0], TREE[2] - LOOP[2]), a = Math.atan2(dx, dz);
  let d = a - a0; while (d > Math.PI) d -= 2 * Math.PI; while (d < -Math.PI) d += 2 * Math.PI;
  return Math.abs(d) < 0.3 || (s < 1.2 && Math.abs(d) < 0.8);
};
const Vegetation: React.FC = () => {
  const grass = useMemo(() => makeGrass({ n: 70000, seed: 5, place: (r) => { const p = placeNear(r); return p && !inFire(p[0], p[1], 6) ? p : null; }, yAt: hAt, h: [0.12, 0.5], w: [0.012, 0.022], hue: [0.13, 0.24], sat: [0.35, 0.6], lig: [0.26, 0.42], dry: 0.4, bend: 0.4, tuft: [6, 0.12] }), []);
  const grass2 = useMemo(() => makeGrass({ n: 40000, seed: 8, place: (r) => okGround(-44 + r() * 88, -58 - r() * 72), yAt: hAt, h: [0.1, 0.4], w: [0.015, 0.03], hue: [0.13, 0.22], sat: [0.35, 0.55], lig: [0.28, 0.42], dry: 0.45, shadow: false, tuft: [8, 0.2] }), []);
  const flowers = useMemo(() => {
    // poppies: an open red cup with the painted face on top, on a thin hairy stem; a few cornflowers between them
    const r = rng(77); const pts: [number, number, number][] = [];
    while (pts.length < 5200) { const p = placeNear(r); if (p && !inFire(p[0], p[1]) && !nearLens(p[0], p[1])) pts.push([p[0], p[1], 0.22 + r() * 0.42]); }
    const cup = poppyCup();
    const face = new THREE.CircleGeometry(0.05, 12); face.rotateX(-Math.PI / 2); face.translate(0, 0.022, 0);
    const stem = new THREE.CylinderGeometry(0.0035, 0.0045, 1, 4); stem.translate(0, -0.5, 0);
    const mk = (g: THREE.BufferGeometry, m: THREE.Material, stemOnly = false) => {
      const im = new THREE.InstancedMesh(g, m, pts.length); const ob = new THREE.Object3D();
      pts.forEach(([x, z, h], i) => { const rr = rng(i * 13 + 1); ob.position.set(x, hAt(x, z) + h, z); const tx = (rr() - 0.5) * 1.3, tz = (rr() - 0.5) * 1.3, ry = rr() * 6; ob.rotation.set(stemOnly ? tx * 0.2 : tx, ry, stemOnly ? tz * 0.2 : tz); ob.scale.set(1, stemOnly ? h : 1, 1); if (!stemOnly) ob.scale.multiplyScalar(0.7 + rr() * 0.6); ob.updateMatrix(); im.setMatrixAt(i, ob.matrix); });
      im.castShadow = true; im.receiveShadow = true; im.frustumCulled = false; return im;
    };
    const cupM = new THREE.MeshStandardMaterial({ map: petalTex(), color: '#FFFFFF', roughness: 0.55, side: THREE.DoubleSide, emissive: '#3A0404', emissiveIntensity: 0.35 });
    const faceM = new THREE.MeshStandardMaterial({ map: poppyTex(), alphaTest: 0.4, roughness: 0.6, side: THREE.DoubleSide });
    const stemM = new THREE.MeshStandardMaterial({ color: '#5A6A38', roughness: 0.8 });
    const r2 = rng(91); const blue: [number, number][] = []; while (blue.length < 900) { const p = placeNear(r2); if (p && !inFire(p[0], p[1]) && !nearLens(p[0], p[1])) blue.push(p); }
    const bl = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(0.022, 0), new THREE.MeshStandardMaterial({ color: '#4A6AD8', roughness: 0.6 }), blue.length); const ob = new THREE.Object3D();
    blue.forEach(([x, z], i) => { ob.position.set(x, hAt(x, z) + 0.15 + (i % 7) * 0.03, z); ob.updateMatrix(); bl.setMatrixAt(i, ob.matrix); });
    return [mk(cup, cupM), mk(face, faceM), mk(stem, stemM, true), bl];
  }, []);
  return (<>{[grass, grass2, ...flowers].map((o, i) => <primitive key={i} object={o} />)}</>);
};

// ---------- trenches ----------
// s = +1 for ours (the enemy is at -z), -1 for theirs (the enemy is at +z); zc = trench centre line
type TrP = { k: string; s: 1 | -1; zc: number; x0: number; x1: number; german: boolean; gap?: (x: number, y: number) => boolean };
const P: React.FC<{ p: V3; r?: V3; w: number; h: number; m: THREE.Material; cast?: boolean }> = ({ p, r = [0, 0, 0], w, h, m, cast }) => (
  <mesh position={p} rotation={r} material={m} receiveShadow castShadow={cast}><planeGeometry args={[w, h]} /></mesh>
);
const bagsFor = (T_: TrP) => memo('bags' + T_.k, () => {
  const r = rng(T_.k.length * 31 + 7); const out: { m: THREE.Matrix4; c: THREE.Color }[] = []; const ob = new THREE.Object3D();
  const add = (x: number, y: number, z: number, ry: number, sc = 1) => {
    if (T_.gap && T_.gap(x, y)) return;
    ob.position.set(x, y, z); ob.rotation.set((r() - 0.5) * 0.06, ry + (r() - 0.5) * 0.12, (r() - 0.5) * 0.08); ob.scale.set(0.58 * sc, 0.17, 0.32); ob.updateMatrix();
    const c = new THREE.Color(T_.german ? '#C8C8B0' : '#E0D4B8').offsetHSL((r() - 0.5) * 0.04, (r() - 0.5) * 0.1, (r() - 0.5) * 0.22);
    out.push({ m: ob.matrix.clone(), c });
  };
  const L = T_.german ? 4 : 3;
  for (let l = 0; l < L; l++) {
    const zs = l < L - 1 ? [-0.86, -1.22] : [-0.95];
    for (const zl of zs) for (let x = T_.x0 - 0.3 + (l % 2) * 0.28; x < T_.x1 + 0.3; x += 0.56) {
      const z = T_.zc + T_.s * (zl - l * 0.03); const y = hAt(x, z) + 0.075 + l * 0.152;
      add(x, y, z, Math.PI / 2 * 0 + (r() < 0.12 ? Math.PI : 0));
    }
  }
  // parados: one row
  for (let x = T_.x0; x < T_.x1; x += 0.6) { const z = T_.zc + T_.s * 1.25; add(x, hAt(x, z) + 0.07, z, 0); }
  // traverses at both ends: walls of bags from the floor up
  for (const xe of [T_.x0 - 0.18, T_.x1 + 0.18]) for (let l = 0; l < 14; l++) for (let zl = -0.5; zl <= 0.51; zl += 0.5) add(xe, -1.72 + l * 0.152, T_.zc + zl + (l % 2) * 0.12, Math.PI / 2);
  return out;
});
const Bags: React.FC<{ T_: TrP }> = ({ T_ }) => {
  const im = useMemo(() => {
    const L = bagsFor(T_); const m = new THREE.InstancedMesh(sandbagGeo(), tm('sack' + T_.german, T_.german ? sackGTex() : sackTex(), { rough: 0.95, bump: 2.5 }), L.length);
    L.forEach((b, i) => { m.setMatrixAt(i, b.m); m.setColorAt(i, b.c); }); m.castShadow = true; m.receiveShadow = true; return m;
  }, [T_]);
  return <primitive object={im} />;
};
const duckGeo = () => memo('duck', () => {
  const parts: THREE.BufferGeometry[] = [];
  const st = new THREE.BoxGeometry(1.2, 0.05, 0.06); for (const z of [-0.22, 0.22]) { const g = st.clone(); g.translate(0, 0, z); parts.push(g); }
  for (let i = 0; i < 10; i++) { const g = new THREE.BoxGeometry(0.075, 0.025, 0.6); g.translate(-0.54 + i * 0.12, 0.035, 0); parts.push(g); }
  return mergeGeometries(parts.map((g) => g.toNonIndexed()))!;
});
const Trench: React.FC<{ T_: TrP }> = ({ T_ }) => {
  const { s, zc, x0, x1 } = T_; const L = x1 - x0, xm = (x0 + x1) / 2; const ry = s > 0 ? 0 : Math.PI;
  const plank = (k: string, w: number, h: number) => tm('plank' + k, plankTex(), { rough: 0.85, bump: 2.5, rep: [w / 2, h / 0.25] });
  const top = T_.german ? 0.35 : 0.12;
  const posts = useMemo(() => { const out: number[] = []; for (let x = x0 + 0.4; x < x1; x += 1.6) out.push(x); return out; }, [x0, x1]);
  return (
    <group>
      <P p={[xm, -1.8, zc + s * 0.2]} r={[-Math.PI / 2, 0, 0]} w={L} h={0.94} m={tm('mud', mudTex(), { rough: 0.6, bump: 2, rep: [L / 2.5, 0.4] })} />
      {Array.from({ length: Math.floor(L / 1.25) }, (_, i) => (
        <mesh key={i} geometry={duckGeo()} material={tm('duckM', plankTex('duckp', '#6E5A44'), { rough: 0.8, bump: 2 })} position={[x0 + 0.7 + i * 1.25, -1.77 + 0.015 * Math.sin(i * 3.1), zc + s * 0.22]} rotation={[0, (i % 3 - 1) * 0.03, (i % 2 - 0.5) * 0.02]} receiveShadow castShadow />
      ))}
      {/* the fire step: riser and tread */}
      <P p={[xm, -1.26, zc - s * 0.26]} r={[0, ry, 0]} w={L} h={1.08} m={plank('riser', L, 1.08)} />
      <P p={[xm, -0.72, zc - s * 0.46]} r={[-Math.PI / 2, 0, 0]} w={L} h={0.4} m={plank('tread', L, 0.4)} />
      {/* wicker revetment: front wall above the step, rear wall full height */}
      <P p={[xm, (-0.72 + top) / 2, zc - s * 0.66]} r={[0, ry, 0]} w={L} h={top + 0.72} m={tm('wickF', wickerTex(), { rough: 0.9, bump: 3.5, rep: [L / 1.2, (top + 0.72) / 1.2] })} />
      <P p={[xm, -0.75, zc + s * 0.66]} r={[0, ry + Math.PI, 0]} w={L} h={2.1} m={tm('wickR', wickerTex(), { rough: 0.9, bump: 3.5, rep: [L / 1.2, 2.1 / 1.2] })} />
      {posts.map((x) => (
        <group key={x}>
          <mesh position={[x, -0.8, zc - s * 0.64]} material={tm('timber', timberTex(), { rough: 0.85 })} castShadow receiveShadow><boxGeometry args={[0.08, 1.9, 0.06]} /></mesh>
          <mesh position={[x + 0.3, -0.75, zc + s * 0.64]} material={tm('timber', timberTex(), { rough: 0.85 })} castShadow receiveShadow><boxGeometry args={[0.08, 2.1, 0.06]} /></mesh>
        </group>
      ))}
      <Bags T_={T_} />
    </group>
  );
};
export const OUR_TR: TrP = { k: 'ours', s: 1, zc: 0, x0: -16, x1: 16, german: false };
const GAP = (x: number, y: number) => Math.abs(x - LOOP[0]) < 0.42 && y > 0.36 && y < 0.95;
export const THEIR_TR: TrP = { k: 'theirs', s: -1, zc: GER.z, x0: -30, x1: 20, german: true, gap: GAP };

// ---------- trench furniture ----------
const sign = (k: string, txt: string, w = 0.62, h = 0.3) => tm('sign' + k, boardTex(k, [{ t: txt, size: 58, y: 128 }], { w: 512, h: 248 }), { rough: 0.8, bump: 1.2 });
const Helmet: React.FC<{ p: V3; r?: V3; s?: number; holes?: boolean }> = ({ p, r = [0, 0, 0], s = 1, holes = true }) => (
  <group position={p} rotation={r} scale={s}>
    <mesh geometry={adrianGeo()} material={tm('adrian', gunTex('adrian', '#7C8DA6'), { rough: 0.5, metal: 0.4, bump: 1.4 })} castShadow receiveShadow />
    {holes && <mesh position={[0.03, 0.1, 0.07]} rotation={[-0.6, 0, 0]}><circleGeometry args={[0.011, 8]} /><meshBasicMaterial color="#0A0806" /></mesh>}
  </group>
);
export { Helmet };
const Crate: React.FC<{ p: V3; r?: number; s?: V3; txt?: string }> = ({ p, r = 0, s = [0.6, 0.32, 0.36], txt }) => (
  <group position={p} rotation={[0, r, 0]}>
    <mesh material={tm('crate', plankTex('crate', '#8A7050', 256, 128), { rough: 0.8, bump: 2.5 })} castShadow receiveShadow><boxGeometry args={s} /></mesh>
    {txt && <mesh position={[0, 0, s[2] / 2 + 0.002]} material={tm('ct' + txt, boardTex('c' + txt, [{ t: txt, size: 70, y: 128, col: '#1A1A1A' }], { w: 512, h: 256, bg: 'rgba(0,0,0,0)' }), { transparent: true, rough: 0.9, noBump: true })}><planeGeometry args={[s[0] * 0.9, s[1] * 0.6]} /></mesh>}
  </group>
);
// a Lebel rifle with its long needle bayonet
const Rifle: React.FC<{ p: V3; r: V3; bayonet?: boolean; scope?: boolean }> = ({ p, r, bayonet, scope }) => (
  <group position={p} rotation={r}>
    <mesh position={[0, 0, 0.32]} material={tm('stock', stockTex(), { rough: 0.55, bump: 1 })} castShadow><boxGeometry args={[0.04, 0.06, 0.64]} /></mesh>
    <mesh position={[0, -0.02, -0.06]} material={tm('stock', stockTex(), { rough: 0.55, bump: 1 })} castShadow><boxGeometry args={[0.035, 0.1, 0.18]} /></mesh>
    <mesh position={[0, 0.03, -0.25]} rotation={[Math.PI / 2, 0, 0]} material={tm('blued', bluedTex(), { rough: 0.35, metal: 0.8, noBump: true })} castShadow><cylinderGeometry args={[0.009, 0.011, 1.1, 8]} /></mesh>
    <mesh position={[0.03, 0.05, 0.02]} rotation={[0, 0, Math.PI / 2]} material={tm('blued', bluedTex(), { rough: 0.35, metal: 0.8, noBump: true })}><cylinderGeometry args={[0.006, 0.006, 0.06, 6]} /></mesh>
    {bayonet && <mesh position={[0, 0.03, -1.05]} rotation={[Math.PI / 2, 0, 0]} material={tm('steelB', null, { color: '#B8BCC0', rough: 0.25, metal: 0.95 })}><coneGeometry args={[0.007, 0.52, 4]} /></mesh>}
    {scope && (<group position={[0, 0.085, 0.02]}>
      <mesh rotation={[Math.PI / 2, 0, 0]} material={tm('blued', bluedTex(), { rough: 0.35, metal: 0.8, noBump: true })} castShadow><cylinderGeometry args={[0.016, 0.016, 0.3, 12]} /></mesh>
      <mesh position={[0, 0, -0.17]} rotation={[Math.PI / 2, 0, 0]} material={tm('blued', bluedTex(), { rough: 0.35, metal: 0.8, noBump: true })}><cylinderGeometry args={[0.022, 0.017, 0.06, 12]} /></mesh>
      <mesh position={[0, -0.03, -0.06]} material={tm('blued', bluedTex(), { rough: 0.35, metal: 0.8, noBump: true })}><boxGeometry args={[0.015, 0.04, 0.02]} /></mesh>
      <mesh position={[0, -0.03, 0.08]} material={tm('blued', bluedTex(), { rough: 0.35, metal: 0.8, noBump: true })}><boxGeometry args={[0.015, 0.04, 0.02]} /></mesh>
    </group>)}
  </group>
);
export { Rifle };
const OurTrenchDress: React.FC<{ t: number }> = ({ t }) => {
  const n = shotNo(t);
  const tally = boardTex('tally', [{ t: 'HELMETS LOST', size: 50, y: 60 }, { t: '|||| |||| ||', size: 64, y: 150 }, { t: n >= 2 ? '|' : '', size: 64, y: 210 }], { w: 512, h: 256, chalk: true });
  return (
    <group>
      {/* the post: its sign, the chalk tally of lost helmets, the holed helmets hanging on pegs */}
      <mesh position={[-1.05, 0.0, -0.645]} material={sign('op', 'OBSERVATION POST')} castShadow><planeGeometry args={[0.66, 0.24]} /></mesh>
      <mesh position={[-0.35, -0.3, -0.64]} material={tm('tally' + (n >= 2), tally, { rough: 0.9, bump: 0.6 })} castShadow><planeGeometry args={[0.52, 0.27]} /></mesh>
      {[-1.65, -1.36, -1.07].map((x, i) => (
        <group key={x}>
          <mesh position={[x, -0.33, -0.6]} rotation={[Math.PI / 2, 0, 0]} material={tm('timber', timberTex(), {})}><cylinderGeometry args={[0.01, 0.01, 0.1, 6]} /></mesh>
          <Helmet p={[x, -0.46, -0.58]} r={[1.35, 0.2 * (i - 1), 0]} s={0.95} />
        </group>
      ))}
      {/* the box periscope on the parapet */}
      <group position={[1.15, 0.0, -0.62]}>
        <mesh position={[0, 0.25, 0]} material={tm('peri', plankTex('peri', '#6A6A50', 256, 128), { rough: 0.7, bump: 1.5 })} castShadow><boxGeometry args={[0.1, 1.0, 0.09]} /></mesh>
        <mesh position={[0, 0.79, -0.03]} rotation={[0.6, 0, 0]} material={tm('peri', plankTex('peri', '#6A6A50', 256, 128), { rough: 0.7, bump: 1.5 })} castShadow><boxGeometry args={[0.1, 0.14, 0.09]} /></mesh>
        <mesh position={[0, 0.78, -0.08]} rotation={[0.6 - Math.PI / 2, 0, 0]}><planeGeometry args={[0.08, 0.07]} /><meshStandardMaterial color="#A8C0D8" roughness={0.05} metalness={0.9} /></mesh>
      </group>
      {/* rifles against the wall, ammunition, the coffee, a lantern */}
      <Rifle p={[2.3, -1.15, 0.6]} r={[0.25, Math.PI / 2, 0]} bayonet />
      <Rifle p={[2.55, -1.15, 0.6]} r={[0.22, Math.PI / 2 + 0.1, 0]} bayonet />
      <Crate p={[3.4, -1.62, 0.4]} txt="CARTOUCHES" />
      <Crate p={[3.4, -1.3, 0.42]} r={0.1} s={[0.5, 0.28, 0.3]} />
      <mesh position={[-2.4, -0.65, -0.48]} material={tm('tin', tinTex(), { rough: 0.3, metal: 0.7, bump: 0.6 })} castShadow><cylinderGeometry args={[0.06, 0.06, 0.13, 14]} /></mesh>
      <mesh position={[-2.6, -0.62, -0.4]} material={tm('coffee', null, { color: '#5A6070', rough: 0.4, metal: 0.6 })} castShadow><cylinderGeometry args={[0.06, 0.08, 0.2, 14]} /></mesh>
      <group position={[-3.2, -0.55, 0.62]}>
        <mesh material={tm('lantern', rustTex(), { rough: 0.6, metal: 0.5 })} castShadow><cylinderGeometry args={[0.06, 0.07, 0.18, 8]} /></mesh>
        <mesh position={[0, 0.12, 0]} material={tm('lantern', rustTex(), { rough: 0.6, metal: 0.5 })}><coneGeometry args={[0.07, 0.07, 8]} /></mesh>
      </group>
      {/* a trench ladder for going over */}
      <group position={[-4.3, -1.8, -0.36]} rotation={[-0.28, 0, 0]}>
        {[-0.2, 0.2].map((x) => <mesh key={x} position={[x, 1.1, 0]} material={tm('timber', timberTex(), {})} castShadow><boxGeometry args={[0.06, 2.2, 0.06]} /></mesh>)}
        {[0.3, 0.65, 1.0, 1.35, 1.7, 2.05].map((y) => <mesh key={y} position={[0, y, 0]} material={tm('timber', timberTex(), {})} castShadow><boxGeometry args={[0.42, 0.04, 0.05]} /></mesh>)}
      </group>
    </group>
  );
};
// their side: the sniper's plate and rifle, a tally board for the tree, the dugout door, the periscope
const TheirTrenchDress: React.FC<{ t: number }> = ({ t }) => {
  const plate = tm('plate', gunTex('plate', '#5E6254'), { rough: 0.55, metal: 0.5, bump: 1.6 });
  const shut = shotNo(t) === 10 && t < T.checks - 0.3; // the loophole's shutter is closed until he checks
  return (
    <group>
      {/* the steel loophole plate set into the bags, the hole at LOOP */}
      <group position={[LOOP[0], LOOP[1], LOOP[2]]}>
        <mesh position={[-0.21, 0, 0]} material={plate} castShadow receiveShadow><boxGeometry args={[0.34, 0.56, 0.025]} /></mesh>
        <mesh position={[0.21, 0, 0]} material={plate} castShadow receiveShadow><boxGeometry args={[0.34, 0.56, 0.025]} /></mesh>
        <mesh position={[0, 0.17, 0]} material={plate} castShadow receiveShadow><boxGeometry args={[0.08, 0.22, 0.025]} /></mesh>
        <mesh position={[0, -0.17, 0]} material={plate} castShadow receiveShadow><boxGeometry args={[0.08, 0.22, 0.025]} /></mesh>
        <mesh position={[0, shut ? 0 : 0.1, -0.02]} material={plate} castShadow><boxGeometry args={[0.1, 0.09, 0.012]} /></mesh>
        <mesh position={[0, 0.12, -0.03]} rotation={[0, 0, Math.PI / 2]} material={tm('blued', bluedTex(), { rough: 0.35, metal: 0.8, noBump: true })}><cylinderGeometry args={[0.008, 0.008, 0.12, 6]} /></mesh>
      </group>
      {/* bags packed round the plate's edges, in front and behind */}
      {[[-0.3, 0.88], [0.3, 0.88], [-0.3, 0.32], [0.3, 0.32]].map(([dx, y], i) => (
        <mesh key={i} geometry={sandbagGeo()} material={tm('sackG', sackGTex(), { rough: 0.95, bump: 2.5 })} position={[LOOP[0] + dx, y, LOOP[2] + 0.25]} scale={[0.5, 0.16, 0.3]} castShadow receiveShadow />
      ))}
      {/* the tally of his mornings: the tree, ticked */}
      <mesh position={[-8.1, -0.18, -55.36]} rotation={[0, Math.PI, 0]} material={tm('baum', boardTex('baum', [{ t: 'BAUM', size: 62, y: 70 }, { t: '✓ ✓ ✓ ✓ ✓ ✓ ✓', size: 50, y: 160 }], { w: 512, h: 256, chalk: true }), { rough: 0.9, bump: 0.5 })} castShadow><planeGeometry args={[0.5, 0.25]} /></mesh>
      <mesh position={[-4.6, -0.95, -56.64]} material={tm('unter', boardTex('unter', [{ t: 'UNTERSTAND 3', size: 56, y: 128 }], { w: 512, h: 256 }), { rough: 0.8, bump: 1 })} castShadow><planeGeometry args={[0.6, 0.3]} /></mesh>
      <mesh position={[-4.6, -1.35, -56.62]}><planeGeometry args={[0.85, 0.95]} /><meshStandardMaterial color="#120E0A" roughness={1} /></mesh>
      <Crate p={[-8.6, -1.62, -56.3]} txt="PATRONEN" r={Math.PI} />
      <mesh position={[-6.3, -0.65, -55.5]} material={tm('kanne', null, { color: '#4E5A4E', rough: 0.4, metal: 0.6 })} castShadow><cylinderGeometry args={[0.055, 0.07, 0.2, 14]} /></mesh>
      <mesh position={[-6.1, -0.67, -55.48]} material={tm('tin', tinTex(), { rough: 0.3, metal: 0.7, bump: 0.6 })} castShadow><cylinderGeometry args={[0.04, 0.04, 0.1, 12]} /></mesh>
      {[-9.4, -2.5].map((x) => <Helmet key={x} p={[x, -0.6, -55.55]} r={[0, 1, 0]} holes={false} />)}
    </group>
  );
};
export const Stahl: React.FC<{ p: V3; r?: V3 }> = ({ p, r = [0, 0, 0] }) => <mesh geometry={stahlGeo()} position={p} rotation={r} material={tm('stahl', gunTex('stahl', '#6C7163'), { rough: 0.55, metal: 0.35, bump: 1.2 })} castShadow />;

// ---------- wire ----------
const Wire: React.FC<{ k: string; x0: number; x1: number; zA: number; zB: number; seed: number; r?: number }> = (p) => {
  const W = wireBelt(p.k, { x0: p.x0, x1: p.x1, zA: p.zA, zB: p.zB, seed: p.seed, yAt: hAt, r: p.r });
  const objs = useMemo(() => {
    const wm = tm('wire', rustTex(), { rough: 0.7, metal: 0.6, noBump: true, color: '#8A7A6A' });
    const barbs = new THREE.InstancedMesh(barbGeo(), wm, W.barbs.length); W.barbs.forEach((m, i) => barbs.setMatrixAt(i, m));
    const pick = new THREE.InstancedMesh(picketGeo(), tm('picket', rustTex(), { rough: 0.7, metal: 0.5 }), W.posts.length);
    const ob = new THREE.Object3D();
    W.posts.forEach((q, i) => { const d = q.top.clone().sub(q.base); ob.position.copy(q.base); ob.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.clone().normalize()); ob.scale.set(1, d.length(), 1); ob.updateMatrix(); pick.setMatrixAt(i, ob.matrix); });
    pick.castShadow = true; barbs.castShadow = false;
    return { wm, barbs, pick };
  }, [W]);
  return (<group><mesh geometry={W.wire} material={objs.wm} castShadow /><primitive object={objs.barbs} /><primitive object={objs.pick} /></group>);
};

// ---------- the other side's rear ----------
const FieldGun: React.FC<{ p: V3; ry: number; k: string }> = ({ p, ry, k }) => {
  const paint = tm('gunp' + k, gunTex('g' + k), { rough: 0.6, metal: 0.4, bump: 1.8 });
  const wood = tm('wheelw', plankTex('wheel', '#6A5438', 256, 64), { rough: 0.8, bump: 1.5 });
  const y = hAt(p[0], p[2]);
  return (
    <group position={[p[0], y, p[2]]} rotation={[0, ry, 0]}>
      {[-0.8, 0.8].map((x) => <mesh key={x} geometry={wheelGeo(0.62)} material={wood} position={[x, 0.62, 0]} rotation={[0, Math.PI / 2, 0]} castShadow receiveShadow />)}
      <mesh position={[0, 0.62, 0]} rotation={[0, 0, Math.PI / 2]} material={paint} castShadow><cylinderGeometry args={[0.05, 0.05, 1.7, 10]} /></mesh>
      {/* the shield, slightly bent back, with its sighting notch */}
      <mesh position={[0, 0.95, 0.22]} rotation={[-0.12, 0, 0]} material={paint} castShadow receiveShadow><boxGeometry args={[1.55, 1.1, 0.012]} /></mesh>
      <mesh position={[0, 0.3, 0.2]} rotation={[0.25, 0, 0]} material={paint} castShadow><boxGeometry args={[1.2, 0.35, 0.01]} /></mesh>
      {/* barrel, recoil cylinder, cradle, breech */}
      <mesh position={[0, 0.98, 0.95]} rotation={[Math.PI / 2 - 0.08, 0, 0]} material={paint} castShadow><cylinderGeometry args={[0.048, 0.075, 2.1, 14]} /></mesh>
      <mesh position={[0, 0.86, 0.6]} rotation={[Math.PI / 2 - 0.08, 0, 0]} material={paint} castShadow><cylinderGeometry args={[0.06, 0.06, 1.3, 12]} /></mesh>
      <mesh position={[0, 0.92, -0.25]} material={paint} castShadow><boxGeometry args={[0.24, 0.24, 0.42]} /></mesh>
      <mesh position={[0, 1.03, 2.0]} rotation={[Math.PI / 2 - 0.08, 0, 0]}><cylinderGeometry args={[0.034, 0.034, 0.02, 12]} /><meshBasicMaterial color="#050505" /></mesh>
      {/* the trail to the spade */}
      <mesh position={[0, 0.42, -1.45]} rotation={[-0.3, 0, 0]} material={paint} castShadow receiveShadow><boxGeometry args={[0.22, 0.16, 2.5]} /></mesh>
      <mesh position={[0, 0.06, -2.62]} rotation={[0.5, 0, 0]} material={paint} castShadow><boxGeometry args={[0.42, 0.3, 0.03]} /></mesh>
      {/* shells and wicker ammunition baskets */}
      {[0, 1, 2, 3, 4].map((i) => <mesh key={i} position={[1.4 + (i % 3) * 0.12, 0.05 + Math.floor(i / 3) * 0.1, -0.6]} rotation={[0, 0, Math.PI / 2]} material={tm('shell', null, { color: '#B89848', rough: 0.35, metal: 0.8 })} castShadow><cylinderGeometry args={[0.04, 0.04, 0.5, 10]} /></mesh>)}
      {[0, 1, 2].map((i) => <mesh key={i} position={[-1.5, 0.35 + i * 0.01, -0.8 + i * 0.35]} material={tm('basket', canvasTex('basket', '#8A7450'), { rough: 0.9, bump: 3 })} castShadow><cylinderGeometry args={[0.13, 0.13, 0.7, 10]} /></mesh>)}
      {/* the scrim on its four poles */}
      {[[-2.4, -3.2], [2.4, -3.2], [-2.4, 2.4], [2.4, 2.4]].map(([x, z], i) => <mesh key={i} position={[x, 1.25, z]} material={tm('timber', timberTex(), {})} castShadow><cylinderGeometry args={[0.04, 0.05, 2.5, 6]} /></mesh>)}
      <mesh geometry={netGeo(5.6, 6.6, 0.5, 4)} position={[0, 2.5, -0.4]} material={tm('net', netTex(), { alpha: 0.5, side: THREE.DoubleSide, rough: 0.95, bump: 2 })} castShadow receiveShadow />
    </group>
  );
};
// the Gulaschkanone: a wheeled stove with a big kettle, a chimney, steam and smoke
const FieldKitchen: React.FC<{ t: number }> = ({ t }) => {
  const [x, , z] = KITCHEN; const y = hAt(x, z);
  const paint = tm('kpaint', gunTex('kitchen', '#5E6450'), { rough: 0.6, metal: 0.35, bump: 1.6 });
  const wood = tm('wheelw', plankTex('wheel', '#6A5438', 256, 64), { rough: 0.8, bump: 1.5 });
  const puffs = Array.from({ length: 14 }, (_, i) => { const ph = ((t * 0.35 + i / 14) % 1); return { ph, i }; });
  return (
    <group position={[x, y, z]} rotation={[0, 0.5, 0]}>
      {[-0.65, 0.65].map((dx) => <mesh key={dx} geometry={wheelGeo(0.55, 10)} material={wood} position={[dx, 0.55, -0.2]} rotation={[0, Math.PI / 2, 0]} castShadow />)}
      <mesh position={[0, 0.72, -0.2]} material={paint} castShadow receiveShadow><boxGeometry args={[1.1, 0.45, 1.3]} /></mesh>
      <mesh position={[0, 1.3, -0.1]} material={paint} castShadow><cylinderGeometry args={[0.45, 0.45, 0.72, 20]} /></mesh>
      <mesh position={[0, 1.7, -0.1]} material={paint} castShadow><sphereGeometry args={[0.46, 20, 8, 0, Math.PI * 2, 0, Math.PI / 2]} /></mesh>
      <mesh position={[0, 2.18, -0.1]} material={paint}><cylinderGeometry args={[0.04, 0.04, 0.08, 8]} /></mesh>
      <mesh position={[0.32, 2.0, -0.75]} material={tm('flue', rustTex(), { rough: 0.6, metal: 0.4 })} castShadow><cylinderGeometry args={[0.07, 0.07, 2.0, 10]} /></mesh>
      <mesh position={[0.32, 3.02, -0.75]} material={tm('flue', rustTex(), { rough: 0.6, metal: 0.4 })}><coneGeometry args={[0.16, 0.12, 10]} /></mesh>
      <mesh position={[0, 0.62, 0.48]} material={tm('fireglow', null, { color: '#2A1206', emissive: '#FF7A30', emi: 1.6 })}><planeGeometry args={[0.3, 0.16]} /></mesh>
      <mesh position={[0, 0.55, 1.6]} rotation={[0.08, 0, 0]} material={tm('timber', timberTex(), {})} castShadow><boxGeometry args={[0.08, 0.08, 2.2]} /></mesh>
      {/* a table with bread and a sack of potatoes, firewood */}
      <group position={[1.6, 0, 0.6]}>
        <mesh position={[0, 0.75, 0]} material={tm('table', plankTex('table', '#7A6048'), { rough: 0.7 })} castShadow receiveShadow><boxGeometry args={[1.2, 0.05, 0.6]} /></mesh>
        {[[-0.5, -0.25], [0.5, -0.25], [-0.5, 0.25], [0.5, 0.25]].map(([a, b], i) => <mesh key={i} position={[a, 0.37, b]} material={tm('timber', timberTex(), {})}><boxGeometry args={[0.05, 0.75, 0.05]} /></mesh>)}
        {[-0.3, 0.0, 0.3].map((a) => <mesh key={a} position={[a, 0.82, 0]} scale={[1, 0.6, 0.7]} material={tm('bread', null, { color: '#9A6230', rough: 0.8 })} castShadow><sphereGeometry args={[0.1, 12, 8]} /></mesh>)}
      </group>
      <mesh position={[-1.2, 0.3, 0.4]} material={tm('sackP', canvasTex('sack', '#9A8A68'), { rough: 0.95, bump: 3 })} castShadow><sphereGeometry args={[0.32, 12, 10]} /></mesh>
      {[0, 1, 2, 3, 4, 5].map((i) => <mesh key={i} position={[-1.3 + (i % 3) * 0.14, 0.06 + Math.floor(i / 3) * 0.12, -1.0]} rotation={[0, 0, Math.PI / 2]} material={tm('log', timberTex(), {})} castShadow><cylinderGeometry args={[0.06, 0.06, 0.7, 7]} /></mesh>)}
      {/* steam from the kettle, wood smoke from the flue */}
      {puffs.map(({ ph, i }) => {
        const smoke = i % 2 === 0; const bx = smoke ? 0.32 : 0, bz = smoke ? -0.75 : -0.1, by = smoke ? 3.1 : 2.2;
        return (<mesh key={i} position={[bx + ph * 0.9 + Math.sin(i * 3.1 + ph * 4) * 0.15, by + ph * 3.2, bz + ph * 0.3]} scale={0.35 + ph * 1.5}>
          <planeGeometry args={[1, 1]} /><meshBasicMaterial map={puffTex()} transparent depthWrite={false} opacity={(1 - ph) * (smoke ? 0.45 : 0.55)} color={smoke ? '#8A8A86' : '#F2F2EE'} />
        </mesh>);
      })}
    </group>
  );
};
// a ruined village behind their lines: house shells, rafters, a church tower stump
const Village: React.FC = () => {
  const stone = tm('stone', stoneTex(), { rough: 0.95, bump: 3, rep: [0.25, 0.25] });
  const stone2 = tm('stone2', stoneTex('b', '#B4A68E'), { rough: 0.95, bump: 3, rep: [0.25, 0.25] });
  const houses = useMemo(() => { const r = rng(404); return Array.from({ length: 11 }, (_, i) => ({ x: -46 + i * 8.5 + (r() - 0.5) * 3, z: -168 - r() * 22, w: 6 + r() * 3, d: 5 + r() * 2, h: 4 + r() * 3, ry: (r() - 0.5) * 0.3, i })); }, []);
  return (
    <group>
      {houses.map(({ x, z, w, d, h, ry, i }) => {
        const y = hFar(x, z) - 0.3; const m = i % 2 ? stone : stone2;
        const holes: [number, number, number, number, boolean?][] = [[1, 1.0, 0.9, 1.1], [w - 1.9, 1.0, 0.9, 1.1], [w / 2 - 0.5, 0, 1.0, 2.0]];
        return (
          <group key={i} position={[x, y, z]} rotation={[0, ry, 0]}>
            <mesh geometry={ruinWallGeo('hf' + i, w, h, i * 7 + 1, holes, 0.5, 2.2)} material={m} castShadow receiveShadow />
            <mesh geometry={ruinWallGeo('hb' + i, w, h, i * 7 + 2, holes.slice(0, 2), 0.5, 2.2)} position={[0, 0, -d]} material={m} castShadow receiveShadow />
            <mesh geometry={ruinWallGeo('hl' + i, d, h * 0.9, i * 7 + 3, [[d / 2 - 0.45, 1.2, 0.9, 1.1]])} position={[0, 0, -d]} rotation={[0, -Math.PI / 2, 0]} material={m} castShadow />
            {i % 3 === 0 && Array.from({ length: 6 }, (_, k) => <mesh key={k} position={[0.6 + k * (w - 1.2) / 5, h + 0.8, -d / 2]} rotation={[0.6 * (k % 2 ? 1 : -1), 0, 0]} material={tm('rafter', timberTex(), {})} castShadow><boxGeometry args={[0.12, 0.14, d * 0.62]} /></mesh>)}
            {i % 3 === 1 && <mesh position={[w / 2, h + 0.3, -d * 0.35]} rotation={[0.5, 0, 0.1]} material={tm('tiles', tileTex(), { rough: 0.8, bump: 2.5, rep: [1.5, 1] })} castShadow><boxGeometry args={[w * 0.6, 0.08, d * 0.45]} /></mesh>}
          </group>
        );
      })}
      {/* the church: a nave of broken walls and a tower stump with a pointed window */}
      <group position={[-12, hFar(-12, -196) - 0.4, -196]} rotation={[0, 0.15, 0]}>
        <mesh geometry={ruinWallGeo('tw1', 5, 17, 91, [[1.6, 5, 1.8, 2.6, true], [1.8, 0, 1.4, 2.4, true]], 0.8)} material={stone2} castShadow />
        <mesh geometry={ruinWallGeo('tw2', 5, 15, 92, [[1.6, 5, 1.8, 2.6, true]], 0.8)} position={[0, 0, -5]} material={stone2} castShadow />
        <mesh geometry={ruinWallGeo('tw3', 5, 16, 93, [[1.6, 5.5, 1.8, 2.5, true]], 0.8)} position={[0, 0, -5]} rotation={[0, -Math.PI / 2, 0]} material={stone2} castShadow />
        <mesh geometry={ruinWallGeo('tw4', 5, 13, 94, [], 0.8)} position={[5, 0, 0]} rotation={[0, Math.PI / 2, 0]} material={stone2} castShadow />
        <mesh geometry={ruinWallGeo('nave1', 16, 8, 95, [[2, 1.5, 1.6, 2.2, true], [6, 1.5, 1.6, 2.2, true], [10, 1.5, 1.6, 2.2, true]], 0.7)} position={[5, 0, 0]} material={stone} castShadow />
        <mesh geometry={ruinWallGeo('nave2', 16, 7.5, 96, [[2, 1.5, 1.6, 2.2, true], [10, 1.5, 1.6, 2.2, true]], 0.7)} position={[5, 0, -9]} material={stone} castShadow />
      </group>
    </group>
  );
};
// skeleton tree lines: what is left of hedgerows and an orchard
const SKEL: TrunkP[] = [0, 1, 2, 3].map((i) => ({ seed: 50 + i, h: 3 + i * 1.6, r0: 0.16 + i * 0.04, flare: 0.08, lean: [0.2 * (i % 2 ? 1 : -1), 0.1], spikes: 3 + i, cols: 12, dy: 0.35 }));
const SkeletonTrees: React.FC = () => {
  const list = useMemo(() => {
    const r = rng(17); const out: { p: V3; v: number; ry: number; s: number }[] = [];
    for (let x = -120; x < 90; x += 4 + r() * 6) out.push({ p: [x, 0, -112 - r() * 6], v: Math.floor(r() * 4), ry: r() * 6, s: 0.8 + r() * 0.5 });
    for (let x = -90; x < 90; x += 5 + r() * 7) out.push({ p: [x, 0, 48 + r() * 10], v: Math.floor(r() * 4), ry: r() * 6, s: 0.8 + r() * 0.6 });
    for (let i = 0; i < 16; i++) out.push({ p: [-40 + r() * 80, 0, -6 - r() * 46], v: 0, ry: r() * 6, s: 0.25 + r() * 0.25 });
    return out.filter((o) => Math.hypot(o.p[0] - TREE[0], o.p[2] - TREE[2]) > 4 && Math.hypot(o.p[0] - THEIRS[0], o.p[2] - THEIRS[2]) > 4 && !(Math.abs(o.p[0]) < 5 && o.p[2] > -10));
  }, []);
  const m = tm('skel', barkTrunkTex(), { rough: 0.95, bump: 2, color: '#8A8278' });
  return (<group>{list.map((o, i) => { const y = (Math.abs(o.p[0]) < 44 && o.p[2] > -130 && o.p[2] < 20 ? hAt : hFar)(o.p[0], o.p[2]); return <mesh key={i} geometry={trunkGeo('skel' + o.v, SKEL[o.v])} material={m} position={[o.p[0], y - 0.15, o.p[2]]} rotation={[0, o.ry, 0]} scale={o.s} castShadow={Math.abs(o.p[2]) < 60} />; })}</group>);
};
// a French observation balloon (a Caquot) riding over our rear lines
const Balloon: React.FC<{ t: number }> = ({ t }) => {
  const cv = tm('balloon', canvasTex('balloon', '#C2B8A0'), { rough: 0.8, bump: 1.5 });
  return (
    <group position={[-30, 72 + Math.sin(t * 0.3) * 0.6, 262]} rotation={[0, 0.5 + Math.sin(t * 0.2) * 0.03, 0.05]}>
      <mesh material={cv} scale={[14, 4.6, 4.6]}><sphereGeometry args={[1, 32, 20]} /></mesh>
      {[0, 2.09, 4.19].map((a, i) => <mesh key={i} material={cv} position={[-11.5, Math.cos(a) * 3.2, Math.sin(a) * 3.2]} rotation={[a, 0, 0]} scale={[3.4, 2.0, 0.9]}><sphereGeometry args={[1, 16, 10]} /></mesh>)}
      <mesh position={[1, -12, 0]} material={tm('basketB', canvasTex('bk', '#6A5638'), { rough: 0.9 })}><boxGeometry args={[1.2, 1.1, 1.2]} /></mesh>
      {[[-3, 0], [3, 0], [0, 2], [0, -2]].map(([a, b], i) => <mesh key={i} position={[(a + 1) / 2, -8, b / 2]} rotation={[b * 0.1, 0, -a * 0.1]}><cylinderGeometry args={[0.03, 0.03, 8, 4]} /><meshBasicMaterial color="#3A342C" /></mesh>)}
      <mesh position={[1, -50, 0]}><cylinderGeometry args={[0.05, 0.05, 76, 4]} /><meshBasicMaterial color="#3A342C" /></mesh>
    </group>
  );
};
// distant smoke columns
const Smoke: React.FC<{ t: number; p: V3; k: number; s?: number; col?: string }> = ({ t, p, k, s = 1, col = '#7A7670' }) => (
  <group position={p}>
    {Array.from({ length: 12 }, (_, i) => { const ph = (t * 0.06 + i / 12 + k * 0.13) % 1; return (
      <mesh key={i} position={[ph * 16 * s + Math.sin(i * 2.3 + k) * 2 * s, ph * 34 * s, Math.cos(i * 1.7) * 2 * s]} scale={(5 + ph * 14) * s}>
        <planeGeometry args={[1, 1]} /><meshBasicMaterial map={puffTex()} transparent depthWrite={false} opacity={0.5 * (1 - ph) * Math.min(1, ph * 6)} color={col} />
      </mesh>); })}
  </group>
);
// debris in no-man's-land: a dud shell, a lost helmet, a rifle, a cart wheel, a stake
const Debris: React.FC = () => (
  <group>
    <mesh position={[5.4, hAt(5.4, -24.3) + 0.06, -24.3]} rotation={[0.1, 0.6, Math.PI / 2 - 0.25]} material={tm('dud', gunTex('dud', '#6A6450'), { rough: 0.5, metal: 0.5 })} castShadow><cylinderGeometry args={[0.075, 0.075, 0.42, 14]} /></mesh>
    <mesh position={[5.2, hAt(5.2, -24.2) + 0.08, -24.0]} rotation={[0.1, 0.6, Math.PI / 2 - 0.25]} material={tm('dud', gunTex('dud', '#6A6450'), { rough: 0.5, metal: 0.5 })}><coneGeometry args={[0.075, 0.18, 14]} /></mesh>
    <Helmet p={[0.6, hAt(0.6, -21.5) + 0.02, -21.5]} r={[0.4, 1, 0.3]} holes />
    <Rifle p={[-1.5, hAt(-1.5, -14) + 0.03, -14]} r={[Math.PI / 2 - 0.1, 0.5, Math.PI / 2]} />
    <mesh geometry={wheelGeo(0.5, 10)} material={tm('wheelw', plankTex('wheel', '#6A5438', 256, 64), { rough: 0.8, bump: 1.5 })} position={[8.5, hAt(8.5, -30) + 0.05, -30]} rotation={[Math.PI / 2 - 0.1, 0, 0.4]} castShadow />
    {[[-3, -18], [9, -12], [12, -37], [-9, -33]].map(([x, z], i) => <mesh key={i} position={[x, hAt(x, z) + 0.4, z]} rotation={[0.2 * (i % 2 ? 1 : -1), 0, 0.15]} material={tm('timber', timberTex(), {})} castShadow><boxGeometry args={[0.07, 0.9, 0.07]} /></mesh>)}
    {[[2.2, -24.8], [4.1, -27.3], [3.8, -25.1]].map(([x, z], i) => <mesh key={i} position={[x, hAt(x, z) + 0.03, z]} rotation={[-Math.PI / 2, 0, i]} material={tm('splinter', splinterTex(), { rough: 0.9 })} castShadow><boxGeometry args={[0.05, 0.4 - i * 0.08, 0.03]} /></mesh>)}
  </group>
);

// ---------- our tree (real, falling, gone) and the twin (lying, rising, standing) ----------
const OurTree: React.FC<{ t: number }> = ({ t }) => {
  const n = shotNo(t);
  const twitch = n === 11 ? 0.11 * tri(t, T.branch - 0.1, T.branch + 0.08, T.branch + 0.5) * Math.sin((t - T.branch) * 40) : 0;
  const real = !isTwin(t) || n === 12 || n === 13;
  const fall = n >= 12 ? (n === 12 ? realFall(t) : 1) : 0;
  const twinShown = n >= 13;
  const up = n === 13 ? twinUp(t) : 1;
  return (
    <group>
      {real && n <= 13 && (
        <group position={[TREE[0], 0.22, TREE[2]]} rotation={[0, 0, fall * 1.47]}>
          <group position={[0, -0.22, 0]}><DeadTree P={TREE_P} limbs={LIMBS_OURS} twin={false} k="ours" twitch={twitch} /></group>
        </group>
      )}
      {/* the saw kerf and the stump left in S12/13 under the twin */}
      {n === 12 && <mesh position={[TREE[0], 0.21, TREE[2]]} rotation={[-Math.PI / 2, 0, 0]} material={tm('rings', ringsTex(), { rough: 0.8, bump: 2 })}><circleGeometry args={[0.6 * fall, 24]} /></mesh>}
      {twinShown && (
        <group position={[TREE[0], 0, TREE[2]]} rotation={[(1 - up) * 1.5, 0, 0]}>
          <TwinTree t={t} />
        </group>
      )}
    </group>
  );
};
// the iron twin with its hollow, ladder, landing, shutter and mesh (in tree-local coordinates)
export const TwinTree: React.FC<{ t: number; half?: boolean; paintHalf?: boolean; noInside?: boolean }> = ({ t, half = false, paintHalf = false, noInside = false }) => {
  const inner = trunkGeo('inner' + (half ? 'H' : ''), half ? { ...INNER_P, half: true, y0: -1.95 } : INNER_P);
  const steelIn = tm('steelIn', steelTex(), { rough: 0.6, metal: 0.55, bump: 2, side: THREE.BackSide, color: '#8A8C88', rep: [3, 6] });
  const open = slotOpenK(t);
  return (
    <group>
      <DeadTree P={TWIN_P} limbs={LIMBS_OURS} twin k="twin" half={half} paintHalf={paintHalf} />
      {!noInside && (<>
        <mesh geometry={inner} material={half ? tm('steelInH', steelTex(), { rough: 0.6, metal: 0.55, bump: 2, side: THREE.DoubleSide, color: '#8A8C88', rep: [3, 6] }) : steelIn} receiveShadow castShadow={false} />
        <mesh geometry={slotFrame('twin', TWIN_P, 0.36)} material={tm('slotf', ironTex(), { rough: 0.7, metal: 0.4, side: THREE.DoubleSide })} />
        {/* the ladder against the east wall, the landing he stands on, a shelf with his notebook and a field telephone */}
        <group position={[0, 0, -0.2]}>
          {[-0.15, 0.15].map((x) => <mesh key={x} position={[x, half ? 0.825 : 1.65, 0]} material={tm('timber', timberTex(), {})} castShadow><boxGeometry args={[0.045, half ? 5.55 : 3.9, 0.045]} /></mesh>)}
          {Array.from({ length: 17 }, (_, i) => -1.7 + i * 0.3).filter((y) => y < 3.0 && (half || y > -0.2)).map((y) => <mesh key={y} position={[0, y, 0]} material={tm('timber', timberTex(), {})}><boxGeometry args={[0.3, 0.035, 0.04]} /></mesh>)}
        </group>
        <mesh geometry={landingGeo()} position={[0, 3.1, 0]} material={tm('landing', plankTex('landing', '#7A6248', 256, 128), { rough: 0.8, bump: 2 })} receiveShadow />
        <mesh position={[0.26, 4.05, 0.18]} rotation={[0, -0.95, 0]} material={tm('timber', timberTex(), {})}><boxGeometry args={[0.18, 0.02, 0.1]} /></mesh>
        {/* an ammunition box on the landing to stand on, so his eye reaches the slot */}
        <mesh position={[-0.02, 3.27, 0.17]} rotation={[0, 0.08, 0]} material={tm('crate', plankTex('crate', '#6E5A3C', 256, 128), { rough: 0.85, bump: 2 })} castShadow receiveShadow><boxGeometry args={[0.36, 0.3, 0.24]} /></mesh>
        <mesh position={[0.25, 4.08, 0.18]} rotation={[0, -0.95 + Math.PI, 0]} material={tm('note', boardTex('note', [{ t: '06:10  canon x2', size: 40, y: 80, font: '700' }, { t: '07:45  soupe', size: 40, y: 150, font: '700' }], { w: 512, h: 256, bg: '#E8DCC0' }), { rough: 0.9, noBump: true })}><boxGeometry args={[0.12, 0.012, 0.08]} /></mesh>
        <group position={[-0.24, 3.75, 0.2]} rotation={[0, 0.9, 0]}>
          <mesh material={tm('phone', plankTex('phone', '#5A4028', 256, 128), { rough: 0.5, bump: 1 })}><boxGeometry args={[0.14, 0.2, 0.08]} /></mesh>
          <mesh position={[0.08, 0.02, 0]} rotation={[0, 0, Math.PI / 2]} material={tm('blued', bluedTex(), { rough: 0.35, metal: 0.8, noBump: true })}><cylinderGeometry args={[0.012, 0.012, 0.03, 6]} /></mesh>
        </group>
        {/* the shutter slides up inside the slot */}
        <mesh position={[0, SLOT_Y + open * 0.11, -0.352]} material={tm('shutter', steelTex(), { rough: 0.6, metal: 0.5 })}><boxGeometry args={[0.22, 0.1, 0.008]} /></mesh>
      </>)}
    </group>
  );
};
const slotOpenK = (t: number) => { const n = shotNo(t); if (n <= 17) return 0; if (n === 18) return sprog(t, T.open, T.slot + 0.1); return 1; };
const landingGeo = () => memo('landing', () => {
  const s = new THREE.Shape(); s.moveTo(-0.34, -0.04); s.lineTo(0.34, -0.04); s.absarc(0, 0, 0.355, -0.12, Math.PI + 0.12, false); s.closePath();
  const g = new THREE.ExtrudeGeometry(s, { depth: 0.04, bevelEnabled: false }); g.rotateX(Math.PI / 2); return g;
});
// their tree: a slot facing us, darkness behind it, and (S26) an eye
const TheirTree: React.FC<{ t: number }> = ({ t }) => {
  const n = shotNo(t);
  const eye = n === 26 ? sprog(t, T.eye - 0.12, T.eye + 0.1) : n >= 27 ? 1 : 0;
  return (
    <group position={THEIRS} rotation={[0, THEIR_RY, 0]}>
      <DeadTree P={THEIR_P} limbs={LIMBS_THEIRS} twin k="theirs" />
      <mesh geometry={trunkGeo('theirIn', THEIR_IN)} material={tm('darkIn', null, { color: '#1A1612', rough: 1, side: THREE.BackSide })} />
      <mesh geometry={slotFrame('theirs', THEIR_P, 0.36)} material={tm('slotf', ironTex(), { rough: 0.7, metal: 0.4, side: THREE.DoubleSide })} />
      {eye > 0.01 && <mesh position={[0, 4.3, 0.36]}><planeGeometry args={[0.2, 0.1]} /><meshBasicMaterial map={eyeTex(eye)} toneMapped={false} /></mesh>}
    </group>
  );
};

// ---------- the night lights' visible sources ----------
export const flarePos = (t: number): V3 => { const u = prog(t, T.night - 0.3, T.then); return [lerp(-9, -3, u), lerp(30, 19, u), lerp(-17, -20, u)]; };
const NightGlows: React.FC<{ t: number }> = ({ t }) => {
  const n = shotNo(t);
  return (
    <group>
      {n === 7 && (() => { const p = flarePos(t); return (<group position={p}>
        <mesh scale={3.2}><planeGeometry args={[1, 1]} /><meshBasicMaterial map={puffTex()} color="#FFFFFF" transparent opacity={0.9} depthWrite={false} blending={THREE.AdditiveBlending} toneMapped={false} fog={false} /></mesh>
        <mesh position={[0, 1.4, 0]}><coneGeometry args={[0.7, 0.5, 10, 1, true]} /><meshBasicMaterial color="#5A5A50" side={THREE.DoubleSide} /></mesh>
        {Array.from({ length: 8 }, (_, i) => <mesh key={i} position={[-(i + 1) * 0.7, (i + 1) * 1.6, -(i + 1) * 0.25]} scale={1.2 + i * 0.5}><planeGeometry args={[1, 1]} /><meshBasicMaterial map={puffTex()} color="#C8C8C0" transparent opacity={0.22 * (1 - i / 8)} depthWrite={false} /></mesh>)}
      </group>); })()}
    </group>
  );
};

export const Front: React.FC<{ t: number }> = ({ t }) => {
  const n = shotNo(t);
  const day = n !== 7 && n !== 12 && n !== 13;
  return (
    <group>
      <Terrain />
      <Vegetation />
      <Trench T_={OUR_TR} />
      <Trench T_={THEIR_TR} />
      <OurTrenchDress t={t} />
      <TheirTrenchDress t={t} />
      <Wire k="fr" x0={-40} x1={40} zA={-5.2} zB={-7.0} seed={3} />
      <Wire k="de" x0={-44} x1={40} zA={-48.6} zB={-50.6} seed={9} r={0.007} />
      <OurTree t={t} />
      <TheirTree t={t} />
      <Debris />
      {GUNS.map((g, i) => <FieldGun key={i} p={g} ry={0.12 * (i ? -1 : 1)} k={'g' + i} />)}
      <FieldKitchen t={t} />
      <Village />
      <SkeletonTrees />
      <Balloon t={t} />
      {day && (<>
        <Smoke t={t} p={[-130, 0, -290]} k={1} />
        <Smoke t={t} p={[90, 0, -330]} k={2} s={1.3} />
        <Smoke t={t} p={[160, 0, 180]} k={3} s={0.8} col="#8A8680" />
      </>)}
      <NightGlows t={t} />
    </group>
  );
};
