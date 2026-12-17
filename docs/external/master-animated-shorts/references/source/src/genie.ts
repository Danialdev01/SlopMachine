// Costume kit for the one body plan (draw.ts), modelled from period photos:
//  - work clothes: a faded cotton work jacket with a stand collar and patch pockets, an undershirt at the neck, mended with
//    a sun-faded ochre patch and a darker blue one, a rope belt; a soft cotton cap.
//  - a genie of our own design: off-white like everyone, a crimson bolero vest edged in gold over a bare chest, a violet
//    sash, gold cuffs and a hoop earring, a wrapped turban with an emerald brooch and a white plume; a goatee and a curled
//    mustache; below the waist a curl of violet smoke instead of legs.
//  - a closed stand-collar suit (five buttons, four pockets) with a flat-top haircut.
//  - an olive service uniform: red collar tabs, brass buttons, a belt with a star buckle, an oversized peaked cap with a
//    red band and star.
// Props: a brass oil lamp (slipper body, long spout, hinged lid with a finial, ring handle, three jewels set in the
// shoulder), a gold pocket watch, three raised fingers, an iron ladle, an armful of banded cash bricks, binoculars.
import type { CharSpec } from './draw';

type G = CanvasRenderingContext2D;
export const isKit = (s: CharSpec) => s.outfit === 'worker' || s.outfit === 'genie' || s.outfit === 'mao' || s.outfit === 'kpa';
const shade = (h: string, k: number) => { const n = parseInt(h.slice(1, 7), 16); const c = (v: number) => Math.max(0, Math.min(255, Math.round(v * k))).toString(16).padStart(2, '0'); return '#' + c(n >> 16) + c((n >> 8) & 255) + c(n & 255); };
const hsh = (i: number) => { const x = Math.sin(i * 91.7 + 13.1) * 43758.5; return x - Math.floor(x); };

// ---------------------------------------------------------------- the genie's smoke tail (instead of legs)
export function kitTail(g: G, s: CharSpec, L: string) {
  if (s.tail === undefined) return;
  const ph = s.tail, col = s.tailCol ?? '#8A62C8';
  const sw = Math.sin(ph * 2.2) * 16, sw2 = Math.sin(ph * 2.2 + 1.3) * 22;
  const tail = () => {
    g.beginPath(); g.moveTo(70, 280);
    g.bezierCurveTo(60, 330, 120 + sw, 340, 104 + sw2 * 0.5, 382);
    g.bezierCurveTo(96 + sw2, 408, 132 + sw2, 432, 150 + sw2 * 1.1, 420);
    g.bezierCurveTo(166 + sw2, 410, 150 + sw2, 396, 140 + sw2 * 0.8, 404);
    g.bezierCurveTo(158 + sw, 380, 180 + sw * 0.6, 340, 188, 280);
    g.closePath();
  };
  g.save(); g.lineJoin = 'round';
  g.fillStyle = col; tail(); g.fill();
  g.save(); tail(); g.clip();
  const gr = g.createLinearGradient(0, 280, 0, 430); gr.addColorStop(0, 'rgba(255,255,255,0.05)'); gr.addColorStop(1, 'rgba(255,230,255,0.4)'); g.fillStyle = gr; g.fillRect(40, 270, 200, 170);
  g.strokeStyle = shade(col, 0.72); g.lineWidth = 3;
  for (let i = 0; i < 4; i++) { const y = 300 + i * 26; g.beginPath(); g.moveTo(80 + i * 6 + sw * (i / 4), y); g.quadraticCurveTo(128 + sw * 0.5, y + 14, 176 - i * 10 + sw * (i / 4), y - 4); g.stroke(); }
  const sg = g.createLinearGradient(80, 0, 190, 0); sg.addColorStop(0, 'rgba(0,0,0,0)'); sg.addColorStop(0.55, 'rgba(0,0,0,0)'); sg.addColorStop(1, 'rgba(40,10,60,0.35)'); g.fillStyle = sg; g.fillRect(40, 270, 200, 170);
  g.restore();
  g.strokeStyle = L; g.lineWidth = 8; tail(); g.stroke();
  // a few loose puffs spinning off the tip
  for (let i = 0; i < 3; i++) { const u = (ph * 0.5 + i / 3) % 1; const x = 150 + sw2 + Math.sin(u * 6 + i) * 18, y = 420 + u * 30, r = 9 * (1 - u) + 3; g.fillStyle = col; g.globalAlpha = 1 - u; g.beginPath(); g.arc(x, y, r, 0, 7); g.fill(); g.lineWidth = 3.5; g.stroke(); g.globalAlpha = 1; }
  g.restore();
}

// ---------------------------------------------------------------- bodies (painted inside the body clip)
export function kitBody(g: G, s: CharSpec, L: string) {
  const dk = shade(s.coat, 0.78), lt = shade(s.coat, 1.12);
  if (s.outfit === 'worker') {
    // the undershirt at the neck, the stand collar
    g.fillStyle = '#EDE6D6'; g.beginPath(); g.moveTo(112, 180); g.lineTo(144, 180); g.lineTo(128, 200); g.closePath(); g.fill();
    g.fillStyle = dk; g.strokeStyle = L; g.lineWidth = 3;
    for (const k of [1, -1]) { const X = (x: number) => (k > 0 ? x : 256 - x); g.beginPath(); g.moveTo(X(98), 182); g.lineTo(X(118), 182); g.lineTo(X(124), 200); g.lineTo(X(106), 204); g.lineTo(X(96), 194); g.closePath(); g.fill(); g.stroke(); }
    // placket and three dark buttons
    g.strokeStyle = L; g.lineWidth = 2.6; g.beginPath(); g.moveTo(130, 200); g.lineTo(128, 300); g.stroke();
    g.fillStyle = '#2A241E'; for (const y of [218, 244, 270]) { g.beginPath(); g.arc(134, y, 4, 0, 7); g.fill(); }
    // two chest patch pockets with flaps, one torn at the corner
    for (const x of [86, 142]) { g.fillStyle = lt; g.beginPath(); g.roundRect(x, 214, 28, 26, 3); g.fill(); g.lineWidth = 2.2; g.stroke(); g.fillStyle = dk; g.beginPath(); g.moveTo(x - 1, 212); g.lineTo(x + 29, 212); g.lineTo(x + 27, 222); g.lineTo(x + 1, 222); g.closePath(); g.fill(); g.stroke(); }
    g.strokeStyle = L; g.lineWidth = 1.6; g.beginPath(); g.moveTo(166, 236); g.lineTo(172, 244); g.stroke();
    // the mends: a sun-faded ochre patch and a darker blue one, stitched round
    for (const [x, y, w, h, c, a] of [[150, 250, 30, 26, '#C9A048', 0.12], [70, 264, 24, 22, '#3C5A82', -0.1]] as [number, number, number, number, string, number][]) {
      g.save(); g.translate(x + w / 2, y + h / 2); g.rotate(a); g.fillStyle = c; g.fillRect(-w / 2, -h / 2, w, h);
      g.strokeStyle = 'rgba(30,24,16,0.7)'; g.lineWidth = 1.4; g.setLineDash([3, 3]); g.strokeRect(-w / 2 + 2.5, -h / 2 + 2.5, w - 5, h - 5); g.setLineDash([]);
      g.strokeStyle = L; g.lineWidth = 2; g.strokeRect(-w / 2, -h / 2, w, h); g.restore();
    }
    // rope belt with a knot
    g.strokeStyle = '#A8885A'; g.lineWidth = 7; g.beginPath(); g.moveTo(60, 284); g.quadraticCurveTo(128, 292, 200, 284); g.stroke();
    g.strokeStyle = 'rgba(60,40,20,0.6)'; g.lineWidth = 1.5; for (let x = 64; x < 196; x += 6) { g.beginPath(); g.moveTo(x, 281); g.lineTo(x + 4, 289); g.stroke(); }
    g.fillStyle = '#A8885A'; g.strokeStyle = L; g.lineWidth = 2; g.beginPath(); g.ellipse(104, 288, 7, 6, 0, 0, 7); g.fill(); g.stroke();
    g.strokeStyle = '#A8885A'; g.lineWidth = 5; g.beginPath(); g.moveTo(102, 292); g.lineTo(96, 312); g.moveTo(108, 292); g.lineTo(110, 314); g.stroke();
    // the faded wash: lighter at the shoulders
    const fg = g.createLinearGradient(0, 178, 0, 240); fg.addColorStop(0, 'rgba(255,255,255,0.14)'); fg.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = fg; g.fillRect(60, 176, 140, 70);
    return;
  }
  if (s.outfit === 'genie') {
    // bare off-white chest; a gold medallion; the crimson bolero vest, gold-edged and dotted; a violet sash at the waist
    g.fillStyle = '#F7F1EA'; g.fillRect(60, 176, 140, 120);
    g.strokeStyle = 'rgba(160,140,150,0.6)'; g.lineWidth = 2.4; g.beginPath(); g.moveTo(108, 222); g.quadraticCurveTo(118, 230, 126, 224); g.moveTo(130, 224); g.quadraticCurveTo(138, 230, 148, 222); g.stroke(); // pecs
    g.strokeStyle = '#E2B13C'; g.lineWidth = 3; g.beginPath(); g.moveTo(108, 186); g.quadraticCurveTo(128, 214, 148, 186); g.stroke();
    g.fillStyle = '#E2B13C'; g.strokeStyle = L; g.lineWidth = 2; g.beginPath(); g.arc(128, 212, 8, 0, 7); g.fill(); g.stroke(); g.fillStyle = '#2E9A6A'; g.beginPath(); g.arc(128, 212, 3.6, 0, 7); g.fill();
    for (const k of [1, -1]) {
      const X = (x: number) => (k > 0 ? x : 256 - x);
      const vest = () => { g.beginPath(); g.moveTo(X(60), 180); g.lineTo(X(104), 182); g.quadraticCurveTo(X(98), 236, X(112), 272); g.lineTo(X(60), 276); g.closePath(); };
      g.fillStyle = s.coat === '#F6EFE6' ? '#B0242E' : s.accent; vest(); g.fill();
      g.save(); vest(); g.clip(); g.fillStyle = 'rgba(240,200,90,0.55)'; for (let i = 0; i < 14; i++) { const x = X(64 + hsh(i) * 40), y = 190 + hsh(i + 7) * 80; g.beginPath(); g.arc(x, y, 2.4, 0, 7); g.fill(); } g.restore();
      g.strokeStyle = '#E2B13C'; g.lineWidth = 5; g.beginPath(); g.moveTo(X(104), 182); g.quadraticCurveTo(X(98), 236, X(112), 272); g.stroke();
      g.strokeStyle = L; g.lineWidth = 2; g.beginPath(); g.moveTo(X(107), 182); g.quadraticCurveTo(X(101), 236, X(115), 272); g.stroke();
    }
    // the sash: violet, wound twice, knotted at the side with a tail
    g.fillStyle = '#6E3FA8'; g.fillRect(60, 268, 140, 30);
    g.strokeStyle = 'rgba(30,10,50,0.45)'; g.lineWidth = 2; for (const y of [276, 286]) { g.beginPath(); g.moveTo(60, y); g.quadraticCurveTo(128, y + 6, 200, y); g.stroke(); }
    g.strokeStyle = L; g.lineWidth = 2.5; g.beginPath(); g.moveTo(60, 268); g.quadraticCurveTo(128, 274, 200, 268); g.stroke();
    g.fillStyle = '#7E4FBA'; g.beginPath(); g.ellipse(160, 282, 10, 9, 0, 0, 7); g.fill(); g.stroke();
    return;
  }
  if (s.outfit === 'mao') {
    g.strokeStyle = 'rgba(255,255,255,0.05)'; g.lineWidth = 1; for (let x = 64; x < 196; x += 7) { g.beginPath(); g.moveTo(x, 176); g.lineTo(x, 300); g.stroke(); } // faint pinstripe
    // the closed stand collar, high and stiff under the chin
    g.fillStyle = dk; g.strokeStyle = L; g.lineWidth = 3; g.beginPath(); g.moveTo(100, 182); g.quadraticCurveTo(128, 176, 156, 182); g.lineTo(153, 200); g.quadraticCurveTo(128, 205, 103, 200); g.closePath(); g.fill(); g.stroke();
    g.strokeStyle = L; g.lineWidth = 2.6; g.beginPath(); g.moveTo(128, 203); g.lineTo(128, 302); g.stroke();
    g.fillStyle = '#26282E'; for (const y of [214, 236, 258, 280]) { g.beginPath(); g.arc(132, y, 4, 0, 7); g.fill(); g.lineWidth = 1.5; g.stroke(); }
    // breast pocket (wearer's left, screen right), two big lower flap pockets
    g.strokeStyle = L; g.lineWidth = 2; g.beginPath(); g.moveTo(146, 222); g.lineTo(168, 220); g.stroke();
    for (const [x, w] of [[78, 34], [144, 34]] as number[][]) { g.fillStyle = dk; g.beginPath(); g.moveTo(x, 262); g.lineTo(x + w, 262); g.lineTo(x + w - 1, 272); g.lineTo(x + 1, 272); g.closePath(); g.fill(); g.lineWidth = 2.2; g.stroke(); }
    g.strokeStyle = 'rgba(255,255,255,0.1)'; g.lineWidth = 3; g.beginPath(); g.moveTo(74, 204); g.quadraticCurveTo(82, 250, 76, 298); g.stroke(); // sheen
    return;
  }  if (s.outfit === 'kpa') {
    g.fillStyle = dk; g.strokeStyle = L; g.lineWidth = 3;
    for (const k of [1, -1]) { const X = (x: number) => (k > 0 ? x : 256 - x); g.beginPath(); g.moveTo(X(98), 182); g.lineTo(X(118), 182); g.lineTo(X(126), 204); g.lineTo(X(106), 210); g.lineTo(X(94), 196); g.closePath(); g.fill(); g.stroke();
      g.fillStyle = '#C42A2E'; g.beginPath(); g.moveTo(X(104), 194); g.lineTo(X(116), 194); g.lineTo(X(118), 203); g.lineTo(X(106), 205); g.closePath(); g.fill(); g.fillStyle = dk; }
    g.fillStyle = '#D8B048'; for (const y of [214, 232, 250, 268]) { g.beginPath(); g.arc(128, y, 3.6, 0, 7); g.fill(); g.lineWidth = 1.4; g.stroke(); }
    for (const x of [88, 142]) { g.fillStyle = dk; g.beginPath(); g.roundRect(x, 214, 26, 9, 2); g.fill(); g.lineWidth = 2; g.stroke(); g.strokeRect(x, 223, 26, 18); }
    g.fillStyle = '#5A3A22'; g.fillRect(60, 274, 136, 11); g.lineWidth = 2; g.strokeRect(60, 274, 136, 11);
    g.fillStyle = '#D8B048'; g.fillRect(120, 271, 16, 17); g.strokeRect(120, 271, 16, 17); g.fillStyle = '#C42A2E'; star5(g, 128, 279.5, 5);
    // shoulder boards
    for (const k of [-1, 1]) { g.fillStyle = '#3E4A2A'; g.beginPath(); g.roundRect(128 + k * 52 - 14, 182, 28, 8, 3); g.fill(); g.lineWidth = 1.6; g.stroke(); }
    return;
  }
}

const star5 = (g: G, x: number, y: number, r: number) => { g.beginPath(); for (let i = 0; i < 10; i++) { const a = -Math.PI / 2 + i * Math.PI / 5, rr = i % 2 ? r * 0.45 : r; i ? g.lineTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr) : g.moveTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr); } g.closePath(); g.fill(); };

// ---------------------------------------------------------------- hats and the flat-top
export function kitHat(g: G, s: CharSpec, hx: number, hy: number, L: string, headClip: () => void) {
  const hc = s.hatCol ?? '#22202a';
  if (s.hat === 'turban') {
    const tb = () => { g.beginPath(); g.moveTo(hx - 86, hy - 40); g.bezierCurveTo(hx - 112, hy - 150, hx + 112, hy - 150, hx + 86, hy - 40); g.quadraticCurveTo(hx, hy - 64, hx - 86, hy - 40); g.closePath(); };
    g.fillStyle = hc; tb(); g.fill();
    g.save(); tb(); g.clip();
    // wraps: diagonal folds, lit on top
    g.strokeStyle = shade(hc, 0.66); g.lineWidth = 4;
    for (let i = 0; i < 6; i++) { g.beginPath(); g.moveTo(hx - 100, hy - 58 - i * 16); g.quadraticCurveTo(hx, hy - 40 - i * 22, hx + 100, hy - 74 - i * 12); g.stroke(); }
    g.strokeStyle = shade(hc, 1.35); g.lineWidth = 2.5;
    for (let i = 0; i < 6; i++) { g.beginPath(); g.moveTo(hx - 96, hy - 64 - i * 16); g.quadraticCurveTo(hx, hy - 46 - i * 22, hx + 96, hy - 80 - i * 12); g.stroke(); }
    const tg = g.createLinearGradient(hx - 90, 0, hx + 90, 0); tg.addColorStop(0, 'rgba(255,240,220,0.15)'); tg.addColorStop(0.6, 'rgba(0,0,0,0)'); tg.addColorStop(1, 'rgba(30,0,20,0.35)'); g.fillStyle = tg; g.fillRect(hx - 120, hy - 160, 240, 130);
    g.restore();
    g.strokeStyle = L; g.lineWidth = 7; tb(); g.stroke();
    // the plume, then the brooch: a gold setting with an emerald
    g.fillStyle = '#FBF7EE'; g.lineWidth = 4; g.beginPath(); g.moveTo(hx + 4, hy - 96); g.bezierCurveTo(hx + 30, hy - 150, hx + 70, hy - 170, hx + 60, hy - 196); g.bezierCurveTo(hx + 44, hy - 168, hx + 12, hy - 140, hx - 4, hy - 98); g.closePath(); g.fill(); g.stroke();
    g.strokeStyle = 'rgba(120,110,120,0.6)'; g.lineWidth = 1.6; for (let i = 0; i < 6; i++) { g.beginPath(); g.moveTo(hx + 8 + i * 8, hy - 110 - i * 14); g.lineTo(hx + 20 + i * 8, hy - 118 - i * 14); g.stroke(); }
    g.fillStyle = '#E2B13C'; g.strokeStyle = L; g.lineWidth = 4; g.beginPath(); g.ellipse(hx, hy - 92, 18, 22, 0, 0, 7); g.fill(); g.stroke();
    g.fillStyle = '#1E9A6A'; g.beginPath(); g.ellipse(hx, hy - 92, 10, 13, 0, 0, 7); g.fill(); g.lineWidth = 2.5; g.stroke();
    g.fillStyle = 'rgba(255,255,255,0.8)'; g.beginPath(); g.arc(hx - 3, hy - 97, 3.2, 0, 7); g.fill();
    return true;
  }
  if (s.hat === 'kimtop') {
    // shaved sides and back, high up to the temples: a dark stubble field on the skin, fading out above the ears
    g.save(); headClip(); g.clip();
    for (const k of [-1, 1]) {
      const sg = g.createLinearGradient(0, hy - 64, 0, hy - 4); sg.addColorStop(0, 'rgba(58,54,60,0.62)'); sg.addColorStop(0.75, 'rgba(58,54,60,0.4)'); sg.addColorStop(1, 'rgba(58,54,60,0)');
      g.fillStyle = sg; g.beginPath(); g.moveTo(hx + k * 44, hy - 78); g.quadraticCurveTo(hx + k * 100, hy - 70, hx + k * 100, hy - 4); g.lineTo(hx + k * 82, hy - 6); g.quadraticCurveTo(hx + k * 74, hy - 40, hx + k * 46, hy - 58); g.closePath(); g.fill();
    }
    g.fillStyle = 'rgba(30,28,32,0.22)'; for (let i = 0; i < 40; i++) { const k = i % 2 ? 1 : -1; const x = hx + k * (52 + hsh(i) * 40), y = hy - 64 + hsh(i + 50) * 52; g.fillRect(x, y, 1.6, 1.6); }
    g.restore();
    // the top: a dense black mass narrower than the face, standing tall and rounded, swept straight back, a straight hairline
    const ft = () => { g.beginPath(); g.moveTo(hx - 50, hy - 54); g.bezierCurveTo(hx - 64, hy - 80, hx - 52, hy - 120, hx - 12, hy - 126); g.bezierCurveTo(hx + 32, hy - 132, hx + 64, hy - 108, hx + 50, hy - 54);
      g.quadraticCurveTo(hx + 26, hy - 62, hx + 4, hy - 58); g.quadraticCurveTo(hx - 24, hy - 63, hx - 50, hy - 54); g.closePath(); };
    g.fillStyle = s.hairCol ?? '#141216'; ft(); g.fill();
    g.save(); ft(); g.clip();
    // combed straight back off the forehead: a few long soft strands fanning up and over, not a stripe pattern
    g.strokeStyle = 'rgba(70,66,82,0.55)'; g.lineWidth = 1.8;
    for (const [x0, bend] of [[-34, 16], [-12, 20], [10, 22], [32, 18]] as number[][]) { g.beginPath(); g.moveTo(hx + x0, hy - 60); g.bezierCurveTo(hx + x0 + bend * 0.2, hy - 86, hx + x0 * 0.6 + bend, hy - 108, hx + x0 * 0.4 + bend * 1.8, hy - 128); g.stroke(); }
    const sh2 = g.createLinearGradient(hx - 60, 0, hx + 60, 0); sh2.addColorStop(0, 'rgba(0,0,0,0)'); sh2.addColorStop(0.7, 'rgba(0,0,0,0)'); sh2.addColorStop(1, 'rgba(0,0,0,0.5)'); g.fillStyle = sh2; g.fillRect(hx - 70, hy - 130, 140, 90);
    g.strokeStyle = 'rgba(210,214,232,0.45)'; g.lineWidth = 5; g.beginPath(); g.moveTo(hx - 36, hy - 112); g.quadraticCurveTo(hx - 8, hy - 126, hx + 24, hy - 120); g.stroke(); // the oiled sheen
    g.restore();
    g.strokeStyle = L; g.lineWidth = 6; ft(); g.stroke();
    return true;
  }  if (s.hat === 'workcap') {
    const cr = () => { g.beginPath(); g.moveTo(hx - 82, hy - 48); g.bezierCurveTo(hx - 92, hy - 132, hx + 92, hy - 132, hx + 82, hy - 48); g.quadraticCurveTo(hx, hy - 64, hx - 82, hy - 48); g.closePath(); };
    g.fillStyle = hc; cr(); g.fill();
    g.save(); cr(); g.clip();
    g.strokeStyle = shade(hc, 0.7); g.lineWidth = 2.5; g.beginPath(); g.moveTo(hx, hy - 122); g.lineTo(hx, hy - 58); g.moveTo(hx - 50, hy - 112); g.quadraticCurveTo(hx - 40, hy - 80, hx - 46, hy - 54); g.moveTo(hx + 50, hy - 112); g.quadraticCurveTo(hx + 40, hy - 80, hx + 46, hy - 54); g.stroke();
    g.fillStyle = 'rgba(255,255,255,0.1)'; g.fillRect(hx - 90, hy - 140, 90, 90);
    g.fillStyle = 'rgba(40,40,50,0.2)'; g.beginPath(); g.arc(hx + 40, hy - 98, 9, 0, 7); g.fill(); // a sweat stain
    g.restore();
    g.strokeStyle = L; g.lineWidth = 7; cr(); g.stroke();
    // the soft brim, toward us
    g.fillStyle = shade(hc, 0.8); g.lineWidth = 5; g.beginPath(); g.moveTo(hx - 70, hy - 50); g.quadraticCurveTo(hx, hy - 30, hx + 70, hy - 50); g.quadraticCurveTo(hx, hy - 58, hx - 70, hy - 50); g.closePath(); g.fill(); g.stroke();
    g.fillStyle = L; g.beginPath(); g.arc(hx, hy - 124, 5, 0, 7); g.fill();
    return true;
  }
  if (s.hat === 'kpacap') {
    // the oversized peaked cap: a crown far wider than the head, red band, star badge, black visor
    const cr = () => { g.beginPath(); g.moveTo(hx - 70, hy - 52); g.lineTo(hx - 104, hy - 104); g.quadraticCurveTo(hx, hy - 150, hx + 104, hy - 104); g.lineTo(hx + 70, hy - 52); g.closePath(); };
    g.fillStyle = hc; cr(); g.fill(); g.save(); cr(); g.clip();
    g.fillStyle = 'rgba(255,255,255,0.12)'; g.beginPath(); g.ellipse(hx - 20, hy - 120, 70, 16, -0.05, 0, 7); g.fill();
    g.fillStyle = '#C42A2E'; g.fillRect(hx - 110, hy - 78, 220, 22);
    g.restore(); g.strokeStyle = L; g.lineWidth = 7; cr(); g.stroke();
    g.lineWidth = 3; g.beginPath(); g.moveTo(hx - 86, hy - 78); g.lineTo(hx + 86, hy - 78); g.stroke();
    g.fillStyle = '#E2B13C'; g.beginPath(); g.arc(hx, hy - 92, 14, 0, 7); g.fill(); g.lineWidth = 3; g.stroke(); g.fillStyle = '#C42A2E'; star5(g, hx, hy - 92, 9);
    g.fillStyle = '#16141A'; g.lineWidth = 5; g.beginPath(); g.moveTo(hx - 70, hy - 54); g.quadraticCurveTo(hx, hy - 30, hx + 70, hy - 54); g.quadraticCurveTo(hx, hy - 60, hx - 70, hy - 54); g.closePath(); g.fill(); g.stroke();
    g.strokeStyle = 'rgba(255,255,255,0.3)'; g.lineWidth = 2; g.beginPath(); g.moveTo(hx - 40, hy - 46); g.quadraticCurveTo(hx, hy - 38, hx + 30, hy - 46); g.stroke();
    return true;
  }
  return false;
}

// ---------------------------------------------------------------- the face extras: the itchy right eye, the binoculars, the genie's earring
export function kitFace(g: G, s: CharSpec, ex: number[], ey: number, L: string) {
  if (s.outfit === 'genie') {
    g.strokeStyle = '#E2B13C'; g.lineWidth = 4; g.beginPath(); g.arc(128 - 79, 112 + 32, 8, 0, 7); g.stroke();
    // a small pointed goatee under the mouth
    g.fillStyle = '#1E1612'; g.strokeStyle = L; g.lineWidth = 3; g.beginPath(); g.moveTo(116, 178); g.quadraticCurveTo(128, 184, 140, 178); g.quadraticCurveTo(136, 200, 128, 214); g.quadraticCurveTo(120, 200, 116, 178); g.closePath(); g.fill(); g.stroke();
    g.strokeStyle = L;
  }
  if (s.jowls) {
    // full cheeks and a double chin, as in his photos: soft folds, no hard lines
    g.strokeStyle = 'rgba(150,120,120,0.55)'; g.lineWidth = 3.5; g.lineCap = 'round';
    g.beginPath(); g.arc(128, 150, 26, Math.PI * 0.3, Math.PI * 0.7); g.stroke();
    for (const k of [-1, 1]) { g.beginPath(); g.moveTo(128 + k * 44, 138); g.quadraticCurveTo(128 + k * 52, 154, 128 + k * 40, 166); g.stroke(); }
    g.strokeStyle = L; g.lineCap = 'butt';
  }
  if (s.eyeItch) {
    // his right eye (on our left): squeezed shut, red and swollen, twitching; the lid jumps with the phase
    const x = ex[0], k = s.eyeItch, tw = Math.sin((s.itchPh ?? 0) * 9) * 3;
    g.fillStyle = '#FCF9F4'; g.beginPath(); g.arc(x, ey - 4, 24, 0, 7); g.fill();
    g.fillStyle = `rgba(226,84,84,${0.35 + 0.25 * k})`; g.beginPath(); g.ellipse(x, ey + 2, 26, 22, 0, 0, 7); g.fill();
    g.strokeStyle = 'rgba(190,40,50,0.75)'; g.lineWidth = 2; for (let i = 0; i < 6; i++) { const a = i * 1.05 + 0.3; g.beginPath(); g.moveTo(x + Math.cos(a) * 8, ey + Math.sin(a) * 6); g.lineTo(x + Math.cos(a) * 18, ey + Math.sin(a) * 14 + tw * 0.3); g.stroke(); }
    g.strokeStyle = L; g.lineWidth = 7.5; g.lineCap = 'round'; g.lineJoin = 'round';
    g.beginPath(); g.moveTo(x - 14, ey - 8 + tw); g.lineTo(x + 6, ey + 1); g.lineTo(x - 14, ey + 9 - tw); g.stroke();
    g.lineWidth = 3; for (const [dx, dy, a] of [[-26, -18, -0.8], [-30, 4, 0], [-24, 22, 0.8]] as number[][]) { g.save(); g.translate(x + dx + tw, ey + dy); g.rotate(a); g.beginPath(); g.moveTo(-5, 0); g.lineTo(5, 0); g.stroke(); g.restore(); }
    g.lineCap = 'butt';
  }
  if (s.bino) {
    // binoculars held to the eyes: two black barrels, a bridge, the big objective rims toward us with a glint
    const ey2 = ey + 2;
    g.fillStyle = '#1C1A1E'; g.strokeStyle = L; g.lineWidth = 5;
    for (const x of ex) { g.beginPath(); g.roundRect(x - 22, ey2 - 22, 44, 44, 12); g.fill(); g.stroke(); }
    g.beginPath(); g.roundRect(ex[0] + 14, ey2 - 9, ex[1] - ex[0] - 28, 18, 5); g.fill(); g.stroke();
    for (const x of ex) {
      g.fillStyle = '#3A4A6A'; g.beginPath(); g.arc(x, ey2, 15, 0, 7); g.fill(); g.lineWidth = 3; g.stroke();
      const gr = g.createRadialGradient(x - 5, ey2 - 5, 1, x, ey2, 15); gr.addColorStop(0, 'rgba(255,240,200,0.9)'); gr.addColorStop(0.4, 'rgba(120,160,220,0.4)'); gr.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = gr; g.beginPath(); g.arc(x, ey2, 14, 0, 7); g.fill();
    }
    g.fillStyle = L; for (const [x, k] of [[ex[0] - 26, -1], [ex[1] + 26, 1]] as [number, number][]) { g.beginPath(); g.arc(x, ey2 + 8, 12, 0, 7); g.fill(); void k; }
  }
}

// ---------------------------------------------------------------- hands: cuffs, the limp wrist
export function kitHands(g: G, s: CharSpec, lx: number, ly: number, rx: number, ry: number, L: string): [number, number, number, number] {
  if (s.outfit === 'genie') { // gold cuffs on both wrists
    for (const [x, y] of [[lx, ly], [rx, ry]]) { g.fillStyle = '#E2B13C'; g.strokeStyle = L; g.lineWidth = 3; g.beginPath(); g.arc(x, y, 15, 0, 7); g.fill(); g.stroke(); }
  }
  if (s.limp) {
    // the right hand: no bones left. The wrist hangs off the arm's end and swings like a sock
    const ph = s.limpPh ?? 0, k = s.limp;
    const sw = Math.sin(ph * 5), ex = rx + sw * 22 * k, ey = ry + 62 * k;
    g.strokeStyle = L; g.lineWidth = 8.5; g.lineCap = 'round';
    g.beginPath(); g.moveTo(rx, ry); g.bezierCurveTo(rx + 18 * k, ry + 14 * k, rx - 14 * k + sw * 10, ry + 34 * k, ex, ey); g.stroke();
    // the hand hangs like a wet sock: a drooping teardrop, fingers pointing at the floor
    g.save(); g.translate(ex, ey); g.rotate(-sw * 0.5 * k);
    g.fillStyle = L; g.beginPath(); g.moveTo(-9, -4); g.quadraticCurveTo(-12, 18, 0, 24); g.quadraticCurveTo(12, 18, 9, -4); g.closePath(); g.fill();
    g.restore();
    g.lineWidth = 3.5; for (const d of [-1, 1]) { g.beginPath(); g.moveTo(ex + d * 22, ey - 2); g.quadraticCurveTo(ex + d * 30, ey + 12, ex + d * 22, ey + 26); g.stroke(); }
    return [lx, ly, ex, ey];
  }
  return [lx, ly, rx, ry];
}

// ---------------------------------------------------------------- props
const lampGold = (g: G, x0: number, y0: number, x1: number, y1: number) => { const gr = g.createLinearGradient(x0, y0, x1, y1); gr.addColorStop(0, '#7A5418'); gr.addColorStop(0.35, '#E8BE58'); gr.addColorStop(0.5, '#FFE9A0'); gr.addColorStop(0.7, '#C8922E'); gr.addColorStop(1, '#6A4614'); return gr; };
export function drawLamp(g: G, x: number, y: number, side: number, L: string, jewels = 7, dusty = 0, sc = 1) {
  g.save(); g.translate(x, y); g.scale(side * sc, sc); g.lineJoin = 'round'; g.lineCap = 'round';
  const gold = (x0: number, y0: number, x1: number, y1: number) => lampGold(g, x0, y0, x1, y1);
  // 1. the ring handle at the back: a loop riveted to the shoulder and the belly (drawn first, the body covers its roots)
  const handle = () => { g.beginPath(); g.moveTo(-38, -10); g.bezierCurveTo(-64, -12, -78, -30, -70, -46); g.bezierCurveTo(-62, -60, -40, -52, -36, -30); g.bezierCurveTo(-34, -22, -30, -16, -26, -14); };
  g.strokeStyle = L; g.lineWidth = 15; handle(); g.stroke();
  g.strokeStyle = gold(-80, -60, -30, -10); g.lineWidth = 8; handle(); g.stroke();
  g.strokeStyle = 'rgba(255,244,200,0.7)'; g.lineWidth = 2.2; g.beginPath(); g.moveTo(-66, -30); g.bezierCurveTo(-70, -44, -58, -54, -46, -48); g.stroke();
  // 2. the foot: a short stem and a round foot plate
  g.fillStyle = gold(-26, 18, 22, 34); g.strokeStyle = L; g.lineWidth = 4.5;
  g.beginPath(); g.moveTo(-14, 16); g.quadraticCurveTo(-8, 24, -20, 30); g.lineTo(18, 30); g.quadraticCurveTo(6, 24, 12, 16); g.closePath(); g.fill(); g.stroke();
  g.beginPath(); g.ellipse(-1, 31, 24, 5.5, 0, 0, 7); g.fill(); g.stroke();
  // 3. the body: a squat belly drawn out into a long spout
  const body = () => { g.beginPath(); g.moveTo(-44, -8); g.bezierCurveTo(-52, 22, 22, 32, 42, 4); g.bezierCurveTo(58, -6, 78, -18, 98, -30); g.lineTo(93, -43); g.bezierCurveTo(76, -30, 60, -22, 42, -17); g.quadraticCurveTo(0, -26, -44, -8); g.closePath(); };
  g.fillStyle = gold(0, -24, 0, 26); body(); g.fill();
  g.save(); body(); g.clip();
  // turned shading: dark underside, a warm bounce under the spout, a bright band across the shoulder
  const sg = g.createLinearGradient(0, -20, 0, 26); sg.addColorStop(0, 'rgba(255,248,210,0.35)'); sg.addColorStop(0.3, 'rgba(255,240,190,0)'); sg.addColorStop(0.75, 'rgba(90,50,10,0.25)'); sg.addColorStop(1, 'rgba(60,30,6,0.55)'); g.fillStyle = sg; g.fillRect(-60, -40, 170, 80);
  // the engraved band round the belly: two fine rules and a running scroll
  g.strokeStyle = 'rgba(110,70,16,0.85)'; g.lineWidth = 1.6;
  g.beginPath(); g.moveTo(-46, -2); g.quadraticCurveTo(0, 10, 44, -6); g.moveTo(-44, 9); g.quadraticCurveTo(0, 21, 40, 4); g.stroke();
  g.lineWidth = 1.3; for (let i = 0; i < 9; i++) { const u = -40 + i * 9.5, v = 3.5 + 5.5 * Math.sin(((u + 46) / 90) * Math.PI) * 0.9; g.beginPath(); g.arc(u, v, 2.8, Math.PI * 0.2, Math.PI * 1.6); g.stroke(); }
  // the spout's groove
  g.strokeStyle = 'rgba(110,70,16,0.7)'; g.lineWidth = 1.6; g.beginPath(); g.moveTo(44, -9); g.bezierCurveTo(62, -12, 78, -22, 95, -36); g.stroke();
  if (dusty) { // a grey-brown film of dust, thickest on top, fingerprints wiped through it where it was rubbed
    const dg = g.createLinearGradient(0, -24, 0, 24); dg.addColorStop(0, `rgba(150,132,104,${0.75 * dusty})`); dg.addColorStop(1, `rgba(120,104,80,${0.35 * dusty})`); g.fillStyle = dg; g.fillRect(-60, -40, 170, 80);
    for (let i = 0; i < 40; i++) { g.fillStyle = `rgba(96,80,60,${0.35 * dusty})`; g.fillRect(-46 + hsh(i) * 140, -20 + hsh(i + 9) * 40, 2.5, 1.6); }
    g.globalCompositeOperation = 'destination-out'; g.fillStyle = `rgba(0,0,0,${0.7 * dusty})`; for (const [wx, wy] of [[-12, -6], [2, -2], [16, -6]]) { g.beginPath(); g.ellipse(wx, wy, 7, 4, -0.3, 0, 7); g.fill(); } g.globalCompositeOperation = 'source-over';
    g.fillStyle = gold(0, -24, 0, 26); g.globalCompositeOperation = 'destination-over'; g.fillRect(-60, -40, 170, 80); g.globalCompositeOperation = 'source-over';
  }
  g.restore();
  g.strokeStyle = L; g.lineWidth = 5; body(); g.stroke();
  // 4. the spout's mouth: a rolled rim and the dark wick hole
  g.save(); g.translate(96, -37); g.rotate(-0.62);
  g.fillStyle = gold(-6, -8, 6, 8); g.beginPath(); g.ellipse(0, 0, 5, 9, 0, 0, 7); g.fill(); g.lineWidth = 3; g.stroke();
  g.fillStyle = '#2A1A0C'; g.beginPath(); g.ellipse(0.8, 0, 2.6, 5.4, 0, 0, 7); g.fill();
  g.restore();
  // 5. the neck collar, the hinged domed lid, the finial
  g.fillStyle = gold(-28, -22, 20, -12); g.strokeStyle = L; g.lineWidth = 4;
  g.beginPath(); g.ellipse(-4, -18, 24, 6, 0, 0, 7); g.fill(); g.stroke();
  g.beginPath(); g.moveTo(-25, -19); g.bezierCurveTo(-24, -40, 16, -40, 17, -19); g.quadraticCurveTo(-4, -14, -25, -19); g.closePath(); g.fill(); g.stroke();
  g.strokeStyle = 'rgba(110,70,16,0.8)'; g.lineWidth = 1.5; g.beginPath(); g.moveTo(-20, -24); g.quadraticCurveTo(-4, -20, 12, -24); g.stroke();
  g.fillStyle = gold(-26, -24, -18, -16); g.strokeStyle = L; g.lineWidth = 2.5; g.beginPath(); g.roundRect(-30, -24, 7, 7, 2); g.fill(); g.stroke(); // the hinge
  g.fillStyle = gold(-8, -48, 0, -34); g.lineWidth = 3.5;
  g.beginPath(); g.moveTo(-7, -33); g.lineTo(-6, -38); g.lineTo(-2, -38); g.lineTo(-1, -33); g.closePath(); g.fill(); g.stroke();
  g.beginPath(); g.ellipse(-4, -43, 5, 6, 0, 0, 7); g.fill(); g.stroke();
  g.beginPath(); g.moveTo(-4, -49); g.lineTo(-4, -53); g.stroke();
  // 6. the three jewels in gold settings on the band: ruby, emerald, sapphire; a spent one goes dull and dark
  const jc = ['#E0283A', '#20B070', '#2A6AE0'];
  for (let i = 0; i < 3; i++) {
    const jx = -14 + i * 15, jy = 6 + 3.6 * Math.sin(((jx + 46) / 90) * Math.PI) * 0.9, on = (jewels >> i) & 1;
    g.fillStyle = gold(jx - 7, jy - 7, jx + 7, jy + 7); g.strokeStyle = L; g.lineWidth = 2.5; g.beginPath(); g.arc(jx, jy, 7.2, 0, 7); g.fill(); g.stroke();
    for (let k = 0; k < 4; k++) { const a = k * Math.PI / 2 + 0.78; g.fillStyle = '#FFE9A0'; g.beginPath(); g.arc(jx + Math.cos(a) * 6, jy + Math.sin(a) * 6, 1.3, 0, 7); g.fill(); } // prongs
    const jg = g.createRadialGradient(jx - 1.5, jy - 1.5, 0.5, jx, jy, 5);
    if (on) { jg.addColorStop(0, '#FFFFFF'); jg.addColorStop(0.25, jc[i]); jg.addColorStop(1, shade(jc[i], 0.45)); } else { jg.addColorStop(0, '#5A5254'); jg.addColorStop(1, '#221E20'); }
    g.fillStyle = jg; g.beginPath(); g.arc(jx, jy, 4.8, 0, 7); g.fill(); g.lineWidth = 1.6; g.stroke();
    if (on) { g.fillStyle = 'rgba(255,255,255,0.95)'; g.beginPath(); g.arc(jx - 1.7, jy - 1.8, 1.3, 0, 7); g.fill(); }
  }
  // 7. specular highlights: a long streak on the shoulder, a glint on the lid and the spout
  if (dusty < 0.7) {
    g.strokeStyle = 'rgba(255,255,240,0.9)'; g.lineWidth = 3; g.beginPath(); g.moveTo(-34, -10); g.quadraticCurveTo(-20, -17, -2, -16); g.stroke();
    g.lineWidth = 2.2; g.beginPath(); g.moveTo(50, -15); g.quadraticCurveTo(66, -21, 82, -31); g.stroke();
    g.fillStyle = 'rgba(255,255,240,0.95)'; g.beginPath(); g.ellipse(-12, -30, 3.2, 1.8, -0.4, 0, 7); g.fill();
  }
  g.restore();
}export function kitProp(g: G, p: string, x: number, y: number, side: 1 | -1, L: string, s: CharSpec) {
  switch (p) {
    case 'lamp': drawLamp(g, x + side * 18, y - 8, side, L, s.jewelsOn ?? 7, s.dusty ?? 0, 0.9); return true;
    case 'watch': {
      g.strokeStyle = '#E2B13C'; g.lineWidth = 2.5; g.beginPath(); g.moveTo(x, y); g.quadraticCurveTo(x - side * 20, y + 30, x - side * 40, y + 20); g.stroke();
      g.fillStyle = '#E2B13C'; g.strokeStyle = L; g.lineWidth = 4; g.beginPath(); g.arc(x + side * 6, y - 22, 17, 0, 7); g.fill(); g.stroke();
      g.fillStyle = '#FBF7EE'; g.beginPath(); g.arc(x + side * 6, y - 22, 11.5, 0, 7); g.fill();
      g.lineWidth = 2; for (let i = 0; i < 12; i++) { const a = i * Math.PI / 6; g.beginPath(); g.moveTo(x + side * 6 + Math.cos(a) * 9, y - 22 + Math.sin(a) * 9); g.lineTo(x + side * 6 + Math.cos(a) * 11, y - 22 + Math.sin(a) * 11); g.stroke(); }
      g.lineWidth = 2.5; g.beginPath(); g.moveTo(x + side * 6, y - 22); g.lineTo(x + side * 6, y - 30); g.moveTo(x + side * 6, y - 22); g.lineTo(x + side * 12, y - 20); g.stroke();
      g.fillStyle = '#E2B13C'; g.beginPath(); g.arc(x + side * 6, y - 41, 4, 0, 7); g.fill(); g.lineWidth = 2; g.stroke();
      return true;
    }
    case 'three': { // three fingers up out of the mitten
      g.fillStyle = L; for (const [dx, a, len] of [[-9, -0.18, 26], [0, 0, 30], [9, 0.18, 26]] as number[][]) { g.save(); g.translate(x + dx * 0.9, y - 6); g.rotate(a); g.beginPath(); g.roundRect(-4.6, -len, 9.2, len + 4, 4.6); g.fill(); g.restore(); }
      return true;
    }
    case 'snap': { // a finger snap: sparks off the mitten
      g.strokeStyle = '#F6D64A'; g.lineWidth = 4; for (let i = 0; i < 7; i++) { const a = -Math.PI / 2 + (i - 3) * 0.42; g.beginPath(); g.moveTo(x + Math.cos(a) * 18, y + Math.sin(a) * 18); g.lineTo(x + Math.cos(a) * 34, y + Math.sin(a) * 34); g.stroke(); }
      return true;
    }
    case 'ladle': {
      g.strokeStyle = L; g.lineWidth = 9; g.beginPath(); g.moveTo(x - side * 4, y + 18); g.lineTo(x + side * 34, y - 96); g.stroke();
      g.strokeStyle = '#5A5A60'; g.lineWidth = 5; g.beginPath(); g.moveTo(x - side * 4, y + 18); g.lineTo(x + side * 34, y - 96); g.stroke();
      g.fillStyle = '#4A4A52'; g.strokeStyle = L; g.lineWidth = 5; g.beginPath(); g.ellipse(x + side * 40, y - 110, 22, 16, side * 0.3, 0, 7); g.fill(); g.stroke();
      g.fillStyle = 'rgba(255,255,255,0.35)'; g.beginPath(); g.ellipse(x + side * 34, y - 116, 8, 4, side * 0.3, 0, 7); g.fill();
      return true;
    }
    case 'bundles': { // an armful of banded cash bricks, a few sliding off
      const st = [[-30, 0, 0.05], [8, -4, -0.06], [-12, -22, 0.1], [20, -28, -0.12], [-2, -46, 0.04], [-34, -40, 0.3], [30, -52, -0.25]];
      for (const [dx, dy, a] of st) {
        g.save(); g.translate(x - side * 30 + dx, y + dy - 8); g.rotate(a);
        g.fillStyle = '#7FA67A'; g.strokeStyle = L; g.lineWidth = 3.5; g.beginPath(); g.roundRect(-26, -10, 52, 20, 3); g.fill(); g.stroke();
        g.fillStyle = '#A8C49A'; g.fillRect(-23, -7, 46, 3); g.fillStyle = '#F2E6B8'; g.fillRect(-5, -10, 10, 20); g.strokeStyle = 'rgba(60,40,20,0.6)'; g.lineWidth = 1.2; g.strokeRect(-5, -10, 10, 20);
        g.restore();
      }
      return true;
    }
  }
  return false;
}
