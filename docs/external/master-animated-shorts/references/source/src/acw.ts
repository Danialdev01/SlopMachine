// American Civil War (1860s) uniform kit for the character painter. Hooked into draw.ts like the Mongol and genie kits.
// From museum references:
// - Union private, M1858 forage cap, sack coat, black cartridge-box sling with the round eagle plate, oval US belt plate, sky-blue
//   trousers: LOC tintype LCCN2010650727 (refs/union_forage.jpg).
// - Union brigadier: Brady portrait of George S. Greene (refs/greene.jpg): double-breasted frock coat, buttons in pairs, shoulder
//   straps with one star, white walrus mustache and long chin beard, swept grey-white hair.
// - The division commander (unnamed in the film): big dark full beard, double-breasted frock (refs/geary.jpg).
// - Confederate private: LOC LCCN2010650204 (refs/csa_slouch.jpg): grey shell jacket, standing collar, seven buttons, slouch hat;
//   blanket roll worn as a horseshoe across the body (Forbes sketches, refs/attack_works.jpg).
// - Springfield Model 1861 rifle-musket (refs/springfield1861.jpg, NMAH): walnut stock, bright steel barrel, three bands, lock
//   plate with the side hammer, ramrod under the barrel; 1.42 m long, so 312 px on the card (PX 220).
import type { CharSpec } from './draw';

export type AcwOutfit = 'union' | 'frock' | 'csa' | 'csaOff';
export const isAcw = (s: CharSpec) => ['union', 'frock', 'csa', 'csaOff'].includes(s.outfit as string);
const BRASS = '#C9A23A', BRASS_LT = '#F2D688', LEATHER = '#1E1714', LEATHER_LT = '#4A3A30';
const shade = (hex: string, k: number) => {
  const n = parseInt(hex.slice(1), 16), r = (n >> 16) & 255, g = (n >> 8) & 255, b = n & 255, f = (v: number) => Math.max(0, Math.min(255, Math.round(v * k)));
  return '#' + [f(r), f(g), f(b)].map((v) => v.toString(16).padStart(2, '0')).join('');
};
const twill = (g: CanvasRenderingContext2D, a: number) => { g.strokeStyle = `rgba(0,0,0,${a})`; g.lineWidth = 1.3; for (let k = -150; k < 150; k += 4) { g.beginPath(); g.moveTo(60 + k, 178); g.lineTo(60 + k + 140, 318); g.stroke(); } };
const button = (g: CanvasRenderingContext2D, x: number, y: number, r: number, L: string, col = BRASS) => {
  g.fillStyle = col; g.strokeStyle = L; g.lineWidth = 1.3; g.beginPath(); g.arc(x, y, r, 0, 7); g.fill(); g.stroke();
  g.fillStyle = col === BRASS ? BRASS_LT : 'rgba(255,255,255,0.6)'; g.beginPath(); g.arc(x - r * 0.3, y - r * 0.35, r * 0.32, 0, 7); g.fill();
};
const strap = (g: CanvasRenderingContext2D, x0: number, y0: number, x1: number, y1: number, w: number, col: string, L: string, stitch = 'rgba(255,240,210,0.35)') => {
  g.lineCap = 'butt';
  g.strokeStyle = L; g.lineWidth = w + 3.5; g.beginPath(); g.moveTo(x0, y0); g.lineTo(x1, y1); g.stroke();
  g.strokeStyle = col; g.lineWidth = w; g.beginPath(); g.moveTo(x0, y0); g.lineTo(x1, y1); g.stroke();
  const dx = x1 - x0, dy = y1 - y0, l = Math.hypot(dx, dy), nx = -dy / l, ny = dx / l;
  g.strokeStyle = stitch; g.lineWidth = 0.9; g.setLineDash([2.5, 2.5]);
  for (const o of [-w * 0.32, w * 0.32]) { g.beginPath(); g.moveTo(x0 + nx * o, y0 + ny * o); g.lineTo(x1 + nx * o, y1 + ny * o); g.stroke(); }
  g.setLineDash([]); g.lineCap = 'round';
};
// the belt across the waist with its plate
const belt = (g: CanvasRenderingContext2D, L: string, plate: 'US' | 'eagle' | 'frame' | 'CS') => {
  g.fillStyle = LEATHER; g.strokeStyle = L; g.lineWidth = 2; g.fillRect(62, 262, 132, 12); g.strokeRect(62, 262, 132, 12);
  g.strokeStyle = 'rgba(255,240,210,0.25)'; g.lineWidth = 0.9; g.setLineDash([2.5, 2.5]); g.beginPath(); g.moveTo(62, 264.5); g.lineTo(194, 264.5); g.moveTo(62, 271.5); g.lineTo(194, 271.5); g.stroke(); g.setLineDash([]);
  g.strokeStyle = L; g.lineWidth = 1.6;
  if (plate === 'US' || plate === 'CS') { // the oval stamped-brass plate
    g.fillStyle = BRASS; g.beginPath(); g.ellipse(128, 268, 15, 10, 0, 0, 7); g.fill(); g.stroke();
    g.strokeStyle = 'rgba(70,50,10,0.8)'; g.lineWidth = 1; g.beginPath(); g.ellipse(128, 268, 12.5, 8, 0, 0, 7); g.stroke();
    g.fillStyle = '#5A4210'; g.font = '900 10px "Open Sans"'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(plate, 128, 268.5); g.textAlign = 'left'; g.textBaseline = 'alphabetic';
    g.fillStyle = BRASS_LT; g.beginPath(); g.ellipse(123, 263.5, 4, 1.4, -0.2, 0, 7); g.fill();
  } else if (plate === 'eagle') { // officer's rectangular sword-belt plate with the silver-wreathed eagle
    g.fillStyle = BRASS; g.beginPath(); g.roundRect(116, 259, 24, 18, 2); g.fill(); g.stroke();
    g.strokeStyle = '#D8DCE0'; g.lineWidth = 1.4; g.beginPath(); g.arc(128, 268, 6, 0.3, Math.PI * 2 - 0.3); g.stroke();
    g.fillStyle = '#6A4C12'; g.beginPath(); g.moveTo(122, 266); g.lineTo(128, 263); g.lineTo(134, 266); g.lineTo(128, 272); g.closePath(); g.fill();
  } else { // the Confederate frame buckle
    g.fillStyle = '#B8B2A0'; g.beginPath(); g.roundRect(119, 260, 18, 16, 2); g.fill(); g.stroke();
    g.fillStyle = LEATHER; g.fillRect(123, 264, 10, 8); g.strokeStyle = '#B8B2A0'; g.lineWidth = 1.6; g.beginPath(); g.moveTo(128, 262); g.lineTo(128, 274); g.stroke();
  }
};

export function acwBody(g: CanvasRenderingContext2D, s: CharSpec, L: string) {
  const o = s.outfit as AcwOutfit, dk = shade(s.coat, 0.72), lt = shade(s.coat, 1.18);
  g.lineCap = 'round'; g.lineJoin = 'round';
  if (o === 'union') {
    // M1858 fatigue blouse ("sack coat"): dark-blue flannel, falling collar, four brass eagle buttons, a loose skirt to the hip
    twill(g, 0.16);
    g.fillStyle = dk; g.strokeStyle = L; g.lineWidth = 3;
    for (const k of [-1, 1]) { g.beginPath(); g.moveTo(128, 186); g.quadraticCurveTo(128 + k * 26, 180, 128 + k * 32, 190); g.lineTo(128 + k * 14, 206); g.lineTo(128, 196); g.closePath(); g.fill(); g.stroke(); }
    g.strokeStyle = 'rgba(0,0,0,0.45)'; g.lineWidth = 2.2; g.beginPath(); g.moveTo(130, 196); g.quadraticCurveTo(133, 250, 130, 300); g.stroke(); // the front edge, buttoned
    for (const yy of [212, 232, 252]) button(g, 133, yy, 3.6, L);
    // a patch inside pocket shows as a stitched line on the left breast
    g.strokeStyle = 'rgba(255,255,255,0.18)'; g.lineWidth = 1; g.setLineDash([2, 2]); g.beginPath(); g.moveTo(96, 226); g.lineTo(118, 226); g.stroke(); g.setLineDash([]);
    // haversack strap (tarred white canvas, gone grey) from the right shoulder; canteen sling (cotton) beside it
    strap(g, 156, 184, 96, 286, 5, '#9C9488', L, 'rgba(60,50,40,0.3)');
    strap(g, 162, 186, 104, 290, 3, '#C8BCA2', L, 'rgba(60,50,40,0.25)');
    // the black leather cartridge-box sling from the left shoulder, with the round brass eagle breastplate
    strap(g, 96, 184, 172, 290, 8, LEATHER, L);
    g.fillStyle = BRASS; g.strokeStyle = L; g.lineWidth = 1.6; g.beginPath(); g.arc(118, 216, 9, 0, 7); g.fill(); g.stroke();
    g.fillStyle = '#7A5A14'; g.beginPath(); g.moveTo(112, 214); g.quadraticCurveTo(118, 208, 124, 214); g.lineTo(121, 219); g.lineTo(118, 223); g.lineTo(115, 219); g.closePath(); g.fill(); // the spread eagle, stamped
    g.fillStyle = BRASS_LT; g.beginPath(); g.arc(114.5, 212.5, 2, 0, 7); g.fill();
    belt(g, L, 'US');
    // the cap box on the belt, right of the plate
    g.fillStyle = LEATHER; g.strokeStyle = L; g.lineWidth = 1.6; g.beginPath(); g.roundRect(146, 259, 16, 17, 2); g.fill(); g.stroke();
    g.strokeStyle = LEATHER_LT; g.lineWidth = 1; g.beginPath(); g.moveTo(147, 266); g.quadraticCurveTo(154, 270, 161, 266); g.stroke();
    // the coat's skirt below the belt and its hem
    g.strokeStyle = 'rgba(255,255,255,0.28)'; g.lineWidth = 1.4; g.setLineDash([4, 3]); g.beginPath(); g.moveTo(74, 300); g.quadraticCurveTo(128, 310, 182, 300); g.stroke(); g.setLineDash([]);
    if (s.stripes) { // corporal / sergeant chevrons, sky-blue infantry, on the sleeve top (drawn on the shoulder)
      g.fillStyle = '#7EA0D0'; g.strokeStyle = L; g.lineWidth = 2; for (let i = 0; i < s.stripes; i++) { const yy = 196 + i * 8; g.beginPath(); g.moveTo(62, yy); g.lineTo(73, yy + 6); g.lineTo(84, yy); g.lineTo(84, yy + 5); g.lineTo(73, yy + 11); g.lineTo(62, yy + 5); g.closePath(); g.fill(); g.stroke(); }
    }
  } else if (o === 'frock' || o === 'csaOff') {
    // double-breasted frock coat: two rows of buttons (a brigadier's in pairs), a dark velvet standing collar, shoulder straps
    twill(g, 0.12);
    const csa = o === 'csaOff';
    g.fillStyle = lt; g.strokeStyle = L; g.lineWidth = 2.5; g.beginPath(); g.moveTo(108, 190); g.lineTo(148, 190); g.lineTo(150, 296); g.lineTo(106, 296); g.closePath(); g.fill(); // the buttoned front panel
    g.strokeStyle = 'rgba(0,0,0,0.4)'; g.lineWidth = 2; g.beginPath(); g.moveTo(150, 192); g.lineTo(152, 296); g.stroke();
    const ys = csa ? [204, 218, 232, 246, 260, 286] : [202, 211, 228, 237, 254, 284, 293];
    for (const yy of ys) for (const x of [112, 144]) button(g, x, yy, 3.2, L, csa ? '#D8C890' : BRASS);
    // standing collar (black velvet for a general; grey with the gold stars/bars for the rebel officer)
    g.fillStyle = csa ? shade(s.coat, 0.6) : '#16141C'; g.strokeStyle = L; g.lineWidth = 2.5; g.beginPath(); g.moveTo(104, 182); g.quadraticCurveTo(128, 176, 152, 182); g.lineTo(150, 194); g.quadraticCurveTo(128, 190, 106, 194); g.closePath(); g.fill(); g.stroke();
    if (csa) { g.fillStyle = '#E8C860'; for (const x of [111, 141]) g.fillRect(x, 185, 4, 7); }
    // shoulder straps: black, a gold border, one silver star (brigadier general) / two (major general)
    if (!csa) for (const x of [64, 166]) {
      g.fillStyle = '#E0B040'; g.strokeStyle = L; g.lineWidth = 1.6; g.beginPath(); g.roundRect(x, 186, 26, 11, 2); g.fill(); g.stroke();
      g.fillStyle = '#121018'; g.fillRect(x + 2.5, 188.5, 21, 6);
      const stars = s.stripes ?? 1;
      for (let i = 0; i < stars; i++) { const cx = x + 13 + (stars > 1 ? (i - 0.5) * 9 : 0); g.fillStyle = '#E6E8EC'; g.beginPath(); for (let k = 0; k < 10; k++) { const r = k % 2 ? 1.6 : 3.6, a = -Math.PI / 2 + k * Math.PI / 5; g.lineTo(cx + Math.cos(a) * r, 191.5 + Math.sin(a) * r); } g.closePath(); g.fill(); }
    }
    // the sash: buff silk for a general, crimson for an infantry officer; tied on the left hip with tassels
    const sash = csa ? '#A82A30' : '#D8C08A';
    g.fillStyle = sash; g.strokeStyle = L; g.lineWidth = 2; g.fillRect(62, 262, 132, 14); g.strokeRect(62, 262, 132, 14);
    g.strokeStyle = 'rgba(0,0,0,0.22)'; g.lineWidth = 1.2; for (let x = 66; x < 194; x += 5) { g.beginPath(); g.moveTo(x, 263); g.lineTo(x + 2, 275); g.stroke(); }
    g.fillStyle = sash; g.strokeStyle = L; g.lineWidth = 2; for (const dx of [-5, 3]) { g.beginPath(); g.moveTo(82 + dx, 276); g.lineTo(78 + dx, 306); g.lineTo(88 + dx, 306); g.closePath(); g.fill(); g.stroke(); }
    belt(g, L, csa ? 'frame' : 'eagle');
  } else if (o === 'csa') {
    // the Confederate shell jacket: grey or butternut jean cloth, a standing collar, seven buttons, cut at the waist;
    // the blanket rolled into a horseshoe over the left shoulder, a tin canteen's cotton sling, a frame-buckle belt
    twill(g, 0.18);
    g.strokeStyle = 'rgba(0,0,0,0.42)'; g.lineWidth = 2.2; g.beginPath(); g.moveTo(128, 192); g.lineTo(128, 278); g.stroke();
    for (const yy of [200, 212, 224, 236, 248]) button(g, 128, yy, 3, L, '#B8B2A0');
    g.fillStyle = dk; g.strokeStyle = L; g.lineWidth = 2.5; g.beginPath(); g.moveTo(106, 182); g.quadraticCurveTo(128, 176, 150, 182); g.lineTo(148, 193); g.quadraticCurveTo(128, 189, 108, 193); g.closePath(); g.fill(); g.stroke();
    if (s.accent && s.accent !== s.coat) { g.strokeStyle = s.accent; g.lineWidth = 2; g.beginPath(); g.moveTo(108, 191); g.quadraticCurveTo(128, 187, 148, 191); g.stroke(); } // infantry-blue collar trim
    strap(g, 154, 184, 100, 284, 3, '#C8BCA2', L, 'rgba(60,50,40,0.25)'); // canteen sling
    // the blanket roll: a fat tied sausage of grey-brown wool from the left shoulder down to the right hip
    const roll = () => { g.beginPath(); g.moveTo(84, 182); g.quadraticCurveTo(110, 196, 176, 284); };
    g.lineCap = 'round'; g.strokeStyle = L; g.lineWidth = 24; roll(); g.stroke();
    g.strokeStyle = s.bedroll ?? '#6A5E52'; g.lineWidth = 18; roll(); g.stroke();
    g.strokeStyle = 'rgba(255,255,255,0.18)'; g.lineWidth = 3; g.beginPath(); g.moveTo(88, 180); g.quadraticCurveTo(112, 192, 178, 278); g.stroke();
    g.strokeStyle = '#2A2018'; g.lineWidth = 3; for (const u of [0.22, 0.55, 0.85]) { const x = 84 + (176 - 84) * u + 10 * Math.sin(u * 3), y = 182 + (284 - 182) * u * u * 0.7 + (284 - 182) * u * 0.3; g.beginPath(); g.moveTo(x - 8, y + 6); g.lineTo(x + 8, y - 6); g.stroke(); }
    belt(g, L, 'frame');
  }
}

// --- hats (head centre hx, hy; head radius 80) ---
export function acwHat(g: CanvasRenderingContext2D, s: CharSpec, hx: number, hy: number, L: string): boolean {
  const hc = s.hatCol ?? '#202638';
  if (s.hat === ('forage' as never)) {
    // M1858 forage cap ("bummer"): a soft dark-blue crown slumping forward over a leather visor, a chin strap with two small
    // brass side buttons, the brass infantry horn on the front with the company letter
    const dk = shade(hc, 0.7), lt = shade(hc, 1.22);
    g.fillStyle = hc; g.strokeStyle = L; g.lineWidth = 6;
    g.beginPath(); g.moveTo(hx - 70, hy - 54); g.lineTo(hx - 66, hy - 92); g.quadraticCurveTo(hx - 60, hy - 132, hx - 18, hy - 142); g.quadraticCurveTo(hx + 34, hy - 150, hx + 58, hy - 128);
    g.quadraticCurveTo(hx + 72, hy - 104, hx + 70, hy - 54); g.closePath(); g.fill(); g.stroke();
    g.fillStyle = lt; g.beginPath(); g.moveTo(hx - 56, hy - 126); g.quadraticCurveTo(hx - 10, hy - 150, hx + 52, hy - 128); g.quadraticCurveTo(hx + 10, hy - 134, hx - 56, hy - 126); g.closePath(); g.fill(); // the slumped flat top, catching the light
    g.strokeStyle = 'rgba(0,0,0,0.3)'; g.lineWidth = 2; g.beginPath(); g.moveTo(hx - 58, hy - 118); g.quadraticCurveTo(hx, hy - 128, hx + 60, hy - 116); g.stroke(); // the fold
    g.fillStyle = dk; g.strokeStyle = L; g.lineWidth = 3; g.beginPath(); g.roundRect(hx - 72, hy - 76, 144, 22, 4); g.fill(); g.stroke(); // band
    g.strokeStyle = LEATHER; g.lineWidth = 4; g.beginPath(); g.moveTo(hx - 70, hy - 62); g.lineTo(hx + 70, hy - 62); g.stroke(); // chin strap across the band
    for (const k of [-1, 1]) button(g, hx + k * 66, hy - 62, 3.2, L);
    g.fillStyle = '#12100E'; g.strokeStyle = L; g.lineWidth = 3; g.beginPath(); g.moveTo(hx - 64, hy - 56); g.quadraticCurveTo(hx, hy - 30, hx + 64, hy - 56); g.quadraticCurveTo(hx, hy - 46, hx - 64, hy - 56); g.closePath(); g.fill(); g.stroke(); // visor
    g.strokeStyle = 'rgba(255,255,255,0.35)'; g.lineWidth = 1.6; g.beginPath(); g.moveTo(hx - 40, hy - 47); g.quadraticCurveTo(hx, hy - 37, hx + 30, hy - 46); g.stroke();
    // the brass hunting horn on the crown front, and a company letter
    g.strokeStyle = BRASS; g.lineWidth = 3; g.beginPath(); g.arc(hx - 2, hy - 102, 10, 0.3, Math.PI * 1.8); g.stroke();
    g.fillStyle = BRASS; g.beginPath(); g.moveTo(hx + 8, hy - 108); g.lineTo(hx + 18, hy - 114); g.lineTo(hx + 18, hy - 100); g.closePath(); g.fill();
    g.fillStyle = BRASS_LT; g.font = '900 11px "Open Sans"'; g.textAlign = 'center'; g.fillText(s.signTxt?.slice(0, 1) || 'D', hx - 2, hy - 98); g.textAlign = 'left';
    return true;
  }
  if (s.hat === ('slouch' as never)) {
    // a wide-brimmed felt slouch hat: a dented crown, a ribbon band; an officer's has the gold cord with acorn tassels
    const dk = shade(hc, 0.68), lt = shade(hc, 1.25), wide = 128;
    g.fillStyle = dk; g.strokeStyle = L; g.lineWidth = 6;
    g.beginPath(); g.ellipse(hx, hy - 62, wide, 24, 0, 0, Math.PI * 2); g.fill(); g.stroke(); // brim
    g.fillStyle = 'rgba(255,255,255,0.12)'; g.beginPath(); g.ellipse(hx - 10, hy - 68, wide * 0.86, 13, 0, Math.PI * 1.05, Math.PI * 1.95); g.fill();
    g.fillStyle = hc; g.beginPath(); g.moveTo(hx - 66, hy - 64); g.quadraticCurveTo(hx - 72, hy - 128, hx - 28, hy - 140); g.quadraticCurveTo(hx, hy - 124, hx + 28, hy - 140);
    g.quadraticCurveTo(hx + 72, hy - 128, hx + 66, hy - 64); g.quadraticCurveTo(hx, hy - 52, hx - 66, hy - 64); g.closePath(); g.fill(); g.stroke(); // dented crown
    g.strokeStyle = 'rgba(0,0,0,0.35)'; g.lineWidth = 2.5; g.beginPath(); g.moveTo(hx, hy - 126); g.lineTo(hx + 2, hy - 96); g.stroke(); // the crease
    g.fillStyle = lt; g.beginPath(); g.ellipse(hx - 34, hy - 112, 10, 22, 0.25, 0, 7); g.fill();
    const band = s.ribbon ?? '#14120F';
    g.fillStyle = band; g.strokeStyle = L; g.lineWidth = 2.5; g.beginPath(); g.moveTo(hx - 67, hy - 80); g.quadraticCurveTo(hx, hy - 70, hx + 67, hy - 80); g.lineTo(hx + 66, hy - 66); g.quadraticCurveTo(hx, hy - 56, hx - 66, hy - 66); g.closePath(); g.fill(); g.stroke();
    if (s.trim) { // the officer's gold hat cord, two acorn tassels at the front
      g.strokeStyle = s.trim; g.lineWidth = 3; g.beginPath(); g.moveTo(hx - 66, hy - 74); g.quadraticCurveTo(hx, hy - 63, hx + 66, hy - 74); g.stroke();
      g.fillStyle = s.trim; g.strokeStyle = L; g.lineWidth = 1.2; for (const dx of [-26, -18]) { g.beginPath(); g.moveTo(hx + dx, hy - 66); g.lineTo(hx + dx - 2, hy - 54); g.stroke(); g.beginPath(); g.ellipse(hx + dx - 2, hy - 51, 3.2, 4.5, 0, 0, 7); g.fill(); g.stroke(); }
    }
    return true;
  }
  return false;
}

// --- props (mitten at x, y; side 1 = right hand, -1 = left) ---
export type AcwProp = 'musket' | 'musketAim' | 'log' | 'shovel' | 'axe' | 'sword' | 'usflag' | 'csflag' | 'stone';
export function acwProp(g: CanvasRenderingContext2D, p: string, x: number, y: number, side: 1 | -1, L: string, s: CharSpec): boolean {
  g.lineJoin = 'round'; g.lineCap = 'round'; g.strokeStyle = L;
  const ang = (s as unknown as { propAng?: number }).propAng;
  switch (p) {
    case 'musket': case 'musketAim': {
      // Springfield 1861, held by the wrist of the stock (u = 0). u runs from the butt (-108) to the muzzle (+204).
      const a = p === 'musketAim' ? side * (ang ?? Math.PI / 2) : side * (ang ?? -0.12);
      const c = Math.cos(a), sn = Math.sin(a);
      const P = (u: number, v: number): [number, number] => [x + u * sn + v * c, y - u * c + v * sn];
      const poly = (pts: [number, number][]) => { g.beginPath(); pts.forEach(([u, v], i) => { const [X, Y] = P(u, v); i ? g.lineTo(X, Y) : g.moveTo(X, Y); }); g.closePath(); };
      g.lineWidth = 4; g.strokeStyle = L;
      g.fillStyle = '#B8BEC4'; poly([[40, -6.5], [204, -3.5], [204, 2.5], [40, 3.5]]); g.fill(); g.stroke(); // the bright barrel
      g.fillStyle = '#7A4A26'; poly([[-108, -10], [-84, -9], [-22, -5], [-8, -7], [150, -1], [150, 7], [-8, 9], [-30, 13], [-70, 17], [-108, 20]]); g.fill(); g.stroke(); // walnut stock
      g.strokeStyle = 'rgba(40,20,8,0.45)'; g.lineWidth = 1.4; for (const u of [-96, -80, -60, 20, 70, 110]) { const [X1, Y1] = P(u, -4); const [X2, Y2] = P(u + 14, 6); g.beginPath(); g.moveTo(X1, Y1); g.lineTo(X2, Y2); g.stroke(); } // grain
      g.fillStyle = '#9AA0A8'; g.strokeStyle = L; g.lineWidth = 2.2; for (const u of [60, 108, 146]) poly([[u, -5], [u + 5, -5], [u + 5, 8], [u, 8]]), g.fill(), g.stroke(); // the three bands
      g.fillStyle = '#A8AEB4'; poly([[-16, 5], [14, 5], [14, 15], [-16, 15]]); g.fill(); g.stroke(); // lock plate
      { const [hx1, hy1] = P(-6, 6), [hx2, hy2] = P(-12, 22); g.lineWidth = 3.5; g.strokeStyle = L; g.beginPath(); g.moveTo(hx1, hy1); g.quadraticCurveTo(hx1, hy2, hx2, hy2); g.stroke(); } // the side hammer
      { const [t1, t2] = P(-14, -9), [t3, t4] = P(-26, -18); g.lineWidth = 2.5; g.beginPath(); g.moveTo(t1, t2); g.quadraticCurveTo(t3, t2, t3, t4); g.stroke(); } // trigger guard
      g.strokeStyle = '#8A9096'; g.lineWidth = 2; { const [r1, r2] = P(40, -8.5), [r3, r4] = P(206, -6); g.beginPath(); g.moveTo(r1, r2); g.lineTo(r3, r4); g.stroke(); } // ramrod
      g.strokeStyle = '#5A3820'; g.lineWidth = 3; { const [s1, t1] = P(-86, -12), [s2, t2] = P(108, -8); g.beginPath(); g.moveTo(s1, t1); g.quadraticCurveTo((s1 + s2) / 2 - 16 * c, (t1 + t2) / 2 - 16 * sn, s2, t2); g.stroke(); } // leather sling
      if ((s as unknown as { bayonet?: boolean }).bayonet) { g.fillStyle = '#C8CED4'; g.strokeStyle = L; g.lineWidth = 2; poly([[196, 4], [206, 6], [276, 2], [206, 9]]); g.fill(); g.stroke(); }
      return true;
    }
    case 'log': { // a felled oak log on the shoulder: bark, an axe-cut end showing pale wood and rings (1.5 m x 0.22 m)
      const cx = x - side * 10, cy = y - 34, len = 330, r = 24;
      g.fillStyle = '#5C4A3A'; g.strokeStyle = L; g.lineWidth = 5; g.beginPath(); g.roundRect(cx - len / 2, cy - r, len, r * 2, r * 0.6); g.fill(); g.stroke();
      g.strokeStyle = 'rgba(20,12,8,0.55)'; g.lineWidth = 2; for (let k = -len / 2 + 14; k < len / 2 - 20; k += 17) { g.beginPath(); g.moveTo(cx + k, cy - r + 4); g.quadraticCurveTo(cx + k + 6, cy, cx + k + 2, cy + r - 4); g.stroke(); } // bark furrows
      g.fillStyle = 'rgba(255,240,220,0.18)'; g.fillRect(cx - len / 2 + 10, cy - r + 5, len - 30, 6);
      const ex = cx + side * (len / 2 - 2);
      g.fillStyle = '#D8B47E'; g.strokeStyle = L; g.lineWidth = 4; g.beginPath(); g.ellipse(ex, cy, 12, r, 0, 0, 7); g.fill(); g.stroke();
      g.strokeStyle = 'rgba(120,80,40,0.6)'; g.lineWidth = 1.3; for (const k of [0.35, 0.65]) { g.beginPath(); g.ellipse(ex, cy, 12 * k, r * k, 0, 0, 7); g.stroke(); }
      return true;
    }
    case 'shovel': { // a long-handled, round-point iron shovel (period issue), the blade loaded with dirt when dig > 0
      const a = side * (ang ?? 0.5), c = Math.cos(a), sn = Math.sin(a);
      const P = (u: number, v: number): [number, number] => [x + u * sn + v * c, y + u * c - v * sn];
      g.strokeStyle = L; g.lineWidth = 9; { const [a1, b1] = P(-70, 0), [a2, b2] = P(150, 0); g.beginPath(); g.moveTo(a1, b1); g.lineTo(a2, b2); g.stroke(); g.strokeStyle = '#A07444'; g.lineWidth = 5.5; g.stroke(); }
      g.fillStyle = '#4C4C4E'; g.strokeStyle = L; g.lineWidth = 4; g.beginPath(); { const pts: [number, number][] = [[146, -16], [150, 16], [196, 14], [214, 0], [196, -14]]; pts.forEach(([u, v], i) => { const [X, Y] = P(u, v); i ? g.lineTo(X, Y) : g.moveTo(X, Y); }); } g.closePath(); g.fill(); g.stroke();
      if ((s as unknown as { dirt?: number }).dirt) { const [X, Y] = P(184, 0); g.fillStyle = '#7A4E32'; g.beginPath(); g.ellipse(X, Y, 20, 14, a, 0, 7); g.fill(); g.strokeStyle = L; g.lineWidth = 2.5; g.stroke(); }
      return true;
    }
    case 'axe': { // a felling axe: a hickory helve, a steel head with a bright bit
      const a = side * (ang ?? -0.4), c = Math.cos(a), sn = Math.sin(a);
      const P = (u: number, v: number): [number, number] => [x + u * sn + v * c, y - u * c + v * sn];
      g.strokeStyle = L; g.lineWidth = 9; { const [a1, b1] = P(-30, 0), [a2, b2] = P(170, 0); g.beginPath(); g.moveTo(a1, b1); g.lineTo(a2, b2); g.stroke(); g.strokeStyle = '#C49A62'; g.lineWidth = 5.5; g.stroke(); }
      g.fillStyle = '#3E3E42'; g.strokeStyle = L; g.lineWidth = 4; g.beginPath(); { const pts: [number, number][] = [[150, -10], [186, -10], [192, -34], [200, -36], [198, 14], [186, 10], [150, 10]]; pts.forEach(([u, v], i) => { const [X, Y] = P(u, v); i ? g.lineTo(X, Y) : g.moveTo(X, Y); }); } g.closePath(); g.fill(); g.stroke();
      g.strokeStyle = '#E8ECF0'; g.lineWidth = 2.5; { const [a1, b1] = P(197, -32), [a2, b2] = P(196, 10); g.beginPath(); g.moveTo(a1, b1); g.lineTo(a2, b2); g.stroke(); }
      return true;
    }
    case 'sword': { // a foot officer's sword raised: a slightly curved bright blade, a brass hilt with the knuckle bow
      const a = side * (ang ?? 0.35), c = Math.cos(a), sn = Math.sin(a);
      const P = (u: number, v: number): [number, number] => [x + u * sn + v * c, y - u * c + v * sn];
      g.fillStyle = '#D4DAE0'; g.strokeStyle = L; g.lineWidth = 3.5; g.beginPath(); { const pts: [number, number][] = [[16, -4], [190, 2], [204, 6], [190, 8], [16, 5]]; pts.forEach(([u, v], i) => { const [X, Y] = P(u, v); i ? g.lineTo(X, Y) : g.moveTo(X, Y); }); } g.closePath(); g.fill(); g.stroke();
      g.strokeStyle = 'rgba(255,255,255,0.8)'; g.lineWidth = 1.5; { const [a1, b1] = P(30, -1), [a2, b2] = P(180, 3); g.beginPath(); g.moveTo(a1, b1); g.lineTo(a2, b2); g.stroke(); }
      g.strokeStyle = BRASS; g.lineWidth = 4; { const [a1, b1] = P(14, -12), [a2, b2] = P(-24, 0), [a3, b3] = P(14, 12); g.beginPath(); g.moveTo(a1, b1); g.quadraticCurveTo(a2, b2 - 10, a3, b3); g.stroke(); }
      g.fillStyle = BRASS; g.strokeStyle = L; g.lineWidth = 2; { const [X, Y] = P(-14, 0); g.beginPath(); g.arc(X, Y, 6, 0, 7); g.fill(); g.stroke(); }
      return true;
    }
    case 'usflag': case 'csflag': { // regimental colours on a staff: the 1863 national flag, or the Army of Northern Virginia battle flag
      const ph = (s as unknown as { flagPh?: number }).flagPh ?? 0;
      g.strokeStyle = L; g.lineWidth = 7; g.beginPath(); g.moveTo(x - side * 4, y + 120); g.lineTo(x + side * 6, y - 230); g.stroke(); g.strokeStyle = '#8A6038'; g.lineWidth = 3.5; g.stroke();
      const fx0 = x + side * 8, fy0 = y - 226, W = 190 * side, H = 120;
      const wave = (u: number) => Math.sin(u * 5 + ph) * 8 * u;
      const cloth = () => { g.beginPath(); for (let i = 0; i <= 12; i++) { const u = i / 12; g.lineTo(fx0 + W * u, fy0 + wave(u)); } for (let i = 12; i >= 0; i--) { const u = i / 12; g.lineTo(fx0 + W * u, fy0 + H + wave(u)); } g.closePath(); };
      g.save(); cloth(); g.clip();
      if (p === 'usflag') { for (let k = 0; k < 13; k++) { g.fillStyle = k % 2 ? '#F4F0E6' : '#B8262E'; g.fillRect(Math.min(fx0, fx0 + W) - 4, fy0 - 12 + k * (H + 20) / 13, Math.abs(W) + 8, (H + 20) / 13 + 0.5); }
        g.fillStyle = '#1E2C66'; g.fillRect(side > 0 ? fx0 - 2 : fx0 - 80, fy0 - 10, 82, 66); g.fillStyle = '#F4F0E6'; for (let i = 0; i < 5; i++) for (let j = 0; j < 7; j++) { g.beginPath(); g.arc(fx0 + side * (8 + j * 10.5), fy0 + 2 + i * 11 + wave(j * 0.05), 1.8, 0, 7); g.fill(); } }
      else { g.fillStyle = '#B8262E'; g.fillRect(Math.min(fx0, fx0 + W) - 4, fy0 - 12, Math.abs(W) + 8, H + 24);
        g.strokeStyle = '#F4F0E6'; g.lineWidth = 26; g.beginPath(); g.moveTo(fx0, fy0); g.lineTo(fx0 + W, fy0 + H); g.moveTo(fx0 + W, fy0); g.lineTo(fx0, fy0 + H); g.stroke();
        g.strokeStyle = '#1E2C66'; g.lineWidth = 20; g.stroke(); g.fillStyle = '#F4F0E6'; for (let k = -3; k <= 3; k++) if (k) { for (const sg of [1, -1]) { g.beginPath(); g.arc(fx0 + W / 2 + (W / 2) * (k / 3.6), fy0 + H / 2 + sg * (H / 2) * (k / 3.6), 3, 0, 7); g.fill(); } } g.beginPath(); g.arc(fx0 + W / 2, fy0 + H / 2, 3, 0, 7); g.fill(); }
      g.fillStyle = 'rgba(0,0,0,0.16)'; for (let i = 0; i < 12; i++) { const u = i / 12; if (Math.cos(u * 5 + ph) > 0.3) g.fillRect(fx0 + W * u, fy0 - 20, W / 12, H + 40); } // fold shading
      g.restore(); g.strokeStyle = L; g.lineWidth = 4; cloth(); g.stroke();
      return true;
    }
    case 'stone': { // a field stone carried in both mittens in front of the belly
      g.fillStyle = '#7C766C'; g.strokeStyle = L; g.lineWidth = 5; g.beginPath(); g.ellipse(x - side * 26, y - 6, 34, 26, 0.2, 0, 7); g.fill(); g.stroke();
      g.fillStyle = 'rgba(160,190,140,0.5)'; g.beginPath(); g.ellipse(x - side * 36, y - 14, 10, 6, 0.4, 0, 7); g.fill();
      return true;
    }
  }
  return false;
}
