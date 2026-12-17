// Picture-based overlap audit (input prop audit:true). For each frame it renders, at 432x768:
//   - the world's depth (character cards and grass hidden),
//   - each character card alone (body, arms, everything it holds, exactly as painted).
// A painted card pixel is a hit when set geometry along the same ray sits inside the body's thickness (|depth gap| < T),
// above the floor the actor stands on. Two cards hit when both paint a pixel and sit within 0.2 m of each other.
// Results go to the browser console as `AUDIT {...}` lines; tools/audit.mjs collects them.
import React, { useMemo } from 'react';
import * as THREE from 'three';
import { useFrame } from '@react-three/fiber';
import type { Actor } from './cast';

export const AUDIT: { actors: Actor[] } = { actors: [] };
(globalThis as any).AUDIT_DBG = undefined;
const W = 432, H = 768;
const QV = 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }';
const COPY = `uniform sampler2D d; uniform float n, f; varying vec2 vUv;
void main(){ float z = texture2D(d, vUv).x; float lz = z >= 0.9999999 ? 1.0e9 : (n * f) / (f - z * (f - n)); gl_FragColor = vec4(lz, 0.0, 0.0, 1.0); }`;

const nameOf = (o: THREE.Object3D | null): string => {
  const parts: string[] = [];
  for (let k = o; k && parts.length < 3; k = k.parent) {
    const m = (k as THREE.Mesh).material as THREE.Material | undefined;
    const n = k.name || (m && !Array.isArray(m) ? m.name : '') || '';
    if (n) parts.push(n);
  }
  if (parts.length) return parts.join('<');
  const m = o && ((o as THREE.Mesh).material as THREE.MeshStandardMaterial | undefined);
  const g = o && ((o as THREE.Mesh).geometry as THREE.BufferGeometry | undefined);
  return o ? `${o.type}:${g?.type ?? ''}:${m && !Array.isArray(m) && m.color ? '#' + m.color.getHexString() : ''}${(o as THREE.InstancedMesh).isInstancedMesh ? ':inst' : ''}` : '?';
};

export const AuditPass: React.FC<{ frame: number }> = ({ frame }) => {
  const R = useMemo(() => {
    const rt = new THREE.WebGLRenderTarget(W, H, { depthBuffer: true, depthTexture: new THREE.DepthTexture(W, H) });
    const out = new THREE.WebGLRenderTarget(W, H, { type: THREE.FloatType, depthBuffer: false });
    const mat = new THREE.ShaderMaterial({ vertexShader: QV, fragmentShader: COPY, uniforms: { d: { value: rt.depthTexture }, n: { value: 0.1 }, f: { value: 100 } }, depthTest: false, depthWrite: false });
    const q = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), mat); q.frustumCulled = false;
    const qs = new THREE.Scene(); qs.add(q);
    return { rt, out, mat, qs, qc: new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1), buf: new Float32Array(W * H * 4) };
  }, []);
  useFrame(({ gl, scene, camera }) => {
    (globalThis as any).AUDIT_DBG = [];
    const cam = camera as THREE.PerspectiveCamera; cam.updateMatrixWorld();
    const cards: THREE.Mesh[] = [], skip: THREE.Object3D[] = [];
    scene.traverse((o) => { if (o.userData.cardVis) cards.push(o as THREE.Mesh); if (o.userData.auditSkip) skip.push(o); });
    const readDepth = () => {
      R.mat.uniforms.n.value = cam.near; R.mat.uniforms.f.value = cam.far;
      gl.setRenderTarget(R.out); gl.render(R.qs, R.qc);
      gl.readRenderTargetPixels(R.out, 0, 0, W, H, R.buf);
      const d = new Float32Array(W * H); for (let i = 0; i < W * H; i++) d[i] = R.buf[i * 4]; return d;
    };
    const skipVis = skip.map((o) => o.visible);
    skip.forEach((o) => (o.visible = false));
    cards.forEach((c) => (c.visible = false));
    gl.setRenderTarget(R.rt); gl.clear(); gl.render(scene, cam);
    const dw = readDepth();
    const top = (o: THREE.Object3D) => { while (o.parent && o.parent !== scene) o = o.parent; return o; };
    const kids = scene.children.slice(), kv = kids.map((k) => k.visible);
    const dc: Float32Array[] = [];
    for (const c of cards) {
      kids.forEach((k) => (k.visible = false)); top(c).visible = true; c.visible = true;
      gl.setRenderTarget(R.rt); gl.clear(); gl.render(scene, cam);
      dc.push(readDepth()); c.visible = false;
    }
    kids.forEach((k, i) => (k.visible = kv[i])); cards.forEach((c) => (c.visible = true));

    const inv = cam.projectionMatrixInverse, mw = cam.matrixWorld, v = new THREE.Vector3();
    const worldAt = (i: number, z: number) => {
      const x = ((i % W) + 0.5) / W * 2 - 1, y = (Math.floor(i / W) + 0.5) / H * 2 - 1;
      v.set(x, y, 0.5).applyMatrix4(inv); v.multiplyScalar(-z / v.z).applyMatrix4(mw); return v;
    };
    const act = new Map(AUDIT.actors.map((a) => [a.id, a]));
    const hits: object[] = [], pairs: object[] = [];
    const rc = new THREE.Raycaster();
    cards.forEach((c, k) => {
      const id = c.userData.cardVis as string, a = act.get(id); if (!a) return;
      const s = a.s ?? 1, T = 0.11 * s, floorY = a.pos[1] + (a.ground ? 0.08 : 0.05);
      const d = dc[k]; let n = 0, x0 = W, y0 = H, x1 = -1, y1 = -1, best = -1, bestGap = 9; let nIn = 0; const GX = 27, GY = 48, grid = new Uint8Array(GX * GY);
      for (let i = 0; i < W * H; i++) {
        const z = d[i]; if (z > 1e8) continue;
        const g = dw[i] - z; if (Math.abs(g) >= T) continue;
        if (worldAt(i, dw[i]).y <= floorY) continue;
        n++; const x = i % W, y = H - 1 - Math.floor(i / W); if (g < 0) nIn++; grid[Math.floor(y / (H / GY)) * GX + Math.floor(x / (W / GX))] = g < 0 ? 2 : Math.max(1, grid[Math.floor(y / (H / GY)) * GX + Math.floor(x / (W / GX))]);
        if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y;
        if (Math.abs(g) < bestGap) { bestGap = Math.abs(g); best = i; }
      }
      if (n >= 4) {
        let what = '?';
        if (best >= 0) {
          rc.setFromCamera(new THREE.Vector2(((best % W) + 0.5) / W * 2 - 1, (Math.floor(best / W) + 0.5) / H * 2 - 1), cam);
          rc.near = Math.max(0, dc[k][best] - 0.3); rc.far = dc[k][best] + 0.6;
          const hit = rc.intersectObjects(kids.filter((o) => !o.userData.card && !o.userData.auditSkip), true)
            .find((h) => h.object.visible && !(h.object as THREE.Mesh).userData.cardVis && !(h.object.type === 'Sprite' || h.object.type === 'Points'));
          if (hit) what = nameOf(hit.object);
          if ((globalThis as any).AUDIT_DBG) { rc.near = 0; rc.far = dc[k][best] + 0.6; (globalThis as any).AUDIT_DBG.push({ id, list: rc.intersectObjects(kids, true).filter((h) => h.object.visible && Math.abs(h.distance - dc[k][best]) < 0.6).slice(0, 12).map((h) => { const m = (h.object as THREE.Mesh).material as any; return { d: +h.distance.toFixed(2), card: +dc[k][best].toFixed(2), n: nameOf(h.object) + (h.object.userData.cardVis ? ':VIS:' + h.object.userData.cardVis : '') + (h.object.parent?.parent?.userData?.card || h.object.parent?.parent?.parent?.userData?.card ? ':incard' : ''), t: h.object.type, m: m?.type, tr: m?.transparent, dw: m?.depthWrite, op: m?.opacity }; }) }); }
        }
        const wp = worldAt(best, dw[best]);
        hits.push({ id, n, nIn, box: [x0, y0, x1, y1], what, at: [+wp.x.toFixed(2), +wp.y.toFixed(2), +wp.z.toFixed(2)], grid: Array.from(grid).join('') });
      }
      for (let j = k + 1; j < cards.length; j++) {
        const id2 = cards[j].userData.cardVis as string, b = act.get(id2); if (!b) continue;
        const T2 = 0.1 * ((a.s ?? 1) + (b.s ?? 1)), d2 = dc[j]; let m = 0;
        for (let i = 0; i < W * H; i++) { if (d[i] > 1e8 || d2[i] > 1e8) continue; if (Math.abs(d[i] - d2[i]) < T2) m++; }
        if (m >= 4) pairs.push({ a: id, b: id2, n: m });
      }
    });
    skip.forEach((o, i) => (o.visible = skipVis[i]));
    gl.setRenderTarget(null);
    console.log('AUDIT ' + JSON.stringify({ f: frame, cards: cards.length, hits, pairs, dbg: (globalThis as any).AUDIT_DBG }));
  }, 1);
  return null;
};
