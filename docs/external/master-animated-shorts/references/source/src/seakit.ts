// SEA KIT: a costume kit for the character painter, hooked into draw.ts like the other kits (acw.ts, genie.ts, mongol.ts).
// It is the pattern to copy when a story needs a costume the base painter lacks: one file, an `isX(spec)` test, a body pass,
// a hat pass, and two hooks in draw.ts.
// References (PRODUCTION_BRIEF.md, section 2):
// - Oilskin smock and sou'wester, c. 1900-1911: a yellow linseed-oiled cotton smock, pulled over the head, a high collar, a short
//   buttoned placket, stiff creases that shine; the sou'wester's brim is short at the front and long at the back, with chin ties.
//   (Mary Evans print 8360712; Nova Scotia Archives MacAskill 4082, a dory fisherman in a sou'wester.)
// - A wool roll-neck jersey shows at the collar; heavy rubber sea boots (the painter's `boots`).
import type { CharSpec } from './draw';

export const isSea = (s: CharSpec) => s.outfit === 'oilskin';
const shade = (hex: string, k: number) => {
  const n = parseInt(hex.slice(1), 16), f = (v: number) => Math.max(0, Math.min(255, Math.round(v * k)));
  return '#' + [f((n >> 16) & 255), f((n >> 8) & 255), f(n & 255)].map((v) => v.toString(16).padStart(2, '0')).join('');
};

// the smock over the torso (body space: torso about x 56-200, y 176-300; the painter has already filled it with s.coat)
export function seaBody(g: CanvasRenderingContext2D, s: CharSpec, L: string) {
  const dk = shade(s.coat, 0.72), lt = shade(s.coat, 1.16);
  g.lineCap = 'round'; g.lineJoin = 'round';
  // stiff creases: dark folds with a bright oily edge beside each
  const creases: [number, number, number, number, number, number][] = [[78, 214, 70, 250, 74, 292], [182, 210, 190, 252, 184, 294], [104, 250, 98, 272, 106, 296], [150, 248, 158, 270, 152, 296]];
  for (const [x0, y0, x1, y1, x2, y2] of creases) {
    g.strokeStyle = 'rgba(70,40,0,0.35)'; g.lineWidth = 3; g.beginPath(); g.moveTo(x0, y0); g.quadraticCurveTo(x1, y1, x2, y2); g.stroke();
    g.strokeStyle = 'rgba(255,250,220,0.55)'; g.lineWidth = 1.6; g.beginPath(); g.moveTo(x0 + 4, y0 + 2); g.quadraticCurveTo(x1 + 4, y1, x2 + 4, y2 - 2); g.stroke();
  }
  // the wide glossy highlight that makes oilskin read as oilskin
  g.fillStyle = 'rgba(255,252,230,0.28)'; g.beginPath(); g.ellipse(100, 230, 12, 34, 0.12, 0, 7); g.fill();
  // the navy roll-neck jersey at the collar
  g.fillStyle = '#26304A'; g.strokeStyle = L; g.lineWidth = 3;
  g.beginPath(); g.moveTo(106, 180); g.quadraticCurveTo(128, 172, 150, 180); g.lineTo(148, 194); g.quadraticCurveTo(128, 200, 108, 194); g.closePath(); g.fill(); g.stroke();
  g.strokeStyle = 'rgba(255,255,255,0.18)'; g.lineWidth = 1.2; for (let x = 110; x <= 146; x += 4) { g.beginPath(); g.moveTo(x, 181); g.lineTo(x, 193); g.stroke(); } // rib knit
  // the smock's stand-up collar, open at the front
  g.fillStyle = dk; g.strokeStyle = L; g.lineWidth = 3;
  for (const k of [-1, 1]) { g.beginPath(); g.moveTo(128 + k * 22, 184); g.quadraticCurveTo(128 + k * 34, 176, 128 + k * 40, 186); g.lineTo(128 + k * 30, 204); g.quadraticCurveTo(128 + k * 24, 196, 128 + k * 22, 184); g.closePath(); g.fill(); g.stroke(); }
  // the short placket with three horn buttons, stitched down
  g.fillStyle = lt; g.beginPath(); g.roundRect(121, 198, 14, 50, 3); g.fill(); g.stroke();
  g.strokeStyle = 'rgba(90,60,10,0.5)'; g.lineWidth = 0.9; g.setLineDash([2.5, 2.5]); g.beginPath(); g.moveTo(123.5, 201); g.lineTo(123.5, 245); g.moveTo(132.5, 201); g.lineTo(132.5, 245); g.stroke(); g.setLineDash([]);
  for (const yy of [208, 222, 236]) { g.fillStyle = '#3A2A1E'; g.strokeStyle = L; g.lineWidth = 1.4; g.beginPath(); g.arc(128, yy, 3.6, 0, 7); g.fill(); g.stroke(); g.fillStyle = 'rgba(255,230,190,0.6)'; g.beginPath(); g.arc(127, yy - 1.2, 1.2, 0, 7); g.fill(); }
  // a chest pocket with a flap on the left breast
  g.fillStyle = dk; g.strokeStyle = L; g.lineWidth = 2.4; g.beginPath(); g.roundRect(150, 214, 30, 8, 2); g.fill(); g.stroke();
  g.strokeStyle = 'rgba(70,40,0,0.4)'; g.lineWidth = 1.6; g.beginPath(); g.moveTo(151, 223); g.lineTo(150, 244); g.lineTo(180, 244); g.lineTo(179, 223); g.stroke();
  // the drawstring hem gathered at the hip, the cord ends hanging
  g.strokeStyle = dk; g.lineWidth = 4; g.beginPath(); g.moveTo(60, 286); g.quadraticCurveTo(128, 296, 196, 286); g.stroke();
  g.strokeStyle = L; g.lineWidth = 2.2; for (const k of [-1, 1]) { g.beginPath(); g.moveTo(128 + k * 6, 292); g.quadraticCurveTo(128 + k * 10, 304, 128 + k * 6, 314); g.stroke(); }
  g.fillStyle = '#E8DCC0'; for (const k of [-1, 1]) { g.beginPath(); g.arc(128 + k * 6, 315, 2.6, 0, 7); g.fill(); }
}

// the sou'wester: a shallow round crown sewn in panels, a brim turned down all round, short in front and long behind (so from the
// front it flares out past the ears and drops toward the shoulders), tied under the chin
export function seaHat(g: CanvasRenderingContext2D, s: CharSpec, hx: number, hy: number, L: string): boolean {
  if (s.hat !== 'souwester') return false;
  const hc = s.hatCol ?? '#F0B82A', dk = shade(hc, 0.7), lt = shade(hc, 1.2);
  g.lineCap = 'round'; g.lineJoin = 'round';
  // chin ties first, under everything
  g.strokeStyle = L; g.lineWidth = 6; for (const k of [-1, 1]) { g.beginPath(); g.moveTo(hx + k * 72, hy - 30); g.quadraticCurveTo(hx + k * 70, hy + 40, hx + k * 22, hy + 82); g.stroke(); }
  g.strokeStyle = dk; g.lineWidth = 3.2; for (const k of [-1, 1]) { g.beginPath(); g.moveTo(hx + k * 72, hy - 30); g.quadraticCurveTo(hx + k * 70, hy + 40, hx + k * 22, hy + 82); g.stroke(); }
  // the back flap, seen past the head on both sides
  g.fillStyle = dk; g.strokeStyle = L; g.lineWidth = 6;
  g.beginPath(); g.moveTo(hx - 92, hy - 66); g.quadraticCurveTo(hx - 128, hy - 28, hx - 122, hy + 6); g.quadraticCurveTo(hx - 100, hy - 2, hx - 82, hy - 30);
  g.lineTo(hx + 82, hy - 30); g.quadraticCurveTo(hx + 100, hy - 2, hx + 122, hy + 6); g.quadraticCurveTo(hx + 128, hy - 28, hx + 92, hy - 66); g.closePath(); g.fill(); g.stroke();
  // crown, in four sewn panels
  const crown = () => { g.beginPath(); g.moveTo(hx - 74, hy - 60); g.quadraticCurveTo(hx - 78, hy - 134, hx, hy - 142); g.quadraticCurveTo(hx + 78, hy - 134, hx + 74, hy - 60); g.closePath(); };
  g.fillStyle = hc; crown(); g.fill(); g.stroke();
  g.save(); crown(); g.clip();
  g.strokeStyle = 'rgba(90,60,0,0.45)'; g.lineWidth = 2.2; for (const k of [-0.5, 0, 0.5]) { g.beginPath(); g.moveTo(hx + k * 30, hy - 140); g.quadraticCurveTo(hx + k * 96, hy - 100, hx + k * 128, hy - 60); g.stroke(); }
  g.fillStyle = 'rgba(255,252,228,0.45)'; g.beginPath(); g.ellipse(hx - 30, hy - 112, 13, 24, 0.4, 0, 7); g.fill();   // the oily shine
  g.restore();
  // the short front brim, turned down
  g.fillStyle = lt; g.strokeStyle = L; g.lineWidth = 5;
  g.beginPath(); g.moveTo(hx - 96, hy - 60); g.quadraticCurveTo(hx, hy - 78, hx + 96, hy - 60); g.quadraticCurveTo(hx + 90, hy - 44, hx + 80, hy - 40); g.quadraticCurveTo(hx, hy - 54, hx - 80, hy - 40); g.quadraticCurveTo(hx - 90, hy - 44, hx - 96, hy - 60); g.closePath(); g.fill(); g.stroke();
  g.strokeStyle = 'rgba(90,60,0,0.5)'; g.lineWidth = 1; g.setLineDash([3, 3]); g.beginPath(); g.moveTo(hx - 84, hy - 50); g.quadraticCurveTo(hx, hy - 64, hx + 84, hy - 50); g.stroke(); g.setLineDash([]);
  return true;
}
