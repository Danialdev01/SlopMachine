// v3: characters stay flat paint, but the scene's lights now touch them the way they do in the reference shorts:
//  - a RIM: on the side of the silhouette that faces a light, a thin band just inside the outline takes that light's colour,
//    scaled by its strength (sun: by intensity; lamps: by intensity / distance^2) and stronger when the light is to the side
//    or behind than when it is frontal. The two strongest lights each draw their own rim.
//  - a CAST SHADOW: an invisible copy of the card, turned to face the main light, casts the silhouette's shadow
//    (alpha-cut depth material), so characters shadow the ground and walls next to them like every prop does.
import React, { useMemo } from 'react';
import * as THREE from 'three';
import { V3 } from './cues';

export type RimLight = { pos?: V3; dir?: V3; col: string; s: number; shadow?: boolean };
let LIGHTS: RimLight[] = [];
export const setRimLights = (l: RimLight[]) => { LIGHTS = l; };

const VS = 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }';
const FS = `
uniform sampler2D map; uniform vec3 tint; uniform vec2 texel;
uniform vec2 dir1; uniform vec3 col1; uniform float k1; uniform vec2 dir2; uniform vec3 col2; uniform float k2;
varying vec2 vUv;
float A(vec2 o) { return texture2D(map, vUv + o).a; }
float rim(vec2 d) {
  if (dot(d, d) < 1e-6) return 0.0;
  vec2 s = d * texel;
  float inner = A(s * 10.0);                                 // past the outline, still inside the paint
  float outer = 0.5 * (A(s * 15.0) + A(s * 19.0));           // ... but close to the edge on the light's side
  return inner * (1.0 - outer);
}
void main() {
  vec4 c = texture2D(map, vUv);
  if (c.a < 0.05) discard;
  // the rim TINTS the paint toward the light's colour (a white face cannot get brighter, it gets warmer / cooler),
  // and lifts dark paint a little so hat brims and coats catch a glint
  vec3 rgb = c.rgb * tint;
  // never on the ink: outlines, limbs and pupils stay pure line colour (only painted surfaces catch the light)
  float paint = smoothstep(0.012, 0.05, dot(c.rgb, vec3(0.299, 0.587, 0.114))) * smoothstep(0.6, 0.95, c.a);
  float r1 = clamp(rim(dir1) * k1 * 2.2, 0.0, 1.0) * paint, r2 = clamp(rim(dir2) * k2 * 2.2, 0.0, 1.0) * paint;
  rgb = mix(rgb, rgb * col1 * 1.2 + 0.22 * col1, r1);
  rgb = mix(rgb, rgb * col2 * 1.2 + 0.22 * col2, r2);
  gl_FragColor = vec4(rgb, c.a);
  #include <colorspace_fragment>
}`;

const mats = new Map<string, { vis: THREE.ShaderMaterial; depth: THREE.MeshDepthMaterial; dist: THREE.MeshDistanceMaterial; inv: THREE.MeshBasicMaterial }>();
const getMats = (id: string) => {
  let m = mats.get(id);
  if (!m) {
    m = {
      vis: new THREE.ShaderMaterial({
        vertexShader: VS, fragmentShader: FS, transparent: true, side: THREE.DoubleSide, toneMapped: false,
        uniforms: { map: { value: null }, tint: { value: new THREE.Color(1, 1, 1) }, texel: { value: new THREE.Vector2() },
          dir1: { value: new THREE.Vector2() }, col1: { value: new THREE.Color(1, 1, 1) }, k1: { value: 0 }, dir2: { value: new THREE.Vector2() }, col2: { value: new THREE.Color(1, 1, 1) }, k2: { value: 0 } },
      }),
      depth: new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, alphaTest: 0.5, side: THREE.DoubleSide }),
      dist: new THREE.MeshDistanceMaterial({ alphaTest: 0.5, side: THREE.DoubleSide }),
      // three copies map / alphaTest / side from the object's own material into the shadow pass, so the invisible
      // caster itself must carry the cut-out (it never writes colour or depth in the main pass)
      inv: new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false, alphaTest: 0.5, side: THREE.DoubleSide }),
    };
    mats.set(id, m);
  }
  return m;
};

const tmp = new THREE.Vector3();
// rim uniforms for a card at `c` (its centre) facing yaw
const rimFor = (c: THREE.Vector3, yaw: number) => {
  const right = new THREE.Vector3(Math.cos(yaw), 0, -Math.sin(yaw)), toCam = new THREE.Vector3(Math.sin(yaw), 0, Math.cos(yaw));
  const cand = LIGHTS.map((l) => {
    let L: THREE.Vector3, s = l.s;
    if (l.dir) L = tmp.set(...l.dir).clone().normalize();
    else { const d = new THREE.Vector3(...l.pos!).sub(c); const d2 = Math.max(0.6, d.lengthSq()); L = d.normalize(); s = l.s / d2; }
    const front = Math.max(0, L.dot(toCam));
    const k = s * (0.3 + 0.7 * (1 - front));
    const d2d = new THREE.Vector2(L.dot(right), L.y);
    if (d2d.lengthSq() < 1e-4) d2d.set(0, 1);
    d2d.normalize();
    const col = new THREE.Color(l.col); const mx = Math.max(col.r, col.g, col.b, 1e-3); col.multiplyScalar(1 / mx);
    return { k: Math.min(0.45, k), d: d2d, col };
  }).sort((a, b) => b.k - a.k);
  return cand;
};

// which side of the card the strongest light is on (+1 right, -1 left): the baked face/body shade goes on the other side
export const lightSide = (base: V3, cam: V3, h: number) => {
  const yaw = Math.atan2(cam[0] - base[0], cam[2] - base[2]);
  const r = rimFor(new THREE.Vector3(base[0], base[1] + h, base[2]), yaw);
  return r.length && r[0].k > 0.02 ? (r[0].d.x >= 0 ? 1 : -1) : 0;
};
// the main shadow-casting light's horizontal direction from a point
const shadowYaw = (c: THREE.Vector3, camYaw: number) => {
  const l = LIGHTS.find((x) => x.shadow);
  if (!l) return camYaw;
  const L = l.dir ? new THREE.Vector3(...l.dir) : new THREE.Vector3(...l.pos!).sub(c);
  return Math.atan2(L.x, L.z);
};

// one flat card: visible rim-lit paint facing the lens, plus its invisible shadow twin facing the light
export const RimCard: React.FC<{ id: string; tex: THREE.Texture; base: V3; w: number; h: number; yOff: number; cam: V3; dim?: number; roll?: number; pivot?: number; shadow?: boolean; texPx: [number, number] }> = ({ id, tex, base, w, h, yOff, cam, dim = 1, roll = 0, pivot = 0, shadow = true, texPx }) => {
  const m = useMemo(() => getMats(id), [id]);
  const [x, y, z] = base;
  const yaw = Math.atan2(cam[0] - x, cam[2] - z);
  const centre = new THREE.Vector3(x, y + yOff + h / 2 - pivot + pivot, z);
  const r = rimFor(centre, yaw);
  const u = m.vis.uniforms;
  u.map.value = tex; u.tint.value.setScalar(dim); u.texel.value.set(1 / texPx[0], 1 / texPx[1]);
  u.dir1.value.copy(r[0]?.d ?? new THREE.Vector2()); u.col1.value.copy(r[0]?.col ?? new THREE.Color(1, 1, 1)); u.k1.value = r[0]?.k ?? 0;
  u.dir2.value.copy(r[1]?.d ?? new THREE.Vector2()); u.col2.value.copy(r[1]?.col ?? new THREE.Color(1, 1, 1)); u.k2.value = r[1]?.k ?? 0;
  m.depth.map = tex; m.dist.map = tex; m.inv.map = tex;
  const sy = shadowYaw(centre, yaw);
  return (
    <group position={[x, y, z]}>
      <group rotation={[0, yaw, 0]}>
        <group position={[0, pivot, 0]} rotation={[0, 0, roll]}>
          <mesh position={[0, yOff - pivot + h / 2, 0]} renderOrder={3} material={m.vis}><planeGeometry args={[w, h]} /></mesh>
        </group>
      </group>
      {shadow && (
        <group rotation={[0, sy, 0]}>
          <group position={[0, pivot, 0]} rotation={[0, 0, roll]}>
            <mesh position={[0, yOff - pivot + h / 2, 0]} material={m.inv} customDepthMaterial={m.depth} customDistanceMaterial={m.dist} castShadow><planeGeometry args={[w, h]} /></mesh>
          </group>
        </group>
      )}
    </group>
  );
};
