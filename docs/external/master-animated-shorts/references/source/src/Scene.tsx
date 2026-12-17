// LOCKED LIGHT via the light kit (references/light-kit/LIGHT.md). One visible light per shot: the sun, plus the lamp in the
// lantern in S3. Each light glows, lights and rims the cards and casts shadows; the grade, bloom and depth of field are LightPost.
import React, { useMemo } from 'react';
import * as THREE from 'three';
import { useThree } from '@react-three/fiber';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { getInputProps } from 'remotion';
import { V3, camAt, palette, sunDir, clamp, shotNo, todOf, LENS } from './cues';
import { Actor } from './cast';
import { castLook } from './lookmotion';
import { charTexture, setFrame, setLook, CW, CH, PX, OY as CANVAS_OY, FEET } from './draw';
import { World, fxLights } from './world';
import { setRimLights, lightSide } from './rimcard';
import { LitCard, LightPost, setCardLights, CardLight } from './lightkit';
import { AuditPass, AUDIT } from './audit';

const sunTarget = new THREE.Object3D();
const Setup: React.FC<{ t: number }> = ({ t }) => {
  const { gl, scene, camera } = useThree();
  const pal = palette(t);
  gl.toneMapping = THREE.ACESFilmicToneMapping; gl.toneMappingExposure = pal.exp;
  gl.shadowMap.enabled = true; gl.shadowMap.type = THREE.PCFSoftShadowMap;
  useMemo(() => { const pm = new THREE.PMREMGenerator(gl); scene.environment = pm.fromScene(new RoomEnvironment(), 0.04).texture; }, [gl, scene]);
  scene.environmentIntensity = 0.15;
  const c = camAt(t);
  const cam = camera as THREE.PerspectiveCamera;
  cam.position.set(...c.p); cam.up.set(0, 1, 0); cam.lookAt(...c.l); cam.rotateZ(c.r);
  cam.near = c.near; cam.far = 6000; cam.fov = c.f; cam.updateProjectionMatrix();
  return null;
};

// the soft violet contact pool under the feet
let BLOB: THREE.Texture | null = null;
const blobTex = () => {
  if (BLOB) return BLOB;
  const c = document.createElement('canvas'); c.width = c.height = 128; const g = c.getContext('2d')!;
  const gr = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  gr.addColorStop(0, 'rgba(0,0,0,0.85)'); gr.addColorStop(0.45, 'rgba(0,0,0,0.5)'); gr.addColorStop(1, 'rgba(0,0,0,0)');
  g.fillStyle = gr; g.fillRect(0, 0, 128, 128); BLOB = new THREE.CanvasTexture(c); return BLOB;
};
const Contact: React.FC<{ a: Actor }> = ({ a }) => {
  const s = a.s ?? 1;
  return (
    <mesh position={[a.pos[0], a.pos[1] + 0.012, a.pos[2]]} rotation={[-Math.PI / 2, 0, 0]} renderOrder={2}>
      <planeGeometry args={[0.62 * s, 0.34 * s]} />
      <meshBasicMaterial map={blobTex()} color="#1A0E38" transparent opacity={0.6} depthWrite={false} />
    </mesh>
  );
};
const Char: React.FC<{ a: Actor; cam: V3 }> = ({ a, cam }) => {
  const s = a.s ?? 1;
  const side = lightSide(a.pos, cam, 1.4 * s);   // the baked face and body shade go on the side away from the strongest light
  const tex = charTexture(side ? { ...a.spec, shadeSide: (side > 0 ? -1 : 1) as 1 | -1 } : a.spec);
  const w = (CW / PX) * s, h = (CH / PX) * s;
  const feet = ((CH - (CANVAS_OY + FEET)) / PX) * s;
  // seen from above, lean the card back toward the lens so the figure still reads (pivot at the feet); capped inside the boat
  const pitch = Math.atan2(cam[1] - (a.pos[1] + 0.9), Math.hypot(cam[0] - a.pos[0], cam[2] - a.pos[2]));
  const tilt = a.deck === 'boat' ? 0 : clamp((pitch - 0.25) * 0.75, 0, 0.06);
  return <LitCard id={a.id} tex={tex} base={a.pos} w={w} h={h} yOff={-feet} pivot={a.pivot ?? 1.0 * s} roll={a.roll ?? 0} cam={cam} shadow={!a.noShadow} texPx={[CW, CH]} tilt={tilt} />;
};

export const Scene: React.FC<{ t: number; frame: number }> = ({ t, frame }) => {
  setFrame(frame);
  setLook('locked', false);
  const pal = palette(t), c = camAt(t), n = shotNo(t), tod = todOf(n);
  const camV = new THREE.Vector3(...c.p), lookV = new THREE.Vector3(...c.l);
  const dist = camV.distanceTo(lookV);
  const look = lookV.clone().sub(camV).normalize().multiplyScalar(Math.min(dist, 40)).add(camV);
  const sd = sunDir(t), sDist = 600;
  const halfView = Math.tan(((c.f * Math.PI) / 180) / 2) * Math.min(dist, 120);
  const sc = clamp(halfView * 1.7 + 4, 6, 160);   // the sun's shadow box, sized to what the shot sees
  const actors = castLook(t, c.p);
  const pts = fxLights(t).slice(0, 3);
  // a high noon sun draws no rim; the backlit shot (S4) has no characters; the lamp rims the keeper in S3
  const card: CardLight[] = [{ dir: sd, col: pal.sun, i: pal.sunI * 1.12, rim: tod === 'backlit' ? 2.2 : 0 }, ...pts.map((l) => ({ pos: l.pos, col: l.col, i: l.i, rim: 2.4 }))];
  AUDIT.actors = actors;
  const lead = actors[0];
  setCardLights(card, { amb: pal.amb, ambI: pal.ambI, at: lead?.pos ?? c.l, level: 1.3 / pal.exp });   // the world takes the exposure, the cards keep their level
  setRimLights([{ dir: sd, col: pal.sun, s: pal.sunI * 0.15, shadow: false }, ...pts.map((l, i) => ({ pos: l.pos, col: l.col, s: l.i * 0.35, shadow: i === 0 }))]);
  const audit = (getInputProps() as { audit?: boolean }).audit;
  return (
    <>
      <Setup t={t} />
      <color attach="background" args={[pal.fog]} />
      <fog attach="fog" args={[pal.fog, pal.fogNear, pal.fogFar]} />
      <hemisphereLight args={[pal.hemiTop, pal.hemiBot, pal.hemi]} />
      <primitive object={sunTarget} position={[look.x, look.y, look.z]} />
      <directionalLight target={sunTarget} position={[look.x + sd[0] * sDist, look.y + sd[1] * sDist, look.z + sd[2] * sDist]}
        intensity={pal.sunI * 1.12} color={pal.sun} castShadow
        shadow-mapSize-width={4096} shadow-mapSize-height={4096} shadow-normalBias={0.02}
        shadow-camera-left={-sc} shadow-camera-right={sc} shadow-camera-top={sc} shadow-camera-bottom={-sc}
        shadow-camera-near={sDist - 300} shadow-camera-far={sDist + 300} shadow-bias={-0.0004} shadow-radius={2.5} />
      {pts.map((l, i) => <pointLight key={'pl' + i} position={l.pos} intensity={l.i} color={l.col} decay={2} distance={0} castShadow={i === 0}
        shadow-mapSize-width={1024} shadow-mapSize-height={1024} shadow-bias={-0.0015} shadow-radius={3} shadow-camera-near={0.05} shadow-camera-far={40} />)}
      <World t={t} cam={c.p} actors={actors} />
      {actors.map((a) => <Char key={a.id} a={a} cam={c.p} />)}
      {actors.map((a) => <Contact key={'c' + a.id} a={a} />)}
      {audit ? <AuditPass frame={frame} /> : <LightPost fd={c.fd} ap={c.ap} bloom={tod === 'backlit' ? 0.4 : 0.16} expo={pal.exp}
        probe={n === 3 ? [LENS[0] + 4, LENS[1], LENS[2] + 4] : undefined} pkey={n === 3 ? 'lantern' : undefined} metal={1.2} />}
    </>
  );
};
