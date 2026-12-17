// More surfaces, and the material factory: every object gets a painted colour map AND a bump map drawn from it, so seams,
// grain, rivets, weave and chips catch the low sun. Materials are cached by key.
import * as THREE from 'three';
import { ct, plankTex } from './tex2';

const blot = (g: CanvasRenderingContext2D, r: () => number, w: number, h: number, n: number, cols: string[], rad: [number, number], a: number) => {
  for (let i = 0; i < n; i++) {
    const x = r() * w, y = r() * h, rr = rad[0] + r() * (rad[1] - rad[0]); const gr = g.createRadialGradient(x, y, 0, x, y, rr);
    gr.addColorStop(0, cols[i % cols.length]); gr.addColorStop(1, 'rgba(0,0,0,0)'); g.globalAlpha = a; g.fillStyle = gr; g.fillRect(x - rr, y - rr, rr * 2, rr * 2);
  }
  g.globalAlpha = 1;
};
const dots = (g: CanvasRenderingContext2D, r: () => number, w: number, h: number, n: number, cols: string[], s: [number, number], a: [number, number]) => {
  for (let i = 0; i < n; i++) { g.globalAlpha = a[0] + r() * (a[1] - a[0]); g.fillStyle = cols[i % cols.length]; const z = s[0] + r() * (s[1] - s[0]); g.fillRect(r() * w, r() * h, z, z); }
  g.globalAlpha = 1;
};

// rubble stone walls (the ruined village and church): coursed blocks, mortar, soot, a plaster skin hanging on in patches
export const stoneTex = (key = 'stone', base = '#A29A88') => ct('st_' + key, 1024, 1024, (g, r) => {
  g.fillStyle = '#6E665A'; g.fillRect(0, 0, 1024, 1024);
  for (let y = 0; y < 1024; y += 64) {
    let x = -r() * 80;
    while (x < 1024) {
      const w = 70 + r() * 110, h = 52 + r() * 10; const sh = (r() - 0.5) * 30;
      const c = new THREE.Color(base); c.offsetHSL((r() - 0.5) * 0.03, (r() - 0.5) * 0.08, (r() - 0.5) * 0.16);
      g.fillStyle = '#' + c.getHexString(); g.beginPath(); g.roundRect(x + 3, y + 4, w - 6, h - 4, 10); g.fill();
      const gr = g.createLinearGradient(0, y, 0, y + h); gr.addColorStop(0, 'rgba(255,250,235,0.18)'); gr.addColorStop(1, 'rgba(30,24,18,0.3)'); g.fillStyle = gr; g.fill();
      g.globalAlpha = 0.25; g.fillStyle = '#2A241E'; for (let k = 0; k < 6; k++) g.fillRect(x + r() * w, y + r() * h, 2 + r() * 5, 2); g.globalAlpha = 1;
      x += w + sh * 0;
    }
  }
  blot(g, r, 1024, 1024, 30, ['rgba(20,16,12,1)', 'rgba(230,224,206,1)'], [60, 200], 0.28);
  // soot from the fires, licking up from the window holes
  const sg = g.createLinearGradient(0, 1024, 0, 0); sg.addColorStop(0, 'rgba(20,16,14,0.0)'); sg.addColorStop(0.7, 'rgba(20,16,14,0.25)'); sg.addColorStop(1, 'rgba(20,16,14,0.55)'); g.fillStyle = sg; g.fillRect(0, 0, 1024, 1024);
  for (let i = 0; i < 5; i++) { g.fillStyle = '#C8C0AC'; g.beginPath(); const x = r() * 900, y = r() * 900; g.moveTo(x, y); for (let k = 0; k < 9; k++) g.lineTo(x + r() * 180, y + r() * 160); g.closePath(); g.fill(); }
  dots(g, r, 1024, 1024, 9000, ['#3A342C', '#D0C8B4', '#7A7264'], [1, 3], [0.15, 0.4]);
}, { repeat: [1, 1] });
// red roof tiles, broken
export const tileTex = () => ct('tiles', 512, 512, (g, r) => {
  g.fillStyle = '#3A2018'; g.fillRect(0, 0, 512, 512);
  for (let y = 0; y < 512; y += 32) for (let x = -(y / 32 % 2) * 20; x < 512; x += 40) {
    if (r() < 0.06) continue;
    const c = new THREE.Color('#9A4A32'); c.offsetHSL((r() - 0.5) * 0.03, (r() - 0.5) * 0.1, (r() - 0.5) * 0.14);
    const gr = g.createLinearGradient(0, y, 0, y + 30); gr.addColorStop(0, '#' + c.getHexString()); gr.addColorStop(1, '#5A2A1C'); g.fillStyle = gr;
    g.beginPath(); g.roundRect(x + 1, y + 1, 38, 30, [0, 0, 14, 14]); g.fill();
  }
  blot(g, r, 512, 512, 20, ['rgba(40,40,30,1)', 'rgba(140,150,110,1)'], [30, 90], 0.3);
}, { repeat: [1, 1] });
// German field-grey gun paint over steel: brush strokes, chipped edges showing bare metal and rust, mud on the lower half
export const gunTex = (key = 'gun', base = '#6A6E58') => ct('gun_' + key, 512, 512, (g, r) => {
  g.fillStyle = base; g.fillRect(0, 0, 512, 512);
  g.globalAlpha = 0.12; for (let i = 0; i < 500; i++) { g.strokeStyle = r() < 0.5 ? '#2E3226' : '#A0A48A'; g.lineWidth = 3 + r() * 5; const x = r() * 512, y = r() * 512; g.beginPath(); g.moveTo(x, y); g.lineTo(x + 30 + r() * 40, y + (r() - 0.5) * 6); g.stroke(); } g.globalAlpha = 1;
  for (let i = 0; i < 90; i++) { const x = r() * 512, y = r() * 512; g.fillStyle = r() < 0.5 ? '#8C8C86' : '#7A4428'; g.beginPath(); for (let k = 0; k < 6; k++) { const a = k * 1.05 + r() * 0.4, d = 2 + r() * 7; k ? g.lineTo(x + Math.cos(a) * d, y + Math.sin(a) * d) : g.moveTo(x + Math.cos(a) * d, y + Math.sin(a) * d); } g.closePath(); g.fill(); }
  const mg = g.createLinearGradient(0, 260, 0, 512); mg.addColorStop(0, 'rgba(70,52,34,0)'); mg.addColorStop(1, 'rgba(70,52,34,0.7)'); g.fillStyle = mg; g.fillRect(0, 0, 512, 512);
  dots(g, r, 512, 512, 3000, ['#2A2C22', '#9A9C88', '#5A4630'], [1, 3], [0.15, 0.4]);
}, { repeat: [1, 1] });
// polished brass (the spyglass): streaks and a dark patina in the scratches
export const brassTex = () => ct('brass', 256, 256, (g, r) => {
  const gr = g.createLinearGradient(0, 0, 0, 256); gr.addColorStop(0, '#8A6A28'); gr.addColorStop(0.35, '#E8C878'); gr.addColorStop(0.5, '#FFF0B8'); gr.addColorStop(0.7, '#C49A48'); gr.addColorStop(1, '#6A4E1E');
  g.fillStyle = gr; g.fillRect(0, 0, 256, 256);
  g.globalAlpha = 0.3; for (let i = 0; i < 300; i++) { g.strokeStyle = r() < 0.5 ? '#5A4218' : '#FFF4D0'; g.lineWidth = 0.6; const y = r() * 256; g.beginPath(); g.moveTo(0, y); g.lineTo(256, y + (r() - 0.5) * 4); g.stroke(); } g.globalAlpha = 1;
  blot(g, r, 256, 256, 10, ['rgba(60,70,40,1)'], [10, 40], 0.3);
});
// tinplate (mess tins, the lunch): dented shine, a printed band
export const tinTex = () => ct('tin', 256, 256, (g, r) => {
  const gr = g.createLinearGradient(0, 0, 256, 0); gr.addColorStop(0, '#6E726E'); gr.addColorStop(0.4, '#D8DCD6'); gr.addColorStop(0.55, '#F4F6F2'); gr.addColorStop(1, '#5E625E'); g.fillStyle = gr; g.fillRect(0, 0, 256, 256);
  g.fillStyle = '#9A3A28'; g.fillRect(0, 96, 256, 64); g.fillStyle = '#E8D8A8'; g.font = '900 34px "Open Sans", Arial'; g.textAlign = 'center'; g.fillText('BOEUF', 128, 140);
  blot(g, r, 256, 256, 14, ['rgba(60,40,20,1)', 'rgba(255,255,255,1)'], [8, 30], 0.3);
});
// heavy canvas (tarps, the balloon envelope, packs): weave, seams, weathering
export const canvasTex = (key = 'canvas', base = '#B8AE92') => ct('cv_' + key, 512, 512, (g, r) => {
  g.fillStyle = base; g.fillRect(0, 0, 512, 512);
  for (let y = 0; y < 512; y += 2) { g.fillStyle = y % 4 ? 'rgba(0,0,0,0.06)' : 'rgba(255,255,255,0.05)'; g.fillRect(0, y, 512, 1); }
  for (let x = 0; x < 512; x += 2) { g.fillStyle = x % 4 ? 'rgba(0,0,0,0.05)' : 'rgba(255,255,255,0.04)'; g.fillRect(x, 0, 1, 512); }
  for (const x of [0, 170, 340]) { g.fillStyle = 'rgba(40,30,20,0.35)'; g.fillRect(x, 0, 3, 512); g.fillStyle = 'rgba(255,250,230,0.25)'; g.fillRect(x + 4, 0, 2, 512); }
  blot(g, r, 512, 512, 40, ['rgba(60,50,36,1)', 'rgba(250,245,230,1)'], [30, 110], 0.22);
}, { repeat: [1, 1] });
// rust and wire (pickets, barbed wire, the rifle's metal)
export const rustTex = () => ct('rust', 256, 256, (g, r) => {
  g.fillStyle = '#5A3A26'; g.fillRect(0, 0, 256, 256);
  blot(g, r, 256, 256, 40, ['rgba(140,70,30,1)', 'rgba(40,28,22,1)', 'rgba(170,100,50,1)'], [8, 40], 0.5);
  dots(g, r, 256, 256, 2500, ['#2A1A12', '#B06A38', '#7A4A30'], [1, 3], [0.2, 0.5]);
}, { repeat: [1, 1] });
// gun-blued steel (rifles, the scope tube)
export const bluedTex = () => ct('blued', 256, 64, (g, r) => {
  const gr = g.createLinearGradient(0, 0, 0, 64); gr.addColorStop(0, '#20242C'); gr.addColorStop(0.4, '#5A6070'); gr.addColorStop(0.55, '#2A2E36'); gr.addColorStop(1, '#14161A'); g.fillStyle = gr; g.fillRect(0, 0, 256, 64);
  dots(g, r, 256, 64, 400, ['#8A6A50', '#101216'], [1, 2], [0.2, 0.5]);
});
// walnut stock
export const stockTex = () => plankTex('stock', '#5A3420', 256, 64);
// rough-sawn timber (tunnel sets, trestles, pickets): pale saw marks, end grain darker, mud splashes
export const timberTex = () => ct('timber', 512, 128, (g, r) => {
  g.fillStyle = '#8A7050'; g.fillRect(0, 0, 512, 128);
  for (let i = 0; i < 90; i++) { g.strokeStyle = r() < 0.5 ? 'rgba(50,34,18,0.35)' : 'rgba(230,206,160,0.22)'; g.lineWidth = 1 + r() * 2.5; const y = r() * 128; g.beginPath(); g.moveTo(0, y); for (let x = 0; x <= 512; x += 32) g.lineTo(x, y + Math.sin(x * 0.03 + i) * 2); g.stroke(); }
  for (let x = 0; x < 512; x += 9) { g.strokeStyle = 'rgba(255,240,210,0.07)'; g.lineWidth = 2; g.beginPath(); g.arc(x, 64, 80, -0.4, 0.4); g.stroke(); }
  blot(g, r, 512, 128, 14, ['rgba(60,44,28,1)', 'rgba(220,200,160,1)'], [15, 50], 0.3);
}, { repeat: [1, 1] });
// pale splintered heartwood (the shattered top, the sawn stump)
export const splinterTex = () => ct('splinter', 256, 512, (g, r) => {
  g.fillStyle = '#C8B898'; g.fillRect(0, 0, 256, 512);
  for (let i = 0; i < 140; i++) { g.strokeStyle = r() < 0.6 ? 'rgba(90,70,48,0.45)' : 'rgba(250,240,220,0.4)'; g.lineWidth = 1 + r() * 3; const x = r() * 256; g.beginPath(); g.moveTo(x, 0); for (let y = 0; y <= 512; y += 32) g.lineTo(x + (r() - 0.5) * 5, y); g.stroke(); }
  blot(g, r, 256, 512, 16, ['rgba(60,44,30,1)'], [20, 60], 0.3);
});
// tree rings for the sawn stump top
export const ringsTex = () => ct('rings', 256, 256, (g, r) => {
  g.fillStyle = '#C8AA80'; g.fillRect(0, 0, 256, 256);
  for (let k = 120; k > 4; k -= 3 + r() * 4) { g.strokeStyle = `rgba(110,74,40,${0.25 + r() * 0.35})`; g.lineWidth = 1 + r() * 1.5; g.beginPath(); g.ellipse(128 + (r() - 0.5) * 4, 128 + (r() - 0.5) * 4, k, k * 0.96, 0, 0, 7); g.stroke(); }
  g.strokeStyle = 'rgba(60,40,20,0.7)'; g.lineWidth = 2; for (let i = 0; i < 6; i++) { const a = r() * 6.28; g.beginPath(); g.moveTo(128, 128); g.lineTo(128 + Math.cos(a) * 110, 128 + Math.sin(a) * 110); g.stroke(); }
  g.fillStyle = 'rgba(40,24,12,0.8)'; g.beginPath(); g.arc(128, 128, 120, 0, 7); g.lineWidth = 14; g.strokeStyle = '#4A3424'; g.stroke();
});
// packed earth floor (the barn) and the bare clay of the tunnel walls
export const clayTex = () => ct('clay', 512, 512, (g, r) => {
  g.fillStyle = '#7A6048'; g.fillRect(0, 0, 512, 512);
  blot(g, r, 512, 512, 60, ['rgba(50,36,24,1)', 'rgba(170,140,104,1)'], [20, 80], 0.35);
  for (let i = 0; i < 80; i++) { g.strokeStyle = 'rgba(40,28,18,0.4)'; g.lineWidth = 2; const x = r() * 512, y = r() * 512; g.beginPath(); g.moveTo(x, y); g.lineTo(x + (r() - 0.5) * 30, y + 4 + r() * 14); g.stroke(); } // pick marks
  dots(g, r, 512, 512, 5000, ['#3A2A1C', '#B8A080', '#D8D0BC'], [1, 4], [0.15, 0.45]);
}, { repeat: [1, 1] });
// a hessian sandbag face in German grey-green (their parapet)
export const sackGTex = () => ct('sackG', 256, 256, (g, r) => {
  g.fillStyle = '#8A8A70'; g.fillRect(0, 0, 256, 256);
  for (let y = 0; y < 256; y += 3) { g.fillStyle = y % 6 ? 'rgba(50,50,30,0.2)' : 'rgba(240,240,210,0.1)'; g.fillRect(0, y, 256, 1.4); }
  for (let x = 0; x < 256; x += 3) { g.fillStyle = x % 6 ? 'rgba(50,50,30,0.16)' : 'rgba(240,240,210,0.08)'; g.fillRect(x, 0, 1.4, 256); }
  blot(g, r, 256, 256, 26, ['rgba(50,46,30,1)', 'rgba(200,200,170,1)'], [20, 70], 0.3);
  dots(g, r, 256, 256, 900, ['#4A4630', '#C8C8A8'], [1, 3], [0.15, 0.4]);
});

// ---------- the material factory ----------
const MATS = new Map<string, THREE.Material>();
export type MO = { rough?: number; metal?: number; bump?: number; color?: string; rep?: [number, number]; side?: THREE.Side; alpha?: number; emissive?: string; emi?: number; vc?: boolean; transparent?: boolean; opacity?: number; env?: number; noBump?: boolean; wire?: boolean; emiMap?: boolean };
export const tm = (key: string, tex: THREE.Texture | null, o: MO = {}) => {
  const k = key + JSON.stringify(o);
  let m = MATS.get(k) as THREE.MeshStandardMaterial | undefined;
  if (m) return m;
  let map: THREE.Texture | null = null;
  if (tex) {
    map = o.rep ? tex.clone() : tex;
    if (o.rep) { map.wrapS = map.wrapT = THREE.RepeatWrapping; map.repeat.set(o.rep[0], o.rep[1]); map.needsUpdate = true; }
  }
  m = new THREE.MeshStandardMaterial({
    map, bumpMap: map && !o.noBump ? map : null, bumpScale: o.bump ?? 2.2, roughness: o.rough ?? 0.85, metalness: o.metal ?? 0,
    color: o.color ?? '#ffffff', side: o.side ?? THREE.FrontSide, alphaTest: o.alpha ?? 0, vertexColors: !!o.vc,
    transparent: !!o.transparent, opacity: o.opacity ?? 1, emissive: o.emissive ?? '#000000', emissiveIntensity: o.emi ?? 0, envMapIntensity: o.env ?? 1, wireframe: !!o.wire,
  });
  if (o.emiMap && map) m.emissiveMap = map;
  m.name = key; MATS.set(k, m);
  return m;
};
// unlit glow / sprite material
export const gm = (key: string, tex: THREE.Texture, color: string, opacity = 1, additive = true) => {
  opacity = Math.round(opacity * 50) / 50;
  const k = 'g' + key + color + opacity + additive;
  let m = MATS.get(k);
  if (!m) { m = new THREE.MeshBasicMaterial({ map: tex, color, transparent: true, opacity, depthWrite: false, blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending, toneMapped: false, fog: false, side: THREE.DoubleSide }); MATS.set(k, m); }
  return m as THREE.MeshBasicMaterial;
};
