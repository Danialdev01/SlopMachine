// Hero objects of the demo, modelled from the references logged in PRODUCTION_BRIEF.md (section 2):
//  - an 1870s first-order coast tower: an octagonal brick-and-granite pedestal with the door to seaward; a tapering brick
//    shaft (8.6 m across at the base, 5.6 m at the top, 48 m tall) with small windows on alternating sides; iron brackets
//    carrying the gallery and its railing; a ten-sided iron lantern with diagonal-free vertical astragals, a black roof, a
//    ventilator ball and lightning rod; a first-order Fresnel lens (about 1.8 m across, 2.6 m tall: a bull's-eye drum, prism
//    rings above and below in a brass frame) with the linen curtain keepers drew by day to keep the sun off the glass.
//  - Tower B wears the black-and-white spiral daymark; tower A is bare red brick.
//  - a Banks dory, about 5.2 m: flat narrow bottom with rocker, strongly flared lapstrake sides, a raked bow, a narrow
//    "tombstone" transom with a sculling notch, three thwarts, floorboards, a rub rail; buff inside, painted outside.
//  - the keepers' quarters: a two-storey clapboard house with a porch, shuttered windows, brick chimneys, a picket fence.
import React, { useMemo } from 'react';
import * as THREE from 'three';
import { V3, TOWER } from './cues';
import { ct, plankTex, ironTex } from './tex2';
import { tm, stoneTex, brassTex } from './tex3';

// ---------------------------------------------------------------- textures
export const brickTex = (key: string, base: [number, number, number]) => ct('brick_' + key, 512, 512, (g, r) => {
  g.fillStyle = '#B8AC9C'; g.fillRect(0, 0, 512, 512);                     // mortar
  const rows = 16, bw = 64, bh = 512 / rows;
  for (let y = 0; y < rows; y++) for (let x = -1; x < 9; x++) {
    const ox = (y % 2) * bw / 2, k = 0.82 + r() * 0.3;
    g.fillStyle = `rgb(${Math.round(base[0] * k)},${Math.round(base[1] * k * (0.95 + r() * 0.1))},${Math.round(base[2] * k)})`;
    g.fillRect(x * bw + ox + 2, y * bh + 2, bw - 4, bh - 4);
    g.fillStyle = 'rgba(0,0,0,0.12)'; g.fillRect(x * bw + ox + 2, y * bh + bh - 5, bw - 4, 3);   // the lower edge in shade
  }
  for (let i = 0; i < 2500; i++) { g.fillStyle = r() < 0.5 ? 'rgba(40,20,10,0.25)' : 'rgba(255,230,200,0.18)'; g.fillRect(r() * 512, r() * 512, 1 + r() * 2, 1 + r() * 2); }
}, { repeat: [1, 1] });
// the spiral daymark painted over the brick, in the shaft's own UVs (u round, v up), weathered: rust streaks under the windows
// and the gallery, salt bloom low down
const spiralTex = () => ct('spiral', 1024, 2048, (g, r) => {
  const W = 1024, H = 2048;
  g.fillStyle = '#F2EEE4'; g.fillRect(0, 0, W, H);
  g.fillStyle = '#1C1A1C';
  // two black bands; each climbs one full turn over 0.48 of the height
  for (let y = 0; y < H; y += 2) {
    const v = 1 - y / H;
    for (const ph of [0, 0.5]) {
      const u0 = ((v / 0.48 + ph) % 1 + 1) % 1;
      const x0 = u0 * W, w = 0.25 * W;
      g.fillRect(x0, y, w, 2.5); if (x0 + w > W) g.fillRect(x0 - W, y, w, 2.5);
    }
  }
  // weathering
  for (let i = 0; i < 90; i++) { const x = r() * W, y0 = r() * H * 0.9, L = 40 + r() * 260; const gr = g.createLinearGradient(0, y0, 0, y0 + L); gr.addColorStop(0, 'rgba(120,80,50,0.22)'); gr.addColorStop(1, 'rgba(120,80,50,0)'); g.fillStyle = gr; g.fillRect(x, y0, 2 + r() * 5, L); }
  const salt = g.createLinearGradient(0, H * 0.82, 0, H); salt.addColorStop(0, 'rgba(230,226,210,0)'); salt.addColorStop(1, 'rgba(210,200,180,0.35)'); g.fillStyle = salt; g.fillRect(0, H * 0.82, W, H * 0.18);
  for (let i = 0; i < 9000; i++) { g.fillStyle = r() < 0.5 ? 'rgba(0,0,0,0.06)' : 'rgba(255,255,255,0.07)'; g.fillRect(r() * W, r() * H, 1 + r() * 3, 1 + r() * 2); }
});
const sidingTex = () => ct('siding', 512, 512, (g, r) => {
  g.fillStyle = '#EEEAE0'; g.fillRect(0, 0, 512, 512);
  for (let y = 0; y < 512; y += 21) { g.fillStyle = 'rgba(60,50,40,0.28)'; g.fillRect(0, y + 18, 512, 3); g.fillStyle = 'rgba(255,255,255,0.4)'; g.fillRect(0, y, 512, 2); }
  for (let i = 0; i < 3000; i++) { g.fillStyle = r() < 0.5 ? 'rgba(80,70,60,0.08)' : 'rgba(255,255,255,0.1)'; g.fillRect(r() * 512, r() * 512, 2 + r() * 6, 1); }
}, { repeat: [1, 1] });
const shingleTex = () => ct('shingle', 512, 512, (g, r) => {
  g.fillStyle = '#4A4440'; g.fillRect(0, 0, 512, 512);
  for (let y = 0; y < 512; y += 24) for (let x = -20; x < 512; x += 26) { const k = 0.8 + r() * 0.4; g.fillStyle = `rgb(${Math.round(78 * k)},${Math.round(72 * k)},${Math.round(68 * k)})`; g.fillRect(x + ((y / 24) % 2) * 13, y, 24, 22); g.fillStyle = 'rgba(0,0,0,0.3)'; g.fillRect(x + ((y / 24) % 2) * 13, y + 20, 24, 3); }
});
const dorySideTex = (outside: boolean) => ct('dory' + outside, 1024, 256, (g, r) => {
  // three lapped strakes (planks) up the side; outside: a green-grey hull with a white sheer strake; inside: dory buff
  const cols = outside ? ['#5E7E70', '#5E7E70', '#E8E4D8'] : ['#CFAE74', '#D4B47A', '#D8B880'];
  for (let i = 0; i < 3; i++) { g.fillStyle = cols[i]; g.fillRect(0, 256 - (i + 1) * 85, 1024, 86); g.fillStyle = 'rgba(0,0,0,0.35)'; g.fillRect(0, 256 - (i + 1) * 85, 1024, 3); g.fillStyle = 'rgba(255,255,255,0.25)'; g.fillRect(0, 256 - (i + 1) * 85 + 3, 1024, 2); }
  for (let i = 0; i < 70; i++) { g.fillStyle = 'rgba(40,30,20,0.6)'; g.beginPath(); g.arc(r() * 1024, 256 - 85 * (1 + Math.floor(r() * 3)) + 6, 1.6, 0, 7); g.fill(); }   // clench nails along the laps
  for (let i = 0; i < 4000; i++) { g.fillStyle = r() < 0.5 ? 'rgba(0,0,0,0.07)' : 'rgba(255,255,255,0.08)'; g.fillRect(r() * 1024, r() * 256, 3 + r() * 12, 1); }
  if (outside) { const gr = g.createLinearGradient(0, 200, 0, 256); gr.addColorStop(0, 'rgba(60,70,40,0)'); gr.addColorStop(1, 'rgba(60,70,40,0.5)'); g.fillStyle = gr; g.fillRect(0, 200, 1024, 56); }   // weed at the waterline
});

// ---------------------------------------------------------------- the tower
const lerpN = (a: number, b: number, u: number) => a + (b - a) * u;
export const towerR = (y: number) => lerpN(TOWER.r0, TOWER.r1, Math.pow(y / TOWER.h, 0.92));   // y above the pedestal
export const Tower: React.FC<{ p: V3; painted: boolean; t: number; lampOn?: number }> = ({ p, painted, t, lampOn = 0.25 }) => {
  const R = useMemo(() => {
    const prof: THREE.Vector2[] = [];
    for (let i = 0; i <= 40; i++) { const y = (i / 40) * TOWER.h; prof.push(new THREE.Vector2(towerR(y), y)); }
    const shaft = new THREE.LatheGeometry(prof, 72);
    const brickB = brickTex('tower', [168, 72, 52]);
    const brick = new THREE.MeshStandardMaterial({ map: brickB.clone(), bumpMap: brickB.clone(), bumpScale: 2.5, roughness: 0.9 });
    brick.map!.wrapS = brick.map!.wrapT = THREE.RepeatWrapping; brick.map!.repeat.set(36, 96); brick.map!.needsUpdate = true;
    brick.bumpMap!.wrapS = brick.bumpMap!.wrapT = THREE.RepeatWrapping; brick.bumpMap!.repeat.set(36, 96); brick.bumpMap!.needsUpdate = true;
    brick.name = 'towerBrick';
    const paint = new THREE.MeshStandardMaterial({ map: spiralTex(), bumpMap: brick.bumpMap, bumpScale: 1.2, roughness: 0.72 }); paint.name = 'towerPaint';
    const ped = brickTex('ped', [150, 62, 46]).clone(); ped.wrapS = ped.wrapT = THREE.RepeatWrapping; ped.repeat.set(4, 6); ped.needsUpdate = true;
    const pedM = new THREE.MeshStandardMaterial({ map: ped, bumpMap: ped, bumpScale: 2.5, roughness: 0.9 }); pedM.name = 'pedestal';
    return { shaft, brick, paint, pedM };
  }, []);
  const granite = tm('granite', stoneTex('granite', '#B8B4AA'), { rep: [3, 1], rough: 0.85 });
  const iron = tm('iron', ironTex(), { color: '#2A2A2E', rough: 0.5, metal: 0.4, rep: [2, 2] });
  const ironDk = tm('ironDk', ironTex(), { color: '#1A1A1E', rough: 0.45, metal: 0.5, rep: [2, 2] });
  const glass = useMemo(() => { const m = new THREE.MeshStandardMaterial({ color: '#CFE4EC', transparent: true, opacity: 0.22, roughness: 0.04, metalness: 0.1, depthWrite: false, side: THREE.DoubleSide }); m.name = 'lanternGlass'; return m; }, []);
  const prism = useMemo(() => { const m = new THREE.MeshStandardMaterial({ color: '#E8F4F0', emissive: '#FFE4B0', emissiveIntensity: 0.25, transparent: true, opacity: 0.75, roughness: 0.08, metalness: 0.2 }); m.name = 'fresnelPrism'; return m; }, []);
  const brass = tm('brass', brassTex(), { rough: 0.35, metal: 0.8 });
  const linen = tm('linen', null, { color: '#EDE4D0', rough: 0.95, side: THREE.DoubleSide });
  const lamp = useMemo(() => new THREE.MeshBasicMaterial({ color: new THREE.Color('#FFD08A').multiplyScalar(1 + lampOn * 3), toneMapped: false }), [lampOn]);
  const winM = tm('towerWin', null, { color: '#1E2430', rough: 0.55, metal: 0.1 });
  const door = tm('towerDoor', plankTex('doorplank', '#3A4A3A', 256, 128), { rough: 0.7, rep: [1, 3] });
  const H0 = TOWER.base, H = TOWER.h, top = H0 + H;
  const rTop = TOWER.r1;
  // windows on alternating sides, each with a granite lintel and sill
  const wins = [6, 12.5, 19, 25.5, 32, 38.5, 44].map((y, i) => ({ y, a: (i % 2 ? Math.PI + 0.35 : 0.35) }));
  return (
    <group position={p}>
      {/* pedestal: eight-sided brick with a granite water table and cap, the door to seaward */}
      <mesh material={granite} position={[0, 0.4, 0]} castShadow receiveShadow><cylinderGeometry args={[6.1, 6.3, 0.8, 8]} /></mesh>
      <mesh material={R.pedM} position={[0, H0 / 2 + 0.4, 0]} castShadow receiveShadow><cylinderGeometry args={[5.4, 5.8, H0 - 0.8, 8]} /></mesh>
      <mesh material={granite} position={[0, H0 + 0.1, 0]} castShadow receiveShadow><cylinderGeometry args={[5.7, 5.6, 0.5, 8]} /></mesh>
      <group rotation={[0, Math.PI / 8, 0]}>
        <mesh material={granite} position={[0, 1.9, 5.25]} castShadow><boxGeometry args={[2.0, 3.2, 0.5]} /></mesh>
        <mesh material={door} position={[0, 1.75, 5.52]}><boxGeometry args={[1.25, 2.5, 0.06]} /></mesh>
        <mesh material={granite} position={[0, 3.75, 5.42]} rotation={[0, 0, Math.PI / 4]} castShadow><boxGeometry args={[1.5, 1.5, 0.3]} /></mesh>
        <mesh material={granite} position={[0, 0.95, 6.1]} castShadow receiveShadow><boxGeometry args={[2.4, 0.3, 1.2]} /></mesh>
        <mesh material={granite} position={[0, 0.6, 6.4]} castShadow receiveShadow><boxGeometry args={[2.8, 0.3, 1.6]} /></mesh>
      </group>
      {/* the shaft */}
      <mesh geometry={R.shaft} material={painted ? R.paint : R.brick} position={[0, H0, 0]} castShadow receiveShadow />
      {wins.map((w, i) => {
        const r = towerR(w.y) - 0.05;
        return (
          <group key={i} position={[0, H0 + w.y, 0]} rotation={[0, w.a, 0]}>
            <mesh material={winM} position={[0, 0, r + 0.02]}><boxGeometry args={[0.7, 1.15, 0.12]} /></mesh>
            <mesh material={granite} position={[0, 0.72, r + 0.08]} castShadow><boxGeometry args={[1.05, 0.26, 0.3]} /></mesh>
            <mesh material={granite} position={[0, -0.66, r + 0.1]} castShadow><boxGeometry args={[0.95, 0.14, 0.34]} /></mesh>
          </group>
        );
      })}
      {/* the iron corbel ring and sixteen brackets under the gallery */}
      <mesh material={iron} position={[0, top - 0.5, 0]} castShadow><cylinderGeometry args={[rTop + 0.95, rTop + 0.05, 1.0, 48, 1, true]} /></mesh>
      {Array.from({ length: 16 }, (_, i) => (
        <group key={i} rotation={[0, (i / 16) * Math.PI * 2, 0]}>
          <mesh material={ironDk} position={[0, top - 0.9, rTop + 0.4]} rotation={[-0.75, 0, 0]} castShadow><boxGeometry args={[0.16, 1.3, 0.14]} /></mesh>
        </group>
      ))}
      {/* the gallery deck, its railing (posts, a top rail and a mid rail) */}
      <mesh material={ironDk} position={[0, top + 0.08, 0]} castShadow receiveShadow><cylinderGeometry args={[3.85, 3.85, 0.18, 48]} /></mesh>
      {Array.from({ length: 28 }, (_, i) => { const a = (i / 28) * Math.PI * 2; return <mesh key={i} material={ironDk} position={[Math.sin(a) * 3.75, top + 0.68, Math.cos(a) * 3.75]} castShadow><cylinderGeometry args={[0.03, 0.035, 1.05, 6]} /></mesh>; })}
      <mesh material={ironDk} position={[0, top + 1.2, 0]} rotation={[Math.PI / 2, 0, 0]} castShadow><torusGeometry args={[3.75, 0.045, 6, 64]} /></mesh>
      <mesh material={ironDk} position={[0, top + 0.7, 0]} rotation={[Math.PI / 2, 0, 0]}><torusGeometry args={[3.75, 0.025, 6, 64]} /></mesh>
      {/* the lantern: an iron parapet with vents, ten panes of glass between astragals, the roof, the ventilator ball, the rod */}
      <mesh material={iron} position={[0, top + 0.72, 0]} castShadow receiveShadow><cylinderGeometry args={[2.1, 2.15, 1.1, 10]} /></mesh>
      {Array.from({ length: 10 }, (_, i) => { const a = ((i + 0.5) / 10) * Math.PI * 2; return <mesh key={i} material={ironDk} position={[Math.sin(a) * 2.06, top + 0.75, Math.cos(a) * 2.06]} rotation={[0, a, 0]}><circleGeometry args={[0.11, 12]} /></mesh>; })}
      <mesh material={glass} position={[0, top + 2.6, 0]}><cylinderGeometry args={[2.02, 2.02, 2.6, 10, 1, true]} /></mesh>
      {Array.from({ length: 10 }, (_, i) => { const a = (i / 10) * Math.PI * 2; return <mesh key={i} material={ironDk} position={[Math.sin(a) * 2.03, top + 2.6, Math.cos(a) * 2.03]} castShadow><boxGeometry args={[0.07, 2.62, 0.07]} /></mesh>; })}
      {[top + 1.95, top + 3.25].map((y, i) => <mesh key={i} material={ironDk} position={[0, y, 0]}><cylinderGeometry args={[2.05, 2.05, 0.05, 10, 1, true]} /></mesh>)}
      <mesh material={ironDk} position={[0, top + 3.95, 0]} castShadow><cylinderGeometry args={[2.3, 2.3, 0.18, 10]} /></mesh>
      <mesh material={ironDk} position={[0, top + 4.6, 0]} castShadow><coneGeometry args={[2.3, 1.2, 10]} /></mesh>
      <mesh material={ironDk} position={[0, top + 5.45, 0]} castShadow><sphereGeometry args={[0.38, 16, 12]} /></mesh>
      <mesh material={ironDk} position={[0, top + 6.5, 0]}><cylinderGeometry args={[0.025, 0.03, 1.9, 6]} /></mesh>
      <mesh material={brass} position={[0, top + 7.5, 0]}><coneGeometry args={[0.07, 0.25, 8]} /></mesh>
      {/* inside: the Fresnel lens on its pedestal, the lamp, and the linen curtain drawn on the sun side */}
      <mesh material={brass} position={[0, top + 1.15, 0]}><cylinderGeometry args={[0.45, 0.6, 0.6, 16]} /></mesh>
      <mesh material={prism} position={[0, top + 2.55, 0]}><cylinderGeometry args={[0.86, 0.86, 0.7, 24, 1, true]} /></mesh>
      {[0.42, 0.58, 0.72, 0.84, 0.94, 1.02].map((dy, i) => <mesh key={'u' + i} material={prism} position={[0, top + 2.55 + dy, 0]} rotation={[Math.PI / 2, 0, 0]}><torusGeometry args={[0.86 - i * 0.12, 0.06, 6, 28]} /></mesh>)}
      {[0.42, 0.56, 0.68, 0.78].map((dy, i) => <mesh key={'l' + i} material={prism} position={[0, top + 2.55 - dy, 0]} rotation={[Math.PI / 2, 0, 0]}><torusGeometry args={[0.86 - i * 0.1, 0.06, 6, 28]} /></mesh>)}
      {Array.from({ length: 8 }, (_, i) => { const a = (i / 8) * Math.PI * 2; return <mesh key={'f' + i} material={brass} position={[Math.sin(a) * 0.9, top + 2.55, Math.cos(a) * 0.9]}><boxGeometry args={[0.04, 2.1, 0.04]} /></mesh>; })}
      <mesh material={lamp} position={[0, top + 2.55, 0]}><sphereGeometry args={[0.16, 16, 12]} /></mesh>
      <mesh material={linen} position={[0, top + 2.6, 0]} rotation={[0, 0.6 + Math.sin(t * 0.7) * 0.01, 0]}><cylinderGeometry args={[1.9, 1.9, 2.4, 24, 1, true, 0, 1.9]} /></mesh>
    </group>
  );
};

// ---------------------------------------------------------------- the dory (local frame: bow -z, stern +z, waterline y 0)
const L2 = 2.6;
const sheer = (z: number) => 0.6 + (z < 0 ? 0.36 : 0.18) * (z / L2) ** 2;
const topW = (z: number) => (z < 0 ? 0.04 + 0.74 * Math.pow(Math.max(0, 1 - (z / L2) ** 2), 0.6) : 0.78 - 0.44 * (z / L2) ** 2);
const botW = (z: number) => (z < 0 ? 0.02 + 0.4 * Math.pow(Math.max(0, 1 - (z / L2) ** 2), 0.7) : 0.42 - 0.28 * (z / L2) ** 2);
const chine = (z: number) => -0.14 + (z < 0 ? 0.3 * (z / L2) ** 4 : 0.08 * (z / L2) ** 4);
// half-width of the hull at height y (local), station z: where the floorboards and actors may stand
export const doryHalfW = (z: number, y: number) => { const u = (y - chine(z)) / (sheer(z) - chine(z)); return lerpN(botW(z), topW(z), Math.max(0, Math.min(1, u))); };
const hullGeo = () => {
  const N = 48, pos: number[] = [], uv: number[] = [], idx: number[] = [];
  for (let i = 0; i <= N; i++) {
    const z = -L2 + (i / N) * 2 * L2;
    for (const side of [-1, 1]) { pos.push(side * botW(z), chine(z), z, side * topW(z), sheer(z), z); uv.push(i / N * 3, 0, i / N * 3, 1); }
  }
  for (let i = 0; i < N; i++) {
    const a = i * 4, b = (i + 1) * 4;
    idx.push(a + 2, a + 3, b + 2, b + 2, a + 3, b + 3);        // starboard (+x), normals outward
    idx.push(a, b, a + 1, b, b + 1, a + 1);                    // port (-x)
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx); g.computeVertexNormals();
  return g;
};
const bottomGeo = () => {
  const N = 48, pos: number[] = [], idx: number[] = [];
  for (let i = 0; i <= N; i++) { const z = -L2 + (i / N) * 2 * L2; pos.push(-botW(z), chine(z), z, botW(z), chine(z), z); }
  for (let i = 0; i < N; i++) { const a = i * 2, b = a + 2; idx.push(a, a + 1, b, a + 1, b + 1, b); }   // normals down
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals(); return g;
};
const transomGeo = () => {
  const z = L2, s = new THREE.Shape();
  // the "tombstone": narrow at the bottom, rounded over the top, the sculling notch worn into it just off the centre line
  s.moveTo(-botW(z), chine(z)); s.lineTo(botW(z), chine(z)); s.lineTo(topW(z), sheer(z)); s.quadraticCurveTo(topW(z) * 0.55, sheer(z) + 0.1, 0.11, sheer(z) + 0.09);
  s.lineTo(0.09, sheer(z) + 0.03); s.lineTo(0.03, sheer(z) + 0.03); s.lineTo(0.01, sheer(z) + 0.09); s.quadraticCurveTo(-topW(z) * 0.55, sheer(z) + 0.1, -topW(z), sheer(z)); s.closePath();
  return new THREE.ExtrudeGeometry(s, { depth: 0.04, bevelEnabled: false });
};
// the floorboards: three planks wide, cut to the hull's inside at FLOOR height (so no plank pokes through a side)
const floorGeo = (y: number) => {
  const s = new THREE.Shape(), N = 30, z0 = -1.95, z1 = 2.45;
  for (let i = 0; i <= N; i++) { const z = z0 + (i / N) * (z1 - z0); const x = doryHalfW(z, y) - 0.015; if (i === 0) s.moveTo(x, z); else s.lineTo(x, z); }
  for (let i = N; i >= 0; i--) { const z = z0 + (i / N) * (z1 - z0); s.lineTo(-(doryHalfW(z, y) - 0.015), z); }
  s.closePath();
  const g = new THREE.ExtrudeGeometry(s, { depth: 0.03, bevelEnabled: false }); g.rotateX(Math.PI / 2); g.translate(0, y, 0);
  const p = g.attributes.position as THREE.BufferAttribute, uv = g.attributes.uv as THREE.BufferAttribute;
  for (let i = 0; i < p.count; i++) uv.setXY(i, (p.getX(i) + 0.4) / 0.8 * 3, (p.getZ(i) + 2) / 4.4 * 2);   // three planks across
  return g;
};
const railCurve = (side: number) => new THREE.CatmullRomCurve3(Array.from({ length: 25 }, (_, i) => { const z = -L2 + (i / 24) * 2 * L2; return new THREE.Vector3(side * (topW(z) + 0.02), sheer(z) - 0.03, z); }));
export const THWARTS = [-1.55, -0.45, 0.5];
export const Dory: React.FC<{ p: V3; yaw: number; pitch: number; roll: number; shipped: boolean }> = ({ p, yaw, pitch, roll, shipped }) => {
  const G = useMemo(() => ({ hull: hullGeo(), bottom: bottomGeo(), transom: transomGeo(), floor: floorGeo(0.04), railP: new THREE.TubeGeometry(railCurve(-1), 48, 0.035, 6), railS: new THREE.TubeGeometry(railCurve(1), 48, 0.035, 6) }), []);
  const outM = useMemo(() => { const m = new THREE.MeshStandardMaterial({ map: dorySideTex(true), bumpMap: dorySideTex(true), bumpScale: 1.5, roughness: 0.6, side: THREE.FrontSide }); m.name = 'doryOut'; return m; }, []);
  const inM = useMemo(() => { const m = new THREE.MeshStandardMaterial({ map: dorySideTex(false), bumpMap: dorySideTex(false), bumpScale: 1.5, roughness: 0.65, side: THREE.BackSide }); m.name = 'doryIn'; return m; }, []);
  const buff = tm('doryBuff', plankTex('dorybuff', '#C8A66C', 512, 128), { rough: 0.7 });
  const floor = tm('doryFloor', plankTex('doryfloor', '#9A7A52', 128, 512), { rough: 0.8 });
  const rail = tm('doryRail', null, { color: '#E8E4D8', rough: 0.55 });
  const ash = tm('oarAsh', plankTex('ash', '#C8AA7C', 256, 64), { rough: 0.6 });
  const rope = tm('rope', null, { color: '#B89A68', rough: 0.95 });
  return (
    <group position={p} rotation={[0, yaw, 0]}>
      <group rotation={[pitch, 0, roll]}>
        <mesh geometry={G.hull} material={outM} castShadow receiveShadow />
        <mesh geometry={G.hull} material={inM} receiveShadow />
        <mesh geometry={G.bottom} material={outM} />
        <mesh geometry={G.transom} material={buff} position={[0, 0, L2 - 0.02]} castShadow receiveShadow />
        <mesh geometry={G.railP} material={rail} castShadow /><mesh geometry={G.railS} material={rail} castShadow />
        {/* the stem post at the bow */}
        <mesh material={buff} position={[0, 0.42, -L2 + 0.02]} rotation={[-0.42, 0, 0]} castShadow><boxGeometry args={[0.07, 1.25, 0.07]} /></mesh>
        <mesh geometry={G.floor} material={floor} receiveShadow />
        {/* thwarts on risers, with knees */}
        {THWARTS.map((z, i) => {
          const w = doryHalfW(z, 0.42) * 2 - 0.02;
          return (
            <group key={i}>
              <mesh material={buff} position={[0, 0.42, z]} castShadow receiveShadow><boxGeometry args={[w, 0.04, 0.24]} /></mesh>
              {[-1, 1].map((k) => <mesh key={k} material={buff} position={[k * (w / 2 - 0.08), 0.5, z]} rotation={[0, 0, k * 0.5]} castShadow><boxGeometry args={[0.05, 0.18, 0.05]} /></mesh>)}
            </group>
          );
        })}
        {/* tholes: pairs of pins in the rail for the oars */}
        {[-1.05, 0.05].flatMap((z) => [-1, 1].flatMap((k) => [0, 0.12].map((dz) => <mesh key={z + '' + k + dz} material={buff} position={[k * (topW(z + dz) + 0.02), sheer(z + dz) + 0.05, z + dz]}><cylinderGeometry args={[0.015, 0.018, 0.14, 6]} /></mesh>)))}
        {/* a coil of rope on the floorboards forward, a wooden bailer */}
        {[0, 1, 2].map((i) => <mesh key={i} material={rope} position={[0.05, 0.065 + i * 0.03, -1.05]} rotation={[Math.PI / 2, 0, 0]} castShadow><torusGeometry args={[0.16 - i * 0.02, 0.018, 6, 20]} /></mesh>)}
        <mesh material={buff} position={[-0.2, 0.09, -0.75]} castShadow><cylinderGeometry args={[0.1, 0.08, 0.12, 12]} /></mesh>
        {/* shipped: the oars lie fore-and-aft on the thwarts, to port */}
        {shipped && [-0.3, -0.21].map((x, i) => (
          <group key={i} position={[x, 0.47 + i * 0.012, -0.2]}>
            <mesh material={ash} rotation={[Math.PI / 2, 0, 0]} castShadow><cylinderGeometry args={[0.028, 0.03, 2.9, 8]} /></mesh>
            <mesh material={ash} position={[0, 0, -1.6]} castShadow><boxGeometry args={[0.13, 0.02, 0.62]} /></mesh>
          </group>
        ))}
      </group>
    </group>
  );
};
// the sculling oar from the hand (world) through the transom notch (world) and on until the blade is under water
export const Oar: React.FC<{ hand: V3; notch: V3 }> = ({ hand, notch }) => {
  const ash = tm('oarAsh', plankTex('ash', '#C8AA7C', 256, 64), { rough: 0.6 });
  const h = new THREE.Vector3(...hand), n = new THREE.Vector3(...notch), d = n.clone().sub(h).normalize();
  const beyond = Math.min(3.4, Math.max(1.6, (n.y + 0.45) / Math.max(0.08, -d.y)));   // reach about 0.45 m below the surface
  const a = h.clone().addScaledVector(d, -0.12), b = n.clone().addScaledVector(d, beyond);
  const mid = a.clone().add(b).multiplyScalar(0.5), len = a.distanceTo(b);
  const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d);
  const blade = b.clone().addScaledVector(d, -0.32);
  // the blade's flat face is turned across the sweep (the oar's own roll), set by the loom's direction
  const roll = new THREE.Quaternion().setFromAxisAngle(d, 0.5);
  return (
    <group userData={{ auditSkip: true }}>
      <mesh material={ash} position={mid.toArray()} quaternion={q} castShadow><cylinderGeometry args={[0.028, 0.032, len, 8]} /></mesh>
      <mesh material={ash} position={blade.toArray()} quaternion={roll.clone().multiply(q)} castShadow><boxGeometry args={[0.14, 0.64, 0.022]} /></mesh>
    </group>
  );
};

// ---------------------------------------------------------------- the keepers' quarters
export const House: React.FC<{ p: V3; yaw: number; w: number; d: number; h: number; porch?: boolean }> = ({ p, yaw, w, d, h, porch = true }) => {
  const sid = useMemo(() => { const tx = sidingTex().clone(); tx.wrapS = tx.wrapT = THREE.RepeatWrapping; tx.repeat.set(w / 4, h / 4); tx.needsUpdate = true; const m = new THREE.MeshStandardMaterial({ map: tx, bumpMap: tx, bumpScale: 1.5, roughness: 0.8 }); m.name = 'siding'; return m; }, [w, h]);
  const roof = useMemo(() => { const tx = shingleTex().clone(); tx.wrapS = tx.wrapT = THREE.RepeatWrapping; tx.repeat.set(w / 3, 2); tx.needsUpdate = true; const m = new THREE.MeshStandardMaterial({ map: tx, bumpMap: tx, bumpScale: 2, roughness: 0.85, side: THREE.DoubleSide }); m.name = 'shingle'; return m; }, [w]);
  const trim = tm('trimWhite', null, { color: '#F6F4EE', rough: 0.6 });
  const shutter = tm('shutter', plankTex('shutter', '#2E4A36', 128, 256), { rough: 0.7 });
  const glassM = tm('winGlass', null, { color: '#2A3440', rough: 0.15, metal: 0.4 });
  const chim = brickTex('chim', [150, 62, 46]);
  const chimM = tm('chimney', chim, { rough: 0.9, rep: [1, 2] });
  const porchM = tm('porchFloor', plankTex('porch', '#8A7A62', 512, 128), { rough: 0.8 });
  const rh = d * 0.32;
  const roofShape = useMemo(() => { const s = new THREE.Shape(); s.moveTo(-d / 2 - 0.5, 0); s.lineTo(0, rh); s.lineTo(d / 2 + 0.5, 0); s.closePath(); return s; }, [d, rh]);
  const nWin = Math.max(2, Math.round(w / 2.6));
  return (
    <group position={p} rotation={[0, yaw, 0]}>
      <mesh material={sid} position={[0, h / 2, 0]} castShadow receiveShadow><boxGeometry args={[w, h, d]} /></mesh>
      <mesh material={roof} position={[-w / 2 - 0.35, h, 0]} rotation={[0, Math.PI / 2, 0]} castShadow><extrudeGeometry args={[roofShape, { depth: w + 0.7, bevelEnabled: false }]} /></mesh>
      {[-w * 0.3, w * 0.3].map((x, i) => <mesh key={i} material={chimM} position={[x, h + rh * 0.8, -0.3]} castShadow><boxGeometry args={[0.7, rh * 1.3, 0.7]} /></mesh>)}
      {[0, 1].flatMap((fl) => Array.from({ length: nWin }, (_, i) => {
        const x = -w / 2 + (i + 0.5) * (w / nWin), y = fl ? h * 0.72 : h * 0.3;
        return (
          <group key={fl + '-' + i} position={[x, y, d / 2 + 0.02]}>
            <mesh material={trim}><boxGeometry args={[0.95, 1.35, 0.06]} /></mesh>
            <mesh material={glassM} position={[0, 0, 0.035]}><boxGeometry args={[0.75, 1.15, 0.02]} /></mesh>
            <mesh material={trim} position={[0, 0, 0.05]}><boxGeometry args={[0.05, 1.15, 0.02]} /></mesh>
            {[-1, 1].map((k) => <mesh key={k} material={shutter} position={[k * 0.68, 0, 0.03]}><boxGeometry args={[0.38, 1.3, 0.04]} /></mesh>)}
          </group>
        );
      }))}
      {porch && <group position={[0, 0, d / 2 + 1.1]}>
        <mesh material={porchM} position={[0, 0.3, 0]} receiveShadow castShadow><boxGeometry args={[w * 0.7, 0.18, 2.2]} /></mesh>
        <mesh material={roof} position={[0, h * 0.48, 0.1]} rotation={[0.25, 0, 0]} castShadow><boxGeometry args={[w * 0.74, 0.08, 2.5]} /></mesh>
        {Array.from({ length: 6 }, (_, i) => <mesh key={i} material={trim} position={[-w * 0.33 + i * (w * 0.66 / 5), h * 0.25, 1.0]} castShadow><boxGeometry args={[0.14, h * 0.45, 0.14]} /></mesh>)}
      </group>}
    </group>
  );
};
// a white picket fence from a to b
export const Fence: React.FC<{ a: [number, number]; b: [number, number]; y: (x: number, z: number) => number }> = ({ a, b, y }) => {
  const trim = tm('trimWhite', null, { color: '#F6F4EE', rough: 0.6 });
  const L = Math.hypot(b[0] - a[0], b[1] - a[1]), n = Math.floor(L / 0.16), yaw = Math.atan2(b[0] - a[0], b[1] - a[1]);
  const geo = useMemo(() => new THREE.BoxGeometry(0.07, 1.0, 0.025), []);
  const im = useMemo(() => {
    const m = new THREE.InstancedMesh(geo, trim, n); const o = new THREE.Object3D();
    for (let i = 0; i < n; i++) { const u = i / n, x = a[0] + (b[0] - a[0]) * u, z = a[1] + (b[1] - a[1]) * u; o.position.set(x, y(x, z) + 0.45, z); o.rotation.set(0, yaw + Math.PI / 2, 0); o.updateMatrix(); m.setMatrixAt(i, o.matrix); }
    m.castShadow = true; m.receiveShadow = true; return m;
  }, [a, b, n]);
  return <primitive object={im} />;
};
