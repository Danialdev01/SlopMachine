// Canvas textures for the camouflage-tree short: hessian sandbags, wicker hurdles, duckboards, trench mud, the dead tree's bark
// (with its knot, crack and scorch), the iron twin's painted bark, raw crumpled iron, riveted steel, soil strata, barn boards,
// poppies, crows, signs. Every one is drawn once and cached.
import * as THREE from 'three';
import { rng } from './nature';

const cache = new Map<string, THREE.Texture>();
export const ct = (key: string, w: number, h: number, draw: (g: CanvasRenderingContext2D, r: () => number) => void, o: { srgb?: boolean; repeat?: [number, number] } = {}) => {
  const hit = cache.get(key); if (hit) return hit;
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  const g = c.getContext('2d')!; draw(g, rng(key.length * 7919 + w + h * 3));
  const t = new THREE.CanvasTexture(c);
  if (o.srgb !== false) t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  if (o.repeat) { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(...o.repeat); }
  cache.set(key, t); return t;
};
const speckle = (g: CanvasRenderingContext2D, r: () => number, w: number, h: number, n: number, cols: string[], s0 = 1, s1 = 3, a0 = 0.15, a1 = 0.45) => {
  for (let i = 0; i < n; i++) { g.globalAlpha = a0 + r() * (a1 - a0); g.fillStyle = cols[i % cols.length]; const s = s0 + r() * (s1 - s0); g.fillRect(r() * w, r() * h, s, s * (0.5 + r())); }
  g.globalAlpha = 1;
};
const blotches = (g: CanvasRenderingContext2D, r: () => number, w: number, h: number, n: number, dark: string, light: string, rad: [number, number], a = 0.25) => {
  for (let i = 0; i < n; i++) {
    const x = r() * w, y = r() * h, rr = rad[0] + r() * (rad[1] - rad[0]); const gr = g.createRadialGradient(x, y, 0, x, y, rr);
    const c = r() < 0.5 ? dark : light; gr.addColorStop(0, c); gr.addColorStop(1, 'rgba(0,0,0,0)');
    g.globalAlpha = a; g.fillStyle = gr; g.fillRect(x - rr, y - rr, rr * 2, rr * 2);
  }
  g.globalAlpha = 1;
};

// hessian: a coarse basket weave with seams, dirt at the bottom (one bag face)
export const sackTex = () => ct('sack', 256, 256, (g, r) => {
  g.fillStyle = '#A89474'; g.fillRect(0, 0, 256, 256);
  for (let y = 0; y < 256; y += 3) { g.fillStyle = y % 6 ? 'rgba(70,52,30,0.22)' : 'rgba(255,240,210,0.12)'; g.fillRect(0, y, 256, 1.4); }
  for (let x = 0; x < 256; x += 3) { g.fillStyle = x % 6 ? 'rgba(70,52,30,0.18)' : 'rgba(255,240,210,0.1)'; g.fillRect(x, 0, 1.4, 256); }
  blotches(g, r, 256, 256, 26, 'rgba(60,44,26,0.9)', 'rgba(220,205,170,0.8)', [20, 70], 0.3);
  const gr = g.createLinearGradient(0, 120, 0, 256); gr.addColorStop(0, 'rgba(60,40,20,0)'); gr.addColorStop(1, 'rgba(60,40,20,0.45)'); g.fillStyle = gr; g.fillRect(0, 0, 256, 256);
  g.strokeStyle = 'rgba(50,36,20,0.6)'; g.lineWidth = 3; g.setLineDash([6, 5]); g.beginPath(); g.moveTo(14, 8); g.lineTo(14, 248); g.stroke(); g.setLineDash([]);
  speckle(g, r, 256, 256, 900, ['#5A4630', '#D8C8A0', '#3E3022'], 1, 3);
}, {});
// woven wicker hurdles (trench revetment): horizontal withies over vertical stakes
export const wickerTex = () => ct('wicker', 512, 512, (g, r) => {
  g.fillStyle = '#4A3A28'; g.fillRect(0, 0, 512, 512);
  for (let y = 0; y < 512; y += 14) for (let x = 0; x < 512; x += 64) {
    const off = ((y / 14) % 2) * 32; const gr = g.createLinearGradient(0, y, 0, y + 12); gr.addColorStop(0, '#9C8058'); gr.addColorStop(0.5, '#7A6040'); gr.addColorStop(1, '#4E3C26');
    g.fillStyle = gr; g.beginPath(); g.ellipse(x + off + 32, y + 7, 34, 6.2, 0, 0, 7); g.fill();
  }
  for (let x = 0; x < 512; x += 64) { const gr = g.createLinearGradient(x - 6, 0, x + 6, 0); gr.addColorStop(0, '#3A2C1C'); gr.addColorStop(0.5, '#6E5638'); gr.addColorStop(1, '#2E2216'); g.fillStyle = gr; g.fillRect(x - 6, 0, 12, 512); }
  blotches(g, r, 512, 512, 30, 'rgba(40,30,20,1)', 'rgba(140,120,90,1)', [30, 90], 0.25);
  const gr = g.createLinearGradient(0, 300, 0, 512); gr.addColorStop(0, 'rgba(50,36,22,0)'); gr.addColorStop(1, 'rgba(50,36,22,0.6)'); g.fillStyle = gr; g.fillRect(0, 0, 512, 512);
}, { repeat: [1, 1] });
// planks (duckboards, step boards, revetment): grain, knots, a dark joint
export const plankTex = (key = 'plank', base = '#7A6248', w = 512, h = 128) => ct(key, w, h, (g, r) => {
  g.fillStyle = base; g.fillRect(0, 0, w, h);
  for (let i = 0; i < 70; i++) { g.strokeStyle = r() < 0.5 ? 'rgba(40,26,14,0.35)' : 'rgba(230,200,160,0.18)'; g.lineWidth = 1 + r() * 2; const y0 = r() * h; g.beginPath(); g.moveTo(0, y0); for (let x = 0; x <= w; x += 32) g.lineTo(x, y0 + Math.sin(x * 0.02 + i) * 3 + (r() - 0.5) * 2); g.stroke(); }
  for (let i = 0; i < 3; i++) { const x = r() * w, y = r() * h; g.fillStyle = 'rgba(40,24,12,0.6)'; g.beginPath(); g.ellipse(x, y, 8, 4, 0, 0, 7); g.fill(); }
  blotches(g, r, w, h, 12, 'rgba(30,20,10,1)', 'rgba(200,180,150,1)', [20, 60], 0.2);
  g.fillStyle = 'rgba(20,12,6,0.7)'; g.fillRect(0, 0, w, 3); g.fillRect(0, h - 3, w, 3);
});
// trench mud: dark wet clay, chalk flecks, boot prints
export const mudTex = () => ct('mud', 1024, 1024, (g, r) => {
  g.fillStyle = '#4A3A2C'; g.fillRect(0, 0, 1024, 1024);
  blotches(g, r, 1024, 1024, 80, 'rgba(30,22,16,1)', 'rgba(120,100,78,1)', [40, 160], 0.35);
  speckle(g, r, 1024, 1024, 6000, ['#2A1E16', '#8A7A64', '#C8C0AE', '#5E4A38'], 1, 5);
  for (let i = 0; i < 26; i++) { const x = r() * 1024, y = r() * 1024, a = r() * 6; g.save(); g.translate(x, y); g.rotate(a); g.fillStyle = 'rgba(20,14,10,0.35)'; g.beginPath(); g.ellipse(0, 0, 22, 9, 0, 0, 7); g.fill(); g.beginPath(); g.ellipse(30, 1, 9, 8, 0, 0, 7); g.fill(); g.restore(); }
}, { repeat: [1, 1] });
// the lawn under the poppies: churned earth showing through tired grass
export const fieldTex = () => ct('field', 1024, 1024, (g, r) => {
  g.fillStyle = '#7A7A52'; g.fillRect(0, 0, 1024, 1024);
  blotches(g, r, 1024, 1024, 90, 'rgba(70,56,38,1)', 'rgba(150,160,100,1)', [50, 200], 0.4);
  for (let i = 0; i < 7000; i++) { g.globalAlpha = 0.2 + r() * 0.35; g.strokeStyle = r() < 0.55 ? '#5E6A3C' : '#B4B47A'; g.lineWidth = 1 + r() * 1.6; const x = r() * 1024, y = r() * 1024, a = -Math.PI / 2 + (r() - 0.5), L = 5 + r() * 12; g.beginPath(); g.moveTo(x, y); g.lineTo(x + Math.cos(a) * L, y + Math.sin(a) * L); g.stroke(); }
  g.globalAlpha = 1; speckle(g, r, 1024, 1024, 5000, ['#4A3A2A', '#9A8A6A', '#C8BCA0'], 1, 4);
}, { repeat: [1, 1] });

// ---------- the dead tree ----------
// One big texture wraps the whole trunk (u round, v up 0..7.2 m from y -0.3), so the knot, the crack and the scorch sit where
// the story needs them: knot at y 2.55, crack 3.2-4.4, scorch 4.8-5.6, all on the side facing the French line (u ~0.04-0.2).
export const TRUNK_V0 = -0.3, TRUNK_VH = 7.4;
const yv = (y: number) => 2048 - ((y - TRUNK_V0) / TRUNK_VH) * 2048;
const barkBase = (g: CanvasRenderingContext2D, r: () => number, iron: boolean) => {
  g.fillStyle = iron ? '#6E6458' : '#6A5E52'; g.fillRect(0, 0, 1024, 2048);
  // plates of grey bark with fissures, stripped patches of pale dead wood with grain
  for (let i = 0; i < 520; i++) {
    const x0 = r() * 1024, y0 = r() * 2048, len = 80 + r() * 420, w = 2 + r() * 9; let x = x0;
    g.strokeStyle = r() < 0.65 ? '#2E2620' : '#9A8C7C'; g.globalAlpha = 0.3 + r() * 0.5; g.lineWidth = w; g.lineCap = 'round';
    g.beginPath(); g.moveTo(x0, y0); for (let y = y0; y < y0 + len; y += 28) { x += (r() - 0.5) * 14; g.lineTo(x, y); } g.stroke();
  }
  g.globalAlpha = 1;
  for (let i = 0; i < 16; i++) { // stripped wood
    const x = r() * 1024, y = r() * 2048, w = 40 + r() * 110, h = 120 + r() * 380;
    g.fillStyle = '#A89A84'; g.beginPath(); g.ellipse(x, y, w / 2, h / 2, (r() - 0.5) * 0.2, 0, 7); g.fill();
    g.strokeStyle = 'rgba(80,66,50,0.5)'; g.lineWidth = 1.5; for (let k = 0; k < 14; k++) { const xx = x - w / 2 + (k / 14) * w; g.beginPath(); g.moveTo(xx, y - h / 2 + 10); g.quadraticCurveTo(xx + (r() - 0.5) * 8, y, xx, y + h / 2 - 10); g.stroke(); }
    g.strokeStyle = '#2A221C'; g.lineWidth = 3; g.beginPath(); g.ellipse(x, y, w / 2, h / 2, 0, 0, 7); g.stroke();
  }
  speckle(g, r, 1024, 2048, 9000, ['#2A221C', '#A49684', '#4E443A', '#7E8070'], 1, 4);
  // lichen
  for (let i = 0; i < 60; i++) { g.fillStyle = r() < 0.5 ? 'rgba(150,160,110,0.35)' : 'rgba(190,190,150,0.3)'; g.beginPath(); g.arc(r() * 1024, r() * 2048, 4 + r() * 14, 0, 7); g.fill(); }
  // the knot (u 0.08, y 2.55): a dark eye with rings round it
  const kx = 0.08 * 1024, ky = yv(2.55);
  for (let k = 5; k >= 0; k--) { g.fillStyle = k % 2 ? '#3A2E24' : '#6E5A44'; g.beginPath(); g.ellipse(kx, ky, 18 + k * 9, 26 + k * 12, 0, 0, 7); g.fill(); }
  g.fillStyle = '#140E0A'; g.beginPath(); g.ellipse(kx, ky, 14, 20, 0, 0, 7); g.fill();
  // the crack (u 0.13, y 3.2 -> 4.4): a long split, deep black with pale torn edges
  let cx = 0.13 * 1024; g.lineCap = 'round';
  const cr: [number, number][] = []; for (let y = yv(4.4); y < yv(3.2); y += 14) { cx += (r() - 0.5) * 10; cr.push([cx, y]); }
  g.strokeStyle = '#C8B8A0'; g.lineWidth = 16; g.beginPath(); cr.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y))); g.stroke();
  g.strokeStyle = '#0C0806'; g.lineWidth = 9; g.beginPath(); cr.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y))); g.stroke();
  // the scorch (u 0.0-0.3, y 4.8-5.6): charred black with alligator cracking and a brown burnt edge
  for (const u0 of [0, 1]) {
    const x = (u0 + 0.12) * 1024, y = yv(5.2); const gr = g.createRadialGradient(x, y, 20, x, y, 230);
    gr.addColorStop(0, 'rgba(12,8,6,0.98)'); gr.addColorStop(0.6, 'rgba(22,14,10,0.9)'); gr.addColorStop(0.85, 'rgba(90,54,30,0.55)'); gr.addColorStop(1, 'rgba(90,54,30,0)');
    g.fillStyle = gr; g.beginPath(); g.ellipse(x, y, 230, 200, 0, 0, 7); g.fill();
    g.strokeStyle = 'rgba(60,44,36,0.8)'; g.lineWidth = 2; for (let i = 0; i < 60; i++) { const a = r() * 6.28, d = r() * 150; g.beginPath(); g.moveTo(x + Math.cos(a) * d, y + Math.sin(a) * d); g.lineTo(x + Math.cos(a) * d + 14, y + Math.sin(a) * d + (r() - 0.5) * 6); g.stroke(); }
  }
  // the top: splintered pale wood above 5.7 m
  const tg = g.createLinearGradient(0, yv(6.6), 0, yv(5.6)); tg.addColorStop(0, '#B8A88E'); tg.addColorStop(1, 'rgba(184,168,142,0)');
  g.fillStyle = tg; g.fillRect(0, yv(7.1), 1024, yv(5.6) - yv(7.1));
  // the ground line: mud splashed up the base
  const mg = g.createLinearGradient(0, yv(0.9), 0, yv(-0.3)); mg.addColorStop(0, 'rgba(60,44,30,0)'); mg.addColorStop(1, 'rgba(50,36,24,0.95)');
  g.fillStyle = mg; g.fillRect(0, yv(0.9), 1024, yv(-0.3) - yv(0.9));
};
export const barkTrunkTex = () => ct('barkTrunk', 1024, 2048, (g, r) => barkBase(g, r, false));
// the twin: the same bark, painted by hand on crumpled iron: plate seams, rivets, brush marks. Up close it gives itself away.
export const barkTwinTex = (half = false) => ct('barkTwin' + (half ? 'H' : ''), 1024, 2048, (g, r) => {
  barkBase(g, rng(777), true);
  g.globalAlpha = 0.16; for (let i = 0; i < 900; i++) { g.strokeStyle = r() < 0.5 ? '#E0D0B0' : '#1C1612'; g.lineWidth = 2 + r() * 3; const x = r() * 1024, y = r() * 2048; g.beginPath(); g.moveTo(x, y); g.lineTo(x + (r() - 0.5) * 20, y + 18 + r() * 30); g.stroke(); }
  g.globalAlpha = 1;
  for (let k = 1; k < 7; k++) { const y = yv(k * 1.05); g.strokeStyle = 'rgba(20,16,12,0.55)'; g.lineWidth = 3; g.beginPath(); g.moveTo(0, y); for (let x = 0; x <= 1024; x += 40) g.lineTo(x, y + Math.sin(x * 0.05 + k) * 4); g.stroke();
    g.fillStyle = 'rgba(30,26,22,0.8)'; for (let x = 12; x < 1024; x += 34) { g.beginPath(); g.arc(x, y + 9, 3.2, 0, 7); g.fill(); } }
  for (const u of [0.31, 0.64, 0.97]) { g.strokeStyle = 'rgba(20,16,12,0.5)'; g.lineWidth = 3; g.beginPath(); g.moveTo(u * 1024, 0); g.lineTo(u * 1024 + 6, 2048); g.stroke(); }
  if (half) { // the bottom metre and a half still raw iron (the painting in progress)
    const y0 = yv(1.45); g.fillStyle = '#8A8C88'; g.fillRect(0, y0, 1024, 2048 - y0);
    blotches(g, r, 1024, 2048 - y0, 40, 'rgba(60,62,60,1)', 'rgba(170,172,168,1)', [20, 80], 0.4);
    g.fillStyle = 'rgba(140,70,40,0.4)'; for (let i = 0; i < 80; i++) { g.beginPath(); g.arc(r() * 1024, y0 + r() * (2048 - y0), 3 + r() * 10, 0, 7); g.fill(); }
    g.strokeStyle = '#5E5246'; g.lineWidth = 18; g.lineCap = 'round'; for (let x = 0; x < 1024; x += 26) { g.beginPath(); g.moveTo(x, y0 - 10); g.lineTo(x + (r() - 0.5) * 20, y0 + 8 + r() * 30); g.stroke(); }
  }
});
// raw crumpled iron sheet (for the bark plates in the barn) and riveted steel (the tube, inside and out)
export const ironTex = () => ct('iron', 512, 512, (g, r) => {
  g.fillStyle = '#7E807C'; g.fillRect(0, 0, 512, 512);
  blotches(g, r, 512, 512, 60, 'rgba(50,50,48,1)', 'rgba(170,172,168,1)', [20, 80], 0.35);
  for (let i = 0; i < 140; i++) { g.strokeStyle = r() < 0.5 ? 'rgba(30,30,28,0.35)' : 'rgba(210,212,206,0.3)'; g.lineWidth = 1 + r() * 3; const x = r() * 512, y = r() * 512; g.beginPath(); g.moveTo(x, y); g.lineTo(x + (r() - 0.5) * 90, y + (r() - 0.5) * 90); g.stroke(); }
  g.fillStyle = 'rgba(150,70,30,0.35)'; for (let i = 0; i < 50; i++) { g.beginPath(); g.arc(r() * 512, r() * 512, 2 + r() * 12, 0, 7); g.fill(); }
}, { repeat: [1, 1] });
export const steelTex = () => ct('steel', 1024, 512, (g, r) => {
  g.fillStyle = '#5E625E'; g.fillRect(0, 0, 1024, 512);
  blotches(g, r, 1024, 512, 50, 'rgba(36,38,36,1)', 'rgba(140,144,140,1)', [30, 120], 0.3);
  for (const y of [20, 256, 492]) { g.fillStyle = 'rgba(20,20,18,0.5)'; g.fillRect(0, y - 3, 1024, 6); g.fillStyle = '#3E423E'; for (let x = 10; x < 1024; x += 30) { g.beginPath(); g.arc(x, y + 12, 5, 0, 7); g.fill(); g.fillStyle = 'rgba(200,200,196,0.4)'; g.beginPath(); g.arc(x - 1.5, y + 10.5, 2, 0, 7); g.fill(); g.fillStyle = '#3E423E'; } }
  for (const x of [8, 520]) { g.fillStyle = 'rgba(20,20,18,0.5)'; g.fillRect(x - 3, 0, 6, 512); g.fillStyle = '#3E423E'; for (let y = 10; y < 512; y += 30) { g.beginPath(); g.arc(x + 12, y, 5, 0, 7); g.fill(); } }
  g.fillStyle = 'rgba(140,64,30,0.35)'; for (let i = 0; i < 70; i++) { g.beginPath(); g.ellipse(r() * 1024, r() * 512, 3 + r() * 14, 6 + r() * 30, 0, 0, 7); g.fill(); }
  speckle(g, r, 1024, 512, 3000, ['#2A2C2A', '#9A9C98'], 1, 3);
}, { repeat: [1, 1] });
// soil strata for the cutaway's cut face: turf, brown loam, clay, chalk, with stones, roots and old shell fragments
export const soilTex = () => ct('soil', 2048, 512, (g, r) => {
  const bands: [number, string][] = [[0, '#3E4A26'], [22, '#5A4230'], [130, '#7A5A3A'], [250, '#8C7A5E'], [360, '#B8AE96'], [512, '#C8C0AC']];
  for (let i = 0; i < bands.length - 1; i++) { const [y0, c] = bands[i], y1 = bands[i + 1][0]; g.fillStyle = c; g.beginPath(); g.moveTo(0, y0); for (let x = 0; x <= 2048; x += 32) g.lineTo(x, y0 + Math.sin(x * 0.006 + i) * 8 + (r() - 0.5) * 4); g.lineTo(2048, y1 + 10); g.lineTo(0, y1 + 10); g.closePath(); g.fill(); }
  for (let i = 0; i < 500; i++) { const x = r() * 2048, y = 30 + r() * 480; g.fillStyle = r() < 0.5 ? '#6A6058' : '#D8D0C0'; g.strokeStyle = 'rgba(30,20,10,0.6)'; g.lineWidth = 1.5; g.beginPath(); g.ellipse(x, y, 3 + r() * 9, 2 + r() * 6, r() * 3, 0, 7); g.fill(); g.stroke(); }
  g.strokeStyle = 'rgba(60,40,24,0.8)'; g.lineCap = 'round'; for (let i = 0; i < 140; i++) { let x = r() * 2048, y = 18; g.lineWidth = 1 + r() * 2.5; g.beginPath(); g.moveTo(x, y); const L = 30 + r() * 140; for (let k = 0; k < L; k += 8) { x += (r() - 0.5) * 8; y += 8; g.lineTo(x, y); } g.stroke(); }
  g.fillStyle = 'rgba(70,60,50,0.9)'; for (let i = 0; i < 16; i++) { const x = r() * 2048, y = 120 + r() * 300; g.save(); g.translate(x, y); g.rotate(r() * 3); g.beginPath(); g.moveTo(-14, -3); g.lineTo(10, -6); g.lineTo(16, 2); g.lineTo(-6, 5); g.closePath(); g.fill(); g.restore(); }
  speckle(g, r, 2048, 512, 16000, ['#2A1E14', '#A89478', '#5A4632'], 1, 3);
}, { repeat: [1, 1] });
// barn boards: wide vertical planks with battens, nail heads, whitewash ghosts
export const barnTex = () => ct('barn', 1024, 1024, (g, r) => {
  for (let x = 0; x < 1024; x += 128) {
    const base = ['#5A4632', '#644E38', '#4E3E2C'][Math.floor(r() * 3)]; g.fillStyle = base; g.fillRect(x, 0, 128, 1024);
    for (let i = 0; i < 40; i++) { g.strokeStyle = r() < 0.5 ? 'rgba(30,20,12,0.35)' : 'rgba(200,170,130,0.15)'; g.lineWidth = 1 + r() * 2; const x0 = x + r() * 128; g.beginPath(); g.moveTo(x0, 0); for (let y = 0; y <= 1024; y += 64) g.lineTo(x0 + Math.sin(y * 0.01 + i) * 4, y); g.stroke(); }
    g.fillStyle = 'rgba(14,8,4,0.9)'; g.fillRect(x, 0, 4, 1024);
    g.fillStyle = '#2A2420'; for (const y of [120, 520, 920]) { g.beginPath(); g.arc(x + 20, y, 3.5, 0, 7); g.arc(x + 108, y, 3.5, 0, 7); g.fill(); }
  }
  blotches(g, r, 1024, 1024, 20, 'rgba(20,14,8,1)', 'rgba(220,215,200,1)', [60, 200], 0.18);
}, { repeat: [1, 1] });
// a poppy seen from above: four crumpled scarlet petals, a black eye; alpha cut
export const poppyTex = () => ct('poppy', 128, 128, (g) => {
  g.translate(64, 64);
  for (let i = 0; i < 4; i++) { g.save(); g.rotate(i * Math.PI / 2 + 0.3); const gr = g.createRadialGradient(0, -26, 4, 0, -24, 34); gr.addColorStop(0, '#F0402A'); gr.addColorStop(0.7, '#C81E16'); gr.addColorStop(1, '#8A0E0C');
    g.fillStyle = gr; g.beginPath(); g.moveTo(0, 0); g.bezierCurveTo(-40, -14, -34, -60, 0, -58); g.bezierCurveTo(34, -60, 40, -14, 0, 0); g.fill(); g.restore(); }
  g.fillStyle = '#1A0A0A'; g.beginPath(); g.arc(0, 0, 13, 0, 7); g.fill();
  g.fillStyle = '#3A3A20'; g.beginPath(); g.arc(0, 0, 6, 0, 7); g.fill();
  g.strokeStyle = '#100606'; g.lineWidth = 2; for (let i = 0; i < 12; i++) { const a = i * 0.52; g.beginPath(); g.moveTo(Math.cos(a) * 8, Math.sin(a) * 8); g.lineTo(Math.cos(a) * 17, Math.sin(a) * 17); g.stroke(); }
});
// a crow, side view: perched (0), wings up (1), wings down (2). Flat black with a blue sheen, a pale beak edge, an eye glint.
export const crowTex = (pose: 0 | 1 | 2) => ct('crow' + pose, 256, 256, (g) => {
  g.translate(128, 150); g.lineJoin = 'round';
  const body = () => { g.beginPath(); g.moveTo(-70, -6); g.quadraticCurveTo(-40, -36, 10, -30); g.quadraticCurveTo(40, -40, 58, -56); g.quadraticCurveTo(76, -66, 90, -58); g.lineTo(112, -54); g.lineTo(90, -46);
    g.quadraticCurveTo(78, -30, 60, -20); g.quadraticCurveTo(30, 10, -20, 12); g.lineTo(-92, 18); g.lineTo(-100, 6); g.closePath(); };
  g.fillStyle = '#16141C'; body(); g.fill();
  g.strokeStyle = '#08070A'; g.lineWidth = 5; body(); g.stroke();
  g.fillStyle = '#2E3448'; g.beginPath(); g.ellipse(10, -14, 40, 12, -0.1, 0, 7); g.fill();
  g.fillStyle = '#F4F0E6'; g.beginPath(); g.arc(74, -52, 4, 0, 7); g.fill(); g.fillStyle = '#08070A'; g.beginPath(); g.arc(75, -52, 2.2, 0, 7); g.fill();
  g.strokeStyle = '#5A5660'; g.lineWidth = 2; g.beginPath(); g.moveTo(92, -52); g.lineTo(110, -54); g.stroke();
  if (pose === 0) { g.strokeStyle = '#08070A'; g.lineWidth = 6; g.beginPath(); g.moveTo(0, 10); g.lineTo(-4, 44); g.moveTo(16, 8); g.lineTo(18, 44); g.stroke(); g.lineWidth = 4; g.beginPath(); g.moveTo(-12, 44); g.lineTo(6, 44); g.moveTo(10, 44); g.lineTo(28, 44); g.stroke(); }
  else {
    const up = pose === 1; g.fillStyle = '#100E16';
    g.beginPath(); g.moveTo(-20, -24); g.quadraticCurveTo(-10, up ? -120 : -10, -60, up ? -140 : 70); g.lineTo(-30, up ? -120 : 70); g.lineTo(-10, up ? -110 : 60); g.lineTo(10, up ? -100 : 50); g.quadraticCurveTo(20, up ? -60 : 10, 24, -24); g.closePath(); g.fill();
    g.strokeStyle = '#2E3448'; g.lineWidth = 2; for (const k of [-40, -20, 0]) { g.beginPath(); g.moveTo(k + 20, -20); g.lineTo(k, up ? -110 : 56); g.stroke(); }
  }
});
// an eye behind the wire (the other side's observer): lid, iris, a glint
export const eyeTex = (open: number) => ct('eye' + Math.round(open * 4), 256, 128, (g) => {
  g.fillStyle = '#1E1410'; g.fillRect(0, 0, 256, 128);
  g.save(); g.beginPath(); g.ellipse(128, 64, 96, 44 * open + 2, 0, 0, 7); g.clip();
  g.fillStyle = '#F2EEE4'; g.fillRect(0, 0, 256, 128);
  g.fillStyle = '#4A6A8A'; g.beginPath(); g.arc(128, 64, 34, 0, 7); g.fill();
  g.fillStyle = '#0C0A0A'; g.beginPath(); g.arc(128, 64, 15, 0, 7); g.fill();
  g.fillStyle = '#FFFFFF'; g.beginPath(); g.arc(116, 52, 7, 0, 7); g.fill();
  g.restore();
  g.strokeStyle = '#0A0606'; g.lineWidth = 8; g.beginPath(); g.ellipse(128, 64, 96, 44 * open + 2, 0, 0, 7); g.stroke();
});
// painted wire mesh: a square weave with a bark paint job (alpha cut: the gaps are see-through)
export const meshTex = () => ct('mesh', 256, 256, (g, r) => {
  g.clearRect(0, 0, 256, 256);
  for (let i = 0; i <= 256; i += 16) { g.strokeStyle = r() < 0.5 ? '#5A4E42' : '#6E6052'; g.lineWidth = 4; g.beginPath(); g.moveTo(i, 0); g.lineTo(i, 256); g.stroke(); g.beginPath(); g.moveTo(0, i); g.lineTo(256, i); g.stroke(); }
  for (let i = 0; i < 40; i++) { g.fillStyle = r() < 0.5 ? 'rgba(40,32,26,0.9)' : 'rgba(150,136,116,0.9)'; const x = Math.floor(r() * 16) * 16, y = Math.floor(r() * 16) * 16; g.fillRect(x - 3, y - 3, 6 + r() * 10, 6); }
}, { repeat: [1, 1] });
// German camouflage scrim for the guns: a net with strips of painted cloth tied in
export const netTex = () => ct('net', 512, 512, (g, r) => {
  g.clearRect(0, 0, 512, 512);
  g.strokeStyle = '#3A3424'; g.lineWidth = 3; for (let i = 0; i <= 512; i += 24) { g.beginPath(); g.moveTo(i, 0); g.lineTo(i, 512); g.stroke(); g.beginPath(); g.moveTo(0, i); g.lineTo(512, i); g.stroke(); }
  for (let i = 0; i < 260; i++) { g.fillStyle = ['#5C6238', '#4A4A2A', '#7A6A44', '#3A3E26', '#6E7446'][Math.floor(r() * 5)]; g.save(); g.translate(r() * 512, r() * 512); g.rotate(r() * 6); g.fillRect(-18, -6, 30 + r() * 16, 10 + r() * 8); g.restore(); }
});
// soft round puff for smoke and steam, and a hot glow for flames, flares and flashes
export const puffTex = () => ct('puff', 128, 128, (g, r) => {
  for (let i = 0; i < 14; i++) { const x = 64 + (r() - 0.5) * 50, y = 64 + (r() - 0.5) * 44, rr = 20 + r() * 26; const gr = g.createRadialGradient(x, y, 0, x, y, rr); gr.addColorStop(0, 'rgba(255,255,255,0.5)'); gr.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = gr; g.fillRect(0, 0, 128, 128); }
});
export const glowTex = () => ct('glow', 128, 128, (g) => {
  const gr = g.createRadialGradient(64, 64, 0, 64, 64, 64); gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.15, 'rgba(255,255,255,0.75)'); gr.addColorStop(0.4, 'rgba(255,255,255,0.2)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = gr; g.fillRect(0, 0, 128, 128);
});
export const starTex = () => ct('glint', 256, 256, (g) => {
  g.translate(128, 128); const gr = g.createRadialGradient(0, 0, 0, 0, 0, 60); gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = gr; g.fillRect(-128, -128, 256, 256);
  for (const [a, L, w] of [[0, 126, 7], [Math.PI / 2, 126, 7], [Math.PI / 4, 70, 4], [-Math.PI / 4, 70, 4]] as [number, number, number][]) { g.save(); g.rotate(a); const lg = g.createLinearGradient(-L, 0, L, 0); lg.addColorStop(0, 'rgba(255,255,255,0)'); lg.addColorStop(0.5, 'rgba(255,255,255,1)'); lg.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = lg; g.beginPath(); g.moveTo(-L, 0); g.lineTo(0, -w); g.lineTo(L, 0); g.lineTo(0, w); g.closePath(); g.fill(); g.restore(); }
});
// signs: painted boards, chalk on a slate, a stencilled crate
export const boardTex = (key: string, lines: { t: string; size: number; col?: string; font?: string; y: number }[], o: { w?: number; h?: number; bg?: string; chalk?: boolean } = {}) => ct('board_' + key, o.w ?? 512, o.h ?? 256, (g, r) => {
  const w = o.w ?? 512, h = o.h ?? 256;
  g.fillStyle = o.bg ?? (o.chalk ? '#222826' : '#C8B896'); g.fillRect(0, 0, w, h);
  if (!o.chalk) { for (let i = 0; i < 40; i++) { g.strokeStyle = 'rgba(60,40,20,0.18)'; g.lineWidth = 1 + r() * 2; const y = r() * h; g.beginPath(); g.moveTo(0, y); g.lineTo(w, y + (r() - 0.5) * 6); g.stroke(); } blotches(g, r, w, h, 10, 'rgba(60,40,20,1)', 'rgba(255,250,230,1)', [30, 90], 0.2); }
  else { blotches(g, r, w, h, 16, 'rgba(255,255,255,1)', 'rgba(0,0,0,1)', [40, 120], 0.07); }
  for (const L of lines) {
    g.font = `${L.font ?? '900'} ${L.size}px "Open Sans", Arial, sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillStyle = L.col ?? (o.chalk ? 'rgba(240,238,228,0.92)' : '#2A1E14');
    g.fillText(L.t, w / 2 + (r() - 0.5) * 3, L.y);
  }
  g.strokeStyle = 'rgba(30,20,12,0.7)'; g.lineWidth = 8; g.strokeRect(4, 4, w - 8, h - 8);
});
// stars for the night sky
export const starsTex = () => ct('stars', 2048, 1024, (g, r) => {
  g.fillStyle = '#000'; g.fillRect(0, 0, 2048, 1024);
  for (let i = 0; i < 2600; i++) { const s = r(); g.fillStyle = `rgba(255,255,255,${0.25 + 0.75 * s * s})`; g.beginPath(); g.arc(r() * 2048, r() * 700, 0.5 + s * 1.6, 0, 7); g.fill(); }
}, { srgb: true });
// the pencil sketch of the tree (shot 6): one tree; on "twin" the page shows two
export const sketchTex = (two: boolean) => ct('sketch' + (two ? 2 : 1), 512, 640, (g, r) => {
  g.fillStyle = '#EDE4CC'; g.fillRect(0, 0, 512, 640);
  g.strokeStyle = 'rgba(120,140,180,0.35)'; g.lineWidth = 1.5; for (let y = 40; y < 640; y += 26) { g.beginPath(); g.moveTo(20, y); g.lineTo(492, y); g.stroke(); }
  const tree = (cx: number, k: number) => {
    g.strokeStyle = '#2A2622'; g.lineWidth = 3 * k; g.lineCap = 'round';
    g.beginPath(); g.moveTo(cx - 34 * k, 560); g.quadraticCurveTo(cx - 22 * k, 420, cx - 20 * k, 260); g.lineTo(cx - 28 * k, 190); g.lineTo(cx - 12 * k, 230); g.lineTo(cx - 4 * k, 170); g.lineTo(cx + 6 * k, 240); g.lineTo(cx + 18 * k, 200); g.lineTo(cx + 20 * k, 270); g.quadraticCurveTo(cx + 22 * k, 420, cx + 36 * k, 560); g.stroke();
    g.beginPath(); g.moveTo(cx - 20 * k, 330); g.quadraticCurveTo(cx - 70 * k, 300, cx - 96 * k, 250); g.moveTo(cx + 21 * k, 400); g.lineTo(cx + 50 * k, 380); g.moveTo(cx + 20 * k, 290); g.quadraticCurveTo(cx + 50 * k, 270, cx + 64 * k, 220); g.stroke();
    g.lineWidth = 1.5; for (let i = 0; i < 26; i++) { const y = 280 + r() * 270, x = cx + (r() - 0.5) * 30 * k; g.beginPath(); g.moveTo(x, y); g.lineTo(x + (r() - 0.5) * 4, y + 14); g.stroke(); }
    g.beginPath(); g.ellipse(cx - 6 * k, 452, 6 * k, 8 * k, 0, 0, 7); g.stroke();
  };
  if (two) { tree(150, 0.82); tree(362, 0.82); g.font = '700 40px "Caveat", cursive'; g.fillStyle = '#2A2622'; g.textAlign = 'center'; g.fillText('=', 256, 400); g.fillText('N° 2', 362, 610); g.fillText('N° 1', 150, 610); }
  else { tree(256, 1); g.strokeStyle = '#8A2A20'; g.lineWidth = 2; g.beginPath(); g.moveTo(420, 170); g.lineTo(420, 560); g.stroke(); g.font = '700 36px "Caveat", cursive'; g.fillStyle = '#8A2A20'; g.fillText('6,6 m', 440, 380); g.fillStyle = '#2A2622'; g.fillText('noeud', 110, 456); }
});
