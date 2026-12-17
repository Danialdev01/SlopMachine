// The locked look v3 (physical materials under a soft room environment and ACES, practicals that glow and cast, flat
// characters rim-lit by the lights around them and casting real shadows) plus, for this short, a depth-of-field pass:
// the scene renders into an XR-flagged target (so ACES and the sRGB encode still apply), then a gather blur with a
// circle of confusion from the real depth buffer writes the frame. Focus distance and strength come from the camera keys.
import React, { useMemo } from 'react';
import * as THREE from 'three';
import { useThree, useFrame } from '@react-three/fiber';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { V3, T, camAt, palette, sunDir, clamp, where, shotNo, povOf, insideTree, sawStrokes, TREE, SLOT, prog } from './cues';
import { Actor } from './cast';
import { castLook } from './lookmotion';
import { charTexture, setFrame, setLook, CW, CH, PX, OY as CANVAS_OY, FEET } from './draw';
import { World } from './world';
import { RimCard, setRimLights, RimLight, lightSide } from './rimcard';
import { flarePos } from './front';
import { cutLamp } from './sets';

const sunTarget = new THREE.Object3D();

const Setup: React.FC<{ t: number; inside: boolean }> = ({ t, inside }) => {
  const { gl, scene, camera } = useThree();
  const pal = palette(t);
  gl.toneMapping = THREE.ACESFilmicToneMapping;
  gl.toneMappingExposure = pal.exp;
  gl.shadowMap.enabled = true; gl.shadowMap.type = THREE.PCFSoftShadowMap;
  useMemo(() => { const pm = new THREE.PMREMGenerator(gl); scene.environment = pm.fromScene(new RoomEnvironment(), 0.04).texture; }, [gl, scene]);
  scene.environmentIntensity = (inside ? 0.1 : 0.15) * (1 - 0.6 * pal.stars);
  const c = camAt(t);
  const cam = camera as THREE.PerspectiveCamera;
  cam.position.set(...c.p); cam.up.set(0, 1, 0); cam.lookAt(...c.l); cam.rotateZ(c.r);
  const close = insideTree(c.p) || shotNo(t) === 23;
  cam.near = close ? 0.008 : 0.04; cam.far = 1300;
  cam.fov = c.f; cam.updateProjectionMatrix();
  return null;
};

// ---------- depth of field ----------
const DOF_FS = /* glsl */`
uniform sampler2D tCol; uniform sampler2D tDep; uniform vec2 res; uniform float near, far, fd, ap;
varying vec2 vUv;
float lin(float d){ float z = d * 2.0 - 1.0; return 2.0 * near * far / (far + near - z * (far - near)); }
float coc(float z){ return min(ap * abs(z - fd) / max(z, 1e-4), ap * 1.35); }
void main(){
  float zc = lin(texture2D(tDep, vUv).x); float cc = coc(zc);
  vec3 col = texture2D(tCol, vUv).rgb; float tot = 1.0;
  float rad = 0.9, ang = 0.0, maxR = ap * 1.35;
  for (int i = 0; i < 420; i++) {
    if (rad >= maxR) break;
    vec2 tc = vUv + vec2(cos(ang), sin(ang)) * rad / res;
    vec3 sc = texture2D(tCol, tc).rgb; float zs = lin(texture2D(tDep, tc).x); float cs = coc(zs);
    if (zs > zc) cs = clamp(cs, 0.0, cc * 2.0);
    float m = smoothstep(rad - 0.5, rad + 0.5, cs);
    col += mix(col / tot, sc, m); tot += 1.0;
    ang += 2.39996323; rad += 0.9 / rad;
  }
  gl_FragColor = vec4(col / tot, 1.0);
}`;
const DOF: React.FC<{ fd: number; ap: number }> = ({ fd, ap }) => {
  const { size } = useThree();
  const R = useMemo(() => {
    const w = size.width, h = size.height;
    const rt = new THREE.WebGLRenderTarget(w, h, { samples: 4, depthTexture: new THREE.DepthTexture(w, h), type: THREE.UnsignedByteType });
    rt.texture.colorSpace = THREE.SRGBColorSpace; rt.texture.internalFormat = 'RGBA8';
    (rt as unknown as { isXRRenderTarget: boolean }).isXRRenderTarget = true;
    const mat = new THREE.ShaderMaterial({
      vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }', fragmentShader: DOF_FS,
      uniforms: { tCol: { value: rt.texture }, tDep: { value: rt.depthTexture }, res: { value: new THREE.Vector2(w, h) }, near: { value: 0.05 }, far: { value: 1300 }, fd: { value: 5 }, ap: { value: 10 } },
      depthTest: false, depthWrite: false, toneMapped: false,
    });
    const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), mat); quad.frustumCulled = false;
    const qs = new THREE.Scene(); qs.add(quad);
    return { rt, mat, qs, qc: new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1) };
  }, [size.width, size.height]);
  useFrame((state) => {
    const { gl, scene, camera } = state; const cam = camera as THREE.PerspectiveCamera;
    gl.setRenderTarget(R.rt); gl.clear(); gl.render(scene, cam); gl.setRenderTarget(null);
    const u = R.mat.uniforms; u.near.value = cam.near; u.far.value = cam.far; u.fd.value = Math.max(0.02, fd); u.ap.value = Math.max(0.0, ap);
    gl.render(R.qs, R.qc);
  }, 1);
  return null;
};

let BLOB: THREE.Texture | null = null;
const blobTex = () => {
  if (BLOB) return BLOB;
  const c = document.createElement('canvas'); c.width = c.height = 128; const g = c.getContext('2d')!;
  const gr = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  gr.addColorStop(0, 'rgba(0,0,0,0.85)'); gr.addColorStop(0.45, 'rgba(0,0,0,0.5)'); gr.addColorStop(1, 'rgba(0,0,0,0)');
  g.fillStyle = gr; g.fillRect(0, 0, 128, 128);
  BLOB = new THREE.CanvasTexture(c); return BLOB;
};
const Contact: React.FC<{ a: Actor }> = ({ a }) => {
  if (a.noShadow || a.lie) return null;
  const s = a.s ?? 1;
  return (
    <mesh position={[a.pos[0], a.pos[1] + 0.012, a.pos[2]]} rotation={[-Math.PI / 2, 0, 0]} renderOrder={2}>
      <planeGeometry args={[0.62 * s, 0.34 * s]} />
      <meshBasicMaterial map={blobTex()} transparent opacity={0.13} depthWrite={false} />
    </mesh>
  );
};
const Char: React.FC<{ a: Actor; cam: V3; dim: number }> = ({ a, cam, dim }) => {
  const s = a.s ?? 1;
  const side = lightSide(a.pos, cam, 1.4 * s);
  const tex = charTexture(side ? { ...a.spec, shadeSide: (side > 0 ? -1 : 1) as 1 | -1 } : a.spec);
  const w = (CW / PX) * s, h = (CH / PX) * s;
  const feet = ((CH - (CANVAS_OY + FEET)) / PX) * s;
  return <RimCard id={a.id} tex={tex} base={a.pos} w={w} h={h} yOff={-feet} pivot={1.0 * s} roll={a.roll ?? 0} cam={cam} dim={dim} shadow={!a.noShadow && !a.lie} texPx={[CW, CH]} />;
};
const flick = (t: number, k: number) => 0.85 + 0.1 * Math.sin(t * 17 + k) + 0.05 * Math.sin(t * 31 + k * 2);
// the guns behind our lines: a flash on every saw stroke (12), then a slow irregular barrage while they haul (13)
const gunFlash = (t: number) => {
  const n = shotNo(t); let f = 0;
  const beats = n === 12 ? sawStrokes() : n === 13 ? [T.and3 + 0.1, T.stand + 0.3, T.twin2 + 0.2, T.hole - 0.3, T.hole + 0.25] : [];
  for (const b of beats) if (t >= b - 0.03) f = Math.max(f, Math.exp(-(t - b + 0.03) * 7) * (t - b < 0.03 ? 1 : 1));
  return f;
};

export const Scene: React.FC<{ t: number; frame: number }> = ({ t, frame }) => {
  setFrame(frame);
  setLook('locked', false);
  const pal = palette(t);
  const c = camAt(t);
  const at = where(c.p);
  const n = shotNo(t);
  const pov = povOf(t);
  // looking OUT of the tree (the spyglass, the eye at the mesh) the subject is the sunlit field, so light it as outdoors
  const inTree = insideTree(c.p) && !pov && n !== 23;
  const inside = at === 'shop' || inTree;
  const camV = new THREE.Vector3(...c.p), lookV = new THREE.Vector3(...c.l);
  const dist = camV.distanceTo(lookV);
  const reach = pov ? Math.min(dist, 95) : Math.min(clamp(dist, 0.3, 20), 12);
  const look = lookV.clone().sub(camV).normalize().multiplyScalar(reach).add(camV);
  const sd = new THREE.Vector3(...sunDir(t)).normalize();
  const sDist = 60;
  const halfView = Math.tan(((c.f * Math.PI) / 180) / 2) * reach;
  const sc = pov ? clamp(halfView * 1.6, 3, 14) : clamp(reach * 0.85 + 2.4, 2.6, at === 'cut' ? 9 : 12);
  const actors = castLook(t, c.p);
  const dim = inside ? 1 : 1 - 0.2 * pal.stars;
  const lamps: RimLight[] = [];
  const L = (p: V3, i: number, col: string, shadow = false, key = '') => (lamps.push({ pos: p, col, s: i * 0.35 }),
    <pointLight key={key || p.join(',')} position={p} intensity={i} distance={0} decay={2} color={col} castShadow={shadow}
      shadow-mapSize-width={2048} shadow-mapSize-height={2048} shadow-bias={-0.0015} shadow-radius={2.5} shadow-camera-near={0.05} shadow-camera-far={120} />
  );
  const fog: [string, number, number] = at === 'shop' ? ['#120E0C', 18, 80] : [pal.fog, pal.fogNear, pal.fogFar];
  const sunK = at === 'shop' ? 0 : inTree ? 1.0 : 1;
  const gf = gunFlash(t);
  return (
    <>
      <Setup t={t} inside={inside} />
      <color attach="background" args={[pal.fog]} />
      <fog attach="fog" args={fog} />
      <hemisphereLight args={[pal.hemiTop, pal.hemiBot, pal.hemi * (at === 'shop' ? 0.4 : inTree ? 0.3 : 0.5)]} />
      <primitive object={sunTarget} position={[look.x, look.y, look.z]} />
      {sunK > 0 && <directionalLight
        target={sunTarget}
        position={[look.x + sd.x * sDist, look.y + sd.y * sDist, look.z + sd.z * sDist]}
        intensity={pal.sunI * 1.12 * sunK} color={pal.sun} castShadow
        shadow-mapSize-width={4096} shadow-mapSize-height={4096} shadow-normalBias={0.02}
        shadow-camera-left={-sc} shadow-camera-right={sc} shadow-camera-top={sc} shadow-camera-bottom={-sc}
        shadow-camera-near={0.1} shadow-camera-far={sDist * 2.6} shadow-bias={-0.0004} shadow-radius={2.5}
      />}
      {/* S7: the parachute flare drifting over no-man's-land, a hard white light that swings slowly */}
      {n === 7 && L(flarePos(t), 1400 * flick(t, 4), '#E6EEFF', true, 'flare')}
      {/* S12-13: our guns firing behind the lines light the field from behind the lens */}
      {(n === 12 || n === 13) && gf > 0.01 && L([TREE[0] + 14, 22, TREE[2] + 70], 26000 * gf, '#FFB070', true, 'guns')}
      {(n === 12 || n === 13) && L([TREE[0] - 6, 9, TREE[2] + 14], 25, '#7080B0', false, 'night')}
      {/* the barn: the forge, two lanterns, the rivet sparks */}
      {at === 'shop' && (<>
        {L([195.3, 1.4, -6.1], 22 * flick(t, 1), '#FF8A40', n === 9, 'forge')}
        {L([198.6, 3.1, -1.0], 11 * flick(t, 2), '#FFC070', n === 8, 'lan1')}
        {L([204.6, 2.9, -4.4], 11 * flick(t, 3), '#FFC070', n === 9, 'lan2')}
        {L([201.5, 3.4, -3.2], 6, '#FFD8A8', false, 'lan3')}
        {n === 8 && [T.rivet, T.steel, T.tube, T.bolt].some((a) => t >= a && t < a + 0.25) && L([200, 1.5, -1.1], 3, '#FFD890', false, 'spark')}
      </>)}
      {/* the cutaway: the tunnel lamp */}
      {at === 'cut' && (() => { const p = cutLamp(t); return p ? L(p, 2.4 * flick(t, 5), '#FFC070', true, 'tlamp') : null; })()}
      {/* inside the twin: daylight through the slot; the ricochet's flash */}
      {inTree && L([SLOT[0], SLOT[1], SLOT[2] + 0.06], 0.45, '#DCE6FF', false, 'slot')}
      {n === 21 && t >= T.rings && t < T.rings + 0.15 && L([SLOT[0], SLOT[1], SLOT[2] + 0.05], 6 * (1 - prog(t, T.rings, T.rings + 0.15)), '#FFE0B0', false, 'ric')}
      {(setRimLights(inside
        ? (at === 'shop' ? lamps.map((l, i) => ({ ...l, shadow: i === 0 })) : [{ pos: [SLOT[0], SLOT[1], SLOT[2]] as V3, col: '#DCE6FF', s: 0.6, shadow: false }, ...lamps])
        : [{ dir: [sd.x, sd.y, sd.z] as V3, col: pal.sun, s: pal.sunI * 1.12 * 0.13 * (1 - 0.7 * pal.stars), shadow: true }, ...lamps]), null)}
      <World t={t} cam={c.p} look={c.l} where={at} actors={actors} />
      {actors.map((a) => <Char key={a.id} a={a} cam={c.p} dim={dim} />)}
      {actors.map((a) => <Contact key={'c' + a.id} a={a} />)}
      <DOF fd={c.fd} ap={c.ap} />
    </>
  );
};
