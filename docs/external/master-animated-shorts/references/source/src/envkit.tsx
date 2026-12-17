// Environment kit for the Locked-look pass: props with real surfaces and shapes (no more smooth spheres for rocks and trees),
// things that move in the air, and period dressing that says the place and the year without words.
import React, { useMemo } from 'react';
import * as THREE from 'three';
import { V3 } from './cues';
import { memoTex } from './draw';

const rr = (i: number) => { const x = Math.sin(i * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x); };
const std = (o: THREE.MeshStandardMaterialParameters) => new THREE.MeshStandardMaterial(o);
const cacheM = new Map<string, THREE.Material>();
const M = (k: string, make: () => THREE.Material) => { let m = cacheM.get(k); if (!m) { m = make(); cacheM.set(k, m); } return m; };
const cacheG = new Map<string, THREE.BufferGeometry>();
const G = (k: string, make: () => THREE.BufferGeometry) => { let g = cacheG.get(k); if (!g) { g = make(); cacheG.set(k, g); } return g; };

// a lumpy blob: an icosahedron pushed in and out by layered waves (rocks, leaf clumps, bushes)
const lump = (seed: number, amp: number, detail = 3) => G('lump' + seed + amp + detail, () => {
  const g = new THREE.IcosahedronGeometry(1, detail);
  const p = g.attributes.position as THREE.BufferAttribute, v = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i);
    const n = Math.sin(v.x * 3.1 + seed) * Math.sin(v.y * 2.7 + seed * 1.7) * Math.sin(v.z * 3.3 + seed * 2.3)
      + 0.5 * Math.sin(v.x * 7.3 + seed * 3) * Math.sin(v.y * 6.1 + seed) * Math.sin(v.z * 6.9 + seed * 0.7)
      + 0.25 * Math.sin(v.x * 15 + seed) * Math.sin(v.z * 13 + seed * 2);
    v.multiplyScalar(1 + amp * n);
    p.setXYZ(i, v.x, v.y, v.z);
  }
  g.computeVertexNormals();
  return g;
});

// ---------- textures ----------
const speckle = (g: CanvasRenderingContext2D, W: number, H: number, base: string, cols: string[], n: number, r: [number, number], seed: number) => {
  g.fillStyle = base; g.fillRect(0, 0, W, H);
  for (let i = 0; i < n; i++) { g.fillStyle = cols[i % cols.length]; g.globalAlpha = 0.25 + rr(seed + i) * 0.5; g.beginPath(); g.ellipse(rr(seed + i * 2) * W, rr(seed + i * 3) * H, r[0] + rr(seed + i * 5) * r[1], r[0] + rr(seed + i * 7) * r[1], rr(i) * 3, 0, 7); g.fill(); }
  g.globalAlpha = 1;
};
export const rockTex = (col: string) => memoTex('rockK' + col, 512, 512, (g) => {
  speckle(g, 512, 512, col, ['#6A6258', '#C8BEB0', '#8A8070', '#A89C8A', '#5E7048'], 2600, [1.5, 5], 3);
  g.strokeStyle = 'rgba(40,34,30,0.45)'; g.lineWidth = 2;
  for (let i = 0; i < 26; i++) { let x = rr(i + 50) * 512, y = rr(i + 51) * 512; g.beginPath(); g.moveTo(x, y); for (let k = 0; k < 6; k++) { x += (rr(i * 9 + k) - 0.5) * 50; y += rr(i * 7 + k) * 30; g.lineTo(x, y); } g.stroke(); }
});
export const leafTex = (col: string) => memoTex('leafK' + col, 512, 512, (g) => {
  const c = new THREE.Color(col);
  const sh = (k: number) => '#' + c.clone().multiplyScalar(k).getHexString();
  g.fillStyle = sh(0.7); g.fillRect(0, 0, 512, 512);
  for (let i = 0; i < 3800; i++) {
    g.fillStyle = sh(0.55 + rr(i) * 0.75); g.save(); g.translate(rr(i * 2) * 512, rr(i * 3) * 512); g.rotate(rr(i * 5) * 6.28);
    g.beginPath(); g.ellipse(0, 0, 3 + rr(i * 7) * 4, 7 + rr(i * 11) * 6, 0, 0, 7); g.fill(); g.restore();
  }
});
const barkTex = () => memoTex('barkK', 256, 512, (g) => {
  g.fillStyle = '#6A5644'; g.fillRect(0, 0, 256, 512);
  for (let i = 0; i < 160; i++) { g.strokeStyle = rr(i) > 0.5 ? 'rgba(40,30,22,0.55)' : 'rgba(150,130,108,0.4)'; g.lineWidth = 2 + rr(i + 1) * 4; const x = rr(i + 2) * 256; g.beginPath(); g.moveTo(x, rr(i + 3) * 512); g.bezierCurveTo(x + 8, 150, x - 8, 300, x + (rr(i + 4) - 0.5) * 20, rr(i + 5) * 512); g.stroke(); }
});
const netTex = () => memoTex('netK', 256, 256, (g) => {
  g.clearRect(0, 0, 256, 256); g.strokeStyle = 'rgba(120,96,64,0.95)'; g.lineWidth = 2.2;
  for (let k = -256; k < 512; k += 18) { g.beginPath(); g.moveTo(k, 0); g.lineTo(k + 256, 256); g.stroke(); g.beginPath(); g.moveTo(k, 256); g.lineTo(k + 256, 0); g.stroke(); }
  g.fillStyle = '#C89A3A'; for (let i = 0; i < 6; i++) { g.beginPath(); g.arc(20 + i * 42, 8, 6, 0, 7); g.fill(); }
});
const clothTex = (col: string, stripe: string | null) => memoTex('clothK' + col + stripe, 128, 128, (g) => {
  g.fillStyle = col; g.fillRect(0, 0, 128, 128);
  if (stripe) { g.fillStyle = stripe; for (let x = 8; x < 128; x += 28) g.fillRect(x, 0, 10, 128); }
  g.strokeStyle = 'rgba(0,0,0,0.12)'; g.lineWidth = 1; for (let y = 0; y < 128; y += 4) { g.beginPath(); g.moveTo(0, y); g.lineTo(128, y); g.stroke(); }
  g.fillStyle = 'rgba(0,0,0,0.25)'; g.fillRect(0, 120, 128, 8);
});
const woodK = (col: string) => memoTex('woodK' + col, 256, 256, (g) => {
  g.fillStyle = col; g.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 70; i++) { g.strokeStyle = `rgba(${rr(i) > 0.5 ? '40,26,14' : '220,190,150'},${0.12 + rr(i + 1) * 0.2})`; g.lineWidth = 1 + rr(i + 2) * 2; const y = rr(i + 3) * 256; g.beginPath(); g.moveTo(0, y); g.bezierCurveTo(80, y + 6, 170, y - 6, 256, y + (rr(i + 4) - 0.5) * 8); g.stroke(); }
  g.strokeStyle = 'rgba(30,20,10,0.6)'; g.lineWidth = 3; for (const y of [0, 64, 128, 192]) { g.beginPath(); g.moveTo(0, y); g.lineTo(256, y); g.stroke(); }
});
export const rockM = (col: string) => M('rockM' + col, () => std({ map: rockTex(col), bumpMap: rockTex(col), bumpScale: 2.5, roughness: 0.95 }));
const leafM = (col: string) => M('leafM' + col, () => std({ map: leafTex(col), bumpMap: leafTex(col), bumpScale: 4, roughness: 0.85 }));
const barkM = () => M('barkM', () => std({ map: barkTex(), bumpMap: barkTex(), bumpScale: 3, roughness: 0.95 }));
const woodM = (col: string) => M('woodM' + col, () => std({ map: woodK(col), bumpMap: woodK(col), bumpScale: 1.5, roughness: 0.85 }));
const ironM = () => M('ironM', () => std({ color: '#2E2A28', roughness: 0.5, metalness: 0.6 }));

// ---------- v2 foliage: leaf cards ----------
// Reference trees read as thousands of leaves with sky and light breaking through the edge. Each clump is now a darker lumpy core
// wrapped in ~40 alpha-cut leaf cards (one merged mesh), with normals bent outward from the clump centre so the canopy shades
// like a soft volume, and the cards cast dappled shadows.
const leafCardTex = (col: string) => memoTex('leafcard' + col, 256, 256, (g) => {
  g.clearRect(0, 0, 256, 256);
  const c = new THREE.Color(col);
  for (let i = 0; i < 90; i++) {
    const k = 0.62 + rr(i * 3 + 1) * 0.7;
    g.fillStyle = '#' + c.clone().multiplyScalar(k).getHexString();
    const a = rr(i * 5) * 6.28, d = Math.sqrt(rr(i * 7)) * 100;
    g.save(); g.translate(128 + Math.cos(a) * d, 128 + Math.sin(a) * d); g.rotate(a + 1.2 + rr(i) * 0.8);
    g.beginPath(); g.ellipse(0, 0, 6 + rr(i * 11) * 5, 15 + rr(i * 13) * 8, 0, 0, 7); g.fill();
    g.fillStyle = 'rgba(255,255,240,0.18)'; g.beginPath(); g.ellipse(-2, -3, 2.5, 9, 0, 0, 7); g.fill();
    g.restore();
  }
});
const cardGeo = (seed: number, n: number) => G('cards' + seed + ':' + n, () => {
  const pos: number[] = [], nor: number[] = [], uv: number[] = [], idx: number[] = [];
  const v = new THREE.Vector3(), a = new THREE.Vector3(), b = new THREE.Vector3(), up = new THREE.Vector3();
  for (let i = 0; i < n; i++) {
    const th = rr(seed * 13 + i) * Math.PI * 2, ph = Math.acos(1 - 2 * rr(seed * 17 + i * 3) * 0.92);
    const R = 0.78 + rr(seed + i * 5) * 0.3;
    v.set(Math.sin(ph) * Math.cos(th), Math.cos(ph), Math.sin(ph) * Math.sin(th));
    const c = v.clone().multiplyScalar(R);
    up.set(rr(i * 7 + seed) - 0.5, rr(i * 9 + seed) - 0.5, rr(i * 11 + seed) - 0.5).normalize();
    a.crossVectors(v, up).normalize(); b.crossVectors(v, a).normalize();
    const sz = 0.42 + rr(seed + i * 19) * 0.3;
    const base = pos.length / 3;
    for (const [du, dv] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
      const q = c.clone().addScaledVector(a, du * sz).addScaledVector(b, dv * sz);
      pos.push(q.x, q.y, q.z);
      const nn = q.clone().normalize().lerp(v, 0.5).normalize(); nor.push(nn.x, nn.y, nn.z);
      uv.push((du + 1) / 2, (dv + 1) / 2);
    }
    idx.push(base, base + 1, base + 2, base, base + 2, base + 3);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  return g;
});
const cardM = (col: string) => M('cardM' + col, () => std({ map: leafCardTex(col), alphaTest: 0.5, side: THREE.DoubleSide, roughness: 0.78 }));
const coreM = (col: string) => M('coreM' + col, () => std({ map: leafTex(col), color: '#9AA090', roughness: 0.9 }));
// one leafy clump: dark core + leaf cards
export const Clump: React.FC<{ p: V3; s: V3; seed: number; col: string }> = ({ p, s, seed, col }) => (
  <group position={p} scale={s}>
    <mesh scale={0.82} geometry={lump(seed % 7 + 11, 0.24, 2)} material={coreM(col)} castShadow receiveShadow />
    <mesh geometry={cardGeo(seed % 9, 44)} material={cardM(col)} castShadow receiveShadow />
  </group>
);

// ---------- rocks ----------
export const Rock: React.FC<{ p: V3; s: V3; seed: number; col?: string; r?: number }> = ({ p, s, seed, col = '#9A9284', r = 0 }) => (
  <mesh position={p} scale={s} rotation={[0, r, 0]} geometry={lump(seed, 0.22)} material={rockM(col)} castShadow receiveShadow />
);
export const RockPile: React.FC<{ c: V3; n: number; seed: number; spread: [number, number]; size: [number, number]; col?: string; keep?: (x: number, z: number) => boolean }> = ({ c, n, seed, spread, size, col, keep }) => (
  <group>
    {Array.from({ length: n }, (_, i) => {
      const x = c[0] + (rr(seed + i) - 0.5) * spread[0], z = c[2] + (rr(seed + i * 2) - 0.5) * spread[1];
      if (keep && !keep(x, z)) return null;
      const s = size[0] + rr(seed + i * 3) * (size[1] - size[0]);
      return <Rock key={i} p={[x, c[1] + s * 0.15, z]} s={[s * (1 + rr(i) * 0.5), s * (0.55 + rr(i + 1) * 0.3), s]} seed={(seed + i) % 9 + 1} col={col} r={rr(i + 2) * 6} />;
    })}
  </group>
);

// ---------- trees ----------
// an olive: a twisted trunk that forks, silver-green clumps
export const OliveTree: React.FC<{ p: V3; s?: number; seed?: number; col?: string; t?: number }> = ({ p, s = 1, seed = 1, col = '#7A8E58', t = 0 }) => {
  const sway = 0.015 * Math.sin(t * 1.3 + seed);
  return (
    <group position={p} scale={s} rotation={[0, rr(seed) * 6, sway]}>
      <mesh position={[0, 0.6, 0]} rotation={[0, 0, 0.12]} material={barkM()} castShadow><cylinderGeometry args={[0.16, 0.26, 1.2, 9]} /></mesh>
      <mesh position={[0.18, 1.45, 0]} rotation={[0, 0, -0.45]} material={barkM()} castShadow><cylinderGeometry args={[0.09, 0.15, 1.0, 8]} /></mesh>
      <mesh position={[-0.2, 1.4, 0.1]} rotation={[0.2, 0, 0.5]} material={barkM()} castShadow><cylinderGeometry args={[0.08, 0.13, 0.9, 8]} /></mesh>
      {Array.from({ length: 11 }, (_, i) => {
        const a = (i / 11) * 6.28 + seed, rad = 0.35 + rr(seed + i) * 0.75;
        const q: V3 = [Math.cos(a) * rad, 1.9 + rr(seed + i * 3) * 0.75 - rad * 0.25, Math.sin(a) * rad * 0.8];
        const k = 0.42 + rr(seed + i * 5) * 0.32;
        return <Clump key={i} p={q} s={[k * 1.25, k * 0.8, k]} seed={seed + i} col={col} />;
      })}
    </group>
  );
};
// a cypress: a tall dark flame of a tree
export const Cypress: React.FC<{ p: V3; h?: number; seed?: number; t?: number }> = ({ p, h = 6, seed = 1, t = 0 }) => (
  <group position={p} rotation={[0, 0, 0.01 * Math.sin(t * 1.1 + seed)]}>
    <mesh position={[0, 0.3, 0]} material={barkM()}><cylinderGeometry args={[0.08, 0.12, 0.6, 6]} /></mesh>
    {Array.from({ length: 7 }, (_, i) => {
      const u = i / 6, w = (0.62 - u * 0.45) * h / 6;
      return <Clump key={i} p={[(rr(seed + i) - 0.5) * 0.1, 0.6 + u * h * 0.85, 0]} s={[w, h * 0.13, w]} seed={seed + i * 3} col="#2E5232" />;
    })}
  </group>
);
export const Bush: React.FC<{ p: V3; s?: number; seed?: number; col?: string; flowers?: string }> = ({ p, s = 0.6, seed = 1, col = '#5E8A3E', flowers }) => (
  <group position={p}>
    {[0, 1, 2].map((i) => <Clump key={i} p={[(i - 1) * s * 0.6, s * (0.5 + rr(seed + i) * 0.2), (rr(seed + i * 2) - 0.5) * s * 0.5]} s={[s, s * 0.75, s]} seed={seed + i * 5} col={col} />)}
    {flowers && Array.from({ length: 10 }, (_, i) => <mesh key={'f' + i} position={[(rr(seed + i * 4) - 0.5) * s * 2.2, s * (0.6 + rr(seed + i * 5) * 0.5), (rr(seed + i * 6) - 0.2) * s * 0.9]} material={M('flw' + flowers, () => std({ color: flowers, roughness: 0.6 }))}><sphereGeometry args={[0.045 * s / 0.6, 6, 5]} /></mesh>)}
  </group>
);

// ---------- life in the air ----------
const softTex = () => memoTex('softpuffK', 128, 128, (g) => {
  const gr = g.createRadialGradient(64, 64, 2, 64, 64, 62);
  gr.addColorStop(0, 'rgba(255,255,255,0.95)'); gr.addColorStop(0.5, 'rgba(255,255,255,0.6)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = gr; g.fillRect(0, 0, 128, 128);
});
// chimney / candle smoke: puffs rise, swell and fade, drifting with the wind
export const Smoke: React.FC<{ p: V3; t: number; cam: V3; n?: number; s?: number; rise?: number; col?: string; o?: number; wind?: number }> = ({ p, t, cam, n = 9, s = 0.5, rise = 0.5, col = '#E8E4E0', o = 0.55, wind = 0.3 }) => {
  const mats = useMemo(() => Array.from({ length: n }, () => new THREE.MeshBasicMaterial({ map: softTex(), color: col, transparent: true, depthWrite: false, toneMapped: false })), [col, n]);
  return (
    <group>
      {Array.from({ length: n }, (_, i) => {
        const life = ((t * rise / (s * 4)) + i / n) % 1;
        const q: V3 = [p[0] + life * wind * 3 + 0.1 * Math.sin(t + i), p[1] + life * s * 6, p[2] + 0.05 * Math.cos(t * 0.7 + i)];
        const yaw = Math.atan2(cam[0] - q[0], cam[2] - q[2]);
        const m = mats[i]; m.opacity = o * Math.sin(life * Math.PI) * (1 - life * 0.4);
        return <mesh key={i} position={q} rotation={[0, yaw, life * 2 + i]} material={m} scale={s * (0.5 + life * 1.6)} renderOrder={4}><planeGeometry args={[1, 1]} /></mesh>;
      })}
    </group>
  );
};
// a washing line between two poles, cloths flapping
export const Laundry: React.FC<{ a: V3; b: V3; t: number; items: [string, string | null, number, number][] }> = ({ a, b, t, items }) => {
  const pole = woodM('#8A6A48');
  const dx = b[0] - a[0], dz = b[2] - a[2], len = Math.hypot(dx, dz), yaw = Math.atan2(-dz, dx);
  return (
    <group position={a} rotation={[0, yaw, 0]}>
      <mesh position={[0, a[1] > 0 ? 0 : 1.1, 0]} material={pole} castShadow><cylinderGeometry args={[0.04, 0.05, 2.2, 6]} /></mesh>
      <mesh position={[len, 1.1, 0]} material={pole} castShadow><cylinderGeometry args={[0.04, 0.05, 2.2, 6]} /></mesh>
      <mesh position={[len / 2, 2.05, 0]} rotation={[0, 0, Math.PI / 2]} material={M('rope', () => std({ color: '#D8C8A8', roughness: 0.9 }))}><cylinderGeometry args={[0.008, 0.008, len, 4]} /></mesh>
      {items.map(([col, stripe, u, w], i) => {
        const flap = 0.25 + 0.18 * Math.sin(t * 3.2 + i * 1.7) + 0.08 * Math.sin(t * 7.1 + i);
        const h = w * 1.2;
        return (
          <group key={i} position={[u * len, 2.04 - 0.06 * Math.sin(u * Math.PI), 0]} rotation={[flap, 0, 0.04 * Math.sin(t * 2 + i)]}>
            <mesh position={[0, -h / 2, 0]} material={M('cl' + col + stripe, () => std({ map: clothTex(col, stripe), roughness: 0.9, side: THREE.DoubleSide }))} castShadow><planeGeometry args={[w, h, 1, 4]} /></mesh>
          </group>
        );
      })}
    </group>
  );
};

// ---------- props ----------
export const Barrel: React.FC<{ p: V3; s?: number; r?: number; lie?: boolean }> = ({ p, s = 1, r = 0, lie }) => (
  <group position={p} rotation={lie ? [0, r, Math.PI / 2] : [0, r, 0]} scale={s}>
    <mesh position={[0, 0.42, 0]} material={woodM('#8A5E36')} castShadow receiveShadow><cylinderGeometry args={[0.27, 0.27, 0.84, 16]} /></mesh>
    <mesh position={[0, 0.42, 0]} scale={[1.08, 0.7, 1.08]} material={woodM('#8A5E36')} castShadow><sphereGeometry args={[0.27, 16, 8]} /></mesh>
    {[0.1, 0.32, 0.52, 0.74].map((y) => <mesh key={y} position={[0, y, 0]} rotation={[Math.PI / 2, 0, 0]} material={ironM()}><torusGeometry args={[0.285 + (y > 0.2 && y < 0.6 ? 0.012 : 0), 0.012, 4, 20]} /></mesh>)}
  </group>
);
export const Crate: React.FC<{ p: V3; s?: number; r?: number }> = ({ p, s = 0.5, r = 0 }) => (
  <group position={p} rotation={[0, r, 0]}>
    <mesh position={[0, s / 2, 0]} material={woodM('#A0784E')} castShadow receiveShadow><boxGeometry args={[s, s, s]} /></mesh>
    {[-1, 1].map((k) => <mesh key={k} position={[0, s / 2, k * (s / 2 + 0.005)]} rotation={[0, 0, Math.PI / 4]} material={woodM('#7A5634')}><boxGeometry args={[s * 1.3, 0.05, 0.01]} /></mesh>)}
  </group>
);
// a wicker basket with lemons or fish
export const Basket: React.FC<{ p: V3; s?: number; fill?: string }> = ({ p, s = 1, fill = '#F2D040' }) => (
  <group position={p} scale={s}>
    <mesh position={[0, 0.13, 0]} material={M('wicker', () => std({ map: woodK('#B8925A'), roughness: 0.95 }))} castShadow receiveShadow><cylinderGeometry args={[0.24, 0.18, 0.26, 14, 1, true]} /></mesh>
    <mesh position={[0, 0.02, 0]} material={M('wicker', () => std({ color: '#B8925A' }))}><cylinderGeometry args={[0.18, 0.18, 0.04, 14]} /></mesh>
    {Array.from({ length: 9 }, (_, i) => <mesh key={i} position={[(rr(i) - 0.5) * 0.3, 0.25 + rr(i + 1) * 0.06, (rr(i + 2) - 0.5) * 0.3]} scale={[1, 0.8, 0.8]} material={M('fill' + fill, () => std({ color: fill, roughness: 0.5 }))} castShadow><sphereGeometry args={[0.055, 8, 6]} /></mesh>)}
  </group>
);
// a fishing net hung or draped, with cork floats
export const Net: React.FC<{ p: V3; w: number; h: number; r?: V3; t?: number }> = ({ p, w, h, r = [0, 0, 0], t = 0 }) => (
  <mesh position={p} rotation={[r[0] + 0.03 * Math.sin(t * 1.5), r[1], r[2]]} material={M('netM', () => std({ map: netTex(), transparent: true, alphaTest: 0.3, side: THREE.DoubleSide, roughness: 0.9 }))} castShadow>
    <planeGeometry args={[w, h, 6, 6]} />
  </mesh>
);
// a coil of rope on the planks
export const RopeCoil: React.FC<{ p: V3; s?: number }> = ({ p, s = 1 }) => (
  <group position={p} scale={s}>
    {[0, 1, 2].map((i) => <mesh key={i} position={[0, 0.03 + i * 0.035, 0]} rotation={[Math.PI / 2, 0, 0]} material={M('ropeM', () => std({ color: '#C8B088', roughness: 0.95 }))} castShadow><torusGeometry args={[0.2 - i * 0.03, 0.022, 6, 22]} /></mesh>)}
  </group>
);
// a lobster pot: a domed cage of laths
export const LobsterPot: React.FC<{ p: V3; r?: number }> = ({ p, r = 0 }) => (
  <group position={p} rotation={[0, r, 0]}>
    <mesh position={[0, 0.03, 0]} material={woodM('#7A5A3A')} castShadow><boxGeometry args={[0.6, 0.05, 0.4]} /></mesh>
    {[-0.25, -0.08, 0.08, 0.25].map((x) => <mesh key={x} position={[x, 0.05, 0]} rotation={[0, Math.PI / 2, 0]} material={woodM('#8A6A48')} castShadow><torusGeometry args={[0.2, 0.012, 4, 12, Math.PI]} /></mesh>)}
    <mesh position={[0, 0.05, 0]} material={M('potnet', () => std({ map: netTex(), transparent: true, alphaTest: 0.3, side: THREE.DoubleSide }))} rotation={[0, 0, 0]}><cylinderGeometry args={[0.2, 0.2, 0.55, 12, 1, true, 0, Math.PI]} /></mesh>
  </group>
);
// chickens pecking about
export const Chicken: React.FC<{ p: V3; t: number; seed: number; col?: string }> = ({ p, t, seed, col = '#F4EEE2' }) => {
  const peck = Math.max(0, Math.sin(t * 5 + seed * 3)) ** 6;
  const step = 0.15 * Math.sin(t * 0.6 + seed);
  return (
    <group position={[p[0] + step, p[1], p[2] + 0.1 * Math.cos(t * 0.5 + seed)]} rotation={[0, seed * 2 + 0.3 * Math.sin(t * 0.6 + seed), 0]}>
      <mesh position={[0, 0.16, 0]} scale={[1, 0.8, 1.3]} material={M('chk' + col, () => std({ color: col, roughness: 0.9 }))} castShadow><sphereGeometry args={[0.1, 12, 8]} /></mesh>
      <mesh position={[0, 0.16, -0.13]} rotation={[0.6, 0, 0]} material={M('chk' + col, () => std({ color: col }))}><coneGeometry args={[0.06, 0.12, 6]} /></mesh>
      <group position={[0, 0.25 - peck * 0.12, 0.11 + peck * 0.05]} rotation={[peck * 1.0, 0, 0]}>
        <mesh material={M('chk' + col, () => std({ color: col }))}><sphereGeometry args={[0.055, 10, 8]} /></mesh>
        <mesh position={[0, 0.05, 0]} material={M('comb', () => std({ color: '#D8282E' }))}><boxGeometry args={[0.015, 0.04, 0.06]} /></mesh>
        <mesh position={[0, -0.005, 0.06]} rotation={[Math.PI / 2, 0, 0]} material={M('beak', () => std({ color: '#E8A030' }))}><coneGeometry args={[0.015, 0.04, 5]} /></mesh>
        <mesh position={[0.035, 0.01, 0.03]} material={M('eyeK', () => new THREE.MeshBasicMaterial({ color: '#111' }))}><sphereGeometry args={[0.008, 5, 4]} /></mesh>
        <mesh position={[-0.035, 0.01, 0.03]} material={M('eyeK', () => new THREE.MeshBasicMaterial({ color: '#111' }))}><sphereGeometry args={[0.008, 5, 4]} /></mesh>
      </group>
      {[-0.04, 0.04].map((x) => <mesh key={x} position={[x, 0.04, 0]} material={M('leg', () => std({ color: '#E8A030' }))}><cylinderGeometry args={[0.006, 0.006, 0.08, 4]} /></mesh>)}
    </group>
  );
};
// a Genoese watchtower on the headland: round, stone, machicolated top (the island's signature)
export const Tower: React.FC<{ p: V3; s?: number; stone: THREE.Material }> = ({ p, s = 1, stone }) => (
  <group position={p} scale={s}>
    <mesh position={[0, 3, 0]} material={stone} castShadow receiveShadow><cylinderGeometry args={[1.5, 1.8, 6, 20]} /></mesh>
    <mesh position={[0, 6.3, 0]} material={stone} castShadow><cylinderGeometry args={[1.85, 1.6, 0.7, 20]} /></mesh>
    {Array.from({ length: 12 }, (_, i) => { const a = (i / 12) * 6.28; return <mesh key={i} position={[Math.cos(a) * 1.75, 6.85, Math.sin(a) * 1.75]} material={stone} castShadow><boxGeometry args={[0.4, 0.45, 0.3]} /></mesh>; })}
    <mesh position={[0, 4.2, 1.62]} material={M('twin', () => new THREE.MeshBasicMaterial({ color: '#2A2220' }))}><planeGeometry args={[0.35, 0.6]} /></mesh>
  </group>
);
// foam rings where posts stand in the water
export const Foam: React.FC<{ p: V3; r: number; t: number; seed?: number }> = ({ p, r, t, seed = 0 }) => {
  const u = ((t * 0.6 + seed * 0.37) % 1);
  return (
    <group position={p} rotation={[-Math.PI / 2, 0, 0]}>
      <mesh material={M('foam1', () => new THREE.MeshBasicMaterial({ color: '#FFFFFF', transparent: true, opacity: 0.6, depthWrite: false, toneMapped: false }))} renderOrder={2}><ringGeometry args={[r, r + 0.06, 20]} /></mesh>
      <mesh renderOrder={2}><ringGeometry args={[r + u * 0.35, r + u * 0.35 + 0.03, 20]} /><meshBasicMaterial color="#FFFFFF" transparent opacity={0.5 * (1 - u)} depthWrite={false} toneMapped={false} /></mesh>
    </group>
  );
};
// a gilded frame with a painted canvas
export const Painting: React.FC<{ p: V3; w: number; h: number; tex: THREE.Texture; r?: number; gold: THREE.Material }> = ({ p, w, h, tex, r = 0, gold }) => (
  <group position={p} rotation={[0, r, 0]}>
    <mesh material={gold} castShadow><boxGeometry args={[w + 0.16, h + 0.16, 0.06]} /></mesh>
    <mesh position={[0, 0, 0.032]}><planeGeometry args={[w, h]} /><meshStandardMaterial map={tex} roughness={0.7} /></mesh>
  </group>
);
// a painted battle scene for the war room wall: a general on a rearing horse before smoke and a sky
export const battleTex = () => memoTex('battleK', 512, 640, (g) => {
  const sky = g.createLinearGradient(0, 0, 0, 640); sky.addColorStop(0, '#5A6A88'); sky.addColorStop(0.5, '#D8B888'); sky.addColorStop(1, '#4A3A28');
  g.fillStyle = sky; g.fillRect(0, 0, 512, 640);
  g.fillStyle = 'rgba(240,230,210,0.6)'; for (let i = 0; i < 14; i++) { g.beginPath(); g.arc(rr(i) * 512, 300 + rr(i + 1) * 120, 40 + rr(i + 2) * 50, 0, 7); g.fill(); }
  g.fillStyle = '#3A2E22'; g.beginPath(); g.moveTo(0, 470); g.quadraticCurveTo(256, 420, 512, 480); g.lineTo(512, 640); g.lineTo(0, 640); g.fill();
  // horse and rider
  g.fillStyle = '#E8E0D0'; g.beginPath(); g.ellipse(250, 420, 95, 45, -0.35, 0, 7); g.fill();
  g.beginPath(); g.moveTo(320, 380); g.lineTo(370, 290); g.lineTo(395, 300); g.lineTo(350, 400); g.fill();
  g.strokeStyle = '#E8E0D0'; g.lineWidth = 16; g.lineCap = 'round'; for (const [x0, y0, x1, y1] of [[200, 450, 170, 540], [230, 455, 250, 545], [300, 410, 350, 340], [310, 420, 360, 380]]) { g.beginPath(); g.moveTo(x0, y0); g.lineTo(x1, y1); g.stroke(); }
  g.fillStyle = '#22305A'; g.beginPath(); g.ellipse(255, 345, 28, 45, 0.1, 0, 7); g.fill();
  g.fillStyle = '#F4E4D0'; g.beginPath(); g.arc(258, 288, 18, 0, 7); g.fill();
  g.fillStyle = '#1C1A22'; g.beginPath(); g.ellipse(258, 274, 34, 10, 0, 0, 7); g.fill();
  g.fillStyle = '#B8262E'; g.beginPath(); g.moveTo(240, 330); g.quadraticCurveTo(170, 300, 150, 360); g.quadraticCurveTo(200, 350, 245, 370); g.fill();
  g.strokeStyle = '#22305A'; g.lineWidth = 9; g.beginPath(); g.moveTo(275, 330); g.lineTo(330, 250); g.stroke();
});
export const _ek = [ironM, leafM];
