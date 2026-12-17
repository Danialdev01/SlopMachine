// Mongol kit for the one body plan (body space 256 x 384, head centre 128,112, r 80; hips at y 300, soles at 432).
// From the references: the deel (a long robe closing over the right side, a standing collar, contrast trim on the overlap,
// a wide silk sash knotted at the side), upturned gutal boots, braided loops behind the ears under the hat,
// Genghis Khan's white felt cap (the Yuan court portrait) given a sable band and red ties as the hero marker,
// fur-brimmed conical hats, an iron bowl helmet with a plume and leather neck guard, lamellar armour of laced plates,
// and the props: the horn-and-sinew recurve bow with rigid ears, a stitched leather flask, the paiza, a belt of bells.
import { CharSpec } from './draw';

export const MLINE = () => '#160C0E';
const hsh = (i: number) => { const x = Math.sin(i * 91.7 + 13.1) * 43758.5; return x - Math.floor(x); };
const shade = (h: string, k: number) => { const n = parseInt(h.slice(1, 7), 16); const c = (v: number) => Math.max(0, Math.min(255, Math.round(v * k))).toString(16).padStart(2, '0'); return '#' + c(n >> 16) + c((n >> 8) & 255) + c(n & 255); };

export const isDeel = (s: CharSpec) => s.outfit === 'deel' || s.outfit === 'lamellar' || s.outfit === 'brocade';

// ---------- the skirt of the robe (inside the body lean transform, before the arms) ----------
export function mongolSkirt(g: CanvasRenderingContext2D, s: CharSpec, L: string) {
  const hem = s.mounted ? 336 : 376;
  const flare = s.mounted ? 44 : 66;
  const sk = () => { g.beginPath(); g.moveTo(84, 258); g.quadraticCurveTo(128 - flare - 4, hem - 30, 128 - flare, hem); g.quadraticCurveTo(128, hem + 12, 128 + flare, hem); g.quadraticCurveTo(128 + flare + 4, hem - 30, 172, 258); g.closePath(); };
  g.fillStyle = s.coat; sk(); g.fill();
  g.save(); sk(); g.clip();
  // cloth: a fine twill and soft vertical folds
  g.strokeStyle = 'rgba(0,0,0,0.08)'; g.lineWidth = 1.4; for (let k = -160; k < 160; k += 5) { g.beginPath(); g.moveTo(40 + k, 250); g.lineTo(40 + k + 140, hem + 20); g.stroke(); }
  g.strokeStyle = 'rgba(20,10,10,0.22)'; g.lineWidth = 3; for (const k of [-34, -12, 14, 38]) { g.beginPath(); g.moveTo(128 + k * 0.6, 280); g.quadraticCurveTo(128 + k * 0.9, 330, 128 + k * 1.25, hem + 6); g.stroke(); }
  if (s.outfit === 'brocade') pattern(g, s.accent, 60, 250, 140, hem - 240);
  if (s.outfit === 'lamellar') lamellae(g, 60, 262, 136, hem - 262 - 18, s.armour ?? '#6A5A44', 0);
  // the overlap edge runs down the wearer's right (screen-left) side, with its contrast trim
  if (s.outfit !== 'lamellar') {
    g.fillStyle = s.trim ?? s.accent; g.beginPath(); g.moveTo(92, 256); g.lineTo(100, 256); g.quadraticCurveTo(96, 320, 128 - flare + 16, hem + 6); g.lineTo(128 - flare + 6, hem + 6); g.quadraticCurveTo(86, 320, 92, 256); g.fill();
    g.fillStyle = s.trim ?? s.accent; g.fillRect(40, hem - 9, 180, 9); // hem band
  }
  // the side slit, and the baked shade across the width
  g.strokeStyle = L; g.lineWidth = 2.5; g.beginPath(); g.moveTo(128 + flare - 8, hem); g.lineTo(128 + flare - 18, hem - 34); g.stroke();
  const sg = g.createLinearGradient(70, 0, 190, 0); sg.addColorStop(0, 'rgba(255,255,255,0)'); sg.addColorStop(0.5, 'rgba(255,255,255,0)'); sg.addColorStop(1, 'rgba(20,12,24,0.32)');
  g.fillStyle = sg; g.fillRect(40, 250, 180, hem);
  g.restore();
  g.strokeStyle = L; g.lineWidth = 7; sk(); g.stroke();
}

const pattern = (g: CanvasRenderingContext2D, col: string, x0: number, y0: number, w: number, h: number) => {
  // cloud-collar roundels in gold thread (the brocade of a commander's robe)
  g.strokeStyle = col; g.lineWidth = 2;
  for (let y = y0 + 12; y < y0 + h; y += 28) for (let x = x0 + ((y / 28) % 2) * 14; x < x0 + w; x += 28) {
    g.beginPath(); g.arc(x, y, 6, 0, 7); g.stroke();
    g.beginPath(); g.moveTo(x - 9, y); g.quadraticCurveTo(x - 9, y - 9, x, y - 9); g.moveTo(x + 9, y); g.quadraticCurveTo(x + 9, y + 9, x, y + 9); g.stroke();
  }
};
const lamellae = (g: CanvasRenderingContext2D, x0: number, y0: number, w: number, h: number, col: string, seed: number) => {
  // rows of small lacquered-leather / iron plates laced in overlapping courses
  for (let r = 0, y = y0; y < y0 + h; r++, y += 13) {
    for (let x = x0 - (r % 2) * 5; x < x0 + w; x += 10) {
      const c = shade(col, 0.85 + 0.3 * hsh(seed + r * 31 + x));
      g.fillStyle = c; g.beginPath(); g.roundRect(x, y, 9, 15, [4, 4, 1, 1]); g.fill();
      g.fillStyle = 'rgba(255,240,210,0.25)'; g.fillRect(x + 1.5, y + 1.5, 2, 9);
    }
    g.fillStyle = 'rgba(20,10,8,0.55)'; g.fillRect(x0 - 6, y + 12, w + 12, 2); // lacing line
    g.fillStyle = '#B03A2A'; for (let x = x0; x < x0 + w; x += 20) g.fillRect(x + 3, y + 11, 3, 4); // red laces
  }
};

// ---------- the bodice of the robe (inside the body clip) ----------
export function mongolBody(g: CanvasRenderingContext2D, s: CharSpec, L: string) {
  if (s.outfit === 'brocade') pattern(g, s.accent, 60, 182, 140, 120);
  if (s.outfit === 'lamellar') {
    lamellae(g, 62, 196, 132, 70, s.armour ?? '#6A5A44', 7);
    // the shoulder guards and a breast disc
    g.fillStyle = '#C8B070'; g.strokeStyle = L; g.lineWidth = 3; g.beginPath(); g.arc(128, 222, 13, 0, 7); g.fill(); g.stroke();
    g.fillStyle = 'rgba(255,255,255,0.5)'; g.beginPath(); g.arc(124, 218, 4, 0, 7); g.fill();
  } else {
    // the overlap flap: from the collar, sweeping to the wearer's right armpit (screen-left), trimmed
    const flap = () => { g.beginPath(); g.moveTo(132, 184); g.quadraticCurveTo(112, 206, 84, 216); g.lineTo(84, 330); g.lineTo(60, 330); g.lineTo(60, 180); g.closePath(); };
    g.fillStyle = shade(s.coat, 1.06); flap(); g.fill();
    g.strokeStyle = s.trim ?? s.accent; g.lineWidth = 8; g.beginPath(); g.moveTo(136, 182); g.quadraticCurveTo(114, 206, 88, 216); g.lineTo(90, 300); g.stroke();
    g.strokeStyle = 'rgba(255,255,255,0.35)'; g.lineWidth = 1.4; g.setLineDash([3, 3]); g.beginPath(); g.moveTo(136, 188); g.quadraticCurveTo(116, 210, 94, 220); g.stroke(); g.setLineDash([]);
    // the knot buttons (tovch) down the flap edge
    g.fillStyle = s.button ?? '#E0B040'; g.strokeStyle = L; g.lineWidth = 1.6;
    for (const [x, y] of [[124, 196], [108, 208], [92, 222]] as [number, number][]) { g.beginPath(); g.arc(x, y, 3.6, 0, 7); g.fill(); g.stroke(); }
  }
  // the sash: a wide band of silk wound round the waist
  const sash = s.sash ?? '#D8902A';
  g.fillStyle = sash; g.fillRect(56, 262, 148, 22);
  g.fillStyle = 'rgba(0,0,0,0.18)'; for (const y of [268, 274, 280]) g.fillRect(56, y, 148, 1.6);
  g.fillStyle = 'rgba(255,255,255,0.25)'; g.fillRect(56, 263, 148, 3);
  g.strokeStyle = L; g.lineWidth = 2.2; g.beginPath(); g.moveTo(56, 262); g.lineTo(204, 262); g.moveTo(56, 284); g.lineTo(204, 284); g.stroke();
}

// ---------- over the body: collar, sash tails, a belt of bells, the paiza, a quiver ----------
export function mongolOver(g: CanvasRenderingContext2D, s: CharSpec, L: string) {
  if (s.quiver) { // a birch-bark quiver on the right hip, fletchings out of the top
    g.fillStyle = '#7A4A26'; g.strokeStyle = L; g.lineWidth = 4; g.beginPath(); g.moveTo(176, 250); g.lineTo(196, 246); g.lineTo(204, 318); g.lineTo(186, 322); g.closePath(); g.fill(); g.stroke();
    g.strokeStyle = '#D8C8A0'; g.lineWidth = 2; for (const y of [262, 284, 306]) { g.beginPath(); g.moveTo(180, y); g.lineTo(200, y - 3); g.stroke(); }
    for (let i = 0; i < 4; i++) { g.fillStyle = i % 2 ? '#F2EEE4' : '#9A3A2A'; g.strokeStyle = L; g.lineWidth = 1.5; g.beginPath(); g.ellipse(180 + i * 5, 238 - (i % 2) * 4, 3, 9, 0.2, 0, 7); g.fill(); g.stroke(); }
  }
  if (s.outfit !== 'lamellar') { // standing collar
    g.fillStyle = s.trim ?? s.accent; g.strokeStyle = L; g.lineWidth = 4;
    g.beginPath(); g.moveTo(100, 186); g.quadraticCurveTo(128, 178, 156, 186); g.lineTo(152, 196); g.quadraticCurveTo(128, 190, 104, 196); g.closePath(); g.fill(); g.stroke();
  }
  // sash tails knotted at the side
  const sash = s.sash ?? '#D8902A';
  g.fillStyle = sash; g.strokeStyle = L; g.lineWidth = 3.5;
  g.beginPath(); g.ellipse(184, 273, 9, 8, 0, 0, 7); g.fill(); g.stroke();
  g.beginPath(); g.moveTo(180, 278); g.quadraticCurveTo(176, 300, 182, 322); g.lineTo(194, 318); g.quadraticCurveTo(190, 298, 190, 278); g.closePath(); g.fill(); g.stroke();
  if (s.bells) { // the express rider's belt hung with bells
    for (let i = 0; i < 7; i++) {
      const x = 66 + i * 21, y = 290 + Math.sin(i * 1.3 + (s.bellPh ?? 0)) * 3;
      g.strokeStyle = L; g.lineWidth = 2; g.beginPath(); g.moveTo(x, 284); g.lineTo(x, y); g.stroke();
      g.fillStyle = '#E8B848'; g.lineWidth = 2.6; g.beginPath(); g.moveTo(x - 6, y + 11); g.quadraticCurveTo(x - 6, y, x, y); g.quadraticCurveTo(x + 6, y, x + 6, y + 11); g.closePath(); g.fill(); g.stroke();
      g.fillStyle = 'rgba(255,255,255,0.6)'; g.beginPath(); g.arc(x - 2, y + 4, 1.6, 0, 7); g.fill();
    }
  }
  if (s.paiza) { // the round iron tablet with silver-inlaid script and a beast-mask top, on a cord
    g.strokeStyle = '#3A2A1A'; g.lineWidth = 2; g.beginPath(); g.moveTo(112, 190); g.lineTo(128, 214); g.lineTo(144, 190); g.stroke();
    g.fillStyle = '#6A5236'; g.strokeStyle = L; g.lineWidth = 3; g.beginPath(); g.ellipse(128, 214, 9, 6, 0, 0, 7); g.fill(); g.stroke();
    g.fillStyle = '#5A4630'; g.beginPath(); g.arc(128, 234, 16, 0, 7); g.fill(); g.stroke();
    g.strokeStyle = '#E6E2D6'; g.lineWidth = 1.8; for (const dx of [-8, -3, 2, 7]) { g.beginPath(); g.moveTo(128 + dx, 224); g.lineTo(128 + dx, 244); g.stroke(); for (let y = 226; y < 244; y += 5) { g.beginPath(); g.moveTo(128 + dx - 1.5, y); g.lineTo(128 + dx + 1.5, y); g.stroke(); } }
  }
}

// ---------- boots: tall felt-lined leather boots with an upturned toe ----------
export function gutal(g: CanvasRenderingContext2D, B: (u: number) => number[], fx: number, fy: number, col: string, L: string, dir = 1) {
  g.lineCap = 'round';
  g.beginPath(); for (let u = 0.5; u <= 1.001; u += 0.04) { const [x, y] = B(u); if (u === 0.5) g.moveTo(x, y); else g.lineTo(x, y); }
  g.strokeStyle = L; g.lineWidth = 19; g.stroke();
  g.strokeStyle = col; g.lineWidth = 13; g.stroke();
  const [tx, ty] = B(0.5); g.strokeStyle = '#E8D8B0'; g.lineWidth = 3; g.beginPath(); g.moveTo(tx - 7, ty + 2); g.lineTo(tx + 7, ty + 2); g.stroke();
  // the foot with its curled toe
  g.fillStyle = col; g.strokeStyle = L; g.lineWidth = 3.5;
  g.beginPath(); g.moveTo(fx - 10 * dir, fy - 8); g.quadraticCurveTo(fx + 8 * dir, fy - 10, fx + 18 * dir, fy - 2); g.quadraticCurveTo(fx + 24 * dir, fy - 6, fx + 22 * dir, fy - 13);
  g.quadraticCurveTo(fx + 30 * dir, fy - 4, fx + 20 * dir, fy + 5); g.lineTo(fx - 12 * dir, fy + 5); g.closePath(); g.fill(); g.stroke();
  g.strokeStyle = '#E8D8B0'; g.lineWidth = 1.6; g.beginPath(); g.moveTo(fx - 6 * dir, fy - 3); g.quadraticCurveTo(fx + 6 * dir, fy - 6, fx + 14 * dir, fy - 1); g.stroke();
}

// ---------- the seated near leg of a rider (thigh forward along the horse, shin down to the stirrup) ----------
export function seatLeg(g: CanvasRenderingContext2D, s: CharSpec, L: string, dir: number) {
  const hx = 126, hy = 296;
  const kx = hx + 54 * dir, ky = 330 + (s.legL ?? 0) * 20;
  const fx = kx - 8 * dir, fy = 412;
  // the deel skirt draped over the thigh: a broad flap from the hip to below the knee, trimmed at its hem
  const flap = () => { g.beginPath(); g.moveTo(hx - 30 * dir, hy - 22); g.quadraticCurveTo(hx + 30 * dir, hy - 18, kx + 18 * dir, ky - 14); g.lineTo(kx + 22 * dir, ky + 20); g.quadraticCurveTo(hx + 20 * dir, ky + 30, hx - 34 * dir, hy + 30); g.closePath(); };
  // the shin: a tall boot from under the flap down to the stirrup
  const B = (u: number) => [kx + (fx - kx) * u, ky + (fy - ky) * u];
  gutal(g, (u) => B(u * 1.1 - 0.1), fx, fy, s.bootCol ?? '#3A2418', L, dir);
  g.fillStyle = s.coat; flap(); g.fill();
  g.save(); flap(); g.clip();
  g.fillStyle = 'rgba(20,10,20,0.22)'; g.fillRect(hx - 60, hy + 14, 160 * dir, 60);
  g.strokeStyle = s.trim ?? '#E3B84A'; g.lineWidth = 9; g.beginPath(); g.moveTo(kx + 20 * dir, ky - 16); g.lineTo(kx + 24 * dir, ky + 22); g.quadraticCurveTo(hx + 20 * dir, ky + 32, hx - 36 * dir, hy + 32); g.stroke();
  g.strokeStyle = 'rgba(20,10,20,0.3)'; g.lineWidth = 2.5; for (const k of [0.3, 0.55]) { g.beginPath(); g.moveTo(hx + (kx - hx) * k, hy - 10 + 20 * k); g.quadraticCurveTo(hx + (kx - hx) * k + 4 * dir, hy + 20, hx + (kx - hx) * k - 2 * dir, ky + 22); g.stroke(); }
  g.restore();
  g.strokeStyle = L; g.lineWidth = 6; flap(); g.stroke();
  // the stirrup: an iron loop under the boot on its leather
  g.strokeStyle = '#2A2422'; g.lineWidth = 3; g.beginPath(); g.moveTo(fx + 2 * dir, fy - 30); g.lineTo(fx + 2 * dir, fy - 4); g.stroke();
  g.strokeStyle = '#8A8478'; g.lineWidth = 3.5; g.beginPath(); g.ellipse(fx + 4 * dir, fy + 2, 13, 6, 0, 0, 7); g.stroke();
}

// ---------- braided loops behind the ears (men, under the hat) ----------
export function braids(g: CanvasRenderingContext2D, s: CharSpec, hx: number, hy: number, L: string) {
  const col = s.hairCol ?? '#1E1614';
  for (const k of [-1, 1]) {
    g.fillStyle = col; g.strokeStyle = L; g.lineWidth = 4;
    g.beginPath(); g.ellipse(hx + k * 84, hy + 12, 11, 22, k * 0.25, 0, 7); g.fill(); g.stroke();
    g.fillStyle = 'rgba(255,255,255,0.12)'; g.beginPath(); g.ellipse(hx + k * 86, hy + 6, 4, 10, k * 0.25, 0, 7); g.fill();
    g.strokeStyle = 'rgba(0,0,0,0.5)'; g.lineWidth = 1.6; for (const d of [-10, 0, 10]) { g.beginPath(); g.moveTo(hx + k * 78, hy + 12 + d); g.lineTo(hx + k * 90, hy + 10 + d); g.stroke(); }
  }
}

// ---------- hats ----------
export function mongolHat(g: CanvasRenderingContext2D, s: CharSpec, hx: number, hy: number, L: string) {
  const hc = s.hatCol ?? '#8A2A22';
  if (s.hat === 'khan') {
    // the white felt cap: a soft rounded crown, a band of dark sable, a red silk knob and two red ties down the back
    g.fillStyle = '#B02A22'; g.strokeStyle = L; g.lineWidth = 4;
    for (const k of [-1, 1]) { g.beginPath(); g.moveTo(hx + k * 70, hy - 54); g.quadraticCurveTo(hx + k * 98, hy - 20, hx + k * 92, hy + 24); g.lineTo(hx + k * 80, hy + 22); g.quadraticCurveTo(hx + k * 84, hy - 20, hx + k * 60, hy - 50); g.closePath(); g.fill(); g.stroke(); }
    const crown = () => { g.beginPath(); g.moveTo(hx - 74, hy - 66); g.bezierCurveTo(hx - 82, hy - 176, hx + 82, hy - 176, hx + 74, hy - 66); g.closePath(); };
    g.fillStyle = '#F4EFE4'; crown(); g.fill();
    g.save(); crown(); g.clip();
    g.strokeStyle = 'rgba(160,150,130,0.35)'; g.lineWidth = 2.5; for (const k of [-40, -14, 14, 40]) { g.beginPath(); g.moveTo(hx + k * 1.4, hy - 66); g.quadraticCurveTo(hx + k * 0.8, hy - 120, hx + k * 0.3, hy - 150); g.stroke(); }
    const cg = g.createLinearGradient(hx - 60, hy - 150, hx + 70, hy - 70); cg.addColorStop(0, 'rgba(255,255,255,0.3)'); cg.addColorStop(0.55, 'rgba(255,255,255,0)'); cg.addColorStop(1, 'rgba(90,80,100,0.35)'); g.fillStyle = cg; g.fillRect(hx - 90, hy - 180, 180, 120);
    g.restore(); g.lineWidth = 6.5; crown(); g.stroke();
    fur(g, hx, hy - 62, 88, 17, '#3A2A1E', L);
    g.fillStyle = '#C8302A'; g.strokeStyle = L; g.lineWidth = 4; g.beginPath(); g.arc(hx, hy - 158, 11, 0, 7); g.fill(); g.stroke();
    g.fillStyle = '#E0B040'; g.beginPath(); g.arc(hx, hy - 158, 4, 0, 7); g.fill();
    return true;
  }
  if (s.hat === 'mongol') {
    // a conical crown with an upturned fur brim, a knob, coloured ribbons behind
    g.fillStyle = s.ribbon ?? '#C8302A'; g.strokeStyle = L; g.lineWidth = 3.5;
    g.beginPath(); g.moveTo(hx + 50, hy - 72); g.quadraticCurveTo(hx + 96, hy - 50, hx + 104, hy - 4); g.lineTo(hx + 92, hy - 2); g.quadraticCurveTo(hx + 84, hy - 44, hx + 44, hy - 64); g.closePath(); g.fill(); g.stroke();
    const crown = () => { g.beginPath(); g.moveTo(hx - 64, hy - 70); g.quadraticCurveTo(hx - 50, hy - 150, hx, hy - 176); g.quadraticCurveTo(hx + 50, hy - 150, hx + 64, hy - 70); g.closePath(); };
    g.fillStyle = hc; crown(); g.fill();
    g.save(); crown(); g.clip();
    g.strokeStyle = shade(hc, 0.72); g.lineWidth = 3; for (const k of [-30, 0, 30]) { g.beginPath(); g.moveTo(hx + k * 1.6, hy - 70); g.lineTo(hx + k * 0.15, hy - 172); g.stroke(); }
    const cg = g.createLinearGradient(hx - 60, hy - 150, hx + 70, hy - 70); cg.addColorStop(0, 'rgba(255,255,255,0.22)'); cg.addColorStop(0.55, 'rgba(255,255,255,0)'); cg.addColorStop(1, 'rgba(20,10,20,0.35)'); g.fillStyle = cg; g.fillRect(hx - 90, hy - 180, 180, 120);
    g.restore(); g.lineWidth = 6; crown(); g.stroke();
    fur(g, hx, hy - 66, 92, 20, s.furCol ?? '#6A4A2E', L);
    g.fillStyle = '#E0B040'; g.strokeStyle = L; g.lineWidth = 3.5; g.beginPath(); g.arc(hx, hy - 178, 8, 0, 7); g.fill(); g.stroke();
    return true;
  }
  if (s.hat === 'helmM') {
    // the iron bowl helmet: tall pointed bowl in riveted segments, a brow band, a spike with a red tassel, a leather neck guard
    g.fillStyle = '#4A3A2A'; g.strokeStyle = L; g.lineWidth = 4;
    g.beginPath(); g.moveTo(hx - 92, hy - 64); g.lineTo(hx - 104, hy + 6); g.lineTo(hx - 80, hy + 8); g.lineTo(hx - 74, hy - 50); g.closePath(); g.fill(); g.stroke();
    g.beginPath(); g.moveTo(hx + 92, hy - 64); g.lineTo(hx + 104, hy + 6); g.lineTo(hx + 80, hy + 8); g.lineTo(hx + 74, hy - 50); g.closePath(); g.fill(); g.stroke();
    g.strokeStyle = '#B03A2A'; g.lineWidth = 2; for (const k of [-1, 1]) for (const y of [-40, -20, -2]) { g.beginPath(); g.moveTo(hx + k * 82, hy + y); g.lineTo(hx + k * 98, hy + y); g.stroke(); }
    const bowl = () => { g.beginPath(); g.moveTo(hx - 80, hy - 64); g.bezierCurveTo(hx - 84, hy - 140, hx - 20, hy - 176, hx, hy - 186); g.bezierCurveTo(hx + 20, hy - 176, hx + 84, hy - 140, hx + 80, hy - 64); g.closePath(); };
    g.fillStyle = s.hatCol ?? '#6E6A66'; bowl(); g.fill();
    g.save(); bowl(); g.clip();
    const hg = g.createLinearGradient(hx - 70, hy - 170, hx + 80, hy - 70); hg.addColorStop(0, 'rgba(255,255,255,0.45)'); hg.addColorStop(0.45, 'rgba(255,255,255,0.05)'); hg.addColorStop(1, 'rgba(10,10,20,0.45)'); g.fillStyle = hg; g.fillRect(hx - 90, hy - 190, 180, 130);
    g.strokeStyle = 'rgba(20,16,14,0.6)'; g.lineWidth = 2.5; for (const k of [-44, -15, 15, 44]) { g.beginPath(); g.moveTo(hx + k * 1.6, hy - 64); g.quadraticCurveTo(hx + k * 0.9, hy - 130, hx, hy - 184); g.stroke(); }
    g.fillStyle = '#C8A050'; for (const k of [-44, -15, 15, 44]) for (const y of [-80, -110]) { g.beginPath(); g.arc(hx + k * (y === -80 ? 1.45 : 1.05), hy + y, 2.6, 0, 7); g.fill(); }
    g.restore(); g.lineWidth = 6; bowl(); g.stroke();
    g.fillStyle = '#B8903A'; g.lineWidth = 4; g.beginPath(); g.roundRect(hx - 84, hy - 72, 168, 14, 5); g.fill(); g.stroke();
    g.strokeStyle = L; g.lineWidth = 5; g.beginPath(); g.moveTo(hx, hy - 186); g.lineTo(hx, hy - 206); g.stroke();
    g.fillStyle = '#C0302A'; g.lineWidth = 3; g.beginPath(); g.moveTo(hx, hy - 204); g.quadraticCurveTo(hx - 26, hy - 196, hx - 34, hy - 168); g.quadraticCurveTo(hx - 12, hy - 182, hx, hy - 196); g.quadraticCurveTo(hx + 12, hy - 182, hx + 34, hy - 168); g.quadraticCurveTo(hx + 26, hy - 196, hx, hy - 204); g.fill(); g.stroke();
    return true;
  }
  if (s.hat === 'scarfM') { // a married herder woman's headscarf, knotted at the nape, with a coral-bead band
    const kp = () => { g.beginPath(); g.moveTo(hx - 86, hy - 8); g.bezierCurveTo(hx - 96, hy - 140, hx + 96, hy - 140, hx + 86, hy - 8); g.quadraticCurveTo(hx + 64, hy - 60, hx, hy - 62); g.quadraticCurveTo(hx - 64, hy - 60, hx - 86, hy - 8); g.closePath(); };
    g.fillStyle = hc; kp(); g.fill(); g.save(); kp(); g.clip();
    g.fillStyle = 'rgba(255,240,200,0.55)'; for (let i = 0; i < 40; i++) { g.beginPath(); g.arc(hx - 90 + hsh(i) * 180, hy - 130 + hsh(i + 40) * 120, 2.4, 0, 7); g.fill(); }
    g.restore(); g.strokeStyle = L; g.lineWidth = 6.5; kp(); g.stroke();
    g.fillStyle = '#D8503A'; g.lineWidth = 1.5; for (let i = 0; i <= 12; i++) { const u = i / 12, x = hx - 72 + u * 144, y = hy - 58 - Math.sin(u * Math.PI) * 6; g.beginPath(); g.arc(x, y, 4, 0, 7); g.fill(); g.stroke(); }
    return true;
  }
  return false;
}
const fur = (g: CanvasRenderingContext2D, cx: number, cy: number, rx: number, h: number, col: string, L: string) => {
  const p = () => { g.beginPath(); g.moveTo(cx - rx, cy + h * 0.35); for (let i = 0; i <= 24; i++) { const u = i / 24, x = cx - rx + u * rx * 2, y = cy - h * 0.6 - Math.sin(u * Math.PI) * 8 + (i % 2 ? -4 : 2); g.lineTo(x, y); } g.lineTo(cx + rx, cy + h * 0.35); g.quadraticCurveTo(cx, cy + h * 0.8, cx - rx, cy + h * 0.35); g.closePath(); };
  g.fillStyle = col; p(); g.fill();
  g.save(); p(); g.clip();
  for (let i = 0; i < 90; i++) { const x = cx - rx + hsh(i) * rx * 2, y = cy - h + hsh(i + 90) * h * 1.6; g.strokeStyle = i % 3 ? 'rgba(255,240,210,0.22)' : 'rgba(0,0,0,0.3)'; g.lineWidth = 1.6; g.beginPath(); g.moveTo(x, y); g.lineTo(x + 2, y - 6); g.stroke(); }
  const fg = g.createLinearGradient(0, cy - h, 0, cy + h); fg.addColorStop(0, 'rgba(255,255,255,0.18)'); fg.addColorStop(1, 'rgba(0,0,0,0.35)'); g.fillStyle = fg; g.fillRect(cx - rx - 5, cy - h - 10, rx * 2 + 10, h * 2 + 10);
  g.restore(); g.strokeStyle = L; g.lineWidth = 5.5; p(); g.stroke();
};

// ---------- props (drawn behind the mitten at x, y) ----------
export function mongolProp(g: CanvasRenderingContext2D, p: string, x: number, y: number, side: 1 | -1, L: string): boolean {
  switch (p) {
    case 'bow': {
      // held upright by the grip: the horn-and-sinew limbs, a bark wrap, long rigid ears angled forward, string bridges
      const bx = x + side * 4, top = y - 150, bot = y + 150;
      const lim = (k: number) => { const ys = k < 0 ? top : bot; return [[bx, y], [bx - side * 26, y + k * 60], [bx - side * 20, y + k * 112], [bx + side * 10, ys]]; };
      for (const k of [-1, 1]) {
        const P = lim(k);
        g.strokeStyle = L; g.lineWidth = 15; g.beginPath(); g.moveTo(P[0][0], P[0][1]); g.bezierCurveTo(P[1][0], P[1][1], P[2][0], P[2][1], P[3][0], P[3][1]); g.stroke();
        g.strokeStyle = '#B8743A'; g.lineWidth = 9; g.stroke();
        g.strokeStyle = '#E8D8A8'; g.lineWidth = 3; g.beginPath(); g.moveTo(P[0][0] - side * 2, P[0][1]); g.bezierCurveTo(P[1][0] - side * 3, P[1][1], P[2][0] - side * 3, P[2][1], P[3][0] - side * 2, P[3][1]); g.stroke();
        // the ear (siyah) and its string bridge
        g.strokeStyle = L; g.lineWidth = 9; g.beginPath(); g.moveTo(P[3][0], P[3][1]); g.lineTo(P[3][0] + side * 22, P[3][1] + k * 26); g.stroke();
        g.strokeStyle = '#6A4428'; g.lineWidth = 5; g.stroke();
        g.fillStyle = '#E8DCC0'; g.strokeStyle = L; g.lineWidth = 2; g.beginPath(); g.roundRect(P[3][0] - 4, P[3][1] - 3, 8, 6, 2); g.fill(); g.stroke();
      }
      g.strokeStyle = '#F2EAD6'; g.lineWidth = 2; g.beginPath(); g.moveTo(bx + side * 32, top + 26 * -1 + 0); g.lineTo(bx + side * 32, bot + 26); g.stroke();
      g.fillStyle = '#4A2A18'; g.strokeStyle = L; g.lineWidth = 3; g.beginPath(); g.roundRect(bx - 8, y - 16, 16, 32, 5); g.fill(); g.stroke();
      return true;
    }
    case 'flask': { // a stitched leather flask (khukhuur) with a wooden stopper, sloshing
      const cx = x + side * 6, cy = y + 34;
      g.fillStyle = '#7A4A28'; g.strokeStyle = L; g.lineWidth = 5;
      g.beginPath(); g.moveTo(cx - 6, cy - 34); g.quadraticCurveTo(cx - 34, cy - 4, cx - 30, cy + 26); g.quadraticCurveTo(cx, cy + 44, cx + 30, cy + 26); g.quadraticCurveTo(cx + 34, cy - 4, cx + 6, cy - 34); g.closePath(); g.fill(); g.stroke();
      g.strokeStyle = '#E8D0A0'; g.lineWidth = 1.8; g.setLineDash([3, 3]); g.beginPath(); g.moveTo(cx - 24, cy + 4); g.quadraticCurveTo(cx, cy - 20, cx + 24, cy + 4); g.moveTo(cx - 26, cy + 22); g.quadraticCurveTo(cx, cy + 34, cx + 26, cy + 22); g.stroke(); g.setLineDash([]);
      g.fillStyle = 'rgba(255,230,190,0.3)'; g.beginPath(); g.ellipse(cx - 12, cy + 4, 6, 12, 0.3, 0, 7); g.fill();
      g.fillStyle = '#C8A060'; g.strokeStyle = L; g.lineWidth = 3; g.beginPath(); g.roundRect(cx - 7, cy - 46, 14, 14, 3); g.fill(); g.stroke();
      return true;
    }
    case 'spear': {
      g.strokeStyle = L; g.lineWidth = 9; g.beginPath(); g.moveTo(x, y + 110); g.lineTo(x + side * 8, y - 230); g.stroke();
      g.strokeStyle = '#8A6038'; g.lineWidth = 5; g.stroke();
      g.fillStyle = '#C8CCD2'; g.strokeStyle = L; g.lineWidth = 3.5; g.beginPath(); g.moveTo(x + side * 8, y - 290); g.quadraticCurveTo(x + side * 20, y - 250, x + side * 9, y - 228); g.quadraticCurveTo(x - side * 4, y - 250, x + side * 8, y - 290); g.fill(); g.stroke();
      g.fillStyle = '#C0302A'; g.lineWidth = 2.5; g.beginPath(); g.moveTo(x + side * 8, y - 228); g.quadraticCurveTo(x - side * 14, y - 200, x - side * 6, y - 176); g.lineTo(x + side * 22, y - 178); g.quadraticCurveTo(x + side * 26, y - 204, x + side * 8, y - 228); g.fill(); g.stroke();
      return true;
    }
    case 'torch': {
      g.strokeStyle = L; g.lineWidth = 10; g.beginPath(); g.moveTo(x, y + 30); g.lineTo(x + side * 6, y - 70); g.stroke();
      g.strokeStyle = '#6A4428'; g.lineWidth = 6; g.stroke();
      g.fillStyle = '#3A2A1A'; g.strokeStyle = L; g.lineWidth = 3; g.beginPath(); g.roundRect(x + side * 6 - 9, y - 86, 18, 20, 4); g.fill(); g.stroke();
      const fl = (r: number, c: string) => { g.fillStyle = c; g.beginPath(); g.moveTo(x + side * 6 - r, y - 84); g.quadraticCurveTo(x + side * 6 - r, y - 84 - r * 1.6, x + side * 6 + 2, y - 84 - r * 3); g.quadraticCurveTo(x + side * 6 + r, y - 84 - r * 1.5, x + side * 6 + r, y - 84); g.closePath(); g.fill(); };
      fl(20, '#E8641E'); fl(13, '#FFB43A'); fl(7, '#FFF2B0');
      return true;
    }
    case 'scrollM': {
      g.fillStyle = '#F2E6C8'; g.strokeStyle = L; g.lineWidth = 4; g.beginPath(); g.roundRect(x - 14, y - 62, 28, 74, 6); g.fill(); g.stroke();
      g.fillStyle = '#B02A22'; g.beginPath(); g.arc(x, y - 22, 9, 0, 7); g.fill(); g.stroke();
      g.strokeStyle = '#7A5A3A'; g.lineWidth = 2; for (const yy of [-52, -6, 4]) { g.beginPath(); g.moveTo(x - 12, y + yy); g.lineTo(x + 12, y + yy); g.stroke(); }
      return true;
    }
    case 'aaruul': { // a cake of sun-dried milk curd
      g.fillStyle = '#F4EEDC'; g.strokeStyle = L; g.lineWidth = 4; g.beginPath(); g.roundRect(x - 18, y - 30, 36, 26, 7); g.fill(); g.stroke();
      g.fillStyle = 'rgba(180,160,120,0.5)'; for (let i = 0; i < 8; i++) { g.beginPath(); g.arc(x - 12 + hsh(i) * 24, y - 26 + hsh(i + 7) * 18, 1.8, 0, 7); g.fill(); }
      return true;
    }
    case 'silk': { // a bolt of patterned silk
      g.fillStyle = '#2E5AA8'; g.strokeStyle = L; g.lineWidth = 4; g.beginPath(); g.roundRect(x - 40, y - 34, 80, 30, 10); g.fill(); g.stroke();
      g.strokeStyle = '#E0B040'; g.lineWidth = 2; for (let k = -30; k <= 30; k += 12) { g.beginPath(); g.arc(x + k, y - 19, 4, 0, 7); g.stroke(); }
      g.fillStyle = '#E8C878'; g.beginPath(); g.ellipse(x + 40, y - 19, 7, 15, 0, 0, 7); g.fill(); g.stroke();
      return true;
    }
    case 'ingot': { // a silver boat-shaped ingot
      g.fillStyle = '#D8DCE2'; g.strokeStyle = L; g.lineWidth = 4; g.beginPath(); g.moveTo(x - 30, y - 30); g.quadraticCurveTo(x, y - 14, x + 30, y - 30); g.quadraticCurveTo(x + 22, y - 2, x, y - 2); g.quadraticCurveTo(x - 22, y - 2, x - 30, y - 30); g.closePath(); g.fill(); g.stroke();
      g.fillStyle = '#FFFFFF'; g.beginPath(); g.ellipse(x - 8, y - 14, 6, 3, 0, 0, 7); g.fill();
      return true;
    }
    case 'whip': {
      g.strokeStyle = L; g.lineWidth = 8; g.beginPath(); g.moveTo(x, y + 10); g.lineTo(x + side * 30, y - 60); g.stroke(); g.strokeStyle = '#7A4A26'; g.lineWidth = 4; g.stroke();
      g.strokeStyle = L; g.lineWidth = 3; g.beginPath(); g.moveTo(x + side * 30, y - 60); g.quadraticCurveTo(x + side * 60, y - 70, x + side * 66, y - 30); g.stroke();
      return true;
    }
    case 'figure': { // the general's little carved khan, white cap and all
      g.fillStyle = '#D8C8A0'; g.strokeStyle = L; g.lineWidth = 3; g.beginPath(); g.roundRect(x - 9, y - 40, 18, 30, 4); g.fill(); g.stroke();
      g.fillStyle = '#F4EFE4'; g.beginPath(); g.arc(x, y - 48, 10, 0, 7); g.fill(); g.stroke();
      return true;
    }
  }
  return false;
}

// ---------- a long narrow chin beard (Genghis in the Yuan portrait): hangs from under the jaw over the collar ----------
export function chinBeard(g: CanvasRenderingContext2D, s: CharSpec, hx: number, hy: number, hr: number, L: string) {
  const col = s.beard ?? '#3A2A22', y0 = hy + hr * 0.6;
  const shape = () => { g.beginPath(); g.moveTo(hx - 30, y0); g.quadraticCurveTo(hx - 30, hy + hr + 40, hx - 6, hy + hr + 74); g.quadraticCurveTo(hx + 2, hy + hr + 84, hx + 6, hy + hr + 70); g.quadraticCurveTo(hx + 30, hy + hr + 40, hx + 30, y0); g.closePath(); };
  g.fillStyle = col; shape(); g.fill();
  g.save(); shape(); g.clip();
  g.strokeStyle = 'rgba(255,255,255,0.22)'; g.lineWidth = 2.2;
  for (const dx of [-16, -6, 4, 14]) { g.beginPath(); g.moveTo(hx + dx, hy + hr - 4); g.quadraticCurveTo(hx + dx * 0.6 + 3, hy + hr + 30, hx + dx * 0.2, hy + hr + 66); g.stroke(); }
  g.fillStyle = 'rgba(0,0,0,0.25)'; g.fillRect(hx + 4, y0, 30, 120);
  g.restore();
  g.strokeStyle = L; g.lineWidth = 5.5; shape(); g.stroke();
}