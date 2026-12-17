// The set: one place (a barrier-island cape at late morning), dressed in five layers: at the lens (the dory, the buoy), the
// subject (the sailor, the towers), the middle (dunes, sea oats, the keepers' houses, the fence), the far (the maritime
// forest, the sea to the horizon) and the sky (clouds and the sun). Everything is a function of t.
import React, { useMemo } from 'react';
import * as THREE from 'three';
import { V3, palette, sunDir, shotNo, swell, groundY, boatAt, boatPt, NOTCH, TOWER_A, TOWER_B, PLAIN_Y, LENS, rnd } from './cues';
import { Actor, handWorld } from './cast';
import { skyMaterial, makeGrass, rng, fbm2 } from './nature';
import { Tower, Dory, Oar, House, Fence } from './lighthouse';
import { ct, glowTex } from './tex2';
import { tm, canvasTex } from './tex3';

// ---------------------------------------------------------------- textures
const sandTex = () => ct('sand', 1024, 1024, (g, r) => {
  g.fillStyle = '#D8C49A'; g.fillRect(0, 0, 1024, 1024);
  for (let i = 0; i < 60; i++) { const x = r() * 1024, y = r() * 1024, rr = 60 + r() * 200; const gr = g.createRadialGradient(x, y, 0, x, y, rr); gr.addColorStop(0, r() < 0.5 ? 'rgba(150,120,80,0.18)' : 'rgba(255,245,220,0.2)'); gr.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = gr; g.fillRect(x - rr, y - rr, rr * 2, rr * 2); }
  for (let y = 0; y < 1024; y += 9) { g.strokeStyle = 'rgba(120,96,60,0.12)'; g.lineWidth = 2; g.beginPath(); for (let x = 0; x <= 1024; x += 16) g.lineTo(x, y + Math.sin(x * 0.03 + y) * 3); g.stroke(); }   // wind ripples
  for (let i = 0; i < 40000; i++) { g.fillStyle = ['rgba(90,70,50,0.35)', 'rgba(255,250,235,0.45)', 'rgba(160,130,90,0.3)', 'rgba(60,60,70,0.25)'][i % 4]; g.fillRect(r() * 1024, r() * 1024, 1 + r() * 2, 1 + r() * 2); }
  for (let i = 0; i < 160; i++) { g.fillStyle = r() < 0.5 ? 'rgba(250,245,235,0.8)' : 'rgba(120,100,80,0.6)'; g.beginPath(); g.ellipse(r() * 1024, r() * 1024, 3 + r() * 5, 2 + r() * 3, r() * 3, 0, 7); g.fill(); }   // shell bits
}, { repeat: [1, 1] });
// ripples on the water: a tiling normal map, drawn from summed sines so it tiles
const rippleNormal = () => ct('rippleN', 512, 512, (g) => {
  const im = g.createImageData(512, 512), H = (x: number, y: number) => {
    const u = (x / 512) * Math.PI * 2, v = (y / 512) * Math.PI * 2;
    return Math.sin(u * 3 + v * 2) * 0.5 + Math.sin(u * 7 - v * 5 + 1) * 0.3 + Math.sin(u * 13 + v * 11 + 2) * 0.18 + Math.sin(-u * 17 + v * 19 + 4) * 0.1 + Math.sin(u * 29 + v * 23) * 0.06;
  };
  for (let y = 0; y < 512; y++) for (let x = 0; x < 512; x++) {
    const dx = (H(x + 1, y) - H(x - 1, y)) * 6, dy = (H(x, y + 1) - H(x, y - 1)) * 6, l = Math.hypot(dx, dy, 1), i = (y * 512 + x) * 4;
    im.data[i] = (-dx / l * 0.5 + 0.5) * 255; im.data[i + 1] = (-dy / l * 0.5 + 0.5) * 255; im.data[i + 2] = (1 / l * 0.5 + 0.5) * 255; im.data[i + 3] = 255;
  }
  g.putImageData(im, 0, 0);
}, { srgb: false, repeat: [1, 1] });
const foamTex = () => ct('foam', 1024, 128, (g, r) => {
  g.clearRect(0, 0, 1024, 128);
  for (let i = 0; i < 2600; i++) { const x = r() * 1024, y = 64 + (r() - 0.5) * 70 * r(); g.fillStyle = `rgba(255,255,255,${0.25 + r() * 0.5})`; g.beginPath(); g.ellipse(x, y, 2 + r() * 9, 1 + r() * 3, 0, 0, 7); g.fill(); }
  const gr = g.createLinearGradient(0, 0, 0, 128); gr.addColorStop(0, 'rgba(255,255,255,0)'); gr.addColorStop(0.45, 'rgba(255,255,255,0.55)'); gr.addColorStop(0.55, 'rgba(255,255,255,0.7)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
  g.globalCompositeOperation = 'destination-in'; g.fillStyle = gr; g.fillRect(0, 0, 1024, 128); g.globalCompositeOperation = 'source-over';
}, { repeat: [1, 1] });
const gullTex = (f: number) => ct('gull' + f, 128, 64, (g) => {
  g.strokeStyle = '#3A3236'; g.lineWidth = 6; g.lineCap = 'round'; g.lineJoin = 'round'; g.beginPath();
  if (f === 0) { g.moveTo(8, 20); g.quadraticCurveTo(36, 8, 64, 34); g.quadraticCurveTo(92, 8, 120, 20); } else { g.moveTo(10, 44); g.quadraticCurveTo(36, 30, 64, 34); g.quadraticCurveTo(92, 30, 118, 44); }
  g.stroke(); g.fillStyle = '#F4F2EE'; g.beginPath(); g.ellipse(64, 34, 9, 5, 0, 0, 7); g.fill();
});
const buoyTex = () => ct('buoy', 512, 256, (g) => {
  g.fillStyle = '#C8302A'; g.fillRect(0, 0, 512, 256);
  for (let i = 0; i < 70; i++) { g.fillStyle = 'rgba(120,60,40,0.25)'; g.fillRect(Math.sin(i * 7.1) * 256 + 256, 160 + Math.cos(i) * 60, 2, 30 + (i % 5) * 10); }
  g.fillStyle = '#FFFFFF'; g.font = '900 120px "Open Sans"'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('2', 128, 120); g.fillText('2', 384, 120);
  const gr = g.createLinearGradient(0, 200, 0, 256); gr.addColorStop(0, 'rgba(40,60,30,0)'); gr.addColorStop(1, 'rgba(40,60,30,0.7)'); g.fillStyle = gr; g.fillRect(0, 200, 512, 56);
});

// ---------------------------------------------------------------- sky
const Sky: React.FC<{ t: number; cam: V3 }> = ({ t, cam }) => {
  const pal = palette(t), sd = sunDir(t);
  const key = pal.zen + pal.hor + sd.map((v) => v.toFixed(2)).join();
  const mat = useMemo(() => skyMaterial({ zen: pal.zen, hor: pal.hor, sun: sd, sunCol: pal.sun, cover: pal.cover, belly: pal.belly, base: 1.1, thick: 1.0, scale: 0.9, off: [3.1, 1.7] }), [key]);
  (mat.uniforms.uOff.value as THREE.Vector2).set(3.1 + t * 0.004, 1.7);
  return <mesh position={cam} material={mat} renderOrder={-10} frustumCulled={false}><sphereGeometry args={[2500, 32, 16]} /></mesh>;
};
const SunGlow: React.FC<{ t: number; cam: V3 }> = ({ t, cam }) => {
  const pal = palette(t), d = new THREE.Vector3(...sunDir(t)).multiplyScalar(1800);
  const mat = useMemo(() => new THREE.MeshBasicMaterial({ map: glowTex(), color: '#FFF4DC', transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, fog: false, toneMapped: false }), []);
  mat.opacity = shotNo(t) === 4 ? 0.75 : 0.6;
  const p: V3 = [cam[0] + d.x, cam[1] + d.y, cam[2] + d.z];
  return <mesh position={p} material={mat} renderOrder={-6} onUpdate={(m) => m.lookAt(...cam)}><planeGeometry args={[pal.elev < 0.4 ? 240 : 300, pal.elev < 0.4 ? 240 : 300]} /></mesh>;
};

// ---------------------------------------------------------------- the sea: a swell patch that follows the camera, ripples on top
const SEA_VS = `#include <common>
uniform float uT; uniform vec2 uC; varying float vFar;
float sw(vec2 p, float t){ return 0.06 * sin(0.35 * p.x + 0.9 * t) + 0.05 * sin(0.27 * p.y - 0.7 * t + 1.0) + 0.03 * sin(0.5 * (p.x + p.y) + 1.3 * t); }`;
const Sea: React.FC<{ t: number; cam: V3 }> = ({ t, cam }) => {
  const pal = palette(t);
  const M = useMemo(() => {
    const n = rippleNormal().clone(); n.wrapS = n.wrapT = THREE.RepeatWrapping; n.repeat.set(46, 46); n.needsUpdate = true;
    const n2 = rippleNormal().clone(); n2.wrapS = n2.wrapT = THREE.RepeatWrapping; n2.repeat.set(23, 23); n2.needsUpdate = true;
    const m = new THREE.MeshStandardMaterial({ color: pal.sea, roughness: 0.22, metalness: 0.0, normalMap: n, normalScale: new THREE.Vector2(0.3, 0.3) });
    m.name = 'sea';
    const U = { uT: { value: 0 }, uC: { value: new THREE.Vector2() }, uSky: { value: new THREE.Color(pal.hor) }, uFar: { value: new THREE.Color(pal.seaFar) }, uN2: { value: n2 }, uO2: { value: new THREE.Vector2() } };
    m.onBeforeCompile = (sh) => {
      Object.assign(sh.uniforms, U);
      sh.vertexShader = sh.vertexShader.replace('#include <common>', SEA_VS)
        .replace('#include <begin_vertex>', `#include <begin_vertex>
          vec2 wp = position.xz + uC; float fade = 1.0 - smoothstep(90.0, 160.0, length(position.xz));
          transformed.y += sw(wp, uT) * fade; vFar = smoothstep(40.0, 260.0, length(position.xz));`)
        .replace('#include <beginnormal_vertex>', `vec2 wq = position.xz + uC; float e = 0.5;
          float hx = sw(wq + vec2(e, 0.0), uT) - sw(wq - vec2(e, 0.0), uT), hz = sw(wq + vec2(0.0, e), uT) - sw(wq - vec2(0.0, e), uT);
          vec3 objectNormal = normalize(vec3(-hx / (2.0 * e), 1.0, -hz / (2.0 * e)));`);
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nuniform vec3 uSky, uFar; uniform sampler2D uN2; uniform vec2 uO2; varying float vFar;')
        .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
          { vec2 q = mat2(0.799, -0.602, 0.602, 0.799) * vNormalMapUv * 0.41 + uO2; vec3 n2 = texture2D(uN2, q).xyz * 2.0 - 1.0; vec2 q3 = mat2(0.34, 0.94, -0.94, 0.34) * vNormalMapUv * 2.3 - uO2 * 3.0; vec3 n3 = texture2D(uN2, q3).xyz * 2.0 - 1.0; normal = normalize(normal + vec3(n2.xy * 0.22 + n3.xy * 0.12, 0.0)); }`)
        .replace('#include <opaque_fragment>', `
          float fr = pow(1.0 - clamp(dot(normalize(vViewPosition), normal), 0.0, 1.0), 5.0);
          outgoingLight = mix(outgoingLight, uSky * 0.9, clamp(0.04 + fr * 0.7, 0.0, 0.6));
          outgoingLight = mix(outgoingLight, uFar, vFar * 0.55);
          #include <opaque_fragment>`);
    };
    return { m, U, n };
  }, [pal.sea]);
  // the patch is centred under the camera, snapped to the ripple tile so the texture never swims
  const cx = Math.round(cam[0] / 8) * 8, cz = Math.round(cam[2] / 8) * 8;
  M.U.uT.value = t; M.U.uC.value.set(cx, cz); (M.U.uSky.value as THREE.Color).set(pal.hor); (M.U.uFar.value as THREE.Color).set(pal.seaFar);
  M.n.offset.set(t * 0.004 + ((cx / 400) * 46) % 1, t * 0.006 + ((-cz / 400) * 46) % 1); M.U.uO2.value.set(-t * 0.01, t * 0.007);
  const geo = useMemo(() => { const g = new THREE.PlaneGeometry(400, 400, 260, 260); g.rotateX(-Math.PI / 2); return g; }, []);
  return (
    <group>
      <mesh geometry={geo} material={M.m} position={[cx, 0, cz]} receiveShadow />
      <mesh material={M.m} position={[cx, -0.02, cz]} rotation={[-Math.PI / 2, 0, 0]} receiveShadow><ringGeometry args={[195, 6000, 64, 1]} /></mesh>
    </group>
  );
};

// ---------------------------------------------------------------- the cape: beach, dunes, the plain, the forest behind
const Land: React.FC = () => {
  const geo = useMemo(() => {
    const g = new THREE.PlaneGeometry(700, 300, 350, 150); g.rotateX(-Math.PI / 2); g.translate(0, 0, -195);
    const p = g.attributes.position as THREE.BufferAttribute, col = new Float32Array(p.count * 3), c = new THREE.Color();
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i), z = p.getZ(i), y = groundY(x, z); p.setY(i, y);
      const wet = 1 - Math.min(1, Math.max(0, (y + 0.1) / 0.6));              // the dark wet band at the waterline
      const green = Math.min(1, Math.max(0, (-z - 64) / 10)) * (0.35 + 0.35 * fbm2(x * 0.05, z * 0.05));   // turf behind the dunes
      const forest = Math.min(1, Math.max(0, (-z - 145) / 25));
      c.setRGB(1, 1, 1).lerp(new THREE.Color('#8A7A60'), wet * 0.55).lerp(new THREE.Color('#9AA46A'), green * 0.6).lerp(new THREE.Color('#3E5232'), forest * 0.85);
      col[i * 3] = c.r; col[i * 3 + 1] = c.g; col[i * 3 + 2] = c.b;
    }
    g.setAttribute('color', new THREE.BufferAttribute(col, 3)); g.computeVertexNormals(); return g;
  }, []);
  const mat = useMemo(() => { const tx = sandTex().clone(); tx.wrapS = tx.wrapT = THREE.RepeatWrapping; tx.repeat.set(110, 47); tx.needsUpdate = true; const m = new THREE.MeshStandardMaterial({ map: tx, bumpMap: tx, bumpScale: 2.2, vertexColors: true, roughness: 0.95 }); m.name = 'sand'; return m; }, []);
  return <mesh geometry={geo} material={mat} receiveShadow />;
};
// sea oats and beach grass on the dunes, thinner turf on the plain (keeps clear of the tower pads, the houses and paths)
const DuneGrass: React.FC = () => {
  const im = useMemo(() => {
    const keep = (x: number, z: number) => Math.hypot(x - TOWER_A[0], z - TOWER_A[2]) > 9 && Math.hypot(x - TOWER_B[0], z - TOWER_B[2]) > 9 && !(x > 24 && x < 46 && z < -88 && z > -112);
    const m = makeGrass({ n: 26000, seed: 7, tuft: [6, 0.35], yAt: groundY, h: [0.35, 1.0], w: [0.02, 0.045], hue: [0.13, 0.2], sat: [0.35, 0.6], lig: [0.42, 0.62], dry: 0.35, bend: 0.5, shadow: true,
      place: (r) => { const x = (r() - 0.5) * 180, z = -60 - r() * 70; const onDune = Math.exp(-(((z + 68) / 5) ** 2)); if (r() > 0.25 + onDune * 0.75) return null; return keep(x, z) ? [x, z] : null; },
      hScale: (x, z) => 0.6 + 0.6 * Math.exp(-(((z + 68) / 5) ** 2)) });
    m.name = 'seaOats'; return m;
  }, []);
  return <primitive object={im} />;
};
// shrubs (wax myrtle, yaupon) behind the dunes and the forest on the ridge: lumpy instanced masses
const Shrubs: React.FC = () => {
  const im = useMemo(() => {
    const geo = new THREE.IcosahedronGeometry(1, 3); const p = geo.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < p.count; i++) { const v = new THREE.Vector3(p.getX(i), p.getY(i), p.getZ(i)); const k = 0.8 + 0.35 * fbm2(v.x * 2.2 + v.z, v.y * 2.2 - v.z); p.setXYZ(i, v.x * k, Math.max(-0.3, v.y) * k * 0.75, v.z * k); }
    geo.computeVertexNormals();
    const leaf = canvasTex('shrubleaf', '#4E6A38');
    const m = new THREE.MeshStandardMaterial({ map: leaf, bumpMap: leaf, bumpScale: 4, roughness: 0.9, vertexColors: false }); m.name = 'shrub';
    const r = rng(11), list: [number, number, number][] = [];
    for (let i = 0; i < 900; i++) {
      const forest = i > 260; const x = (r() - 0.5) * (forest ? 600 : 160), z = forest ? -150 - r() * 120 : -78 - r() * 60;
      if (!forest && (Math.hypot(x - TOWER_A[0], z - TOWER_A[2]) < 12 || Math.hypot(x - TOWER_B[0], z - TOWER_B[2]) < 12 || (x > 22 && x < 48 && z < -86 && z > -114) || (x > -36 && x < -18 && z < -80 && z > -98))) continue;
      list.push([x, z, forest ? 3 + r() * 4 : 0.7 + r() * 1.3]);
    }
    const mesh = new THREE.InstancedMesh(geo, m, list.length), o = new THREE.Object3D(), c = new THREE.Color();
    list.forEach(([x, z, s], i) => { o.position.set(x, groundY(x, z) - 0.2 * s, z); o.rotation.set(0, rnd(i) * 6, 0); o.scale.set(s * (1 + rnd(i + 3) * 0.6), s, s * (1 + rnd(i + 5) * 0.4)); o.updateMatrix(); mesh.setMatrixAt(i, o.matrix); c.setHSL(0.24 + rnd(i * 7) * 0.06, 0.35 + rnd(i) * 0.2, 0.3 + rnd(i * 3) * 0.12); mesh.setColorAt(i, c); });
    mesh.castShadow = true; mesh.receiveShadow = true; return mesh;
  }, []);
  return <primitive object={im} />;
};
// the surf line: two bands of foam sliding up and back on the beach
const Surf: React.FC<{ t: number }> = ({ t }) => {
  const mats = useMemo(() => [0, 1].map(() => { const tx = foamTex().clone(); tx.wrapS = THREE.RepeatWrapping; tx.repeat.set(30, 1); tx.needsUpdate = true; return new THREE.MeshBasicMaterial({ map: tx, transparent: true, depthWrite: false, color: '#FFFFFF', opacity: 0.85 }); }), []);
  return (
    <group>
      {[0, 1].map((k) => {
        const ph = t * 0.45 + k * 0.5, u = ph % 1, z = -52.5 - 2.6 * Math.sin(u * Math.PI);
        mats[k].opacity = 0.75 * Math.sin(u * Math.PI) + 0.1; mats[k].map!.offset.x = k * 0.37 + t * 0.003;
        return <mesh key={k} material={mats[k]} position={[0, Math.max(0.03, groundY(0, z) + 0.03), z]} rotation={[-Math.PI / 2, 0, 0]} renderOrder={1}><planeGeometry args={[600, 3.2]} /></mesh>;
      })}
    </group>
  );
};
// a red nun buoy, number 2, riding the swell, with its weed line
const Buoy: React.FC<{ t: number; p: [number, number] }> = ({ t, p }) => {
  const y = swell(p[0], p[1], t), m = tm('buoy', buoyTex(), { rough: 0.55 });
  const tilt = 0.05 * Math.sin(t * 1.1 + 2);
  return (
    <group position={[p[0], y, p[1]]} rotation={[tilt, 0, tilt * 0.6]}>
      <mesh material={m} position={[0, 0.55, 0]} castShadow><cylinderGeometry args={[0.42, 0.48, 1.3, 24]} /></mesh>
      <mesh material={m} position={[0, 1.55, 0]} castShadow><coneGeometry args={[0.42, 0.75, 24]} /></mesh>
      <mesh material={tm('buoyRing', null, { color: '#2A2A2E', rough: 0.5, metal: 0.5 })} position={[0, 1.98, 0]}><torusGeometry args={[0.08, 0.02, 6, 12]} /></mesh>
    </group>
  );
};
const Gulls: React.FC<{ t: number; cam: V3; list: [number, number, number, number][] }> = ({ t, cam, list }) => (
  <group>
    {list.map(([x, y, z, ph], i) => {
      const px = x + t * (2.4 + rnd(i) * 0.8) * (i % 2 ? -1 : 1), py = y + 0.6 * Math.sin(t * 0.8 + ph), f = Math.floor(t * 6 + ph * 3) % 2;
      return <mesh key={i} position={[px, py, z]} rotation={[0, Math.atan2(cam[0] - px, cam[2] - z), 0.15 * Math.sin(t + ph)]}><planeGeometry args={[1.0, 0.5]} /><meshBasicMaterial map={gullTex(f)} transparent alphaTest={0.1} side={THREE.DoubleSide} /></mesh>;
    })}
  </group>
);

// the practical lights (pos, colour, intensity): the lamp in tower B is lit low by day (the keeper's check), only in S3
export const fxLights = (t: number): { pos: V3; col: string; i: number }[] => (shotNo(t) === 3 ? [{ pos: LENS, col: '#FFCF8A', i: 6 }] : []);

export const World: React.FC<{ t: number; cam: V3; actors: Actor[] }> = ({ t, cam, actors }) => {
  const n = shotNo(t), b = boatAt(t);
  const sailor = actors.find((a) => a.id.startsWith('sailor'));
  const sculling = sailor && (n === 1 || n === 6);
  return (
    <group>
      <Sky t={t} cam={cam} />
      <SunGlow t={t} cam={cam} />
      <Sea t={t} cam={cam} />
      <Land />
      <DuneGrass />
      <Shrubs />
      <Surf t={t} />
      <Tower p={[TOWER_A[0], PLAIN_Y, TOWER_A[2]]} painted={false} t={t} lampOn={0} />
      <Tower p={[TOWER_B[0], PLAIN_Y, TOWER_B[2]]} painted={n !== 4} t={t} lampOn={n === 3 ? 0.3 : 0} />
      <House p={[34, groundY(34, -97), -97]} yaw={-0.35} w={12} d={7} h={6.5} />
      <House p={[-30, groundY(-30, -88), -88]} yaw={0.3} w={8} d={6} h={5.5} />
      <Fence a={[24, -88]} b={[44, -95]} y={groundY} />
      <Fence a={[-38, -82]} b={[-22, -78]} y={groundY} />
      <Dory p={b.p} yaw={b.yaw} pitch={b.pitch} roll={b.roll} shipped={n === 2} />
      {sculling && sailor && <Oar hand={handWorld(sailor, cam, 'R')} notch={boatPt(t, NOTCH)} />}
      <Buoy t={t} p={[-5.5, -6]} />
      <Gulls t={t} cam={cam} list={[[-8, 22, -40, 0.3], [6, 26, -55, 1.7], [18, 19, -30, 2.9], [-20, 30, -70, 4.1], [12, 58, -90, 0.9], [22, 55, -96, 2.2]]} />
    </group>
  );
};
