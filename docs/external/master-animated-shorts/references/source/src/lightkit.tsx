// LIGHT KIT: the four lighting changes measured off the reference shorts and approved on a test shot.
//  1 LitCard    : the scene's lights shade the WHOLE character card, ink included; the rim is a crescent of light OUTSIDE the ink
//  2 LightPost  : violet-lifted blacks and stronger colour in the grade (the violet fill itself is a hemisphere light in your Scene)
//  3 LightPost  : the frame is linear half-float, blooms BEFORE tone mapping, characters included; highlights keep their hue
//  4 LightPost  : a mirrored pass for polished floors (blurs with distance), and a probe of the real room for metal
// How to use it, starting values and limits: LIGHT.md beside this file. Everything is a function of the frame; nothing carries over.
import React, { useMemo } from 'react';
import * as THREE from 'three';
import { useThree, useFrame } from '@react-three/fiber';
type V3 = [number, number, number];

// ------------------------------------------------------------------ 1. characters
// pos = a lamp (i in candela, falls off with distance), dir = the sun or moon (points TOWARD it; i = its directional intensity).
// rim: 0 none, 1-4 how strongly it draws the crescent. fill: a small local glow (a jewel, a phone): tints the card, no rim, no ink lift.
export type CardLight = { pos?: V3; dir?: V3; col: string; i: number; rim?: number; fill?: boolean; cardCol?: string };
const NL = 4;
let CL: CardLight[] = []; const AMB = new THREE.Color(); let GAIN = 1; let SHADOW: CardLight | undefined;
const lum = (c: THREE.Color) => 0.2126 * c.r + 0.7152 * c.g + 0.0722 * c.b;
// Call once per frame, before the cards render. The FIRST light throws the cards' shadows.
// meter: where the lead stands and how bright they should read there. 1.65 lamp-lit, 1.3 day, 1.15 dusk, 0.75 night.
export const setCardLights = (lights: CardLight[], o: { amb?: string; ambI?: number; at: V3; level?: number }) => {
  CL = lights.slice(0, NL); SHADOW = CL[0]; AMB.set(o.amb ?? '#6E6CFF').multiplyScalar(o.ambI ?? 0.055);
  let e = lum(AMB);
  for (const l of CL) { if (l.fill) continue; const d2 = l.pos ? Math.max(0.3, (l.pos[0] - o.at[0]) ** 2 + (l.pos[1] - o.at[1] - 1.2) ** 2 + (l.pos[2] - o.at[2]) ** 2) : 1; if ((l.rim ?? 0) < 3) e += (lum(new THREE.Color(l.cardCol ?? l.col)) * l.i) / d2 / Math.PI; }
  GAIN = (o.level ?? 1.3) / Math.max(e, 1e-3);
};
const shared = { uPx: { value: 6.5 } };
const VS = `varying vec2 vUv; varying vec3 vW; void main(){ vUv = uv; vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }`;
const FS = `// LKCARD
uniform sampler2D map; uniform vec2 texel; uniform float uPx, gain; uniform vec3 amb, right, fwd;
uniform vec4 lp[${NL}]; uniform vec3 lc[${NL}]; uniform float lr[${NL}]; uniform float li[${NL}];
varying vec2 vUv; varying vec3 vW;
float A(vec2 o){ return texture2D(map, vUv + o).a; }
void main(){
  vec4 c = texture2D(map, vUv);
  // a soft pillow normal from the silhouette, so light wraps round the edges instead of washing the card evenly
  vec2 g = vec2(0.0);
  for (int i = 0; i < 16; i++) { float a = float(i) * 0.3927; vec2 d = vec2(cos(a), sin(a)); g -= d * (textureLod(map, vUv + d * texel * 14.0, 4.0).a + textureLod(map, vUv + d * texel * 26.0, 5.0).a + textureLod(map, vUv + d * texel * 40.0, 5.0).a); }
  g /= 24.0; float gl = min(length(g) * 1.5, 0.9); vec2 n2 = length(g) > 1e-4 ? normalize(g) * gl : vec2(0.0);
  vec3 N = normalize(right * n2.x + vec3(0.0, 1.0, 0.0) * n2.y + fwd * sqrt(1.0 - gl * gl));
  vec2 fw = min(fwidth(vUv) * uPx, texel * 6.0);
  vec3 E = amb; vec3 ink = vec3(0.0); vec3 rim = vec3(0.0); float ra = 0.0;
  for (int i = 0; i < ${NL}; i++) {
    vec3 D = lp[i].w > 0.5 ? lp[i].xyz - vW : lp[i].xyz; float d2 = max(dot(D, D), 0.05); vec3 L = D / sqrt(d2);
    vec3 I = lc[i] / (lp[i].w > 0.5 ? d2 : 1.0) / 3.14159;
    float wrap = max(0.0, (dot(N, L) + 0.3) / 1.3);
    E += I * wrap;
    if (li[i] > 0.5) ink += I * I / (I + 0.4) * wrap;                         // ink warms only where the light is strong
    vec2 d = vec2(dot(L, right), L.y); float dl = length(d);
    if (lr[i] > 0.001 && dl > 1e-3) {
      float m = A(-d / dl * fw) * (1.0 - c.a);               // the silhouette, slid toward the light, minus itself
      float k = clamp(dot(I, vec3(0.333)) * lr[i] * 3.0, 0.0, 1.0);
      rim += I / max(max(I.r, I.g), max(I.b, 1e-4)) * m * k; ra = max(ra, m * k);
    }
  }
  vec3 lit = c.rgb * E * gain;
  float pk = max(lit.r, max(lit.g, lit.b)); if (pk > 0.8) lit *= (0.8 + 0.22 * (1.0 - exp(-(pk - 0.8) / 0.22))) / pk; // lit paint tops out just under the bloom threshold, so a bright face never fogs its own eyes
  float isInk = (1.0 - smoothstep(0.01, 0.06, max(c.r, c.g)));
  lit += ink * ink * vec3(0.10, 0.075, 0.065) * gain * (0.4 + 0.6 * isInk);
  float k2 = ra * (1.0 - c.a); float oa = c.a + k2;
  if (oa < 0.05) discard;
  vec3 rgb = (lit * c.a + rim * 1.25 * (1.0 - c.a)) / oa;
  gl_FragColor = vec4(rgb, oa);
}`;
type M = { vis: THREE.ShaderMaterial; depth: THREE.MeshDepthMaterial; dist: THREE.MeshDistanceMaterial; inv: THREE.MeshBasicMaterial };
const mats = new Map<string, M>();
const getMats = (id: string) => {
  let m = mats.get(id);
  if (!m) {
    m = {
      vis: new THREE.ShaderMaterial({ vertexShader: VS, fragmentShader: FS, transparent: true, side: THREE.DoubleSide, toneMapped: false,
        uniforms: { map: { value: null }, texel: { value: new THREE.Vector2() }, uPx: shared.uPx, gain: { value: 1 }, amb: { value: new THREE.Color() }, right: { value: new THREE.Vector3() }, fwd: { value: new THREE.Vector3() },
          lp: { value: Array.from({ length: NL }, () => new THREE.Vector4()) }, lc: { value: Array.from({ length: NL }, () => new THREE.Color(0, 0, 0)) }, lr: { value: new Array(NL).fill(0) }, li: { value: new Array(NL).fill(0) } } }),
      depth: new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, alphaTest: 0.5, side: THREE.DoubleSide }),
      dist: new THREE.MeshDistanceMaterial({ alphaTest: 0.5, side: THREE.DoubleSide }),
      inv: new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false, alphaTest: 0.5, side: THREE.DoubleSide }),
    };
    mats.set(id, m);
  }
  return m;
};
export const LitCard: React.FC<{ id: string; tex: THREE.Texture; base: V3; w: number; h: number; yOff: number; cam: V3; dim?: number; roll?: number; pivot?: number; shadow?: boolean; texPx: [number, number]; tilt?: number }> = ({ id, tex, base, w, h, yOff, cam, roll = 0, pivot = 0, shadow = true, texPx, tilt = 0 }) => {
  const m = useMemo(() => getMats(id), [id]);
  const [x, y, z] = base; const yaw = Math.atan2(cam[0] - x, cam[2] - z);
  const u = m.vis.uniforms;
  u.map.value = tex; u.texel.value.set(1 / texPx[0], 1 / texPx[1]); u.gain.value = GAIN; u.amb.value.copy(AMB);
  u.right.value.set(Math.cos(yaw), 0, -Math.sin(yaw)); u.fwd.value.set(Math.sin(yaw), 0, Math.cos(yaw));
  for (let i = 0; i < NL; i++) {
    const l = CL[i];
    const p = l?.pos ?? l?.dir;
    if (l && p) { u.lp.value[i].set(p[0], p[1], p[2], l.pos ? 1 : 0); u.lc.value[i].set(l.cardCol ?? l.col).multiplyScalar(l.i * (l.fill ? 0.3 : 1)); u.lr.value[i] = l.fill ? 0 : l.rim ?? 0; u.li.value[i] = l.fill ? 0 : 1; }
    else { u.lc.value[i].setRGB(0, 0, 0); u.lr.value[i] = 0; u.li.value[i] = 0; }
  }
  m.depth.map = tex; m.dist.map = tex; m.inv.map = tex;
  const s0 = SHADOW; const sy = s0?.pos ? Math.atan2(s0.pos[0] - x, s0.pos[2] - z) : s0?.dir ? Math.atan2(s0.dir[0], s0.dir[2]) : yaw;
  return (
    <group position={base} userData={{ card: true }}>
      <group rotation={[0, yaw, 0]}><group rotation={[-tilt, 0, 0]}><group position={[0, pivot, 0]} rotation={[0, 0, roll]}>
        <mesh position={[0, yOff - pivot + h / 2, 0]} renderOrder={3} material={m.vis} userData={{ cardVis: id }}><planeGeometry args={[w, h]} /></mesh>
      </group></group></group>
      {shadow && <group rotation={[0, sy, 0]}><group position={[0, pivot, 0]} rotation={[0, 0, roll]}>
        <mesh position={[0, yOff - pivot + h / 2, 0]} material={m.inv} customDepthMaterial={m.depth} customDistanceMaterial={m.dist} castShadow><planeGeometry args={[w, h]} /></mesh>
      </group></group>}
    </group>
  );
};

// ------------------------------------------------------------------ 4. mirror uniforms injected into polished floors
const RU = { tR0: { value: null as THREE.Texture | null }, tR1: { value: null as THREE.Texture | null }, tR2: { value: null as THREE.Texture | null }, tRD: { value: null as THREE.Texture | null }, uRM: { value: new THREE.Matrix4() }, uRN: { value: new THREE.Vector2(0.03, 4000) }, uRK: { value: 1 } };
const patched = new WeakSet<THREE.Material>();
const patchFloor = (m: THREE.MeshStandardMaterial) => {
  if (patched.has(m)) return; patched.add(m);
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, RU);
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec4 vRc; varying vec3 vRw; uniform mat4 uRM;').replace('#include <project_vertex>', '#include <project_vertex>\nvRw = (modelMatrix * vec4(transformed, 1.0)).xyz; vRc = uRM * vec4(vRw, 1.0);');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
varying vec4 vRc; varying vec3 vRw; uniform sampler2D tR0, tR1, tR2, tRD; uniform vec2 uRN; uniform float uRK;
float rLin(float d){ float z = d * 2.0 - 1.0; return 2.0 * uRN.x * uRN.y / (uRN.y + uRN.x - z * (uRN.y - uRN.x)); }`)
      .replace('#include <lights_fragment_end>', '#include <lights_fragment_end>\nreflectedLight.directSpecular *= 0.2;') // the mirror pass draws the highlights
      .replace('#include <opaque_fragment>', `
  { vec2 r = vRc.xy / vRc.w * 0.5 + 0.5;
    r += 0.0016 * vec2(sin(vRw.x * 9.0 + vRw.z * 4.0), sin(vRw.z * 11.0 - vRw.x * 3.0));
    float gap = max(0.0, rLin(texture2D(tRD, r).x) - vRc.w);
    float b = clamp(gap * 0.75, 0.0, 2.0);
    vec3 rc = b < 1.0 ? mix(texture2D(tR0, r).rgb, texture2D(tR1, r).rgb, b) : mix(texture2D(tR1, r).rgb, texture2D(tR2, r).rgb, b - 1.0);
    float cs = clamp(dot(normalize(vNormal), normalize(vViewPosition)), 0.0, 1.0);
    float fr = (0.09 + 0.91 * pow(1.0 - cs, 4.0)) * uRK;
    outgoingLight = mix(outgoingLight, rc, clamp(fr, 0.0, 0.75));
  }
#include <opaque_fragment>`);
  };
  m.needsUpdate = true;
};

// ------------------------------------------------------------------ post
const QV = 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }';
const DOFH = /* glsl */`
uniform sampler2D tCol; uniform sampler2D tDep; uniform vec2 res; uniform float near, far, fd, ap; varying vec2 vUv; vec3 cap(vec3 c, float k){ float m = max(c.r, max(c.g, c.b)); return m > k ? c * k / m : c; }
float lin(float d){ float z = d * 2.0 - 1.0; return 2.0 * near * far / (far + near - z * (far - near)); }
float coc(float z){ return min(ap * abs(z - fd) / max(z, 1e-4), ap * 1.35); }
void main(){
  float zc = lin(texture2D(tDep, vUv).x); float cc = coc(zc);
  vec3 col = cap(texture2D(tCol, vUv).rgb, 20.0); float tot = 1.0; float rad = 0.9, ang = 0.0, maxR = ap * 1.35;
  for (int i = 0; i < 420; i++) {
    if (rad >= maxR) break;
    vec2 tc = vUv + vec2(cos(ang), sin(ang)) * rad / res;
    vec3 sc = cap(texture2D(tCol, tc).rgb, 20.0); float zs = lin(texture2D(tDep, tc).x); float cs = coc(zs);
    if (zs > zc) cs = clamp(cs, 0.0, cc * 2.0);
    float m = smoothstep(rad - 0.5, rad + 0.5, cs);
    col += mix(col / tot, sc, m); tot += 1.0; ang += 2.39996323; rad += 0.9 / rad;
  }
  gl_FragColor = vec4(col / tot, 1.0);
}`;
const PRE = `uniform sampler2D t; varying vec2 vUv; void main(){ vec3 c = texture2D(t, vUv).rgb; float m = max(c.r, max(c.g, c.b)); float w = 0.010 + smoothstep(1.02, 1.8, m); gl_FragColor = vec4(c * w, 1.0); }`;
const DOWN = `uniform sampler2D t; uniform vec2 px; varying vec2 vUv;
vec3 s(float x, float y){ return texture2D(t, vUv + vec2(x, y) * px).rgb; }
void main(){ vec3 e = s(0.,0.); vec3 c4 = s(-1.,1.)+s(1.,1.)+s(-1.,-1.)+s(1.,-1.); vec3 o = s(-2.,2.)+s(2.,2.)+s(-2.,-2.)+s(2.,-2.); vec3 x = s(0.,2.)+s(-2.,0.)+s(2.,0.)+s(0.,-2.);
  gl_FragColor = vec4(e * 0.125 + o * 0.03125 + x * 0.0625 + c4 * 0.125, 1.0); }`;
const UP = `uniform sampler2D t; uniform sampler2D b; uniform vec2 px; uniform float w; varying vec2 vUv;
void main(){ vec3 c = vec3(0.0); for (int i = -1; i <= 1; i++) for (int j = -1; j <= 1; j++) { float k = (i == 0 ? 2.0 : 1.0) * (j == 0 ? 2.0 : 1.0); c += k * texture2D(t, vUv + vec2(float(i), float(j)) * px).rgb; }
  gl_FragColor = vec4(texture2D(b, vUv).rgb * w + c / 16.0, 1.0); }`;
const BLUR = `uniform sampler2D t; uniform vec2 px; varying vec2 vUv; void main(){ vec3 c = vec3(0.0); float tw = 0.0; for (int i = -5; i <= 5; i++) { float k = exp(-float(i * i) / 12.0); vec3 q = texture2D(t, vUv + px * float(i)).rgb; float m = max(q.r, max(q.g, q.b)); c += k * q * (m > 4.0 ? 4.0 / m : 1.0); tw += k; } gl_FragColor = vec4(c / tw, 1.0); }`;
const FIN = `uniform sampler2D t, b; uniform float bk, expo; varying vec2 vUv;
float lum(vec3 c){ return dot(c, vec3(0.2126, 0.7152, 0.0722)); }
void main(){
  vec3 c = texture2D(t, vUv).rgb * expo + texture2D(b, vUv).rgb * bk;
  // contrast round middle grey, then colour, then violet blacks
  float l = max(lum(c), 1e-5); float l2 = 0.18 * pow(l / 0.18, 1.22); c *= l2 / l;
  c = max(vec3(0.0), mix(vec3(l2), c, 1.28));
  float sh = 1.0 - smoothstep(0.0, 0.16, l2); c += sh * vec3(0.0040, 0.0022, 0.0088);
  // hue-keeping shoulder: the brightest channel is compressed, the others follow it
  float p = max(c.r, max(c.g, c.b)); float s = 0.82;
  if (p > s) { float q = 1.0 - s; float np = 1.0 - q * q / (p + q - s); c *= np / p; float g = 1.0 - 1.0 / (0.045 * (p - np) + 1.0); c = mix(c, vec3(np), g); }
  vec2 v = vUv - 0.5; c *= 1.0 - 0.22 * smoothstep(0.25, 0.75, length(v * vec2(0.9, 1.0)));
  c = mix(c * 12.92, 1.055 * pow(max(c, vec3(0.0)), vec3(1.0 / 2.4)) - 0.055, step(0.0031308, c));
  c += (fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453) - 0.5) / 255.0;
  gl_FragColor = vec4(c, 1.0);
}`;
const N = 6;
// floors = material names of polished floors at height floorY; probe = a point near the metal, pkey = one key per set (or per lighting state)
export const LightPost: React.FC<{ fd: number; ap: number; probe?: V3; pkey?: string; expo?: number; bloom?: number; floors?: string[]; floorY?: number; metal?: number }> = ({ fd, ap, probe, pkey, expo = 1, bloom = 0.42, floors: floorNames = [], floorY = 0, metal = 1.5 }) => {
  const { size } = useThree();
  const R = useMemo(() => {
    const w = size.width, h = size.height, HF = THREE.HalfFloatType;
    const rt = (a: number, b: number, o: object = {}) => new THREE.WebGLRenderTarget(Math.max(2, Math.round(a)), Math.max(2, Math.round(b)), { type: HF, depthBuffer: false, ...o });
    const mk = (f: string, u: Record<string, THREE.IUniform>) => new THREE.ShaderMaterial({ vertexShader: QV, fragmentShader: f, uniforms: u, depthTest: false, depthWrite: false, toneMapped: false });
    const v2 = () => ({ value: new THREE.Vector2() }), tx = () => ({ value: null as THREE.Texture | null });
    const rw = w / 2, rh = h / 2;
    const o = {
      main: rt(w, h, { samples: 4, depthBuffer: true, depthTexture: new THREE.DepthTexture(w, h) }), dof: rt(w, h),
      refl: rt(rw, rh, { samples: 4, depthBuffer: true, depthTexture: new THREE.DepthTexture(rw, rh) }), r1a: rt(rw / 2, rh / 2), r1: rt(rw / 2, rh / 2), r2a: rt(rw / 4, rh / 4), r2: rt(rw / 4, rh / 4),
      d: Array.from({ length: N }, (_, i) => rt(w / 2 ** (i + 1), h / 2 ** (i + 1))), u: Array.from({ length: N - 1 }, (_, i) => rt(w / 2 ** (i + 1), h / 2 ** (i + 1))),
      mDof: mk(DOFH, { tCol: tx(), tDep: tx(), res: { value: new THREE.Vector2(w, h) }, near: { value: 0 }, far: { value: 0 }, fd: { value: 1 }, ap: { value: 1 } }),
      mPre: mk(PRE, { t: tx() }), mDown: mk(DOWN, { t: tx(), px: v2() }), mUp: mk(UP, { t: tx(), b: tx(), px: v2(), w: { value: 1 } }), mBlur: mk(BLUR, { t: tx(), px: v2() }),
      mFin: mk(FIN, { t: tx(), b: tx(), bk: { value: 1 }, expo: { value: 1 } }),
      quad: new THREE.Mesh(new THREE.PlaneGeometry(2, 2)), qs: new THREE.Scene(), qc: new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1), vc: new THREE.PerspectiveCamera(), probes: new Map<string, THREE.Texture>(),
    };
    o.quad.frustumCulled = false; o.qs.add(o.quad);
    RU.tR0.value = o.refl.texture; RU.tR1.value = o.r1.texture; RU.tR2.value = o.r2.texture; RU.tRD.value = o.refl.depthTexture;
    return o;
  }, [size.width, size.height]);
  useFrame(({ gl, scene, camera }) => {
    const cam = camera as THREE.PerspectiveCamera; const w = size.width, h = size.height;
    const pass = (m: THREE.Material, t: THREE.WebGLRenderTarget | null) => { R.quad.material = m; gl.setRenderTarget(t); gl.render(R.qs, R.qc); };
    const floors: THREE.Mesh[] = [], cards: THREE.Object3D[] = [], metals: THREE.MeshStandardMaterial[] = [];
    scene.traverse((o) => {
      if (o.userData.card) cards.push(o);
      const sm = (o as THREE.Mesh).material as THREE.ShaderMaterial | undefined;
      // sky domes write display colours; this frame is linear, so decode them (the cards below are already linear)
      if (sm && sm.isShaderMaterial && !sm.userData.lk) { sm.userData.lk = 1; if (!/LKCARD|colorspace_fragment/.test(sm.fragmentShader)) { sm.fragmentShader = sm.fragmentShader.replace('void main', 'void lkMain') + '\nvoid main(){ lkMain(); vec3 k = clamp(gl_FragColor.rgb, 0.0, 1.0); gl_FragColor.rgb = mix(k / 12.92, pow((k + 0.055) / 1.055, vec3(2.4)), step(0.04045, k)); }'; sm.needsUpdate = true; } }
      const mm = (o as THREE.Mesh).material as THREE.MeshStandardMaterial | undefined;
      if (mm && mm.isMeshStandardMaterial) { if (floorNames.includes(mm.name)) { floors.push(o as THREE.Mesh); patchFloor(mm); } if (mm.metalness > 0.5 || mm.roughness < 0.15) metals.push(mm); }
    });
    cam.updateMatrixWorld();
    // the room probe: what the metal actually sees, once per set
    let env = pkey ? R.probes.get(pkey) : undefined;
    if (!env && probe && pkey) {
      cards.forEach((c) => (c.visible = false));
      const ct = new THREE.WebGLCubeRenderTarget(256, { type: THREE.HalfFloatType }); const cc = new THREE.CubeCamera(0.05, 80, ct); cc.position.set(...probe); cc.updateMatrixWorld();
      cc.update(gl, scene); const pm = new THREE.PMREMGenerator(gl); env = pm.fromCubemap(ct.texture).texture; R.probes.set(pkey, env);
      cards.forEach((c) => (c.visible = true));
    }
    if (env) for (const m of metals) { if (m.envMap !== env) { m.envMap = env; m.needsUpdate = true; } m.envMapIntensity = metal; }
    // the mirror: the same scene from under the floor
    if (floors.length) {
    const vc = R.vc; vc.fov = cam.fov; vc.aspect = cam.aspect; vc.near = cam.near; vc.far = cam.far; vc.updateProjectionMatrix();
    const dir = cam.getWorldDirection(new THREE.Vector3());
    vc.position.set(cam.position.x, 2 * floorY - cam.position.y, cam.position.z); vc.up.set(0, 1, 0); vc.lookAt(vc.position.x + dir.x, vc.position.y - dir.y, vc.position.z + dir.z); vc.updateMatrixWorld();
    RU.uRM.value.multiplyMatrices(vc.projectionMatrix, vc.matrixWorldInverse); RU.uRN.value.set(vc.near, vc.far);
    floors.forEach((f) => (f.visible = false)); shared.uPx.value = 3.25;
    gl.setRenderTarget(R.refl); gl.clear(); gl.render(scene, vc);
    floors.forEach((f) => (f.visible = true)); shared.uPx.value = 6.5;
    const bl = (src: THREE.Texture, x: number, y: number, t: THREE.WebGLRenderTarget) => { R.mBlur.uniforms.t.value = src; R.mBlur.uniforms.px.value.set(x, y); pass(R.mBlur, t); };
    bl(R.refl.texture, 2 / w, 0, R.r1a); bl(R.r1a.texture, 0, 3 / h, R.r1); bl(R.r1.texture, 7 / w, 0, R.r2a); bl(R.r2a.texture, 0, 10 / h, R.r2);
    }
    // the frame, linear and unclipped
    gl.setRenderTarget(R.main); gl.clear(); gl.render(scene, cam);
    const u = R.mDof.uniforms; u.tCol.value = R.main.texture; u.tDep.value = R.main.depthTexture; u.near.value = cam.near; u.far.value = cam.far; u.fd.value = Math.max(0.02, fd); u.ap.value = ap; pass(R.mDof, R.dof);
    // bloom
    R.mPre.uniforms.t.value = R.dof.texture; pass(R.mPre, R.d[0]);
    for (let i = 1; i < N; i++) { R.mDown.uniforms.t.value = R.d[i - 1].texture; R.mDown.uniforms.px.value.set(1 / R.d[i - 1].width, 1 / R.d[i - 1].height); pass(R.mDown, R.d[i]); }
    let up: THREE.WebGLRenderTarget = R.d[N - 1];
    for (let i = N - 2; i >= 0; i--) { R.mUp.uniforms.t.value = up.texture; R.mUp.uniforms.b.value = R.d[i].texture; R.mUp.uniforms.px.value.set(1 / up.width, 1 / up.height); R.mUp.uniforms.w.value = 0.8; pass(R.mUp, R.u[i]); up = R.u[i]; }
    R.mFin.uniforms.t.value = R.dof.texture; R.mFin.uniforms.b.value = up.texture; R.mFin.uniforms.bk.value = bloom; R.mFin.uniforms.expo.value = expo; pass(R.mFin, null);
  }, 1);
  return null;
};

// Optional: the card light rig, read by the 3D toon characters so they sit at the same level as the cards
export const cardLightState = () => ({ CL, AMB, GAIN });
