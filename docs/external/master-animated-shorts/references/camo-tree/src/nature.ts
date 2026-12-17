// Nature kit for the locked look. Standalone kit.
//  - Sky: a dome shader with raymarched cumulus (lit tops, blue-grey bellies, silver edges toward the sun), haze to the horizon.
//  - Grass: instanced tapered blades, bent, dark at the root and yellow-lime at the tip, normals pulled up so the field reads
//    as one lit surface, casting real self-shadow.
//  - Trees: a recursive branch skeleton as tapered bark tubes, canopy clusters wrapped in twig cards (5-7 leaves each)
//    with normals bent round the cluster and the canopy, and darker leaves deep inside.
import * as THREE from 'three';

export type V3 = [number, number, number];

export const rng = (seed: number) => {
  let a = seed >>> 0;
  return () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
};
const hash2 = (x: number, y: number) => { const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453; return s - Math.floor(s); };
export const vnoise = (x: number, y: number) => {
  const xi = Math.floor(x), yi = Math.floor(y), xf = x - xi, yf = y - yi;
  const u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf);
  const a = hash2(xi, yi), b = hash2(xi + 1, yi), c = hash2(xi, yi + 1), d = hash2(xi + 1, yi + 1);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
};
export const fbm2 = (x: number, y: number, o = 4) => { let s = 0, a = 0.5, f = 1; for (let i = 0; i < o; i++) { s += a * vnoise(x * f + i * 17.3, y * f - i * 9.1); f *= 2.03; a *= 0.5; } return s / (1 - Math.pow(0.5, o)); };
const smooth = (a: number, b: number, x: number) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

const canvasTex = (w: number, h: number, draw: (g: CanvasRenderingContext2D) => void, srgb = true, repeat = false) => {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  draw(c.getContext('2d')!);
  const t = new THREE.CanvasTexture(c);
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  if (repeat) { t.wrapS = t.wrapT = THREE.RepeatWrapping; }
  return t;
};
// double-sided foliage keeps its bent normals on the back face too (otherwise half the blades and leaves go black)
const noFlip = (m: THREE.Material, vert?: (s: string) => string) => {
  m.onBeforeCompile = (sh) => {
    sh.fragmentShader = sh.fragmentShader.replace('float faceDirection = gl_FrontFacing ? 1.0 : - 1.0;', 'float faceDirection = 1.0;');
    if (vert) sh.vertexShader = vert(sh.vertexShader);
  };
};

// =====================================================================================================================
// SKY
// =====================================================================================================================
export type SkyP = { zen: string; hor: string; sun: V3; sunCol?: string; cover?: number; off?: [number, number]; base?: number; thick?: number; scale?: number; belly?: string; dens?: number };
const vec = (hex: string) => { const c = new THREE.Color(); c.setStyle(hex, THREE.NoColorSpace); return new THREE.Vector3(c.r, c.g, c.b); };
export const skyMaterial = (p: SkyP) => new THREE.ShaderMaterial({
  side: THREE.BackSide, depthWrite: false, depthTest: false, fog: false, toneMapped: false,
  uniforms: {
    uZen: { value: vec(p.zen) }, uHor: { value: vec(p.hor) }, uSunCol: { value: vec(p.sunCol ?? '#FFF6E8') }, uBelly: { value: vec(p.belly ?? '#B6C0D0') },
    uSun: { value: new THREE.Vector3(...p.sun).normalize() }, uCover: { value: p.cover ?? 0.5 }, uOff: { value: new THREE.Vector2(...(p.off ?? [0, 0])) },
    uBase: { value: p.base ?? 1.0 }, uThick: { value: p.thick ?? 1.1 }, uScale: { value: p.scale ?? 1.0 }, uDens: { value: p.dens ?? 1.0 },
  },
  vertexShader: `varying vec3 vDir; void main(){ vDir = normalize((modelMatrix * vec4(position,1.0)).xyz - cameraPosition); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); gl_Position.z = gl_Position.w; }`,
  fragmentShader: /* glsl */`
    uniform vec3 uZen, uHor, uSunCol, uBelly, uSun; uniform float uCover, uBase, uThick, uScale, uDens; uniform vec2 uOff;
    varying vec3 vDir;
    float h3(vec3 p){ p = fract(p*0.3183099 + 0.1); p *= 17.0; return fract(p.x*p.y*p.z*(p.x+p.y+p.z)); }
    float n3(vec3 x){ vec3 i = floor(x), f = fract(x); f = f*f*(3.0-2.0*f);
      return mix(mix(mix(h3(i),h3(i+vec3(1,0,0)),f.x), mix(h3(i+vec3(0,1,0)),h3(i+vec3(1,1,0)),f.x),f.y),
                 mix(mix(h3(i+vec3(0,0,1)),h3(i+vec3(1,0,1)),f.x), mix(h3(i+vec3(0,1,1)),h3(i+vec3(1,1,1)),f.x),f.y), f.z); }
    float fbm(vec3 p, int oc){ float s = 0.0, a = 0.5; for (int i = 0; i < 6; i++){ if (i >= oc) break; s += a*n3(p); p = p*2.03 + vec3(1.7,9.2,3.1); a *= 0.5; } return s; }
    // coverage: where the clouds are (2D, low frequency, domain-warped so the patches streak and curl) -> 0..1
    float cov(vec2 q){
      vec2 w = vec2(fbm(vec3(q * 0.7, 1.3), 3), fbm(vec3(q * 0.7 + 5.2, 2.1), 3));
      float lf = fbm(vec3(q * vec2(0.5, 0.8) + uOff + (w - 0.5) * 1.1, 0.5), 5);
      return smoothstep(1.0 - uCover - 0.04, 1.0 - uCover + 0.26, lf);
    }
    float dens(vec3 p, float c){
      float h = clamp((p.y - uBase) / uThick, 0.0, 1.0);
      float hb = h + (n3(p * 3.0 + 7.0) - 0.5) * 0.18;           // ragged base, not a flat shelf
      float top = 0.2 + 0.8 * c;
      float prof = smoothstep(0.0, 0.12, hb) * (1.0 - smoothstep(top * 0.5, top, h));
      float d = c * prof;
      vec3 q = vec3(p.x * 0.6, p.y, p.z) * 5.6 * uScale + vec3(uOff.x, 0.0, uOff.y);
      float det = fbm(q, 5);
      float det2 = fbm(p * 17.0 + 3.1, 3);
      d = d - (1.0 - det) * (0.5 - 0.15 * h) - (1.0 - det2) * 0.16;
      return clamp(d * 4.0, 0.0, 1.0) * uDens;
    }
    void main(){
      vec3 d = normalize(vDir);
      float up = max(d.y, 0.0);
      vec3 sky = mix(uHor, uZen, pow(up, 0.55));
      float sd = max(dot(d, uSun), 0.0);
      sky += uSunCol * (pow(sd, 900.0) * 1.2 + pow(sd, 18.0) * 0.10 + pow(sd, 4.0) * 0.05);
      vec3 col = sky;
      if (d.y > 0.012) {
        float t0 = uBase / d.y, t1 = (uBase + uThick) / d.y;
        float maxT = 60.0;
        if (t0 < maxT) {
          t1 = min(t1, t0 + 3.0);
          const int N = 72;
          float dt = (t1 - t0) / float(N);
          float j = fract(sin(dot(gl_FragCoord.xy, vec2(12.9898,78.233))) * 43758.5453);
          float T = 1.0; vec3 acc = vec3(0.0);
          float g = 0.35; float ph = (1.0 - g*g) / pow(1.0 + g*g - 2.0*g*dot(d,uSun), 1.5) * 0.25 + 0.75;
          for (int i = 0; i < N; i++){
            float t = t0 + (float(i) + j) * dt;
            vec3 p = d * t * uScale; p.y = d.y * t;
            float c = cov(p.xz);
            if (c < 0.01) continue;
            float de = dens(p, c);
            if (de < 0.004) continue;
            // light march toward the sun
            float od = 0.0;
            for (int k = 1; k <= 5; k++){ vec3 q = p + uSun * (0.035 * float(k) * float(k)); od += dens(q, cov(q.xz)) * 0.06 * float(k); }
            float hh = clamp((p.y - uBase) / uThick, 0.0, 1.0);
            float lit = exp(-od * 3.2) ;
            float powder = 1.0 - exp(-de * 6.0);
            vec3 amb = mix(uBelly, mix(uZen, vec3(1.0), 0.6), smoothstep(0.0, 0.9, hh));
            vec3 s = uSunCol * lit * ph * mix(0.75, 1.1, powder) * 0.95 + amb * 0.72;
            float a = 1.0 - exp(-de * dt * 26.0);
            acc += T * a * s;
            T *= 1.0 - a;
            if (T < 0.02) break;
          }
          float fade = exp(-t0 * 0.055);                         // far clouds sink into the horizon haze
          vec3 cl = acc + T * sky;
          col = mix(sky, cl, fade);
        }
      }
      // keep the horizon band milky
      col = mix(col, uHor, smoothstep(0.08, 0.0, abs(d.y)) * 0.5);
      gl_FragColor = vec4(col, 1.0);
    }`,
});

// =====================================================================================================================
// GRASS
// =====================================================================================================================
let BLADE: THREE.BufferGeometry | null = null;
const bladeGeo = () => {
  if (BLADE) return BLADE;
  const segs = 5, pos: number[] = [], col: number[] = [], idx: number[] = [];
  for (let i = 0; i <= segs; i++) {
    const y = i / segs, hw = 0.5 * Math.pow(1 - y, 0.8) + 0.02 * (1 - y);
    const k = 0.2 + 0.8 * Math.pow(y, 0.75);           // root in shade, tip in light
    const yel = Math.pow(y, 2.2);                        // tip goes yellow
    const r = k * (1 + 0.04 * yel), g = k, b = k * (1 - 0.15 * yel);
    if (i < segs) { pos.push(-hw, y, 0, hw, y, 0); col.push(r, g, b, r, g, b); }
    else { pos.push(0, 1, 0); col.push(r, g, b); }
  }
  for (let i = 0; i < segs - 1; i++) { const a = i * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
  const a = (segs - 1) * 2; idx.push(a, a + 1, a + 2);
  BLADE = new THREE.BufferGeometry();
  BLADE.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  BLADE.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  BLADE.setIndex(idx); BLADE.computeVertexNormals();
  return BLADE;
};
export type GrassOpts = {
  n: number; seed: number; place: (r: () => number) => [number, number] | null; yAt?: (x: number, z: number) => number;
  h: [number, number]; w: [number, number]; hue?: [number, number]; sat?: [number, number]; lig?: [number, number];
  bend?: number; lean?: number; shadow?: boolean; dry?: number;
  hScale?: (x: number, z: number) => number;
  tuft?: [number, number];
};
export const makeGrass = (o: GrassOpts) => {
  const r = rng(o.seed);
  const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.92, metalness: 0, side: THREE.DoubleSide });
  noFlip(mat, (s) => s
    .replace('#include <common>', '#include <common>\nattribute float aBend;')
    .replace('#include <begin_vertex>', '#include <begin_vertex>\ntransformed.z += aBend * position.y * position.y;')
    .replace('#include <beginnormal_vertex>', 'vec3 objectNormal = normalize(mix(normal, vec3(0.0, 1.0, 0.0), 0.72));'));
  const pts: number[][] = [];
  let guard = 0;
  while (pts.length < o.n && guard++ < o.n * 6) {
    const p = o.place(r); if (!p) continue;
    if (!o.tuft) { pts.push(p); continue; }
    const k = Math.max(1, Math.round(o.tuft[0] * (0.5 + r())));
    for (let j = 0; j < k && pts.length < o.n; j++) { const a = r() * 6.283, d = Math.sqrt(r()) * o.tuft[1]; pts.push([p[0] + Math.cos(a) * d, p[1] + Math.sin(a) * d]); }
  }
  const n = pts.length;
  const im = new THREE.InstancedMesh(bladeGeo(), mat, n);
  im.castShadow = o.shadow ?? true; im.receiveShadow = true; im.frustumCulled = false;
  const bend = new Float32Array(n);
  const ob = new THREE.Object3D(), c = new THREE.Color();
  const [hu0, hu1] = o.hue ?? [0.22, 0.28], [s0, s1] = o.sat ?? [0.7, 0.92], [l0, l1] = o.lig ?? [0.33, 0.5];
  for (let i = 0; i < n; i++) {
    const [x, z] = pts[i];
    const hs = o.hScale ? o.hScale(x, z) : 1;
    const hh = (o.h[0] + Math.pow(r(), 1.4) * (o.h[1] - o.h[0])) * hs;
    ob.position.set(x, o.yAt ? o.yAt(x, z) : 0, z);
    ob.rotation.set((r() - 0.5) * (o.lean ?? 0.35), r() * Math.PI * 2, (r() - 0.5) * (o.lean ?? 0.35), 'YXZ');
    const w = o.w[0] + r() * (o.w[1] - o.w[0]);
    ob.scale.set(w, hh, hh);
    ob.updateMatrix(); im.setMatrixAt(i, ob.matrix);
    bend[i] = (0.08 + r() * (o.bend ?? 0.35));
    const dry = o.dry && r() < o.dry;
    if (dry) c.setHSL(0.11 + r() * 0.04, 0.45 + r() * 0.2, 0.5 + r() * 0.15);
    else c.setHSL(hu0 + r() * (hu1 - hu0), s0 + r() * (s1 - s0), l0 + r() * (l1 - l0));
    im.setColorAt(i, c);
  }
  bladeGeo().setAttribute('aBend', new THREE.InstancedBufferAttribute(bend, 1));
  // each mesh needs its own geometry instance for its own aBend attribute
  const g = bladeGeo().clone(); g.setAttribute('aBend', new THREE.InstancedBufferAttribute(bend, 1));
  im.geometry = g;
  im.instanceMatrix.needsUpdate = true; if (im.instanceColor) im.instanceColor.needsUpdate = true;
  return im;
};
// small flowers / clover heads as flat lit discs
export const makeFlowers = (n: number, seed: number, place: (r: () => number) => [number, number] | null, col: string, size: number, yAt?: (x: number, z: number) => number, hRange: [number, number] = [0.05, 0.25]) => {
  const r = rng(seed);
  const geo = new THREE.CircleGeometry(0.5, 7); geo.rotateX(-Math.PI / 2);
  const mat = new THREE.MeshStandardMaterial({ color: col, roughness: 0.6, side: THREE.DoubleSide });
  const pts: [number, number][] = []; let guard = 0;
  while (pts.length < n && guard++ < n * 8) { const p = place(r); if (p) pts.push(p); }
  const im = new THREE.InstancedMesh(geo, mat, pts.length);
  const ob = new THREE.Object3D();
  pts.forEach(([x, z], i) => {
    ob.position.set(x, (yAt ? yAt(x, z) : 0) + hRange[0] + r() * (hRange[1] - hRange[0]), z);
    ob.rotation.set((r() - 0.5) * 0.6, r() * 6, (r() - 0.5) * 0.6);
    const s = size * (0.6 + r() * 0.8); ob.scale.set(s, s, s); ob.updateMatrix(); im.setMatrixAt(i, ob.matrix);
  });
  im.castShadow = false; im.receiveShadow = true;
  return im;
};

// ground textures
export const groundTex = (base: string, cols: string[], seed: number, rep: number) => {
  const t = canvasTex(1024, 1024, (g) => {
    g.fillStyle = base; g.fillRect(0, 0, 1024, 1024);
    const r = rng(seed);
    for (let i = 0; i < 70; i++) {
      const x = r() * 1024, y = r() * 1024, rad = 60 + r() * 180;
      const gr = g.createRadialGradient(x, y, 0, x, y, rad);
      const dark = r() < 0.5;
      gr.addColorStop(0, dark ? 'rgba(90,110,70,0.22)' : 'rgba(255,255,230,0.22)'); gr.addColorStop(1, 'rgba(0,0,0,0)');
      g.fillStyle = gr; g.fillRect(x - rad, y - rad, rad * 2, rad * 2);
    }
    for (let i = 0; i < 6000; i++) {
      g.globalAlpha = 0.18 + r() * 0.3; g.strokeStyle = r() < 0.5 ? '#9CB080' : '#FFFFF0'; g.lineWidth = 1 + r() * 1.5;
      const x = r() * 1024, y = r() * 1024, a = -Math.PI / 2 + (r() - 0.5) * 0.8, L = 6 + r() * 14;
      g.beginPath(); g.moveTo(x, y); g.lineTo(x + Math.cos(a) * L, y + Math.sin(a) * L); g.stroke();
    }
    for (let i = 0; i < 9000; i++) {
      g.globalAlpha = 0.12 + r() * 0.3; g.fillStyle = cols[i % cols.length];
      const x = r() * 1024, y = r() * 1024, s = 2 + r() * 10;
      g.beginPath(); g.ellipse(x, y, s, s * (0.3 + r() * 0.5), r() * 3, 0, 7); g.fill();
    }
    g.globalAlpha = 1;
  }, true, true);
  t.repeat.set(rep, rep);
  return t;
};

// =====================================================================================================================
// TERRAIN (vertex-coloured, displaced; fog does the aerial perspective)
// =====================================================================================================================
export const makeTerrain = (size: number, seg: number, height: (x: number, z: number) => number, color: (x: number, z: number, y: number) => THREE.Color) => {
  const g = new THREE.PlaneGeometry(size, size, seg, seg); g.rotateX(-Math.PI / 2);
  const p = g.attributes.position as THREE.BufferAttribute;
  const cols = new Float32Array(p.count * 3);
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), z = p.getZ(i), y = height(x, z);
    p.setY(i, y);
    const c = color(x, z, y); cols[i * 3] = c.r; cols[i * 3 + 1] = c.g; cols[i * 3 + 2] = c.b;
  }
  g.setAttribute('color', new THREE.BufferAttribute(cols, 3));
  g.computeVertexNormals();
  return g;
};

// =====================================================================================================================
// TREES
// =====================================================================================================================
export type TreeP = {
  seed: number; trunkH: number; trunkR: number; limbs: number; depth: number; lenK: number; spread: number[]; up: number; wobble: number;
  leafR: [number, number]; cardsPerM2: number; card: number; leafCol: [number, number, number][]; // hsl choices
  flare?: number; twist?: number; midClusters?: boolean; squash?: number; lean?: V3; fill?: number; trunkWobble?: number; coreK?: number; cardOut?: number; minY?: number; sun?: V3; shade?: number;
};
type Seg = { pts: THREE.Vector3[]; r0: number; r1: number; depth: number };

const barkTexCache = new Map<string, THREE.Texture>();
export const barkTex = (base: string, dark: string, light: string, seed = 1) => {
  const k = base + dark + light + seed; let t = barkTexCache.get(k);
  if (t) return t;
  t = canvasTex(512, 1024, (g) => {
    g.fillStyle = base; g.fillRect(0, 0, 512, 1024);
    const r = rng(seed);
    // ridges and deep vertical fissures, broken into plates
    for (let i = 0; i < 260; i++) {
      const x0 = r() * 512, y0 = r() * 1024, len = 80 + r() * 380, w = 2 + r() * 9;
      g.strokeStyle = r() < 0.62 ? dark : light; g.globalAlpha = 0.35 + r() * 0.5; g.lineWidth = w; g.lineCap = 'round';
      g.beginPath(); g.moveTo(x0, y0);
      let x = x0;
      for (let y = y0; y < y0 + len; y += 30) { x += (r() - 0.5) * 14; g.lineTo(x, y); }
      g.stroke();
    }
    for (let i = 0; i < 1600; i++) { g.globalAlpha = 0.15 + r() * 0.25; g.fillStyle = r() < 0.5 ? dark : light; g.fillRect(r() * 512, r() * 1024, 1 + r() * 4, 2 + r() * 10); }
    // wrap the seam: copy left strip faded over right edge
    g.globalAlpha = 1;
  }, true, true);
  barkTexCache.set(k, t);
  return t;
};

// a twig card: 5-7 rounded leaves on a short stem, drawn in light greens (vertex colour tints it)
const leafCardCache = new Map<string, THREE.Texture>();
export const leafCardTex = (kind: 'oak' | 'olive' | 'round') => {
  let t = leafCardCache.get(kind); if (t) return t;
  t = canvasTex(256, 256, (g) => {
    g.clearRect(0, 0, 256, 256);
    const r = rng(kind === 'olive' ? 7 : kind === 'round' ? 3 : 5);
    if (kind !== 'olive') {
      // rosette: 5-6 rounded leaves radiating from a twig tip, each with a pale rim and darker heart
      const groups = kind === 'oak' ? [[128, 128, 1]] : [[128, 128, 1]];
      for (const [cx, cy] of groups) {
        g.strokeStyle = '#4A3A26'; g.lineWidth = 3; g.beginPath(); g.moveTo(cx, cy); g.lineTo(cx + 10, 250); g.stroke();
        const n = 5 + Math.floor(r() * 2);
        for (let i = 0; i < n; i++) {
          const a = (i / n) * Math.PI * 2 + r() * 0.5;
          const L = 58 + r() * 18, W = 46 + r() * 10;
          g.save(); g.translate(cx, cy); g.rotate(a);
          const sh = 0.82 + r() * 0.3;
          const gr = g.createRadialGradient(0, -L * 0.5, 2, 0, -L * 0.5, L * 0.62);
          gr.addColorStop(0, `rgb(${Math.round(170 * sh)},${Math.round(215 * sh)},${Math.round(120 * sh)})`);
          gr.addColorStop(0.8, `rgb(${Math.round(205 * sh)},${Math.round(240 * sh)},${Math.round(150 * sh)})`);
          gr.addColorStop(1, `rgb(${Math.round(225 * sh)},${Math.round(250 * sh)},${Math.round(175 * sh)})`);
          g.fillStyle = gr;
          g.beginPath(); g.moveTo(0, -4);
          g.bezierCurveTo(-W * 0.7, -L * 0.25, -W * 0.6, -L * 1.0, 0, -L);
          g.bezierCurveTo(W * 0.6, -L * 1.0, W * 0.7, -L * 0.25, 0, -4);
          g.fill();
          g.strokeStyle = 'rgba(70,100,40,0.5)'; g.lineWidth = 1.6; g.beginPath(); g.moveTo(0, -6); g.lineTo(0, -L * 0.85); g.stroke();
          g.restore();
        }
      }
      return;
    }
    g.strokeStyle = '#5A4A30'; g.lineWidth = 3; g.beginPath(); g.moveTo(128, 250); g.quadraticCurveTo(122, 160, 130, 70); g.stroke();
    const n = kind === 'olive' ? 9 : 7;
    for (let i = 0; i < n; i++) {
      const u = i / (n - 1);
      const bx = 128 + (u - 0.5) * 8, by = 230 - u * 170;
      const side = i % 2 ? 1 : -1;
      const ang = side * (kind === 'olive' ? 0.75 : 0.95) * (1 - u * 0.6) + (r() - 0.5) * 0.3 - Math.PI / 2 * 0;
      const L = kind === 'olive' ? 70 + r() * 18 : kind === 'round' ? 52 + r() * 14 : 62 + r() * 16;
      const W = kind === 'olive' ? 11 + r() * 3 : kind === 'round' ? 40 + r() * 8 : 34 + r() * 8;
      g.save(); g.translate(bx, by); g.rotate(ang + (i === n - 1 ? -ang : 0));
      // leaf body (tip upward = -y)
      const shade = 0.8 + r() * 0.4;
      const gr = g.createLinearGradient(-W / 2, 0, W / 2, 0);
      const lc = (k: number) => `rgb(${Math.round(190 * k * shade)},${Math.round(235 * k * shade)},${Math.round(150 * k * shade)})`;
      gr.addColorStop(0, lc(0.78)); gr.addColorStop(0.5, lc(1.0)); gr.addColorStop(1, lc(0.86));
      g.fillStyle = gr;
      g.beginPath(); g.moveTo(0, 0);
      if (kind === 'oak') {
        // gently lobed
        g.bezierCurveTo(-W * 0.7, -L * 0.15, -W * 0.65, -L * 0.75, 0, -L);
        g.bezierCurveTo(W * 0.65, -L * 0.75, W * 0.7, -L * 0.15, 0, 0);
      } else {
        g.bezierCurveTo(-W * 0.62, -L * 0.2, -W * 0.55, -L * 0.8, 0, -L);
        g.bezierCurveTo(W * 0.55, -L * 0.8, W * 0.62, -L * 0.2, 0, 0);
      }
      g.fill();
      // pale rim and a darker midrib
      g.strokeStyle = `rgba(255,255,225,0.35)`; g.lineWidth = 2; g.stroke();
      g.strokeStyle = `rgba(60,90,30,0.45)`; g.lineWidth = 1.6; g.beginPath(); g.moveTo(0, -2); g.lineTo(0, -L * 0.9); g.stroke();
      g.restore();
    }
  });
  leafCardCache.set(kind, t);
  return t;
};

const taperTube = (segs: Seg[], radial: (s: Seg) => number, flare: number, uRep = 1) => {
  const pos: number[] = [], nor: number[] = [], uv: number[] = [], idx: number[] = [];
  for (const s of segs) {
    const curve = new THREE.CatmullRomCurve3(s.pts, false, 'centripetal');
    const L = s.depth === 0 ? 18 : s.depth === 1 ? 10 : 6, R = radial(s);
    const fr = curve.computeFrenetFrames(L, false);
    const len = curve.getLength();
    const base = pos.length / 3;
    for (let i = 0; i <= L; i++) {
      const u = i / L, c = curve.getPointAt(u);
      let rad = s.r0 + (s.r1 - s.r0) * u;
      if (s.depth === 0 && flare > 0) rad *= 1 + flare * Math.pow(Math.max(0, 1 - u / 0.22), 2.2);
      for (let k = 0; k <= R; k++) {
        const a = (k / R) * Math.PI * 2;
        const wob = 1 + (s.depth === 0 ? 0.07 * Math.sin(a * 5 + u * 9) + 0.05 * Math.sin(a * 3 - u * 5) : 0);
        const nx = fr.normals[i].x * Math.cos(a) + fr.binormals[i].x * Math.sin(a);
        const ny = fr.normals[i].y * Math.cos(a) + fr.binormals[i].y * Math.sin(a);
        const nz = fr.normals[i].z * Math.cos(a) + fr.binormals[i].z * Math.sin(a);
        pos.push(c.x + nx * rad * wob, c.y + ny * rad * wob, c.z + nz * rad * wob);
        nor.push(nx, ny, nz);
        uv.push((k / R) * uRep * Math.max(1, Math.round(s.r0 * 6)), (u * len) / 1.6);
      }
    }
    for (let i = 0; i < L; i++) for (let k = 0; k < R; k++) {
      const a = base + i * (R + 1) + k, b = a + R + 1;
      idx.push(a, b, a + 1, b, b + 1, a + 1);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  return g;
};

export type BuiltTree = { wood: THREE.BufferGeometry; leaves: THREE.BufferGeometry; cores: THREE.BufferGeometry; height: number };
export const buildTree = (P: TreeP): BuiltTree => {
  const r = rng(P.seed);
  const segs: Seg[] = [];
  const clusters: { c: THREE.Vector3; r: number }[] = [];
  const rndUnit = () => { const z = r() * 2 - 1, a = r() * Math.PI * 2, s = Math.sqrt(1 - z * z); return new THREE.Vector3(s * Math.cos(a), z, s * Math.sin(a)); };
  const pointOn = (pts: THREE.Vector3[], t: number) => new THREE.CatmullRomCurve3(pts).getPointAt(t);
  const grow = (start: THREE.Vector3, dir: THREE.Vector3, len: number, rad: number, depth: number) => {
    const pts = [start.clone()]; const p = start.clone(), d = dir.clone();
    const steps = depth === 0 ? 5 : 4;
    for (let k = 1; k <= steps; k++) {
      d.addScaledVector(rndUnit(), depth === 0 ? (P.trunkWobble ?? P.wobble * 0.6) : P.wobble); d.y += P.up * (depth === 0 ? 0 : 1) * 0.25; d.normalize();
      if (P.twist && depth === 0) { d.x += Math.sin(k * 1.7 + P.seed) * P.twist; d.z += Math.cos(k * 1.3 + P.seed) * P.twist; d.normalize(); }
      p.addScaledVector(d, len / steps); pts.push(p.clone());
    }
    const r1 = depth === P.depth ? rad * 0.35 : rad * 0.68;
    segs.push({ pts, r0: rad, r1, depth });
    if (depth >= P.depth) {
      clusters.push({ c: p.clone(), r: P.leafR[0] + r() * (P.leafR[1] - P.leafR[0]) });
      if (P.midClusters) clusters.push({ c: pointOn(pts, 0.5), r: (P.leafR[0] + r() * (P.leafR[1] - P.leafR[0])) * 0.8 });
      return;
    }
    const nk = depth === 0 ? P.limbs : 2 + (r() < 0.55 ? 1 : 0);
    const perp = new THREE.Vector3().crossVectors(d, Math.abs(d.y) < 0.9 ? new THREE.Vector3(0, 1, 0) : new THREE.Vector3(1, 0, 0)).normalize();
    for (let i = 0; i < nk; i++) {
      const t = depth === 0 ? 0.62 + 0.38 * (i / Math.max(1, nk - 1)) * r() + 0.2 * (i === nk - 1 ? 1 : 0) : 0.45 + 0.55 * r();
      const s = pointOn(pts, Math.min(1, t));
      const around = (i / nk) * Math.PI * 2 + r() * 1.2;
      const q = new THREE.Quaternion().setFromAxisAngle(d, around);
      const side = perp.clone().applyQuaternion(q);
      const tilt = P.spread[depth] * (0.75 + r() * 0.5);
      const cd = d.clone().multiplyScalar(Math.cos(tilt)).addScaledVector(side, Math.sin(tilt)).normalize();
      grow(s, cd, len * P.lenK * (0.8 + r() * 0.4), rad * (depth === 0 ? 0.5 : 0.62), depth + 1);
    }
    if (depth >= P.depth - 1) clusters.push({ c: p.clone(), r: (P.leafR[0] + r() * (P.leafR[1] - P.leafR[0])) * 1.1 });
  };
  const lean = new THREE.Vector3(...(P.lean ?? [0, 1, 0])).normalize();
  grow(new THREE.Vector3(0, -0.3, 0), lean, P.trunkH, P.trunkR, 0);

  const wood = taperTube(segs, (s) => (s.depth === 0 ? 20 : s.depth === 1 ? 12 : 7), P.flare ?? 0.5);

  // fill the crown: extra clusters inside the hull of the branch-tip clusters, so it reads as one full canopy
  if (P.fill) {
    const c0 = new THREE.Vector3(); clusters.forEach((c) => c0.add(c.c)); c0.multiplyScalar(1 / clusters.length);
    const ext = new THREE.Vector3(); clusters.forEach((c) => { ext.x = Math.max(ext.x, Math.abs(c.c.x - c0.x)); ext.y = Math.max(ext.y, Math.abs(c.c.y - c0.y)); ext.z = Math.max(ext.z, Math.abs(c.c.z - c0.z)); });
    for (let i = 0; i < P.fill; i++) {
      const u = rndUnit(), k = 0.5 + 0.45 * Math.sqrt(r());
      const c = new THREE.Vector3(c0.x + u.x * ext.x * k, c0.y + u.y * ext.y * k * 0.9 + ext.y * 0.08, c0.z + u.z * ext.z * k);
      clusters.push({ c, r: (P.leafR[0] + r() * (P.leafR[1] - P.leafR[0])) * 1.05 });
    }
  }
  const keep = P.minY !== undefined ? clusters.filter((c) => c.c.y - c.r * 0.5 > P.trunkH * P.minY!) : clusters;
  const { leaves, cores, maxY } = canopyCards(keep, P, r);
  return { wood, leaves, cores, height: maxY };
};


export type CardP = { cardsPerM2: number; card: number; leafCol: [number, number, number][]; squash?: number; coreK?: number; cardOut?: number; sun?: V3; shade?: number };
export const canopyCards = (clusters: { c: THREE.Vector3; r: number }[], P: CardP, r: () => number) => {
  const rndUnit = () => { const z = r() * 2 - 1, a = r() * Math.PI * 2, s = Math.sqrt(1 - z * z); return new THREE.Vector3(s * Math.cos(a), z, s * Math.sin(a)); };
  const cc = new THREE.Vector3(); clusters.forEach((c) => cc.add(c.c)); cc.multiplyScalar(1 / clusters.length);
  let cR = 0; clusters.forEach((c) => (cR = Math.max(cR, c.c.distanceTo(cc) + c.r)));
  let minY = Infinity, maxY = -Infinity; clusters.forEach((c) => { minY = Math.min(minY, c.c.y - c.r); maxY = Math.max(maxY, c.c.y + c.r); });
  const pos: number[] = [], nor: number[] = [], col: number[] = [], uv: number[] = [], idx: number[] = [];
  const tint = new THREE.Color();
  const sq = P.squash ?? 1;
  const sunL = P.sun ? new THREE.Vector3(...P.sun).normalize() : null;
  for (const cl of clusters) {
    const n = Math.round(P.cardsPerM2 * 4 * Math.PI * cl.r * cl.r);
    for (let i = 0; i < n; i++) {
      const u = rndUnit(); u.y *= sq;
      const depthIn = Math.pow(r(), 0.4);                        // most cards sit on the shell, some break out past it
      const pc = cl.c.clone().addScaledVector(u, cl.r * (0.6 + (P.cardOut ?? 0.5) * depthIn));
      // card plane: roughly facing outward, randomly spun
      const out = u.clone().lerp(rndUnit(), 0.65).normalize();
      const a = new THREE.Vector3().crossVectors(out, rndUnit()).normalize();
      const b = new THREE.Vector3().crossVectors(out, a).normalize();
      const sz = P.card * (0.75 + r() * 0.5);
      // shading normal: cluster normal + canopy normal (soft volume)
      const nC = pc.clone().sub(cl.c).normalize(), nT = pc.clone().sub(cc).normalize();
      const nn = nC.multiplyScalar(0.55).add(nT.multiplyScalar(0.45)).add(new THREE.Vector3(0, 0.15, 0)).normalize();
      // occlusion: deep in the cluster, low in the canopy, and toward the canopy core all go darker
      const hY = (pc.y - minY) / Math.max(0.01, maxY - minY);
      const core = 1 - Math.min(1, pc.distanceTo(cc) / cR);
      const ao = Math.max(0.42, (0.6 + 0.4 * depthIn) * (0.72 + 0.28 * hY) * (1 - 0.35 * core * core));
      const [h, s, l] = P.leafCol[Math.floor(r() * P.leafCol.length)];
      const lit = sunL ? Math.max(0, nn.dot(sunL)) : 0.5;            // 0 shade side .. 1 facing the sun
      tint.setHSL(h + (r() - 0.5) * 0.02 - 0.02 * lit + (P.shade ?? 0.03) * (1 - lit), Math.min(1, s * (0.9 + 0.2 * lit)), Math.min(0.9, l * (0.85 + r() * 0.3) * (0.86 + 0.42 * lit))).multiplyScalar(ao);
      const base = pos.length / 3;
      for (const [du, dv] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
        const q = pc.clone().addScaledVector(a, du * sz * 0.5).addScaledVector(b, dv * sz * 0.5);
        pos.push(q.x, q.y, q.z); nor.push(nn.x, nn.y, nn.z); col.push(tint.r, tint.g, tint.b); uv.push((du + 1) / 2, (dv + 1) / 2);
      }
      idx.push(base, base + 1, base + 2, base, base + 2, base + 3);
    }
  }
  // cores: one lumpy blob per cluster, shaded as part of the canopy volume, darker where it is buried
  const cpos: number[] = [], cnor: number[] = [], ccol: number[] = [], cuv: number[] = [], cidx: number[] = [];
  const ico = new THREE.IcosahedronGeometry(1, 3);
  const ip = ico.attributes.position as THREE.BufferAttribute, iuv = ico.attributes.uv as THREE.BufferAttribute;
  const ii = ico.index ? Array.from(ico.index.array) : Array.from({ length: ip.count }, (_, i) => i);
  const coreK = P.coreK ?? 0.82;
  clusters.forEach((cl, ci) => {
    const base = cpos.length / 3, sd = ci * 3.17 + 1.3;
    const v = new THREE.Vector3();
    for (let i = 0; i < ip.count; i++) {
      v.fromBufferAttribute(ip, i);
      const n = Math.sin(v.x * 3.1 + sd) * Math.sin(v.y * 2.7 + sd * 1.7) * Math.sin(v.z * 3.3 + sd * 2.3)
        + 0.5 * Math.sin(v.x * 7.3 + sd * 3) * Math.sin(v.y * 6.1 + sd) * Math.sin(v.z * 6.9 + sd * 0.7);
      const rad = cl.r * coreK * (1 + 0.2 * n);
      const q = new THREE.Vector3(v.x * rad, v.y * rad * sq, v.z * rad).add(cl.c);
      const nC = v.clone(), nT = q.clone().sub(cc).normalize();
      const nn = nC.multiplyScalar(0.6).add(nT.multiplyScalar(0.4)).add(new THREE.Vector3(0, 0.1, 0)).normalize();
      const hY = (q.y - minY) / Math.max(0.01, maxY - minY);
      const core = 1 - Math.min(1, q.distanceTo(cc) / cR);
      const ao = Math.max(0.4, (0.75 + 0.25 * hY) * (1 - 0.42 * core * core));
      cpos.push(q.x, q.y, q.z); cnor.push(nn.x, nn.y, nn.z); ccol.push(ao, ao, ao); cuv.push(iuv.getX(i) * 2 + ci * 0.37, iuv.getY(i) * 1.2 + ci * 0.21);
    }
    for (const k of ii) cidx.push(base + k);
  });
  const cores = new THREE.BufferGeometry();
  cores.setAttribute('position', new THREE.Float32BufferAttribute(cpos, 3));
  cores.setAttribute('normal', new THREE.Float32BufferAttribute(cnor, 3));
  cores.setAttribute('color', new THREE.Float32BufferAttribute(ccol, 3));
  cores.setAttribute('uv', new THREE.Float32BufferAttribute(cuv, 2));
  cores.setIndex(cidx);
  const leaves = new THREE.BufferGeometry();
  leaves.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  leaves.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  leaves.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  leaves.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  leaves.setIndex(idx);
  return { leaves, cores, maxY };
};


// =====================================================================================================================
// FOLIAGE PALETTES: greenery depends on the place, the season and the light. Pick one per set (or make a new one).
//   leaf   HSL choices for the leaf cards (their sunlit body colour)
//   core   colours of the tiny leaves in the dark leaf-mass texture, coreBase its ground colour
//   glow   colour the sun-facing leaves shift toward (summer: yellow-lime), glowK its strength
//   trans  colour of light coming through leaves when the lens looks toward the sun, transK its strength
//   fill   base self-light so shaded leaves keep their colour instead of going grey-black
//   shade  hue shift on the shaded side (+ = cooler, bluer green)
// =====================================================================================================================
export type Foliage = { leaf: [number, number, number][]; core: string[]; coreBase: string; glow: string; glowK: number; trans: string; transK: number; fill: number; shade: number };
export const FOLIAGE: Record<string, Foliage> = {
  // temperate summer meadow at midday (the reference oak): saturated yellow-green, lime where the sun hits
  summer: { leaf: [[0.21, 0.78, 0.5], [0.19, 0.82, 0.56], [0.23, 0.72, 0.44], [0.18, 0.85, 0.6], [0.25, 0.68, 0.4]],
    core: ['#4A7E26', '#5C9230', '#3C6A20', '#6EA238', '#335C1C', '#7CB040'], coreBase: '#2A4C18',
    glow: '#FFF27A', glowK: 0.5, trans: '#D8FF60', transK: 0.6, fill: 0.09, shade: 0.035 },
  // late sun, low and warm: same greens, gold on the lit side, strong glow through the backlit edge
  golden: { leaf: [[0.2, 0.78, 0.48], [0.18, 0.82, 0.54], [0.22, 0.72, 0.42], [0.17, 0.85, 0.58], [0.24, 0.66, 0.38]],
    core: ['#4A7A24', '#5E8E2C', '#3A6620', '#709E34', '#33581C', '#80AA3C'], coreBase: '#28461A',
    glow: '#FFC864', glowK: 0.55, trans: '#FFE070', transK: 0.9, fill: 0.08, shade: 0.04 },
  // overcast: soft light makes greens deep and rich; little glow, more fill
  overcast: { leaf: [[0.24, 0.66, 0.42], [0.22, 0.7, 0.46], [0.26, 0.6, 0.36], [0.21, 0.72, 0.5], [0.28, 0.56, 0.32]],
    core: ['#3E7228', '#4E8430', '#335E22', '#5E9436', '#2A5020', '#689E3C'], coreBase: '#203E18',
    glow: '#F0FF9A', glowK: 0.15, trans: '#C8F070', transK: 0.15, fill: 0.2, shade: 0.02 },
  // autumn: oranges and golds with a few holdout greens
  autumn: { leaf: [[0.08, 0.85, 0.5], [0.11, 0.88, 0.53], [0.05, 0.8, 0.45], [0.13, 0.86, 0.56], [0.18, 0.6, 0.42]],
    core: ['#8A4A1C', '#A86224', '#6E3816', '#C07E2C', '#5E5A24', '#7A3A18', '#9A7A2A'], coreBase: '#40220E',
    glow: '#FFD070', glowK: 0.5, trans: '#FFB040', transK: 0.6, fill: 0.08, shade: 0.015 },
  // Mediterranean olive: silver-green, but alive (sunlit tops go pale gold-green)
  mediterranean: { leaf: [[0.2, 0.34, 0.5], [0.18, 0.4, 0.44], [0.23, 0.3, 0.58], [0.19, 0.44, 0.38]],
    core: ['#66784A', '#7E9058', '#52633C', '#93A266', '#708050'], coreBase: '#3C4A2C',
    glow: '#FFF0A8', glowK: 0.4, trans: '#E0F090', transK: 0.5, fill: 0.1, shade: 0.03 },
  // cypress / evergreen: dark, cool, a little sheen on the sun side
  cypress: { leaf: [[0.3, 0.42, 0.26], [0.28, 0.38, 0.3], [0.32, 0.4, 0.22]],
    core: ['#2E5230', '#3A6236', '#244426', '#46703E'], coreBase: '#1A321C',
    glow: '#E8FF9A', glowK: 0.3, trans: '#B0E070', transK: 0.3, fill: 0.08, shade: 0.02 },
};
const hexV = (h: string) => { const c = new THREE.Color(h); return new THREE.Vector3(c.r, c.g, c.b); };
// sun-side glow, light through the leaves and a base fill, added as emissive (world-space, so it stays right when trees rotate)
const foliageShader = (sh: THREE.WebGLProgramParametersWithUniforms, f: Foliage, sun: V3, fillK = 1) => {
  sh.uniforms.uSunF = { value: new THREE.Vector3(...sun).normalize() };
  sh.uniforms.uGlowF = { value: hexV(f.glow) };
  sh.uniforms.uTransF = { value: hexV(f.trans) };
  sh.uniforms.uKF = { value: new THREE.Vector3(f.fill * fillK, f.glowK, f.transK) };
  sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vWPF; varying vec3 vWNF;')
    .replace('#include <begin_vertex>', '#include <begin_vertex>\nvWPF = (modelMatrix * vec4(transformed, 1.0)).xyz;')
    .replace('#include <defaultnormal_vertex>', '#include <defaultnormal_vertex>\nvWNF = normalize(mat3(modelMatrix) * objectNormal);');
  sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vWPF; varying vec3 vWNF; uniform vec3 uSunF, uGlowF, uTransF, uKF;')
    .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
      float ndlF = max(dot(normalize(vWNF), uSunF), 0.0);
      vec3 VF = normalize(cameraPosition - vWPF);
      // light through the leaf: only when the lens looks toward the sun, strongest on leaves turned away from it (the rim)
      float backF = pow(max(dot(-VF, uSunF), 0.0), 4.0) * (1.0 - ndlF) * (1.0 - ndlF);
      totalEmissiveRadiance += diffuseColor.rgb * uKF.x + uTransF * uKF.z * backF * diffuseColor.rgb * 2.2;`)
    // sun-side glow rides on the real direct light, so it already respects shadows and the light's angle
    .replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
      reflectedLight.directDiffuse *= vec3(1.0) + uKF.y * 1.4 * uGlowF;`);
};

export const leafMaterial = (kind: 'oak' | 'olive' | 'round', f: Foliage = FOLIAGE.summer, sun: V3 = [0.5, 0.7, 0.5]) => {
  const m = new THREE.MeshStandardMaterial({ map: leafCardTex(kind), vertexColors: true, alphaTest: 0.45, side: THREE.DoubleSide, roughness: 0.75 });
  m.onBeforeCompile = (sh) => {
    sh.fragmentShader = sh.fragmentShader.replace('float faceDirection = gl_FrontFacing ? 1.0 : - 1.0;', 'float faceDirection = 1.0;');
    foliageShader(sh, f, sun);
  };
  return m;
};
export const massTex = (cols: string[], base: string, seed = 2, leafL = 9) => canvasTex(512, 512, (g) => {
  g.fillStyle = base; g.fillRect(0, 0, 512, 512);
  const r = rng(seed);
  for (let i = 0; i < 9000; i++) {
    g.fillStyle = cols[Math.floor(r() * cols.length)]; g.globalAlpha = 0.7 + r() * 0.3;
    const x = r() * 512, y = r() * 512, L = leafL * (0.6 + r() * 0.8);
    g.save(); g.translate(x, y); g.rotate(r() * 6.28);
    g.beginPath(); g.ellipse(0, 0, L * 0.55, L, 0, 0, 7); g.fill();
    g.globalAlpha = 0.25; g.fillStyle = '#FFFFE0'; g.beginPath(); g.ellipse(-L * 0.15, -L * 0.2, L * 0.15, L * 0.5, 0, 0, 7); g.fill();
    g.restore();
    // wrap at edges
    if (x < 20 || x > 492 || y < 20 || y > 492) { /* soft seams are hidden by the lumps */ }
  }
  g.globalAlpha = 1;
}, true, true);
export const coreMaterial = (f: Foliage, sun: V3, seed = 2, leafL = 9) => {
  const t = massTex(f.core, f.coreBase, seed, leafL);
  const m = new THREE.MeshStandardMaterial({ map: t, vertexColors: true, roughness: 0.85 });
  m.onBeforeCompile = (sh) => {
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vTriP; varying vec3 vTriN;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvTriP = position * 0.55; vTriN = normal;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vTriP; varying vec3 vTriN;')
      .replace('#include <map_fragment>', `vec3 bw = pow(abs(normalize(vTriN)), vec3(4.0)); bw /= dot(bw, vec3(1.0));
        vec4 tx = texture2D(map, vTriP.yz) * bw.x + texture2D(map, vTriP.xz) * bw.y + texture2D(map, vTriP.xy) * bw.z;
        diffuseColor *= tx;`);
    foliageShader(sh, f, sun, 0.6);
  };
  return m;
};
export const barkMaterial = (base: string, dark: string, light: string, seed = 1) => {
  const t = barkTex(base, dark, light, seed);
  return new THREE.MeshStandardMaterial({ map: t, bumpMap: t, bumpScale: 3.5, roughness: 0.95 });
};

export const S = smooth;
