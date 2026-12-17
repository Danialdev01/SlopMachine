// The two other sets.
// WORKSHOP (x 200), set brief: 1. a farm barn behind the lines turned into a secret metal shop; 2. the sappers working nights,
// proud and a bit mad; 3. a warm spring night, forge glow and lanterns, stars through the door; 4. the joke: a chalkboard
// reading "TREE No. 2 - DO NOT WATER".
// CUTAWAY (x 300), set brief: 1. a tunnel dug from our trench under no-man's-land to the twin's roots; 2. the diggers, in
// the dark, quiet; 3. noon above (poppies on the lip of the cut), lamplight below; 4. the joke: the tree's roots hang into
// the tunnel's end like a beard.
import React, { useMemo } from 'react';
import * as THREE from 'three';
import { rng, makeGrass } from './nature';
import { V3, T, WS, TUBE_LYING, TWIN_STAND, CW_, shotNo, sprog, tunHead, clamp } from './cues';
import { memo, limbGeo, sandbagGeo, wheelGeo } from './geo';
import { barnTex, plankTex, steelTex, ironTex, boardTex, sketchTex, soilTex, sackTex, poppyTex, glowTex, starTex, wickerTex, mudTex, fieldTex } from './tex2';
import { tm, clayTex, timberTex, rustTex, stoneTex, canvasTex, tinTex, splinterTex } from './tex3';
import { TwinTree } from './front';

const Box: React.FC<{ p: V3; s: V3; m: THREE.Material; r?: V3; cast?: boolean }> = ({ p, s, m, r = [0, 0, 0], cast = true }) => (
  <mesh position={p} rotation={r} material={m} castShadow={cast} receiveShadow><boxGeometry args={s} /></mesh>
);
const Pl: React.FC<{ p: V3; r?: V3; w: number; h: number; m: THREE.Material }> = ({ p, r = [0, 0, 0], w, h, m }) => (
  <mesh position={p} rotation={r} material={m} receiveShadow><planeGeometry args={[w, h]} /></mesh>
);
export const Glow: React.FC<{ p: V3; s: number; col: string; o?: number }> = ({ p, s, col, o = 1 }) => (
  <mesh position={p} scale={s}><planeGeometry args={[1, 1]} /><meshBasicMaterial map={glowTex()} color={col} transparent opacity={o} depthWrite={false} blending={THREE.AdditiveBlending} toneMapped={false} fog={false} /></mesh>
);
const Lantern: React.FC<{ p: V3 }> = ({ p }) => (
  <group position={p}>
    <mesh position={[0, 0.5, 0]}><cylinderGeometry args={[0.006, 0.006, 1.0, 4]} /><meshBasicMaterial color="#1A1410" /></mesh>
    <mesh material={tm('lantern', rustTex(), { rough: 0.6, metal: 0.5 })} position={[0, 0.12, 0]}><coneGeometry args={[0.09, 0.08, 8]} /></mesh>
    <mesh><cylinderGeometry args={[0.065, 0.07, 0.17, 10, 1, true]} /><meshStandardMaterial color="#FFE4B0" emissive="#FFB050" emissiveIntensity={2.2} transparent opacity={0.85} side={THREE.DoubleSide} /></mesh>
    <mesh position={[0, -0.1, 0]} material={tm('lantern', rustTex(), { rough: 0.6, metal: 0.5 })}><cylinderGeometry args={[0.075, 0.075, 0.03, 10]} /></mesh>
    <Glow p={[0, 0, 0.05]} s={0.7} col="#FFB060" o={0.55} />
  </group>
);

// ======================= WORKSHOP =======================
const gableGeo = () => memo('gable', () => { const s = new THREE.Shape(); s.moveTo(WS.z0, 5); s.lineTo(WS.z1, 5); s.lineTo((WS.z0 + WS.z1) / 2, WS.h); s.closePath(); const g = new THREE.ShapeGeometry(s); const uv = g.attributes.uv as THREE.BufferAttribute; for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) / 3, uv.getY(i) / 3); return g; });
const roofSlope = Math.atan2(WS.h - 5, (WS.z1 - WS.z0) / 2), roofLen = Math.hypot(WS.h - 5, (WS.z1 - WS.z0) / 2);
export const Workshop: React.FC<{ t: number }> = ({ t }) => {
  const n = shotNo(t);
  const W = WS.x1 - WS.x0, D = WS.z1 - WS.z0, xm = (WS.x0 + WS.x1) / 2, zm = (WS.z0 + WS.z1) / 2;
  const wall = (k: string, w: number, h: number) => tm('barn' + k, barnTex(), { rough: 0.9, bump: 3, rep: [w / 4, h / 4] });
  const wood = tm('timber', timberTex(), { rough: 0.85 });
  const ladderIn = n === 8 ? sprog(t, T.bolt - 0.2, T.ladder + 0.5) : 1;
  const sparks = n === 8 ? [T.rivet, T.steel, T.tube, T.bolt].map((a) => clamp(1 - (t - a) / 0.35) * (t >= a ? 1 : 0)) : [];
  const spark = Math.max(0, ...sparks);
  return (
    <group>
      {/* floor, walls (a door in the north wall, open on the night), gables, roof and its timbers */}
      <Pl p={[xm, 0, zm]} r={[-Math.PI / 2, 0, 0]} w={W} h={D} m={tm('clayF', clayTex(), { rough: 0.95, bump: 2.5, rep: [W / 3, D / 3] })} />
      <Pl p={[196.5, 2.5, WS.z0]} w={5} h={5} m={wall('n1', 5, 5)} />
      <Pl p={[205, 2.5, WS.z0]} w={4} h={5} m={wall('n2', 4, 5)} />
      <Pl p={[201, 4.3, WS.z0]} w={4} h={1.4} m={wall('n3', 4, 1.4)} />
      <group position={[199, 0, WS.z0]} rotation={[0, 0.9, 0]}><Box p={[1.0, 1.8, 0]} s={[2.0, 3.6, 0.08]} m={wall('door', 2, 3.6)} /></group>
      <group position={[203, 0, WS.z0]} rotation={[0, -0.25, 0]}><Box p={[-1.0, 1.8, 0]} s={[2.0, 3.6, 0.08]} m={wall('door', 2, 3.6)} /></group>
      <Pl p={[xm, 2.5, WS.z1]} r={[0, Math.PI, 0]} w={W} h={5} m={wall('s', W, 5)} />
      <Pl p={[WS.x0, 2.5, zm]} r={[0, Math.PI / 2, 0]} w={D} h={5} m={wall('w', D, 5)} />
      <Pl p={[WS.x1, 2.5, zm]} r={[0, -Math.PI / 2, 0]} w={D} h={5} m={wall('e', D, 5)} />
      <mesh geometry={gableGeo()} position={[WS.x0, 0, 0]} rotation={[0, Math.PI / 2, 0]} scale={[-1, 1, 1]} material={tm('gable', barnTex(), { rough: 0.9, bump: 3, side: THREE.DoubleSide })} />
      <mesh geometry={gableGeo()} position={[WS.x1, 0, 0]} rotation={[0, -Math.PI / 2, 0]} material={tm('gable', barnTex(), { rough: 0.9, bump: 3, side: THREE.DoubleSide })} />
      {[-1, 1].map((s) => (
        <group key={s} position={[xm, (5 + WS.h) / 2, zm + (s * D) / 4]} rotation={[s * roofSlope, 0, 0]}>
          <Pl p={[0, 0, 0]} r={[Math.PI / 2 * (s > 0 ? 1 : 1), 0, 0]} w={W} h={roofLen} m={tm('roofIn', barnTex(), { rough: 0.9, bump: 3, rep: [W / 4, 1.5], side: THREE.DoubleSide })} />
        </group>
      ))}
      {Array.from({ length: 6 }, (_, i) => WS.x0 + 1 + i * 2.2).map((x) => (
        <group key={x}>
          <Box p={[x, 5.0, zm]} s={[0.16, 0.2, D]} m={wood} />
          <Box p={[x, 0 + 2.5, WS.z0 + 0.12]} s={[0.18, 5, 0.18]} m={wood} />
          <Box p={[x, 2.5, WS.z1 - 0.12]} s={[0.18, 5, 0.18]} m={wood} />
          {[-1, 1].map((s) => <Box key={s} p={[x, (5 + WS.h) / 2 - 0.13, zm + (s * D) / 4]} r={[s * roofSlope, 0, 0]} s={[0.12, 0.16, roofLen]} m={wood} />)}
        </group>
      ))}
      {/* the forge: brick hearth, glowing coals, the hood, bellows; the anvil and the quench tub */}
      <group position={[195.3, 0, -6.6]}>
        <Box p={[0, 0.45, 0]} s={[1.3, 0.9, 1.1]} m={tm('brick', stoneTex('brick', '#8A4A32'), { rough: 0.9, bump: 3, rep: [0.4, 0.4] })} />
        <mesh position={[0, 0.92, 0]} rotation={[-Math.PI / 2, 0, 0]}><circleGeometry args={[0.38, 20]} /><meshStandardMaterial color="#3A1408" emissive="#FF6A20" emissiveIntensity={2.4 + 0.4 * Math.sin(t * 9)} roughness={1} /></mesh>
        <Glow p={[0, 1.1, 0.2]} s={1.6} col="#FF7A30" o={0.6} />
        <mesh position={[0, 2.0, -0.1]} material={tm('hood', rustTex(), { rough: 0.6, metal: 0.5 })} castShadow><coneGeometry args={[0.75, 1.0, 4, 1, true]} /></mesh>
        <mesh position={[0, 3.6, -0.1]} material={tm('hood', rustTex(), { rough: 0.6, metal: 0.5 })}><cylinderGeometry args={[0.16, 0.16, 2.4, 10]} /></mesh>
        <mesh position={[0.95, 0.9, 0.1]} rotation={[0, 0, 0.3]} scale={[1, 0.35, 0.7]} material={tm('leather', canvasTex('leather', '#5A3A24'), { rough: 0.6, bump: 2 })} castShadow><sphereGeometry args={[0.35, 14, 10]} /></mesh>
      </group>
      <group position={[196.9, 0, -5.2]}>
        <Box p={[0, 0.3, 0]} s={[0.3, 0.6, 0.3]} m={wood} />
        <Box p={[0, 0.7, 0]} s={[0.55, 0.2, 0.2]} m={tm('anvil', null, { color: '#2E3032', rough: 0.35, metal: 0.9 })} />
        <mesh position={[0.36, 0.72, 0]} rotation={[0, 0, -Math.PI / 2]} material={tm('anvil', null, { color: '#2E3032', rough: 0.35, metal: 0.9 })}><coneGeometry args={[0.08, 0.2, 8]} /></mesh>
      </group>
      <mesh position={[195.0, 0.3, -4.6]} material={tm('tub', plankTex('tub', '#5E4A34', 256, 128), { rough: 0.8, bump: 2 })} castShadow><cylinderGeometry args={[0.33, 0.3, 0.6, 16]} /></mesh>
      {/* trestles and the riveted tube (S8): rivet seams, the ladder sliding in, sparks at the seam */}
      {n === 8 && (<group>
        {[197.8, 202.2].map((x) => (
          <group key={x} position={[x, 0, TUBE_LYING.z]}>
            {[-1, 1].map((s) => <Box key={s} p={[0, 0.3, s * 0.28]} r={[s * 0.45, 0, 0]} s={[0.08, 0.68, 0.08]} m={wood} />)}
            <Box p={[0, 0.56, 0]} s={[0.12, 0.08, 0.7]} m={wood} />
          </group>
        ))}
        <mesh position={[(TUBE_LYING.x0 + TUBE_LYING.x1) / 2, TUBE_LYING.y, TUBE_LYING.z]} rotation={[0, 0, Math.PI / 2]} material={tm('tube', steelTex(), { rough: 0.5, metal: 0.6, bump: 2.5, side: THREE.DoubleSide, rep: [3, 2] })} castShadow receiveShadow>
          <cylinderGeometry args={[TUBE_LYING.r, TUBE_LYING.r, TUBE_LYING.x1 - TUBE_LYING.x0, 40, 1, true]} />
        </mesh>
        {[198.6, 200.0, 201.4].map((x) => <mesh key={x} position={[x, TUBE_LYING.y, TUBE_LYING.z]} rotation={[0, Math.PI / 2, 0]} material={tm('seam', null, { color: '#4A4C48', rough: 0.4, metal: 0.8 })} castShadow><torusGeometry args={[TUBE_LYING.r + 0.006, 0.012, 6, 48]} /></mesh>)}
        <group position={[201.6 + 2.4 * (1 - ladderIn), TUBE_LYING.y - 0.25, TUBE_LYING.z]}>
          {[-0.15, 0.15].map((z) => <Box key={z} p={[0, 0, z]} s={[3.6, 0.045, 0.045]} m={wood} />)}
          {Array.from({ length: 12 }, (_, i) => <Box key={i} p={[-1.65 + i * 0.3, 0, 0]} s={[0.035, 0.04, 0.3]} m={wood} />)}
        </group>
        {spark > 0 && (<group position={[200.0, TUBE_LYING.y + TUBE_LYING.r + 0.02, TUBE_LYING.z + 0.15]}>
          <mesh scale={0.5 * spark}><planeGeometry args={[1, 1]} /><meshBasicMaterial map={starTex()} color="#FFD890" transparent depthWrite={false} blending={THREE.AdditiveBlending} toneMapped={false} /></mesh>
          {Array.from({ length: 10 }, (_, i) => { const a = i * 0.63, d = (1 - spark) * 0.7; return <Glow key={i} p={[Math.cos(a) * d, Math.abs(Math.sin(a)) * d * 0.8 - (1 - spark) ** 2 * 0.6, Math.sin(a * 2) * d * 0.3]} s={0.05} col="#FFC070" />; })}
        </group>)}
        {/* plates of iron bark waiting on the floor, crumpled and curved */}
        {[0, 1, 2].map((i) => <mesh key={i} position={[198.6 + i * 1.3, 0.12 + i * 0.03, -3.4]} rotation={[-Math.PI / 2 + 0.1, 0, i * 0.3]} material={tm('ironP', ironTex(), { rough: 0.55, metal: 0.6, bump: 3, side: THREE.DoubleSide })} castShadow receiveShadow><cylinderGeometry args={[0.6, 0.6, 1.1, 16, 1, true, 0, 1.6]} /></mesh>)}
      </group>)}
      {/* the twin, standing, half painted (S9) */}
      {n === 9 && <group position={TWIN_STAND}><TwinTree t={t} paintHalf noInside /></group>}
      {n === 9 && (<group>
        {[[-0.6, 0.6], [0.5, 0.7], [0.9, -0.2]].map(([dx, dz], i) => (
          <group key={i} position={[TWIN_STAND[0] + dx, 0, TWIN_STAND[2] + dz + 0.6]}>
            <mesh position={[0, 0.11, 0]} material={tm('pot', tinTex(), { rough: 0.4, metal: 0.6 })} castShadow><cylinderGeometry args={[0.1, 0.09, 0.22, 14]} /></mesh>
            <mesh position={[0, 0.215, 0]} rotation={[-Math.PI / 2, 0, 0]}><circleGeometry args={[0.095, 14]} /><meshStandardMaterial color={['#5E5246', '#3A3028', '#8A7E6A'][i]} roughness={0.3} /></mesh>
          </group>
        ))}
        <group position={[TWIN_STAND[0] + 1.1, 0, TWIN_STAND[2] + 0.2]} rotation={[0, -0.4, 0]}>
          {[-0.25, 0.25].map((x) => <Box key={x} p={[x, 1.2, 0]} r={[0.12, 0, 0]} s={[0.05, 2.4, 0.05]} m={wood} />)}
          {[0.4, 0.8, 1.2, 1.6, 2.0].map((y) => <Box key={y} p={[0, y, 0.02]} s={[0.5, 0.035, 0.1]} m={wood} />)}
        </group>
      </group>)}
      {/* the bench along the north wall: tools, the sketch, the chalkboard */}
      <group position={[205.2, 0, WS.z0 + 0.5]}>
        <Box p={[0, 0.85, 0]} s={[2.6, 0.08, 0.8]} m={tm('bench', plankTex('bench', '#7A6248'), { rough: 0.75, bump: 2 })} />
        {[[-1.2, -0.3], [1.2, -0.3], [-1.2, 0.3], [1.2, 0.3]].map(([a, b], i) => <Box key={i} p={[a, 0.42, b]} s={[0.08, 0.84, 0.08]} m={wood} />)}
        <Box p={[-0.6, 0.92, 0.1]} r={[0, 0.3, 0]} s={[0.35, 0.04, 0.05]} m={wood} />
        <Box p={[-0.42, 0.93, 0.12]} r={[0, 0.3, 0]} s={[0.1, 0.06, 0.06]} m={tm('anvil', null, { color: '#2E3032', rough: 0.35, metal: 0.9 })} />
        <mesh position={[0.5, 0.91, 0.0]} rotation={[-Math.PI / 2, 0, 0.4]} material={tm('saw', null, { color: '#B0B4B8', rough: 0.3, metal: 0.9 })}><planeGeometry args={[0.7, 0.14]} /></mesh>
        <mesh position={[0.1, 2.25, -0.46]} material={tm('chalkWS', boardTex('arbre', [{ t: 'ARBRE N° 2', size: 64, y: 82 }, { t: 'NE PAS ARROSER', size: 48, y: 170 }], { w: 512, h: 256, chalk: true }), { rough: 0.9, bump: 0.6 })} castShadow><planeGeometry args={[1.1, 0.55]} /></mesh>
        <mesh position={[-1.0, 1.75, -0.45]} rotation={[0, 0, 0.05]} material={tm('sketchWS', sketchTex(true), { rough: 0.9, noBump: true })}><planeGeometry args={[0.5, 0.62]} /></mesh>
      </group>
      {/* bark plates leaning on the west wall, painted and raw */}
      {[0, 1, 2, 3].map((i) => <mesh key={i} position={[WS.x0 + 0.35, 1.0, -5.2 + i * 0.9]} rotation={[0, Math.PI / 2, 0.18]} material={tm('ironP2' + (i % 2), ironTex(), { rough: 0.55, metal: 0.6, bump: 3, side: THREE.DoubleSide, color: i % 2 ? '#FFFFFF' : '#9A8E80' })} castShadow><cylinderGeometry args={[0.55, 0.55, 1.9, 16, 1, true, 0, 1.4]} /></mesh>)}
      <Lantern p={[198.6, 3.2, -1.0]} />
      <Lantern p={[204.6, 3.0, -4.4]} />
      {/* outside the door: the dark yard */}
      <Pl p={[200, -0.01, -40]} r={[-Math.PI / 2, 0, 0]} w={140} h={64} m={tm('yard', mudTex(), { rough: 0.95, rep: [30, 14] })} />
    </group>
  );
};

// ======================= CUTAWAY =======================
const FACE_U = (x: number) => (x - CW_.x0) / (CW_.x1 - CW_.x0), FACE_V = (y: number) => (y - CW_.y0) / -CW_.y0;
const TRX0 = 280.6, TRX1 = 283.4, FLOOR = -1.8, TUB = 0.36;
const faceGeo = (H: number) => memo('face' + H.toFixed(2), () => {
  const shapes: THREE.Shape[] = [];
  const { x0, x1, y0, tunY0: b, tunY1: tp, tunX0: s0 } = CW_; const tx0 = 300 - TUB, tx1 = 300 + TUB;
  const S = new THREE.Shape(); S.moveTo(x0, y0); S.lineTo(x1, y0); S.lineTo(x1, 0); S.lineTo(tx1, 0);
  const through = H >= tx0;
  if (through) { S.lineTo(tx1, b); S.lineTo(s0, b); }
  else { S.lineTo(tx1, tp); S.lineTo(tx0, tp); S.lineTo(tx0, 0); S.lineTo(TRX1, 0); S.lineTo(TRX1, tp); S.lineTo(H, tp); S.lineTo(H, b); S.lineTo(s0, b); }
  S.lineTo(s0, FLOOR); S.lineTo(TRX0, FLOOR); S.lineTo(TRX0, 0); S.lineTo(x0, 0); S.closePath();
  shapes.push(S);
  if (through) { const I = new THREE.Shape(); I.moveTo(TRX1, tp); I.lineTo(tx0, tp); I.lineTo(tx0, 0); I.lineTo(TRX1, 0); I.closePath(); shapes.push(I); }
  const g = new THREE.ShapeGeometry(shapes, 4);
  const p = g.attributes.position as THREE.BufferAttribute, uv = g.attributes.uv as THREE.BufferAttribute;
  for (let i = 0; i < p.count; i++) uv.setXY(i, FACE_U(p.getX(i)), FACE_V(p.getY(i)));
  return g;
});
const ROOTS: [string, [number, number, number][], number, number][] = [
  ['r1', [[0, -0.2, -0.2], [-0.5, -0.9, -0.5], [-1.1, -1.9, -0.55], [-1.3, -2.6, -0.4]], 0.16, 0.03],
  ['r2', [[0.2, -0.2, -0.3], [0.8, -0.8, -0.6], [1.6, -1.3, -0.7], [2.4, -1.5, -0.5]], 0.14, 0.03],
  ['r3', [[-0.2, -0.3, -0.1], [-0.9, -1.0, -0.2], [-1.6, -1.9, -0.25], [-2.0, -2.9, -0.3]], 0.13, 0.025],
  ['r4', [[0, -0.4, -0.35], [0.1, -1.4, -0.7], [0.3, -2.5, -0.75], [0.15, -3.0, -0.6]], 0.12, 0.02],
  ['r5', [[-0.3, -0.15, -0.3], [-1.2, -0.6, -0.65], [-2.2, -1.2, -0.7]], 0.11, 0.02],
];
const lipGrass = () => memo('lipGrass', () => makeGrass({ n: 26000, seed: 21, place: (r) => { const x = 279 + r() * 26, z = -0.03 - Math.pow(r(), 1.6) * 9; if (x > TRX0 - 0.05 && x < TRX1 + 0.05) return null; if (Math.hypot(x - 300, z) < 0.45) return null; return [x, z]; }, h: [0.12, 0.45], w: [0.012, 0.022], hue: [0.14, 0.24], sat: [0.35, 0.6], lig: [0.28, 0.42], dry: 0.35, tuft: [6, 0.1] }));
const lipPoppies = () => memo('lipPop', () => {
  const r = rng(5); const pts: [number, number, number][] = [];
  while (pts.length < 700) { const x = 279 + r() * 26, z = -0.05 - Math.pow(r(), 1.5) * 8; if ((x > TRX0 - 0.1 && x < TRX1 + 0.1) || Math.hypot(x - 300, z) < 0.5) continue; pts.push([x, z, 0.22 + r() * 0.4]); }
  const cup = new THREE.CylinderGeometry(0.05, 0.016, 0.04, 9, 1, true); cup.translate(0, 0.02, 0);
  const face = new THREE.CircleGeometry(0.052, 12); face.rotateX(-Math.PI / 2); face.translate(0, 0.036, 0);
  const stem = new THREE.CylinderGeometry(0.0035, 0.0045, 1, 4); stem.translate(0, -0.5, 0);
  const mats = [new THREE.MeshStandardMaterial({ color: '#C4201A', roughness: 0.55, side: THREE.DoubleSide, emissive: '#3A0404', emissiveIntensity: 0.4 }), new THREE.MeshStandardMaterial({ map: poppyTex(), alphaTest: 0.4, roughness: 0.6, side: THREE.DoubleSide }), new THREE.MeshStandardMaterial({ color: '#5A6A38', roughness: 0.8 })];
  return [cup, face, stem].map((g, k) => { const im = new THREE.InstancedMesh(g, mats[k], pts.length); const ob = new THREE.Object3D(); pts.forEach(([x, z, h], i) => { ob.position.set(x, h, z); ob.rotation.set(0, i, 0); ob.scale.set(1, k === 2 ? h : 1, 1); ob.updateMatrix(); im.setMatrixAt(i, ob.matrix); }); im.castShadow = true; return im; });
});
export const Cutaway: React.FC<{ t: number }> = ({ t }) => {
  const n = shotNo(t);
  const H = n < 17 ? CW_.tunX0 + 1.4 : n === 17 ? tunHead(t) : 300 + TUB;
  const Hq = Math.round(H * 20) / 20;
  const soil = tm('soilFace', soilTex(), { rough: 0.95, bump: 3 });
  const clay = (k: string, w: number, h: number) => tm('clay' + k, clayTex(), { rough: 0.95, bump: 3, rep: [w / 2, h / 2] });
  const wood = tm('timber', timberTex(), { rough: 0.85 });
  const { tunY0: b, tunY1: tp, tunX0: s0 } = CW_;
  const L = Hq - s0, xm = (Hq + s0) / 2, hh = tp - b;
  const sets = useMemo(() => { const out: number[] = []; for (let x = TRX1 + 0.5; x < 299.2; x += 1.1) out.push(x); return out; }, []);
  const ground = tm('cutGround', fieldTex(), { rough: 0.97, bump: 1.6, rep: [6, 6], color: '#C8C0A0' });
  return (
    <group>
      {/* the cut face of the earth, the tunnel recess behind it */}
      <mesh geometry={faceGeo(Hq)} material={soil} receiveShadow />
      <Pl p={[xm, (b + tp) / 2, -0.9]} w={L} h={hh} m={clay('back', L, hh)} />
      <Pl p={[xm, tp, -0.45]} r={[Math.PI / 2, 0, 0]} w={L} h={0.9} m={clay('ceil', L, 0.9)} />
      <Pl p={[xm, b, -0.45]} r={[-Math.PI / 2, 0, 0]} w={L} h={0.9} m={clay('floor', L, 0.9)} />
      {Hq < 300 - TUB && <Pl p={[Hq, (b + tp) / 2, -0.45]} r={[0, -Math.PI / 2, 0]} w={0.9} h={hh} m={clay('head', 0.9, hh)} />}
      {/* the shaft down from the trench floor, with its ladder */}
      <Pl p={[s0, (b + FLOOR) / 2, -0.45]} r={[0, Math.PI / 2, 0]} w={0.9} h={FLOOR - b} m={clay('shaft', 0.9, 1.5)} />
      {[-0.2, 0.2].map((z) => <Box key={z} p={[s0 + 0.25, (b + FLOOR) / 2 + 0.15, -0.45 + z]} s={[0.05, 1.75, 0.05]} m={wood} />)}
      {[-3.0, -2.65, -2.3, -1.95].map((y) => <Box key={y} p={[s0 + 0.25, y, -0.45]} s={[0.04, 0.035, 0.42]} m={wood} />)}
      {/* timber sets, the duckboard floor, an air pipe, the spoil */}
      {sets.filter((x) => x < Hq - 0.25).map((x) => (
        <group key={x}>
          <Box p={[x, (b + tp) / 2, -0.82]} s={[0.12, hh, 0.12]} m={wood} />
          <Box p={[x, tp - 0.06, -0.45]} s={[0.14, 0.12, 0.92]} m={wood} />
          <Box p={[x, b + 0.03, -0.45]} s={[0.12, 0.06, 0.92]} m={wood} />
        </group>
      ))}
      {Array.from({ length: Math.max(0, Math.floor((Hq - s0 - 0.6) / 0.25)) }, (_, i) => <Box key={i} p={[s0 + 0.5 + i * 0.25, b + 0.09, -0.4]} s={[0.07, 0.025, 0.55]} m={tm('duckM', plankTex('duckp', '#6E5A44'), { rough: 0.8, bump: 2 })} />)}
      {Hq - s0 > 1.2 && <mesh position={[(s0 + Hq) / 2, tp - 0.2, -0.78]} rotation={[0, 0, Math.PI / 2]} material={tm('pipe', tinTex(), { rough: 0.4, metal: 0.7 })}><cylinderGeometry args={[0.04, 0.04, Hq - s0 - 0.6, 10]} /></mesh>}
      {[0, 1, 2, 3, 4].map((i) => { const x = s0 + 1.2 + i * 0.5; return x < Hq - 1 ? <mesh key={i} geometry={sandbagGeo()} material={tm('sack' + false, sackTex(), { rough: 0.95, bump: 2.5 })} position={[x, b + 0.18 + (i % 2) * 0.16, -0.7]} rotation={[0, i * 0.3, 0]} scale={[0.5, 0.17, 0.3]} castShadow /> : null; })}
      {Hq - s0 > 2 && <Lantern p={[Hq - 1.3, tp - 0.32, -0.55]} />}
      {/* the trench in section: a channel running back along z with bagged lips */}
      <Pl p={[(TRX0 + s0) / 2, FLOOR, -10]} r={[-Math.PI / 2, 0, 0]} w={s0 - TRX0} h={20} m={tm('mudC', mudTex(), { rough: 0.6, rep: [0.6, 6] })} />
      <Pl p={[(s0 + TRX1) / 2, FLOOR, -10.45]} r={[-Math.PI / 2, 0, 0]} w={TRX1 - s0} h={19.1} m={tm('mudC2', mudTex(), { rough: 0.6, rep: [0.6, 6] })} />
      <Pl p={[TRX0, FLOOR / 2, -10]} r={[0, Math.PI / 2, 0]} w={20} h={-FLOOR} m={tm('wickC', wickerTex(), { rough: 0.9, bump: 3.5, rep: [16, 1.5] })} />
      <Pl p={[TRX1, FLOOR / 2, -10]} r={[0, -Math.PI / 2, 0]} w={20} h={-FLOOR} m={tm('wickC', wickerTex(), { rough: 0.9, bump: 3.5, rep: [16, 1.5] })} />
      {Array.from({ length: 32 }, (_, i) => <mesh key={i} geometry={sandbagGeo()} material={tm('sack' + false, sackTex(), { rough: 0.95, bump: 2.5 })} position={[i % 2 ? TRX1 + 0.25 : TRX0 - 0.25, 0.08 + (Math.floor(i / 2) % 2) * 0.15, -0.3 - Math.floor(i / 4) * 0.58]} rotation={[0, Math.PI / 2, 0]} scale={[0.58, 0.17, 0.32]} castShadow receiveShadow />)}
      {/* the ground above, with its grass and poppies */}
      <Pl p={[(230 + TRX0) / 2, 0, -60]} r={[-Math.PI / 2, 0, 0]} w={TRX0 - 230} h={120} m={ground} />
      <Pl p={[(TRX1 + 300 - TUB) / 2, 0, -60]} r={[-Math.PI / 2, 0, 0]} w={300 - TUB - TRX1} h={120} m={ground} />
      <Pl p={[(300 + TUB + 380) / 2, 0, -60]} r={[-Math.PI / 2, 0, 0]} w={380 - 300 - TUB} h={120} m={ground} />
      <Pl p={[300, 0, -60.4]} r={[-Math.PI / 2, 0, 0]} w={2 * TUB} h={119.2} m={ground} />
      <Pl p={[300, -60, -300]} r={[0, 0, 0]} w={900} h={160} m={tm('cutFar', fieldTex(), { rough: 1, color: '#8A8C66', noBump: true })} />
      <primitive object={lipGrass()} />
      {lipPoppies().map((o, i) => <primitive key={i} object={o} />)}
      {/* the twin, halved on the cut: bark and steel, the ladder inside, the roots round its foot */}
      <group position={[300, 0, 0]}>
        <TwinTree t={t} half />
        {ROOTS.map(([k, pts, r0, r1], i) => <mesh key={k} geometry={limbGeo('root' + k, pts, r0, r1, 70 + i, 0.05)} material={tm('root', splinterTex(), { rough: 0.9, bump: 2.5, color: '#8A7058' })} castShadow />)}
      </group>
    </group>
  );
};
export const cutLamp = (t: number): V3 | null => { const n = shotNo(t); const H = n === 17 ? tunHead(t) : 300.36; return H - CW_.tunX0 > 2 ? [H - 1.3, CW_.tunY1 - 0.4, -0.45] : null; };
export const _unused = { wheelGeo, sketchTex };
