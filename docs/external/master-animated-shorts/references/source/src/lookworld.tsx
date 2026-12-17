// Reference-style depth pass: the things that make a set feel like a place, not a stage.
//  - foreground: grass blades right at the lens, so every shot has a near layer
//  - far layer: ridge after ridge of hills that fade into the haze (aerial perspective), clouds, a sun glow
//  - life: a distant village, gulls, ships on the horizon, dust motes in the light
//  - the war room gets a real night view through its windows and moonbeams across the floor
import React, { useMemo } from 'react';
import * as THREE from 'three';
import { V3, rnd } from './cues';
import { memoTex, liveTex } from './draw';
import { glowTex, puffTex } from './props';

const rr = (i: number) => { const x = Math.sin(i * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x); };

// ---------- grass: thousands of tapered blades, swaying, lit by the scene ----------
const bladeGeo = (() => {
  let g: THREE.BufferGeometry | null = null;
  return () => {
    if (g) return g;
    g = new THREE.BufferGeometry();
    const pos = [-0.5, 0, 0, 0.5, 0, 0, -0.32, 0.45, 0.02, 0.32, 0.45, 0.02, -0.12, 0.8, 0.05, 0.12, 0.8, 0.05, 0, 1, 0.08];
    const col: number[] = [];
    for (let i = 0; i < 7; i++) { const y = pos[i * 3 + 1]; const k = 0.35 + 0.65 * y; col.push(k, k, k); }
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    g.setIndex([0, 1, 2, 1, 3, 2, 2, 3, 4, 3, 5, 4, 4, 5, 6]);
    g.computeVertexNormals();
    return g;
  };
})();
type GrassP = { t: number; c: V3; rx: number; rz: number; n: number; seed: number; h?: number; w?: number; col?: string; tip?: string; keep?: (x: number, z: number) => boolean; yAt?: (x: number, z: number) => number };
export const Grass: React.FC<GrassP> = ({ t, c, rx, rz, n, seed, h = 0.28, w = 0.035, col = '#4E7A30', keep, yAt }) => {
  const mesh = useMemo(() => {
    const m = new THREE.MeshStandardMaterial({ color: col, vertexColors: true, roughness: 0.85, side: THREE.DoubleSide });
    const im = new THREE.InstancedMesh(bladeGeo(), m, n);
    im.receiveShadow = true; im.castShadow = false; im.frustumCulled = false;
    const tint = new THREE.Color();
    for (let i = 0; i < n; i++) { tint.setHSL(0.24 + (rr(seed + i * 7) - 0.5) * 0.06, 0.45 + rr(seed + i * 3) * 0.2, 0.42 + rr(seed + i * 5) * 0.2); im.setColorAt(i, tint); }
    return im;
  }, [n, seed, col]);
  const o = useMemo(() => new THREE.Object3D(), []);
  for (let i = 0; i < n; i++) {
    let x = c[0] + (rr(seed + i) - 0.5) * 2 * rx, z = c[2] + (rr(seed + i + 0.37) - 0.5) * 2 * rz;
    if (keep && !keep(x, z)) { x = 1e4; z = 1e4; }
    const hh = h * (0.45 + rr(seed + i * 1.3) * 0.9);
    o.position.set(x, yAt && x < 1e3 ? yAt(x, z) : c[1], z);
    o.rotation.set(0, rr(seed + i * 2.1) * Math.PI * 2, 0.18 * (rr(seed + i * 4.7) - 0.5) + 0.07 * Math.sin(t * 2.1 + x * 1.3 + z * 0.7));
    o.scale.set(w * (0.7 + rr(seed + i * 9.1) * 0.6), hh, 1);
    o.updateMatrix();
    mesh.setMatrixAt(i, o.matrix);
  }
  mesh.instanceMatrix.needsUpdate = true;
  return <primitive object={mesh} />;
};

// ---------- hills: ridge strips that sit one behind another; fog turns the far ones pale ----------
const ridgeGeo = (w: number, h: number, seed: number, seg = 48) => {
  const pos: number[] = [], idx: number[] = [];
  for (let i = 0; i <= seg; i++) {
    const u = i / seg, x = (u - 0.5) * w;
    const y = h * (0.55 + 0.25 * Math.sin(u * 6.3 + seed) + 0.14 * Math.sin(u * 17.1 + seed * 2.3) + 0.06 * Math.sin(u * 41 + seed * 5));
    pos.push(x, 0, 0, x, Math.max(0.5, y), 0);
    if (i < seg) { const a = i * 2; idx.push(a, a + 2, a + 1, a + 1, a + 2, a + 3); }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals();
  return g;
};
export const Ridges: React.FC<{ c: V3; yaw?: number; rows: { z: number; w: number; h: number; col: string }[]; seed?: number }> = ({ c, yaw = 0, rows, seed = 1 }) => {
  const geos = useMemo(() => rows.map((r, i) => ridgeGeo(r.w, r.h, seed + i * 3.7)), [rows, seed]);
  const mats = useMemo(() => rows.map((r) => new THREE.MeshStandardMaterial({ color: r.col, roughness: 1, side: THREE.DoubleSide })), [rows]);
  return (
    <group position={c} rotation={[0, yaw, 0]}>
      {rows.map((r, i) => <mesh key={i} geometry={geos[i]} material={mats[i]} position={[0, 0, r.z]} />)}
    </group>
  );
};

const cloudTex = () => memoTex('cloudsoft', 128, 128, (g) => {
  const gr = g.createRadialGradient(64, 58, 6, 64, 64, 62);
  gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.55, 'rgba(255,255,255,0.85)'); gr.addColorStop(0.8, 'rgba(236,240,248,0.45)'); gr.addColorStop(1, 'rgba(230,236,246,0)');
  g.fillStyle = gr; g.fillRect(0, 0, 128, 128);
});
// ---------- sky: soft clouds and a low sun glow (both ignore the fog) ----------
export const Clouds: React.FC<{ cam: V3; t: number; list: [number, number, number, number][]; col?: string; o?: number }> = ({ cam, t, list, col = '#FFFFFF', o = 0.9 }) => {
  const mat = useMemo(() => new THREE.MeshBasicMaterial({ map: cloudTex(), color: col, transparent: true, opacity: o, depthWrite: false, fog: false, toneMapped: false }), [col, o]);
  return (
    <group>
      {list.map(([x, y, z, s], i) => (
        <group key={i} position={[x + t * 0.25, y, z]}>
          {Array.from({ length: 6 }, (_, k) => {
            const p: V3 = [(rr(i * 9 + k) - 0.5) * s * 1.8, (rr(i * 9 + k + 3) - 0.3) * s * 0.35, (rr(i * 9 + k + 5) - 0.5) * s * 0.4];
            const yaw = Math.atan2(cam[0] - (x + p[0]), cam[2] - (z + p[2]));
            const sc = s * (0.55 + rr(i * 9 + k + 7) * 0.6);
            return <mesh key={k} position={p} rotation={[0, yaw, 0]} material={mat} renderOrder={-5}><planeGeometry args={[sc, sc * 0.7]} /></mesh>;
          })}
        </group>
      ))}
    </group>
  );
};
export const SunGlow: React.FC<{ cam: V3; dir: V3; col: string; s?: number; o?: number }> = ({ cam, dir, col, s = 70, o = 0.85 }) => {
  const mat = useMemo(() => new THREE.MeshBasicMaterial({ map: glowTex(), color: col, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, fog: false, toneMapped: false }), [col]);
  mat.opacity = o;
  const d = new THREE.Vector3(...dir).normalize().multiplyScalar(200);
  const p: V3 = [cam[0] + d.x, cam[1] + d.y, cam[2] + d.z];
  const yaw = Math.atan2(-d.x, -d.z), pitch = Math.atan2(-d.y, Math.hypot(d.x, d.z));
  return (
    <group position={p} rotation={[0, yaw, 0]}><group rotation={[-pitch, 0, 0]}>
      <mesh material={mat} renderOrder={-6}><planeGeometry args={[s, s]} /></mesh>
      <mesh material={mat} renderOrder={-6} scale={2.6}><planeGeometry args={[s, s]} /></mesh>
    </group></group>
  );
};

// ---------- a hill village: stucco boxes, terracotta roofs, a bell tower ----------
export const Village: React.FC<{ c: V3; n: number; seed: number; spread: [number, number]; s?: number }> = ({ c, n, seed, spread, s = 1 }) => {
  const walls = useMemo(() => ['#F0D2A0', '#E8C08A', '#F4E2C0', '#E0B488'].map((col) => new THREE.MeshStandardMaterial({ color: col, roughness: 0.9 })), []);
  const roof = useMemo(() => new THREE.MeshStandardMaterial({ color: '#C8603A', roughness: 0.85 }), []);
  const win = useMemo(() => new THREE.MeshBasicMaterial({ color: '#4A3A30' }), []);
  return (
    <group position={c} scale={s}>
      {Array.from({ length: n }, (_, i) => {
        const x = (rr(seed + i) - 0.5) * spread[0], z = (rr(seed + i + 0.5) - 0.5) * spread[1];
        const w = 2 + rr(seed + i * 3) * 2.2, d = 2 + rr(seed + i * 5) * 1.8, h = 2.4 + rr(seed + i * 7) * 3;
        const y = (z + spread[1] / 2) * 0.35;
        return (
          <group key={i} position={[x, y, z]} rotation={[0, (rr(seed + i * 11) - 0.5) * 0.5, 0]}>
            <mesh material={walls[i % 4]} position={[0, h / 2, 0]} castShadow receiveShadow><boxGeometry args={[w, h, d]} /></mesh>
            <mesh material={roof} position={[0, h + 0.45, 0]} rotation={[0, Math.PI / 4, 0]} scale={[1, 0.55, 1]} castShadow><coneGeometry args={[Math.hypot(w, d) / 2 + 0.2, 1.6, 4]} /></mesh>
            {[-0.25, 0.25].map((k) => <mesh key={k} material={win} position={[k * w, h * 0.6, d / 2 + 0.01]}><planeGeometry args={[0.35, 0.5]} /></mesh>)}
          </group>
        );
      })}
      <group position={[spread[0] * 0.12, spread[1] * 0.3, -spread[1] * 0.2]}>
        <mesh material={walls[2]} position={[0, 5, 0]} castShadow><boxGeometry args={[1.8, 10, 1.8]} /></mesh>
        <mesh material={roof} position={[0, 11, 0]} rotation={[0, Math.PI / 4, 0]} castShadow><coneGeometry args={[1.5, 2.2, 4]} /></mesh>
        <mesh material={win} position={[0, 8.6, 0.91]}><planeGeometry args={[0.6, 1.0]} /></mesh>
      </group>
    </group>
  );
};

// ---------- gulls: two-frame flapping V shapes drifting across the sky ----------
const gullTex = (f: number) => memoTex('gull' + f, 128, 64, (g) => {
  g.strokeStyle = '#2A2228'; g.lineWidth = 7; g.lineCap = 'round'; g.lineJoin = 'round';
  g.beginPath();
  if (f === 0) { g.moveTo(8, 18); g.quadraticCurveTo(36, 8, 64, 36); g.quadraticCurveTo(92, 8, 120, 18); }
  else { g.moveTo(10, 46); g.quadraticCurveTo(36, 30, 64, 34); g.quadraticCurveTo(92, 30, 118, 46); }
  g.stroke();
});
export const Gulls: React.FC<{ t: number; cam: V3; list: [number, number, number, number][] }> = ({ t, cam, list }) => (
  <group>
    {list.map(([x, y, z, ph], i) => {
      const px = x + t * (1.6 + rnd(i) * 0.6) * (i % 2 ? -1 : 1), py = y + 0.4 * Math.sin(t * 0.9 + ph);
      const f = Math.floor(t * 7 + ph * 3) % 2;
      const yaw = Math.atan2(cam[0] - px, cam[2] - z);
      return <mesh key={i} position={[px, py, z]} rotation={[0, yaw, 0.15 * Math.sin(t + ph)]}>
        <planeGeometry args={[0.9, 0.45]} />
        <meshBasicMaterial map={gullTex(f)} transparent alphaTest={0.1} side={THREE.DoubleSide} toneMapped={false} />
      </mesh>;
    })}
  </group>
);

// ---------- ships on the horizon: hull and two sails ----------
export const Ships: React.FC<{ t: number; list: [number, number, number][] }> = ({ t, list }) => {
  const hull = useMemo(() => new THREE.MeshStandardMaterial({ color: '#5A3A26', roughness: 0.8 }), []);
  const sail = useMemo(() => new THREE.MeshStandardMaterial({ color: '#F4ECD8', roughness: 0.9, side: THREE.DoubleSide }), []);
  return (
    <group>
      {list.map(([x, z, s], i) => (
        <group key={i} position={[x + t * 0.3, 0, z]} scale={s} rotation={[0.02 * Math.sin(t * 1.3 + i), 0.6, 0]}>
          <mesh material={hull} position={[0, 0.4, 0]}><boxGeometry args={[1.2, 0.8, 5]} /></mesh>
          {[-1.2, 0.6].map((k, j) => <mesh key={j} material={sail} position={[0, 3.2 - j * 0.4, k]}><planeGeometry args={[2.8 - j * 0.6, 3.6 - j * 0.6]} /></mesh>)}
        </group>
      ))}
    </group>
  );
};

// ---------- dust motes floating in a light (additive specks) ----------
export const Motes: React.FC<{ t: number; c: V3; r: V3; n: number; col: string; o?: number; s?: number }> = ({ t, c, r, n, col, o = 0.7, s = 0.012 }) => {
  const mat = useMemo(() => new THREE.MeshBasicMaterial({ map: glowTex(), color: col, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false }), [col]);
  mat.opacity = o;
  return (
    <group>
      {Array.from({ length: n }, (_, i) => {
        const x = c[0] + (rr(i) - 0.5) * 2 * r[0] + 0.08 * Math.sin(t * 0.4 + i);
        const y = c[1] + ((((rr(i + 1) - 0.5) * 2 * r[1] + t * 0.05 * (rr(i + 2) - 0.3)) % (2 * r[1])) + 2 * r[1]) % (2 * r[1]) - r[1];
        const z = c[2] + (rr(i + 3) - 0.5) * 2 * r[2] + 0.06 * Math.cos(t * 0.33 + i);
        const tw = 0.6 + 0.4 * Math.sin(t * 3 + i * 1.7);
        return <mesh key={i} position={[x, y, z]} material={mat} scale={s * (0.6 + rr(i + 4)) * (1 + tw)}><planeGeometry args={[1, 1]} /></mesh>;
      })}
    </group>
  );
};

// ---------- a shaft of light: a soft additive slab from a window down to the floor ----------
const beamTex = () => memoTex('beam', 64, 256, (g) => {
  const gr = g.createLinearGradient(0, 0, 0, 256);
  gr.addColorStop(0, 'rgba(255,255,255,0.9)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = gr; g.fillRect(0, 0, 64, 256);
  const gx = g.createLinearGradient(0, 0, 64, 0);
  gx.addColorStop(0, 'rgba(0,0,0,1)'); gx.addColorStop(0.25, 'rgba(0,0,0,0)'); gx.addColorStop(0.75, 'rgba(0,0,0,0)'); gx.addColorStop(1, 'rgba(0,0,0,1)');
  g.globalCompositeOperation = 'destination-out'; g.fillStyle = gx; g.fillRect(0, 0, 64, 256);
});
export const Beam: React.FC<{ from: V3; to: V3; w: number; col: string; o: number }> = ({ from, to, w, col, o }) => {
  const a = new THREE.Vector3(...from), b = new THREE.Vector3(...to);
  const mid = a.clone().add(b).multiplyScalar(0.5), len = a.distanceTo(b);
  const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, -1, 0), b.clone().sub(a).normalize());
  return (
    <group position={mid} quaternion={q}>
      {[0, Math.PI / 2].map((ry) => (
        <mesh key={ry} rotation={[0, ry, 0]} renderOrder={6}>
          <planeGeometry args={[w, len]} />
          <meshBasicMaterial map={beamTex()} color={col} transparent opacity={o} blending={THREE.AdditiveBlending} depthWrite={false} side={THREE.DoubleSide} toneMapped={false} />
        </mesh>
      ))}
    </group>
  );
};

// ---------- the view out of the war-room windows: moonlit Paris, hills fading into the night haze ----------
export const nightViewTex = () => memoTex('nightview', 512, 900, (g) => {
  const W = 512, H = 900;
  const sky = g.createLinearGradient(0, 0, 0, H);
  sky.addColorStop(0, '#0A1030'); sky.addColorStop(0.55, '#1E2E62'); sky.addColorStop(0.78, '#3E5492'); sky.addColorStop(1, '#2A3460');
  g.fillStyle = sky; g.fillRect(0, 0, W, H);
  for (let i = 0; i < 120; i++) { g.fillStyle = `rgba(255,255,235,${0.3 + rr(i) * 0.6})`; g.beginPath(); g.arc(rr(i + 1) * W, rr(i + 2) * H * 0.6, 0.6 + rr(i + 3) * 1.4, 0, 7); g.fill(); }
  // the moon and its halo
  const mx = W * 0.68, my = H * 0.2;
  const halo = g.createRadialGradient(mx, my, 10, mx, my, 170);
  halo.addColorStop(0, 'rgba(220,230,255,0.55)'); halo.addColorStop(1, 'rgba(220,230,255,0)');
  g.fillStyle = halo; g.fillRect(0, 0, W, H);
  g.fillStyle = '#F4F2E4'; g.beginPath(); g.arc(mx, my, 34, 0, 7); g.fill();
  g.fillStyle = 'rgba(180,180,170,0.35)'; for (const [dx, dy, r] of [[-10, -6, 7], [8, 10, 5], [12, -12, 4]]) { g.beginPath(); g.arc(mx + dx, my + dy, r, 0, 7); g.fill(); }
  // three ridges, lighter as they recede (haze)
  const ridge = (y0: number, amp: number, col: string, k: number) => {
    g.fillStyle = col; g.beginPath(); g.moveTo(0, H);
    for (let x = 0; x <= W; x += 8) g.lineTo(x, y0 - amp * (0.5 + 0.3 * Math.sin(x * 0.012 + k) + 0.2 * Math.sin(x * 0.037 + k * 2)));
    g.lineTo(W, H); g.closePath(); g.fill();
  };
  ridge(H * 0.62, 70, '#4A5C94', 1); ridge(H * 0.68, 55, '#34447A', 3); ridge(H * 0.74, 40, '#253260', 5);
  // the dome of the Invalides and the roofs of Paris, lamplit windows
  g.fillStyle = '#18204A';
  g.beginPath(); g.arc(W * 0.3, H * 0.74, 46, Math.PI, 0); g.fill(); g.fillRect(W * 0.3 - 52, H * 0.74, 104, 30);
  g.fillRect(W * 0.3 - 3, H * 0.74 - 82, 6, 40);
  g.fillStyle = '#121838'; g.beginPath(); g.moveTo(0, H);
  let x = 0;
  while (x < W) { const w = 30 + rr(x) * 40, h = 40 + rr(x + 1) * 60; g.lineTo(x, H * 0.84 - h); g.lineTo(x + w * 0.5, H * 0.84 - h - 18); g.lineTo(x + w, H * 0.84 - h); x += w; }
  g.lineTo(W, H); g.closePath(); g.fill();
  for (let i = 0; i < 90; i++) { g.fillStyle = rr(i + 40) > 0.4 ? '#FFC870' : '#F8E0A0'; g.fillRect(rr(i + 41) * W, H * 0.8 + rr(i + 42) * H * 0.18, 4, 6); }
  for (let i = 0; i < 6; i++) { g.fillStyle = '#121838'; g.fillRect(rr(i + 70) * W, H * 0.66 + rr(i + 71) * 30, 4, 22); }
});

// ---------- the lit pane of a window with the view behind it ----------
export const ViewPane: React.FC<{ p: V3; w: number; h: number; tex: THREE.Texture; k: string }> = ({ p, w, h, tex }) => (
  <mesh position={p} renderOrder={1}>
    <planeGeometry args={[w, h]} />
    <meshBasicMaterial map={tex} toneMapped={false} />
  </mesh>
);
export const _rw = [liveTex];
