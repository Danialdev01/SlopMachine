// The story props, placed from the actors' hands and the cue times.
import React from 'react';
import * as THREE from 'three';
import { V3, T, TREE, SLOT, SLOT_Y, LOOP, shotNo, decoy, sprog, prog, clamp, lerp, tri, sawStrokes, twinUp, meshOn, rnd } from './cues';
import { Actor, handAt, eyeAt, stickTop } from './cast';
import { tm, brassTex, canvasTex, tinTex, timberTex, bluedTex, rustTex, splinterTex } from './tex3';
import { crowTex, puffTex, starTex, glowTex, meshTex, sketchTex, plankTex, boardTex, barkTwinTex } from './tex2';
import { Helmet, Rifle, CROW_PERCH, hAt } from './front';

const Seg: React.FC<{ a: V3; b: V3; r: number; m: THREE.Material; cast?: boolean }> = ({ a, b, r, m, cast = true }) => {
  const A = new THREE.Vector3(...a), B = new THREE.Vector3(...b); const d = B.clone().sub(A); const L = d.length();
  const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize());
  return <mesh position={A.clone().lerp(B, 0.5)} quaternion={q} material={m} castShadow={cast}><cylinderGeometry args={[r, r, L, 8]} /></mesh>;
};
const Spark: React.FC<{ p: V3; s: number; col?: string; o?: number }> = ({ p, s, col = '#FFE8B0', o = 1 }) => (
  <mesh position={p} scale={s}><planeGeometry args={[1, 1]} /><meshBasicMaterial map={starTex()} color={col} transparent opacity={o} depthWrite={false} blending={THREE.AdditiveBlending} toneMapped={false} fog={false} /></mesh>
);
const Glw: React.FC<{ p: V3; s: number; col: string; o?: number }> = ({ p, s, col, o = 1 }) => (
  <mesh position={p} scale={s}><planeGeometry args={[1, 1]} /><meshBasicMaterial map={glowTex()} color={col} transparent opacity={o} depthWrite={false} blending={THREE.AdditiveBlending} toneMapped={false} fog={false} /></mesh>
);
// billboards turn to the lens (about y)
const yawTo = (p: V3, cam: V3) => Math.atan2(cam[0] - p[0], cam[2] - p[2]);
const Puffs: React.FC<{ p: V3; t0: number; t: number; col: string; n?: number; spread?: number; cam: V3 }> = ({ p, t0, t, col, n = 8, spread = 0.5, cam }) => {
  const u = (t - t0) / 1.1; if (u < 0 || u > 1) return null;
  return (<group position={p}>{Array.from({ length: n }, (_, i) => { const a = rnd(i + t0) * 6.28, r = spread * (0.3 + rnd(i * 3 + t0)) * Math.pow(u, 0.4); const pp: V3 = [Math.cos(a) * r, (0.2 + rnd(i * 7)) * Math.pow(u, 0.5) * spread * 1.6, Math.sin(a) * r * 0.5];
    return <mesh key={i} position={pp} rotation={[0, yawTo(p, cam), 0]} scale={spread * (0.4 + u * 0.9)}><planeGeometry args={[1, 1]} /><meshBasicMaterial map={puffTex()} color={col} transparent opacity={0.85 * (1 - u)} depthWrite={false} /></mesh>; })}</group>);
};
// the brass spyglass: eye end at the origin, pointing down -z; `ext` 0..1 pulls the draws out
const Spyglass: React.FC<{ p: V3; to: V3; ext: number }> = ({ p, to, ext }) => {
  const brass = tm('brass', brassTex(), { rough: 0.28, metal: 0.95, bump: 0.6 });
  const leather = tm('leatherS', canvasTex('leatherS', '#4A2E1C'), { rough: 0.55, bump: 2.5 });
  const dir = new THREE.Vector3(...to).sub(new THREE.Vector3(...p)).normalize();
  const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, -1), dir);
  const e = 0.35 + 0.65 * ext;
  const tube = (z0: number, z1: number, r: number, m: THREE.Material) => <mesh position={[0, 0, (z0 + z1) / 2]} rotation={[Math.PI / 2, 0, 0]} material={m} castShadow><cylinderGeometry args={[r, r, Math.abs(z1 - z0), 18]} /></mesh>;
  return (
    <group position={p} quaternion={q}>
      {tube(0, -0.05, 0.013, brass)}
      {tube(-0.05, -0.05 - 0.1 * e, 0.016, brass)}
      {tube(-0.05 - 0.1 * e, -0.05 - 0.21 * e, 0.019, brass)}
      {tube(-0.05 - 0.21 * e, -0.25 - 0.21 * e, 0.024, leather)}
      {tube(-0.25 - 0.21 * e, -0.28 - 0.21 * e, 0.027, brass)}
      <mesh position={[0, 0, -0.282 - 0.21 * e]}><circleGeometry args={[0.022, 18]} /><meshStandardMaterial color="#1A2430" roughness={0.02} metalness={0.6} side={THREE.DoubleSide} /></mesh>
    </group>
  );
};
// the decoys (shot 3)
const Decoy: React.FC<{ t: number; cam: V3 }> = ({ t, cam }) => {
  const d = decoy(t); if (!d) return null;
  const top = stickTop(t); const bot: V3 = [top[0] + 0.12, top[1] - 1.75, top[2] + 0.42];
  const wood = tm('stick', timberTex(), { rough: 0.8 });
  const dt = d.dt; const hit = d.hit;
  let obj: React.ReactNode = null;
  if (d.k === 'mirror') {
    obj = hit ? (<group>
      {Array.from({ length: 9 }, (_, i) => { const a = i * 0.7, v = 1.4 + rnd(i) * 1.5; return <mesh key={i} position={[Math.cos(a) * v * dt, 0.15 + v * dt * 1.2 - 4.9 * dt * dt, Math.sin(a) * v * dt * 0.6]} rotation={[dt * 9 + i, dt * 7, i]}><planeGeometry args={[0.05, 0.035]} /><meshStandardMaterial color="#C8D8E8" roughness={0.03} metalness={0.95} side={THREE.DoubleSide} /></mesh>; })}
      <mesh position={[0, 0.1, 0]} material={tm('mframe', plankTex('mframe', '#5A3A22', 256, 64), { rough: 0.6 })}><boxGeometry args={[0.2, 0.15, 0.015]} /></mesh>
    </group>) : (<group position={[0, 0.1, 0]} rotation={[0, 0.5, 0]}>
      <mesh material={tm('mframe', plankTex('mframe', '#5A3A22', 256, 64), { rough: 0.6 })} castShadow><boxGeometry args={[0.2, 0.15, 0.015]} /></mesh>
      <mesh position={[0, 0, -0.009]} rotation={[0, Math.PI, 0]}><planeGeometry args={[0.17, 0.12]} /><meshStandardMaterial color="#D0E0F0" roughness={0.02} metalness={1} /></mesh>
      <mesh position={[0, 0, 0.009]}><planeGeometry args={[0.17, 0.12]} /><meshStandardMaterial color="#D0E0F0" roughness={0.02} metalness={1} /></mesh>
    </group>);
  } else if (d.k === 'glove') {
    const fly = hit ? dt : 0;
    obj = (<group position={[fly * 0.8, 0.1 + fly * 2.2 - 4.9 * fly * fly, fly * 1.4]} rotation={[fly * 11, fly * 6, 0.2]}>
      <mesh material={tm('glove', canvasTex('glove', '#8A6A44'), { rough: 0.7, bump: 2 })} castShadow scale={[1, 1.15, 0.45]}><sphereGeometry args={[0.06, 12, 10]} /></mesh>
      {[-0.036, -0.012, 0.012, 0.036].map((x, i) => <mesh key={i} position={[x, 0.085 + (i === 1 || i === 2 ? 0.01 : 0), 0]} material={tm('glove', canvasTex('glove', '#8A6A44'), { rough: 0.7, bump: 2 })} castShadow><capsuleGeometry args={[0.012, 0.055, 4, 8]} /></mesh>)}
      <mesh position={[0.07, 0.02, 0]} rotation={[0, 0, -0.8]} material={tm('glove', canvasTex('glove', '#8A6A44'), { rough: 0.7, bump: 2 })}><capsuleGeometry args={[0.013, 0.04, 4, 8]} /></mesh>
      <mesh position={[0, -0.08, 0]} material={tm('glove', canvasTex('glove', '#8A6A44'), { rough: 0.7, bump: 2 })}><cylinderGeometry args={[0.055, 0.06, 0.05, 12]} /></mesh>
    </group>);
  } else if (d.k === 'pan') {
    const k = hit ? Math.exp(-dt * 5) : 0;
    obj = (<group position={[0, 0.08, 0]} rotation={[0.3 + (hit ? 0.9 * Math.sin(dt * 30) * k : 0) + (hit ? 0.6 : 0), 0.4, 0]}>
      <mesh material={tm('pan', rustTex(), { color: '#3A3634', rough: 0.45, metal: 0.8, bump: 1 })} castShadow><cylinderGeometry args={[0.13, 0.11, 0.035, 24, 1, true]} /></mesh>
      <mesh position={[0, -0.017, 0]} rotation={[-Math.PI / 2, 0, 0]} material={tm('pan', rustTex(), { color: '#3A3634', rough: 0.45, metal: 0.8, bump: 1 })}><circleGeometry args={[0.11, 24]} /></mesh>
      <mesh position={[0, -0.002, 0.2]} rotation={[Math.PI / 2, 0, 0]} material={tm('pan', rustTex(), { color: '#3A3634', rough: 0.45, metal: 0.8, bump: 1 })}><cylinderGeometry args={[0.012, 0.012, 0.16, 8]} /></mesh>
      {hit && dt < 0.12 && <Spark p={[0, 0, -0.08]} s={0.45 * (1 - dt / 0.12)} />}
    </group>);
  } else {
    // the lunch: a tin of beans on the stick, opened; on the shot it bursts
    obj = hit ? (<group>
      {Array.from({ length: 22 }, (_, i) => { const a = i * 0.83, v = 0.7 + rnd(i * 5) * 1.6; const x = Math.cos(a) * v * dt, y = 0.1 + v * 0.9 * dt - 4.9 * dt * dt, z = Math.sin(a) * v * dt * 0.7 + 0.6 * dt;
        return <mesh key={i} position={[x, y, z]} scale={[1, 0.7, 0.7]}><sphereGeometry args={[0.014, 8, 6]} /><meshStandardMaterial color="#B0502A" roughness={0.35} /></mesh>; })}
      <mesh position={[0.4 * dt, 0.1 + 1.6 * dt - 4.9 * dt * dt, 0.2 * dt]} rotation={[dt * 14, 0, dt * 6]} material={tm('tin', tinTex(), { rough: 0.3, metal: 0.7, bump: 0.6 })} castShadow><cylinderGeometry args={[0.05, 0.05, 0.09, 14, 1, true]} /></mesh>
    </group>) : (<group position={[0, 0.06, 0]}>
      <mesh material={tm('tin', tinTex(), { rough: 0.3, metal: 0.7, bump: 0.6 })} castShadow><cylinderGeometry args={[0.05, 0.05, 0.09, 14]} /></mesh>
      <mesh position={[0, 0.046, 0]} rotation={[-Math.PI / 2, 0, 0]}><circleGeometry args={[0.045, 14]} /><meshStandardMaterial color="#B0502A" roughness={0.4} /></mesh>
      <mesh position={[0.03, 0.08, 0.02]} rotation={[0.2, 0, -1.1]} material={tm('tin', tinTex(), { rough: 0.3, metal: 0.7 })}><circleGeometry args={[0.05, 14]} /></mesh>
    </group>);
  }
  return (<group>
    <Seg a={bot} b={top} r={0.014} m={wood} />
    <group position={top}>{obj}</group>
    {hit && dt < 0.1 && <Spark p={[top[0], top[1] + 0.12, top[2] + 0.05]} s={0.6 * (1 - dt / 0.1)} />}
    {hit && <Puffs p={[top[0], top[1] + 0.1, top[2] - 0.05]} t0={t - dt} t={t} col="#D8D0C0" n={6} spread={0.25} cam={cam} />}
  </group>);
};
// the crow: flies in from the right of the scope view, lands on the iron branch, stays
const Crow: React.FC<{ t: number; cam: V3 }> = ({ t, cam }) => {
  const n = shotNo(t); if (n < 15) return null;
  const land = T.lands + 0.08;
  let p: V3 = CROW_PERCH, pose: 0 | 1 | 2 = 0, s = 0.42, tilt = 0;
  if (n === 15 && t < land) {
    const u = clamp(prog(t, T.crow - 0.35, land));
    const e = 1 - Math.pow(1 - u, 2);
    p = [lerp(CROW_PERCH[0] - 2.6, CROW_PERCH[0], e), lerp(CROW_PERCH[1] + 1.4, CROW_PERCH[1], e) + 0.25 * Math.sin(u * Math.PI), CROW_PERCH[2] - 0.6 * (1 - e)];
    pose = Math.floor(t * 30 / 3) % 2 ? 1 : 2; s = 0.5; tilt = 0.25 * (1 - u);
  } else if (n === 15 && t < land + 0.25) { pose = 1; s = 0.48; }
  const hop = n === 15 && t >= land && t < land + 0.3 ? 0.04 * Math.sin((t - land) * 20) : 0;
  const lookBob = 0.03 * Math.sin(t * 3.1);
  const mirror = cam[2] > p[2] ? 1 : -1;
  return (<mesh position={[p[0], p[1] + s * 0.32 + hop, p[2]]} rotation={[0, yawTo(p, cam), tilt + lookBob]} scale={[s * mirror, s, s]}>
    <planeGeometry args={[1, 1]} /><meshStandardMaterial map={crowTex(pose)} alphaTest={0.5} roughness={0.5} side={THREE.DoubleSide} />
  </mesh>);
};

export const Story: React.FC<{ t: number; cam: V3; actors: Actor[] }> = ({ t, cam, actors }) => {
  const n = shotNo(t);
  const A = (id: string) => actors.find((a) => a.id === id + '_' + n);
  const out: React.ReactNode[] = [];
  const key = (k: string) => k + n;

  // S1: the helmet spins off over the bags; a spark where the round struck
  if (n === 1 && t >= T.helmet) {
    const u = t - T.helmet; const p0: V3 = [0.05, 0.86, -0.42];
    out.push(<Helmet key={key('fly')} p={[p0[0] - 0.5 * u, p0[1] + 2.6 * u - 4.9 * u * u, p0[2] + 1.6 * u]} r={[u * 14, u * 5, u * 3]} s={1} />);
    if (u < 0.12) out.push(<Spark key={key('ping')} p={[p0[0] + 0.05, p0[1] + 0.06, p0[2] - 0.1]} s={0.7 * (1 - u / 0.12)} />);
  }
  // S3: the decoy stick
  if (n === 3) out.push(<Decoy key={key('decoy')} t={t} cam={cam} />);
  // S5: the bullet strikes the bark beside him
  if (n === 5 && t >= T.target && t < T.target + 1.0) {
    const p: V3 = [TREE[0] + 0.2, 2.35, TREE[2] - 0.6];
    out.push(<Puffs key={key('bark')} p={p} t0={T.target} t={t} col="#BBA88A" n={7} spread={0.35} cam={cam} />);
    if (t < T.target + 0.1) out.push(<Spark key={key('hit')} p={p} s={0.6} />);
  }
  // S6: the sketch: one tree, then (on "build") two
  if (n === 6) { const h = A('h'); if (h) { const p = handAt(h, cam, 'L'); out.push(<mesh key={key('sketch')} position={[p[0], p[1] + 0.12, p[2]]} rotation={[-0.3, yawTo(p, cam) - 0.25, 0.08]} material={tm('sk' + (t >= T.build), sketchTex(t >= T.build), { rough: 0.9, noBump: true })} castShadow><boxGeometry args={[0.34, 0.42, 0.008]} /></mesh>); } }
  // S7: the measuring pole with its painted marks; the notebook
  if (n === 7) {
    const m = A('m'), h = A('h');
    if (m) { const p = handAt(m, cam, 'R'); out.push(<Seg key={key('pole')} a={[p[0] - 0.05, p[1] - 1.1, p[2] - 0.08]} b={[p[0] - 0.12, p[1] + 2.4, p[2] - 0.2]} r={0.02} m={tm('pole', boardTex('pole', [{ t: '|', size: 10, y: 10 }], { w: 64, h: 512, bg: '#D8C8A0' }), { rough: 0.7 })} />); }
    if (h) { const p = handAt(h, cam, 'L'); out.push(<mesh key={key('book')} position={p} rotation={[-0.9, yawTo(p, cam), 0]} material={tm('book', canvasTex('book', '#3A4A3A'), { rough: 0.7 })} castShadow><boxGeometry args={[0.14, 0.2, 0.02]} /></mesh>); }
  }
  // S8: the riveting hammer
  if (n === 8) { const m = A('m'); if (m) { const p = handAt(m, cam, 'R'); out.push(<group key={key('ham')} position={p} rotation={[0, yawTo(p, cam), -(m.spec.armR ?? 0) + 1.2]}><mesh position={[0, 0.14, 0]} material={tm('timber', timberTex(), {})}><boxGeometry args={[0.025, 0.3, 0.025]} /></mesh><mesh position={[0, 0.3, 0]} material={tm('anvil', null, { color: '#2E3032', rough: 0.35, metal: 0.9 })} castShadow><boxGeometry args={[0.12, 0.05, 0.05]} /></mesh></group>); } }
  // S9: the brushes
  if (n === 9) for (const id of ['h', 'm']) { const a = A(id); if (!a) continue; const p = handAt(a, cam, 'L'); out.push(<group key={key('br' + id)} position={p} rotation={[0, 0, 0.8]}><mesh material={tm('timber', timberTex(), {})}><cylinderGeometry args={[0.012, 0.014, 0.22, 8]} /></mesh><mesh position={[0, 0.14, 0]}><boxGeometry args={[0.05, 0.07, 0.02]} /><meshStandardMaterial color="#4A4036" roughness={0.6} /></mesh></group>); }
  // S10, 14 (and the scope shots, seen from behind): the sniper's scoped Gewehr through the loophole
  // the rifle rests in the loophole and runs back past the far side of his head (the side away from the lens), never across his face
  if (n === 10 || n === 14) {
    const a = n === 10 ? 0.28 : -0.28;
    out.push(<Rifle key={key('g98')} p={[LOOP[0] - 0.3 * Math.sin(a), LOOP[1] - 0.03, LOOP[2] - 0.3 * Math.cos(a)]} r={[0, Math.PI + a, 0]} scope />);
  }
  // S12: the two-man saw, a stroke on every cannon blast; sawdust; the kerf
  if (n === 12) {
    const strokes = sawStrokes(); let k = 0; for (let i = 0; i < strokes.length; i++) if (t >= strokes[i]) k = i + 1;
    const local = sprog(t, strokes[Math.max(0, k - 1)] ?? 0, (strokes[Math.max(0, k - 1)] ?? 0) + 0.22); const off = (k % 2 ? 1 : -1) * (2 * local - 1) * 0.22;
    const y = 0.25, z = TREE[2] + 0.12;
    if (t < T.blast + 0.15) {
      out.push(<group key={key('saw')} position={[TREE[0] + off, y, z]}>
        <mesh material={tm('sawB', null, { color: '#9CA0A4', rough: 0.3, metal: 0.95 })} castShadow><boxGeometry args={[1.7, 0.13, 0.004]} /></mesh>
        {[-0.85, 0.85].map((x) => <mesh key={x} position={[x, 0.08, 0]} material={tm('timber', timberTex(), {})}><cylinderGeometry args={[0.022, 0.022, 0.28, 8]} /></mesh>)}
      </group>);
      if (k > 0) out.push(<Puffs key={key('dust' + k)} p={[TREE[0] + 0.62, y - 0.05, z]} t0={strokes[k - 1]} t={t} col="#C8B48A" n={5} spread={0.18} cam={cam} />);
    }
  }
  // S13: the ropes from their hands to the top of the rising twin
  if (n === 13) {
    const tip = (1 - twinUp(t)) * 1.5; const top: V3 = [TREE[0], 4.1 * Math.cos(tip), TREE[2] + 4.1 * Math.sin(tip)];
    for (const id of ['h', 'm']) { const a = A(id); if (!a) continue; const p = handAt(a, cam, 'R'); out.push(<Seg key={key('rope' + id)} a={p} b={top} r={0.012} m={tm('rope', canvasTex('rope', '#A8946A'), { rough: 0.9 })} />); }
  }
  // S15 on: the crow
  if (n >= 15 && n !== 17 && n !== 18) out.push(<Crow key={key('crow')} t={t} cam={cam} />);
  // S16: the round kicks the dirt by his boot
  if (n === 16 && t >= T.day) {
    const p: V3 = [0.55, hAt(0.55, -1.85) + 0.05, -1.85];
    out.push(<Puffs key={key('kick')} p={p} t0={T.day} t={t} col="#8A7458" n={9} spread={0.4} cam={cam} />);
    if (t < T.day + 0.08) out.push(<Spark key={key('k')} p={p} s={0.4} col="#FFD8A0" />);
  }
  // S19, 21, 27: the spyglass
  if (n === 19 || n === 21 || n === 27) {
    const h = A('h');
    if (h) {
      const eye = eyeAt(h, cam), hand = handAt(h, cam, 'R');
      const slotIn: V3 = [SLOT[0], SLOT[1], SLOT[2] + 0.02];
      if (n === 19) { const u = sprog(t, T.raise + 0.05, T.raise + 0.45); const p: V3 = [lerp(hand[0], eye[0], u), lerp(hand[1], eye[1], u), lerp(hand[2], eye[2] - 0.02, u)]; out.push(<Spyglass key={key('spy')} p={p} to={u > 0.5 ? slotIn : [p[0], p[1] + 0.4, p[2] - 0.3]} ext={sprog(t, T.raise + 0.3, T.spyglass + 0.3)} />); }
      if (n === 21) out.push(<Spyglass key={key('spy')} p={hand} to={[hand[0] + 0.3, hand[1] + 0.25, hand[2] - 0.2]} ext={1} />);
      if (n === 27) { const p: V3 = [lerp(eye[0], hand[0], sprog(t, T.staring, T.staring + 0.4)), lerp(eye[1], hand[1], sprog(t, T.staring, T.staring + 0.4)), eye[2] - 0.03]; out.push(<Spyglass key={key('spy')} p={p} to={slotIn} ext={1} />); }
    }
  }
  // S20: the glint in the slot
  if (n === 20) {
    const g = tri(t, T.flashes - 0.08, T.flashes + 0.06, T.flashes + 0.55);
    if (g > 0) out.push(<group key={key('glint')}><Spark p={[SLOT[0], SLOT[1], SLOT[2] - 0.08]} s={1.4 * g} col="#FFF4D8" /><Glw p={[SLOT[0], SLOT[1], SLOT[2] - 0.08]} s={0.9 * g} col="#FFE0A0" /></group>);
  }
  // S21: the round rings off the bark: a flash in the slot behind the lens, bark chips and dust falling through the light
  if (n === 21) {
    const u = t - T.rings;
    if (u >= 0 && u < 0.1) out.push(<Glw key={key('flash')} p={[SLOT[0], SLOT[1], SLOT[2] + 0.03]} s={1.2} col="#FFE8C0" />);
    if (u >= 0) for (let i = 0; i < 14; i++) { const x = TREE[0] - 0.15 + rnd(i) * 0.3, z = TREE[2] - 0.2 + rnd(i * 3) * 0.22, y = 4.85 - (u * (0.6 + rnd(i * 5))) - 2.5 * u * u; out.push(<mesh key={key('chip' + i)} position={[x, y, z]} rotation={[u * 10 + i, u * 7, i]} material={tm('chip', splinterTex(), { rough: 0.9, noBump: true })}><planeGeometry args={[0.012 + rnd(i * 7) * 0.01, 0.008]} /></mesh>); }
  }
  // S22: the painted mesh goes up over the slot and is tacked in place
  if (n === 22) {
    const u = sprog(t, T.cover - 0.05, T.cover + 0.3);
    const p: V3 = [SLOT[0], lerp(SLOT_Y - 0.3, SLOT_Y, u), lerp(SLOT[2] + 0.22, SLOT[2] + 0.035, u)];
    if (!meshOn(t)) out.push(<mesh key={key('mesh')} position={p}><planeGeometry args={[0.24, 0.12]} /><meshStandardMaterial map={meshTex()} alphaTest={0.4} roughness={0.8} side={THREE.DoubleSide} /></mesh>);
    const taps = [T.cover + 0.38, T.cover + 0.62, T.mesh - 0.05, T.mesh + 0.2];
    let hit = 0, ti = 0; taps.forEach((a, i) => { const v = tri(t, a - 0.16, a, a + 0.12); if (v > hit) { hit = v; ti = i; } });
    const corner: V3 = [SLOT[0] + (ti % 2 ? 0.1 : -0.1), SLOT_Y + (ti < 2 ? 0.05 : -0.05), SLOT[2] + 0.06];
    if (t > T.cover + 0.2) out.push(<group key={key('tack')} position={[corner[0] + 0.04, corner[1] - 0.12 + 0.1 * hit, corner[2] + 0.12 - 0.1 * hit]} rotation={[-0.9 + 0.8 * hit, 0.3, 0]}>
      <mesh material={tm('timber', timberTex(), {})}><boxGeometry args={[0.02, 0.2, 0.02]} /></mesh>
      <mesh position={[0, 0.1, -0.02]} material={tm('anvil', null, { color: '#2E3032', rough: 0.35, metal: 0.9 })}><boxGeometry args={[0.03, 0.03, 0.08]} /></mesh>
    </group>);
  }
  // the mesh in place, from S22 on (seen from inside, and from outside it is bark)
  if (meshOn(t) && n >= 22) out.push(<mesh key={key('meshOn')} position={[SLOT[0], SLOT_Y, SLOT[2] + 0.035]}><planeGeometry args={[0.24, 0.12]} /><meshStandardMaterial map={meshRep()} color="#5A5048" alphaTest={0.4} roughness={0.85} metalness={0.3} side={THREE.DoubleSide} /></mesh>);
  if (meshOn(t) && n >= 22) out.push(<mesh key={key('meshPaint')} position={[SLOT[0], SLOT_Y, SLOT[2] + 0.002]} rotation={[0, Math.PI, 0]}><planeGeometry args={[0.2, 0.09]} /><meshStandardMaterial map={barkTwinTex()} alphaMap={meshTex()} alphaTest={0.4} roughness={0.8} transparent={false} color="#C8C0B0" /></mesh>);
  return <>{out}</>;
};
let MR: THREE.Texture | null = null;
const meshRep = () => { if (!MR) { MR = meshTex().clone(); MR.wrapS = MR.wrapT = THREE.RepeatWrapping; MR.repeat.set(2.5, 1.25); MR.needsUpdate = true; } return MR; };
export const _u = { bluedTex };
