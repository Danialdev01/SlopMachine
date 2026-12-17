// Procedural canvas textures for a lived-in, PBR-looking interior: wood with grain and gaps, embossed tin ceiling,
// painted wainscot, plaster, labels. Each comes with a matching bump map so lamp light rakes across the relief.
import * as THREE from 'three';

const cache = new Map<string, THREE.CanvasTexture>();
const mk = (key: string, w: number, h: number, paint: (g: CanvasRenderingContext2D) => void, repeat: [number, number] = [1, 1], color = true) => {
  let t = cache.get(key);
  if (t) return t;
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  paint(c.getContext('2d')!);
  t = new THREE.CanvasTexture(c);
  if (color) t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(...repeat); t.anisotropy = 8;
  cache.set(key, t);
  return t;
};
const R = (i: number) => { const x = Math.sin(i * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x); };
const hexA = (h: string, k: number) => { const n = parseInt(h.slice(1), 16); const c = (v: number) => Math.max(0, Math.min(255, Math.round(v * k))); return `rgb(${c(n >> 16)},${c((n >> 8) & 255)},${c(n & 255)})`; };

// planks along x; grain lines, tone per plank, dark seams, end joints, a few knots
const paintWood = (g: CanvasRenderingContext2D, base: string, planks: number, seed: number, bump: boolean) => {
  const W = g.canvas.width, H = g.canvas.height, ph = H / planks;
  for (let p = 0; p < planks; p++) {
    const k = 0.82 + R(seed + p) * 0.32;
    g.fillStyle = bump ? `rgb(${150},${150},${150})` : hexA(base, k); g.fillRect(0, p * ph, W, ph);
    for (let i = 0; i < 46; i++) { // grain
      const y0 = p * ph + R(seed + p * 50 + i) * ph, a = 0.05 + R(seed + i * 3 + p) * 0.12;
      g.strokeStyle = bump ? `rgba(90,90,90,${a * 2})` : `rgba(40,18,6,${a})`; g.lineWidth = 0.6 + R(i + p) * 1.6;
      g.beginPath(); g.moveTo(0, y0);
      for (let x = 0; x <= W; x += 32) g.lineTo(x, y0 + Math.sin(x * 0.006 + i + p * 3) * ph * 0.08 + Math.sin(x * 0.03 + i) * 1.2);
      g.stroke();
    }
    if (R(seed + p * 7) > 0.55) { // a knot
      const kx = R(seed + p * 11) * W, ky = p * ph + ph * (0.3 + R(p) * 0.4);
      for (let r = 14; r > 2; r -= 3) { g.strokeStyle = bump ? 'rgba(60,60,60,0.5)' : 'rgba(50,22,8,0.35)'; g.lineWidth = 1.5; g.beginPath(); g.ellipse(kx, ky, r * 2.2, r * 0.8, 0, 0, 7); g.stroke(); }
    }
    g.fillStyle = bump ? '#202020' : 'rgba(25,10,4,0.85)'; g.fillRect(0, p * ph, W, 3); // seam
    const jx = R(seed + p * 13) * W; g.fillRect(jx, p * ph, 3, ph);                   // end joint
    if (!bump) { g.fillStyle = 'rgba(255,220,170,0.06)'; g.fillRect(0, p * ph + 3, W, ph * 0.18); }
  }
};
export const woodTex = (base: string, planks: number, seed: number, rep: [number, number]) => mk('w' + base + planks + seed + rep, 1024, 1024, (g) => paintWood(g, base, planks, seed, false), rep);
export const woodBump = (planks: number, seed: number, rep: [number, number]) => mk('wb' + planks + seed + rep, 1024, 1024, (g) => paintWood(g, '#888888', planks, seed, true), rep, false);

// pressed-tin ceiling: square tiles, a raised border, a rosette and a diamond in each
const paintTin = (g: CanvasRenderingContext2D, bump: boolean) => {
  const S = 256;
  g.fillStyle = bump ? '#808080' : '#CDB68C'; g.fillRect(0, 0, S, S);
  const hi = bump ? '#e8e8e8' : '#EAD9B2', lo = bump ? '#303030' : '#8E7650';
  const ridge = (x: number, y: number, w: number, h: number, t: number) => {
    g.strokeStyle = hi; g.lineWidth = t; g.strokeRect(x, y, w, h);
    g.strokeStyle = lo; g.lineWidth = t * 0.6; g.strokeRect(x + t, y + t, w - 2 * t, h - 2 * t);
  };
  ridge(6, 6, S - 12, S - 12, 8); ridge(34, 34, S - 68, S - 68, 5);
  g.save(); g.translate(S / 2, S / 2);
  g.rotate(Math.PI / 4); g.strokeStyle = hi; g.lineWidth = 6; g.strokeRect(-46, -46, 92, 92); g.strokeStyle = lo; g.lineWidth = 3; g.strokeRect(-40, -40, 80, 80); g.rotate(-Math.PI / 4);
  for (let i = 0; i < 8; i++) { g.rotate(Math.PI / 4); g.fillStyle = i % 2 ? hi : lo; g.beginPath(); g.ellipse(0, -18, 6, 14, 0, 0, 7); g.fill(); }
  g.fillStyle = hi; g.beginPath(); g.arc(0, 0, 9, 0, 7); g.fill();
  g.restore();
  for (const [x, y] of [[20, 20], [S - 20, 20], [20, S - 20], [S - 20, S - 20]]) { g.fillStyle = hi; g.beginPath(); g.arc(x, y, 6, 0, 7); g.fill(); }
};
export const tinTex = (rep: [number, number]) => mk('tin' + rep, 256, 256, (g) => paintTin(g, false), rep);
export const tinBump = (rep: [number, number]) => mk('tinb' + rep, 256, 256, (g) => paintTin(g, true), rep, false);

// painted wainscot: raised panels with a lighter rail
export const wainTex = (col: string, rep: [number, number]) => mk('wain' + col + rep, 512, 256, (g) => {
  g.fillStyle = col; g.fillRect(0, 0, 512, 256);
  for (let i = 0; i < 2; i++) {
    const x = 20 + i * 256;
    g.fillStyle = hexA(col, 0.72); g.fillRect(x, 34, 216, 190);
    g.fillStyle = hexA(col, 1.22); g.fillRect(x + 8, 42, 200, 174);
    g.fillStyle = hexA(col, 1.06); g.fillRect(x + 16, 50, 184, 158);
  }
  g.fillStyle = hexA(col, 1.4); g.fillRect(0, 0, 512, 14); g.fillStyle = hexA(col, 0.6); g.fillRect(0, 14, 512, 6);
}, rep);
export const plasterTex = (col: string, rep: [number, number]) => mk('pl' + col + rep, 512, 512, (g) => {
  g.fillStyle = col; g.fillRect(0, 0, 512, 512);
  for (let i = 0; i < 2600; i++) { g.fillStyle = `rgba(${R(i) > 0.5 ? '255,245,225' : '90,60,30'},${0.03 + R(i + 9) * 0.05})`; g.beginPath(); g.arc(R(i + 1) * 512, R(i + 2) * 512, 2 + R(i + 3) * 10, 0, 7); g.fill(); }
}, rep);
export const textTex = (key: string, w: number, h: number, paint: (g: CanvasRenderingContext2D) => void) => mk('t' + key, w, h, paint);
export const shelfLabel = (i: number) => mk('lab' + i, 128, 96, (g) => {
  g.fillStyle = ['#F1E6C8', '#EAD9B2', '#F4EEDC'][i % 3]; g.fillRect(0, 0, 128, 96);
  g.strokeStyle = '#6a2a1a'; g.lineWidth = 4; g.strokeRect(6, 6, 116, 84);
  g.fillStyle = '#3A2414'; g.font = '700 22px serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
  g.fillText(['SAL.', 'TINCT.', 'PULV.', 'OL.', 'SYR.', 'EXT.'][i % 6], 64, 40); g.font = '600 15px serif'; g.fillText(['RHEI', 'IODI', 'MENTH', 'CAMPH', 'ZINGIB', 'ALOES'][(i * 5) % 6], 64, 66);
});
