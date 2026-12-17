// Canvas painters: one body plan for every human, plus signs, chalkboard panels and paper props.
import * as THREE from 'three';
import { isKit, kitTail, kitBody, kitHat, kitFace, kitHands, kitProp } from './genie';
import { isAcw, acwBody, acwHat, acwProp } from './acw';
import { isDeel, mongolSkirt, mongolBody, mongolOver, gutal, seatLeg, braids, chinBeard, mongolHat, mongolProp } from './mongol';
import { isSea, seaBody, seaHat } from './seakit';

export let LINE = '#1A1714';
// "locked" look (from the 30 fps reference study): flat head + lilac shade, warm outline,
// baked body shade, a dark separation ring on dark shots. 'base' keeps the original paint.
const LINE_BASE = '#1A1714', LINE_LOCKED = '#160C0E'; // their line core is near-black warm brown (#150904-#1E0200 sampled on f511)
let LOOK: 'base' | 'locked' = 'base';
let RING = false; // dark separation ring round the head (night / dark backgrounds only)
export const setLook = (l: 'base' | 'locked', ring = false) => { LOOK = l; RING = l === 'locked' && ring; };
export const SKIN = '#F4EBDC';
export const SIGN_FONT = 'Open Sans'; // in-world signs use Open Sans
export const CHALK_FONT = 'Open Sans';

export type Eyes = 'dot' | 'ring' | 'half' | 'arc' | 'line' | 'shut' | 'sparkle' | 'wedge';
export type Mouth = 'line' | 'smirk' | 'o' | 'squiggle' | 'teeth' | 'grin' | 'smile' | 'open' | 'laughHold' | 'chew' | 'yawn';
export type Hat = 'kerchief' | 'bicorne' | 'crown' | 'bearskin' | 'shako' | 'mitre' | 'top' | 'bowler' | 'cap' | 'deer' | 'bonnet' | 'beanie' | 'peaked' | 'dixie' | 'nightcap' | 'chef' | 'hood' | 'coif' | 'visor' | 'adrian' | 'stahlhelm' | 'khan' | 'mongol' | 'helmM' | 'scarfM' | 'turban' | 'kimtop' | 'workcap' | 'kpacap' | 'porkpie' | 'pillbox' | 'fedora' | 'brodie' | 'forage' | 'slouch' | 'souwester' | 'none';
export type Prop = 'plate' | 'globe' | 'net' | 'book' | 'cue' | 'cheques' | 'letter' | 'umbrella' | 'stick' | 'placard' | 'paper' | 'mug' | 'rope' | 'bucket' | 'pencil' | 'telescope' | 'cup' | 'cards' | 'ukulele' | 'gavel' | 'newspaper' | 'fork' | 'pointer' | 'pipe' | 'chalk' | 'finger' | 'tray' | 'trayEmpty' | 'paddle' | 'cash' | 'bill' | 'flask' | 'egg' | 'posy' | 'juniper' | 'towel' | 'candle' | 'loaf' | 'cabbage' | 'bottle' | 'coin' | 'coinCup' | 'coke' | 'phone' | 'sign' | 'planner' | 'scroll' | 'hoe' | 'wheat' | 'charcoal' | 'books' | 'toise' | 'quill' | 'snowball' | 'straw' | 'cushion' | 'cushionCrown' | 'crownHeld' | 'flag' | 'hanky' | 'bow' | 'flask' | 'spear' | 'torch' | 'scrollM' | 'aaruul' | 'silk' | 'ingot' | 'whip' | 'figure' | 'lamp' | 'watch' | 'three' | 'snap' | 'ladle' | 'bundles' | 'rifle' | 'spade' | 'sack' | 'grenade' | 'letterpad' | 'musket' | 'musketAim' | 'log' | 'shovel' | 'axe' | 'sword' | 'usflag' | 'csflag' | 'stone' | 'none';
export type CharSpec = {
  coat: string; trousers: string; accent: string; hat?: Hat; hatCol?: string;
  beard?: string; specs?: boolean; chops?: boolean; mustache?: boolean;
  eyes: Eyes; mouth: Mouth; brow: number; look?: number;
  tint?: string; sweat?: boolean; steam?: boolean; ears?: boolean;
  armL: number; armR: number; legL: number; legR: number;
  propR?: Prop; propL?: Prop; pack?: string; scarf?: string; blanket?: string; starry?: boolean; chewPh?: number;
  // Albert's kit: the cloud of hair, white brows, walrus mustache, nose, eye bags, tweed jacket, sandals
  hair?: 'albert'; hairPh?: number; float?: number; browCol?: string; walrus?: boolean; nose?: boolean; bags?: boolean;
  outfit?: 'tweed' | 'apron' | 'suit' | 'uniform' | 'greatcoat' | 'coronation' | 'cadet' | 'grenadier' | 'soldier' | 'doctor' | 'pope' | 'gent' | 'corsican' | 'tunic' | 'overalls' | 'poilu' | 'feldgrau' | 'deel' | 'lamellar' | 'brocade' | 'worker' | 'genie' | 'mao' | 'kpa' | 'sport' | 'lady' | 'prison' | 'waiter' | 'sweeper' | 'tommy' | 'union' | 'frock' | 'csa' | 'csaOff' | 'oilskin'; shoes?: 'sandal';
  // the genie kit (genie.ts): smoke tail phase + colour, itchy right eye (0-1) and its twitch phase, limp right hand (0-1), binoculars, lamp jewels (bitmask), dust
  tail?: number; tailCol?: string; eyeItch?: number; itchPh?: number; limp?: number; limpPh?: number; bino?: boolean; jewelsOn?: number; dusty?: number;
  // the Mongol kit (mongol.ts): trim colour, sash, knot buttons, armour plates, boots, braids, quiver, bells, paiza, hat ribbon/fur, seated on a horse
  beardStyle?: 'full' | 'chin' | 'stache'; bedroll?: string; trim?: string; sash?: string; button?: string; armour?: string; bootCol?: string; braids?: boolean; quiver?: boolean; bells?: boolean; bellPh?: number; paiza?: boolean; ribbon?: string; furCol?: string; mounted?: boolean; seatDir?: number;
  // the camouflage tree: wrapped puttees (colour), tall marching boots, a bullet hole in the helmet, beans on the face, a dark smudge
  puttees?: string; boots?: boolean; dent?: boolean; beans?: number; mud?: boolean; turn?: number; back?: boolean; dizzy?: number; blush?: boolean; hatLift?: number;
  // the auction: a numbered bid paddle, a gold bow tie, hair tufts
  bendL?: number; bendR?: number; legBend?: number; handFront?: boolean;
  // whole-body acting: lean (rad, about the hips; - = toward screen-left), hip shift/dip (px), squash (+ = stretch),
  // head roll about the neck (rad) and head offset (px)
  lean?: number; bodyX?: number; bodyY?: number; sq?: number; headRot?: number; headDX?: number; headDY?: number;
  headShape?: 'round' | 'bean' | 'squircle' | 'egg' | 'kim'; bodyShape?: 'bean' | 'bell' | 'barrel' | 'stout'; jowls?: boolean; headTilt?: number;
  paddleTxt?: string; paddleCol?: string; bowtie?: string; tufts?: string;
  // the plague: a long gown (doctor, priest), a white collar, soot, a bubo under the arm, scratch marks, smoke phase
  // the Buffett day: suit and tie, swept silver or slick black hair, browline glasses, ears, sign text, NO stamp, headline
  // the bunker: a small square mustache, a side-parted flap of hair; 'tunic' (plain field-grey, no insignia), 'overalls' (the crews)
  brush?: boolean;
  // WW1 kit: sergeant's chevrons on the tunic, a dirt smudge on the helmet
  stripes?: number;
  // the 1860s kit (acw.ts): musket/axe/shovel/sword angle (rad), a fixed bayonet, dirt on the shovel, flag wave phase
  propAng?: number; bayonet?: boolean; dirt?: number; flagPh?: number;
  tie?: string; hairStyle?: 'swept' | 'slick' | 'forelock' | 'bun' | 'curls' | 'side'; hairCol?: string; glasses?: boolean; bigEars?: boolean; signTxt?: string; stamp?: number; paperTxt?: string;
  robe?: boolean; earrings?: boolean; collar?: boolean; epaulettes?: string; shadeSide?: 1 | -1; paperHead?: string; tearDrops?: number; soot?: boolean; sand?: number; lump?: number; itch?: number; smokePh?: number;
};

// The rig is drawn in a 256x384 body space, offset inside a larger canvas so props can stick out.
export const CW = 448, CH = 576, OX = 96, OY = 112;
export const FEET = 300 + 128 + 4; // body-space y of the soles
export const PX = 220; // canvas px per world unit
const cache = new Map<string, { tex: THREE.CanvasTexture; used: number }>();
let frameNo = 0;
export const setFrame = (f: number) => { frameNo = f; };
const q = (x: number) => Math.round(x * 4) / 4;

export const charTexture = (s: CharSpec) => {
  const n = { ...s, armL: q(s.armL), armR: q(s.armR), legL: q(s.legL), legR: q(s.legR), look: q(s.look ?? 0) };
  const key = LOOK + (RING ? 'R' : '') + JSON.stringify(n);
  const hit = cache.get(key);
  if (hit) { hit.used = frameNo; return hit.tex; }
  // keep the cache small: each 2x character texture is ~5 MB of GPU memory, and 4 render tabs each hold their own
  if (cache.size > 40) for (const [k, v] of cache) if (v.used !== frameNo) { v.tex.dispose(); cache.delete(k); }
  // painted at 2x so the lines stay crisp and dark when a character is close to the lens
  const c = document.createElement('canvas'); c.width = CW * 2; c.height = CH * 2;
  const g = c.getContext('2d')!;
  g.scale(2, 2); g.translate(OX, OY);
  drawChar(g, n);
  const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 4;
  cache.set(key, { tex, used: frameNo });
  return tex;
};

const limb = (g: CanvasRenderingContext2D, x: number, y: number, ang: number, len: number, bend: number, bend2?: number) => {
  const ex = x + Math.sin(ang) * len, ey = y + Math.cos(ang) * len;
  const nx = Math.cos(ang), ny = -Math.sin(ang), b2 = bend2 ?? bend * 0.55;
  const c1x = x + (ex - x) / 3 + nx * bend, c1y = y + (ey - y) / 3 + ny * bend;
  const c2x = x + (ex - x) * 2 / 3 + nx * b2, c2y = y + (ey - y) * 2 / 3 + ny * b2;
  g.beginPath(); g.moveTo(x, y); g.bezierCurveTo(c1x, c1y, c2x, c2y, ex, ey); g.stroke();
  return [ex, ey];
};

let PAPER_HEAD = '', PADDLE_TXT = '', PADDLE_INK = '#2A1C12', PADDLE_RING = '#C8392F', SIGN_TXT = '', STAMP = 0, PAPER_TXT = '';
// the gold crown: a jewelled band, five points with pearls, red velvet inside, a little cross on top
export function crownShape(g: CanvasRenderingContext2D, cx: number, by: number, k: number) {
  g.save(); g.translate(cx, by); g.scale(k, k); g.strokeStyle = LINE; g.lineJoin = 'round';
  g.fillStyle = '#A3202C'; g.lineWidth = 6; g.beginPath(); g.ellipse(0, -44, 60, 40, 0, Math.PI, 0); g.fill(); g.stroke();
  g.fillStyle = '#E8B83A'; g.beginPath(); g.moveTo(-66, 0);
  for (let i = 0; i <= 4; i++) { const px = -66 + i * 33; g.lineTo(px, -54 - (i % 2 ? -8 : 10)); if (i < 4) g.lineTo(px + 16.5, -18); }
  g.lineTo(66, 0); g.closePath(); g.fill(); g.lineWidth = 6.5; g.stroke();
  g.fillStyle = '#F6D266'; g.beginPath(); g.roundRect(-70, -22, 140, 26, 6); g.fill(); g.stroke();
  for (const [jx, c] of [[-44, '#2B6CC8'], [0, '#C8282E'], [44, '#2F9A58']] as [number, string][]) { g.fillStyle = c; g.lineWidth = 3.5; g.beginPath(); g.ellipse(jx, -9, 9, 7, 0, 0, 7); g.fill(); g.stroke(); }
  g.fillStyle = '#FBF7EE'; g.lineWidth = 3; for (let i = 0; i <= 4; i++) { const px = -66 + i * 33; g.beginPath(); g.arc(px, -58 - (i % 2 ? -8 : 10), 7, 0, 7); g.fill(); g.stroke(); }
  g.fillStyle = '#E8B83A'; g.lineWidth = 4; g.beginPath(); g.rect(-5, -104, 10, 26); g.rect(-13, -96, 26, 9); g.fill(); g.stroke();
  g.strokeStyle = 'rgba(255,255,240,0.8)'; g.lineWidth = 3; g.beginPath(); g.moveTo(-58, -16); g.lineTo(-30, -16); g.stroke();
  g.restore();
}
function drawProp(g: CanvasRenderingContext2D, p: Prop, x: number, y: number, side: 1 | -1) {
  g.save(); g.lineJoin = 'round'; g.lineCap = 'round'; g.strokeStyle = LINE;
  if (mongolProp(g, p, x, y, side, LINE)) { g.restore(); return; }
  if (kitProp(g, p, x, y, side, LINE, CUR)) { g.restore(); return; }
  if (acwProp(g, p, x, y, side, LINE, CUR)) { g.restore(); return; }
  switch (p) {
    case 'plate': // a flat dinner plate held up edge-on-ish
      g.fillStyle = '#FBF7EE'; g.lineWidth = 6; g.beginPath(); g.ellipse(x + side * 6, y - 26, 44, 14, side * -0.15, 0, Math.PI * 2); g.fill(); g.stroke();
      g.strokeStyle = '#6E8FB8'; g.lineWidth = 3; g.beginPath(); g.ellipse(x + side * 6, y - 26, 30, 8, side * -0.15, 0, Math.PI * 2); g.stroke();
      break;
    case 'globe': {
      const cx = x + side * 4, cy = y - 30, r = 30;
      g.fillStyle = '#5B93C9'; g.lineWidth = 6; g.beginPath(); g.arc(cx, cy, r, 0, Math.PI * 2); g.fill();
      g.save(); g.clip(); g.fillStyle = '#6FAE5C';
      g.beginPath(); g.ellipse(cx - 10, cy - 10, 14, 10, 0.5, 0, 7); g.ellipse(cx + 14, cy + 10, 12, 16, -0.3, 0, 7); g.fill(); g.restore();
      g.beginPath(); g.arc(cx, cy, r, 0, Math.PI * 2); g.stroke();
      g.fillStyle = 'rgba(255,255,255,0.6)'; g.beginPath(); g.arc(cx - 11, cy - 12, 7, 0, 7); g.fill();
      break;
    }
    case 'net':
      g.lineWidth = 6; g.beginPath(); g.moveTo(x, y + 20); g.lineTo(x + side * 40, y - 120); g.stroke();
      g.fillStyle = 'rgba(255,255,255,0.55)'; g.lineWidth = 5; g.beginPath(); g.ellipse(x + side * 54, y - 152, 30, 36, side * 0.3, 0, 7); g.fill(); g.stroke();
      g.lineWidth = 2; for (let i = -2; i <= 2; i++) { g.beginPath(); g.moveTo(x + side * 54 + i * 10, y - 186); g.lineTo(x + side * 54 + i * 10, y - 118); g.stroke(); }
      break;
    case 'book':
      g.fillStyle = '#8C2F2F'; g.lineWidth = 5; g.beginPath(); g.roundRect(x - 34, y - 70, 68, 84, 6); g.fill(); g.stroke();
      g.fillStyle = '#F2D488'; g.textAlign = 'center'; g.font = `900 13px ${SIGN_FONT}`; g.fillText('EVOLUTION', x, y - 36);
      g.font = `700 10px ${SIGN_FONT}`; g.fillText('Darwin &', x, y - 18); g.fillText('Wallace', x, y - 6);
      break;
    case 'cue':
      g.lineWidth = 7; g.strokeStyle = '#B58A4E'; g.beginPath(); g.moveTo(x - side * 30, y + 60); g.lineTo(x + side * 50, y - 150); g.stroke();
      g.strokeStyle = '#3a2a1c'; g.lineWidth = 9; g.beginPath(); g.moveTo(x - side * 30, y + 60); g.lineTo(x - side * 14, y + 18); g.stroke();
      break;
    case 'stick':
      g.lineWidth = 8; g.strokeStyle = '#7a5532'; g.beginPath(); g.moveTo(x - side * 6, y + 40); g.lineTo(x + side * 14, y - 130); g.stroke();
      break;
    case 'cheques':
      for (const [dx, dy, a] of [[-10, -6, -0.2], [8, -16, 0.15]] as [number, number, number][]) {
        g.save(); g.translate(x + dx, y + dy); g.rotate(a);
        g.fillStyle = '#F6EFD8'; g.lineWidth = 4; g.beginPath(); g.rect(-40, -22, 80, 44); g.fill(); g.stroke();
        g.fillStyle = '#2E5A3A'; g.textAlign = 'center'; g.font = `900 22px ${SIGN_FONT}`; g.fillText('Â£500', 0, 8); g.restore();
      }
      break;
    case 'letter':
      g.save(); g.translate(x, y - 10); g.rotate(-0.2 * side);
      g.fillStyle = '#F4EAD2'; g.lineWidth = 4; g.beginPath(); g.rect(-36, -24, 72, 48); g.fill(); g.stroke();
      g.beginPath(); g.moveTo(-36, -24); g.lineTo(0, 4); g.lineTo(36, -24); g.stroke(); g.restore();
      break;
    case 'umbrella':
      g.lineWidth = 6; g.beginPath(); g.moveTo(x, y + 10); g.lineTo(x + side * 10, y - 150); g.stroke();
      g.fillStyle = '#2b2b33'; g.beginPath(); g.moveTo(x + side * 10 - 90, y - 140);
      g.quadraticCurveTo(x + side * 10, y - 240, x + side * 10 + 90, y - 140); g.closePath(); g.fill(); g.stroke();
      break;
    case 'placard':
      g.lineWidth = 6; g.strokeStyle = '#7a5532'; g.beginPath(); g.moveTo(x, y + 30); g.lineTo(x, y - 100); g.stroke();
      g.strokeStyle = LINE; g.fillStyle = '#F4EAD2'; g.lineWidth = 5; g.beginPath(); g.rect(x - 60, y - 170, 120, 76); g.fill(); g.stroke();
      g.fillStyle = '#7A2A20'; g.textAlign = 'center'; g.font = `900 40px ${SIGN_FONT}`; g.fillText('FLAT!', x, y - 118);
      break;
    case 'mug': { // coffee mug, held level: the coffee surface is a dead-flat line
      const mx = x + side * 4, my = y - 22;
      g.fillStyle = '#F7F2E6'; g.lineWidth = 5; g.beginPath(); g.roundRect(mx - 22, my - 26, 44, 50, 8); g.fill(); g.stroke();
      g.beginPath(); g.arc(mx + side * 26, my, 12, -1.2, 1.2); g.stroke();
      g.fillStyle = '#6B3E22'; g.beginPath(); g.ellipse(mx, my - 24, 19, 5, 0, 0, 7); g.fill();
      g.strokeStyle = 'rgba(255,255,255,0.7)'; g.lineWidth = 3;
      for (const k of [-8, 8]) { g.beginPath(); g.moveTo(mx + k, my - 36); g.quadraticCurveTo(mx + k + 8, my - 50, mx + k, my - 62); g.stroke(); }
      g.fillStyle = '#E2533A'; g.fillRect(mx - 22, my - 4, 44, 10);
      break;
    }
    case 'rope': { // a coil of rope
      const cx = x + side * 6, cy = y - 6;
      g.strokeStyle = '#8A6234'; g.lineWidth = 9;
      for (let i = 0; i < 4; i++) { g.beginPath(); g.ellipse(cx, cy + i * 3, 34 - i * 2, 40 - i * 2, 0, 0, 7); g.stroke(); }
      g.strokeStyle = '#C79A5A'; g.lineWidth = 3;
      for (let i = 0; i < 4; i++) { g.beginPath(); g.ellipse(cx, cy + i * 3, 34 - i * 2, 40 - i * 2, 0, 0.4, 2.4); g.stroke(); }
      break;
    }
    case 'bucket': { // a heavy bucket of wet concrete hanging from the mitten
      const bx = x + side * 2, by = y + 10;
      g.lineWidth = 4; g.beginPath(); g.arc(bx, by + 4, 20, Math.PI * 1.05, Math.PI * 1.95); g.stroke();
      g.fillStyle = '#8d9096'; g.lineWidth = 5; g.beginPath(); g.moveTo(bx - 24, by + 6); g.lineTo(bx + 24, by + 6); g.lineTo(bx + 18, by + 52); g.lineTo(bx - 18, by + 52); g.closePath(); g.fill(); g.stroke();
      g.fillStyle = '#b9b4a6'; g.beginPath(); g.ellipse(bx, by + 8, 22, 5, 0, 0, 7); g.fill();
      break;
    }
    case 'pencil':
      g.lineWidth = 9; g.strokeStyle = '#E8B33A'; g.beginPath(); g.moveTo(x - side * 4, y + 22); g.lineTo(x + side * 10, y - 34); g.stroke();
      g.lineWidth = 4; g.strokeStyle = LINE; g.beginPath(); g.moveTo(x + side * 10, y - 34); g.lineTo(x + side * 13, y - 46); g.stroke();
      break;
    case 'telescope': // brass telescope tucked under the arm (the admiral's hero marker)
      g.save(); g.translate(x, y - 6); g.rotate(side * -0.9);
      g.fillStyle = '#D9A93A'; g.lineWidth = 5; g.beginPath(); g.roundRect(-10, -62, 20, 92, 5); g.fill(); g.stroke();
      g.fillStyle = '#B8862A'; g.beginPath(); g.roundRect(-13, -70, 26, 18, 4); g.fill(); g.stroke();
      g.fillStyle = '#6a4a1e'; g.fillRect(-10, -14, 20, 8); g.restore();
      break;
    case 'cup': // small white sake cup
      g.fillStyle = '#FBF7EE'; g.lineWidth = 5; g.beginPath(); g.moveTo(x - 20, y - 34); g.lineTo(x + 20, y - 34); g.lineTo(x + 12, y - 8); g.lineTo(x - 12, y - 8); g.closePath(); g.fill(); g.stroke();
      g.fillStyle = '#d7c79a'; g.beginPath(); g.ellipse(x, y - 34, 18, 4, 0, 0, 7); g.fill();
      break;
    case 'cards': // a fan of playing cards
      for (let i = -2; i <= 2; i++) {
        g.save(); g.translate(x, y); g.rotate(i * 0.22);
        g.fillStyle = '#FBF7EE'; g.lineWidth = 3.5; g.beginPath(); g.roundRect(-13, -52, 26, 38, 4); g.fill(); g.stroke();
        g.fillStyle = i % 2 ? '#B23A2E' : LINE; g.beginPath(); g.arc(0, -36, 5, 0, 7); g.fill(); g.restore();
      }
      break;
    case 'ukulele':
      g.save(); g.translate(x, y); g.rotate(side * -0.7);
      g.fillStyle = '#C98A44'; g.lineWidth = 5; g.beginPath(); g.ellipse(0, 10, 22, 26, 0, 0, 7); g.fill(); g.stroke();
      g.beginPath(); g.ellipse(0, -22, 17, 18, 0, 0, 7); g.fill(); g.stroke();
      g.fillStyle = LINE; g.beginPath(); g.arc(0, 4, 7, 0, 7); g.fill();
      g.fillStyle = '#6b4320'; g.fillRect(-4, -96, 8, 66); g.strokeRect(-4, -96, 8, 66); g.restore();
      break;
    case 'gavel':
      g.save(); g.translate(x, y); g.rotate(side * -0.5);
      g.lineWidth = 8; g.strokeStyle = '#6b4320'; g.beginPath(); g.moveTo(0, 14); g.lineTo(0, -54); g.stroke();
      g.fillStyle = '#7a4a24'; g.strokeStyle = LINE; g.lineWidth = 5; g.beginPath(); g.roundRect(-26, -76, 52, 24, 7); g.fill(); g.stroke(); g.restore();
      break;
    case 'newspaper': { // held open in front of the chest, headline facing out
      const nx = x - side * 54, ny = y - 30;
      g.save(); g.translate(nx, ny); g.rotate(-0.04 * side);
      g.fillStyle = '#F1EBDC'; g.lineWidth = 5; g.beginPath(); g.rect(-74, -62, 148, 112); g.fill(); g.stroke();
      g.fillStyle = LINE; g.textAlign = 'center'; g.textBaseline = 'alphabetic'; g.font = PAPER_TXT ? `800 11px 'Open Sans'` : `700 11px ${SIGN_FONT}`; g.fillText(PAPER_HEAD || (PAPER_TXT ? 'OMAHA MORNING NEWS' : 'THE WASHINGTON DAILY'), 0, -48);
      g.fillRect(-66, -44, 132, 2.5);
      { const L = (PAPER_TXT || 'NOT OUR/WAR').split('/'), F = PAPER_TXT ? 'Open Sans' : SIGN_FONT, Wt = PAPER_TXT ? 800 : 900; fitText(g, L[0], 0, -14, 132, 30, Wt, F); if (L[1]) fitText(g, L[1], 0, 16, 132, 30, Wt, F); }
      g.fillStyle = '#9a9384'; for (let i = 0; i < 4; i++) { g.fillRect(-66, 26 + i * 6, 60, 3); g.fillRect(6, 26 + i * 6, 60, 3); }
      g.restore();
      break;
    }
    case 'fork': { // a fork with a little aircraft carrier speared on it
      g.lineWidth = 7; g.beginPath(); g.moveTo(x, y + 14); g.lineTo(x + side * 6, y - 66); g.stroke();
      g.lineWidth = 4; for (const k of [-8, 0, 8]) { g.beginPath(); g.moveTo(x + side * 6 + k, y - 66); g.lineTo(x + side * 6 + k, y - 88); g.stroke(); }
      g.fillStyle = '#7d8590'; g.lineWidth = 4; g.beginPath(); g.moveTo(x + side * 6 - 46, y - 92); g.lineTo(x + side * 6 + 46, y - 92); g.lineTo(x + side * 6 + 36, y - 80); g.lineTo(x + side * 6 - 40, y - 80); g.closePath(); g.fill(); g.stroke();
      g.fillStyle = '#5c636c'; g.fillRect(x + side * 6 + 14, y - 104, 10, 12); g.strokeRect(x + side * 6 + 14, y - 104, 10, 12);
      break;
    }
    case 'pointer':
      g.lineWidth = 6; g.strokeStyle = '#6b4320'; g.beginPath(); g.moveTo(x - side * 8, y + 10); g.lineTo(x + side * 92, y - 40); g.stroke();
      g.fillStyle = '#D9A93A'; g.beginPath(); g.arc(x + side * 92, y - 40, 6, 0, 7); g.fill();
      break;
    case 'pipe': { // Albert's briar pipe: small bowl, long curved stem, a curl of smoke
      const px = x + side * 4, py = y - 4;
      g.lineWidth = 6; g.beginPath(); g.moveTo(px - side * 6, py - 4); g.quadraticCurveTo(px - side * 30, py + 2, px - side * 52, py - 14); g.stroke();
      g.fillStyle = '#7A4526'; g.lineWidth = 4.5; g.beginPath(); g.moveTo(px - 10, py - 30); g.lineTo(px + 10, py - 30); g.quadraticCurveTo(px + 11, py, px, py); g.quadraticCurveTo(px - 11, py, px - 10, py - 30); g.closePath(); g.fill(); g.stroke();
      g.fillStyle = '#2a1a10'; g.beginPath(); g.ellipse(px, py - 30, 9, 3.5, 0, 0, 7); g.fill();
      g.strokeStyle = 'rgba(255,255,255,0.8)'; g.lineWidth = 4;
      g.beginPath(); g.moveTo(px, py - 38); g.bezierCurveTo(px + 14, py - 52, px - 12, py - 66, px + 4, py - 84); g.stroke();
      break;
    }
    case 'chalk':
      g.save(); g.translate(x + side * 6, y - 14); g.rotate(side * 0.6);
      g.fillStyle = '#F6F3EA'; g.lineWidth = 4; g.beginPath(); g.roundRect(-5, -22, 10, 32, 3); g.fill(); g.stroke(); g.restore();
      break;
    case 'finger': // one stubby finger raised from the mitten: "No bonk, no gravity!"
      g.fillStyle = LINE; g.beginPath(); g.roundRect(x - 5 + side * 2, y - 34, 10, 30, 5); g.fill();
      break;
    case 'tray': case 'trayEmpty': { // the baker's wooden tray, held flat, with three loaves
      const tx = x - side * 40, ty = y - 6;
      g.fillStyle = '#B07A43'; g.lineWidth = 5; g.beginPath(); g.roundRect(tx - 66, ty - 6, 132, 14, 5); g.fill(); g.stroke();
      if (p === 'tray') for (const k of [-40, 0, 40]) {
        g.fillStyle = '#D89A4E'; g.beginPath(); g.ellipse(tx + k, ty - 20, 21, 15, 0, 0, 7); g.fill(); g.stroke();
        g.strokeStyle = '#F4D9A4'; g.lineWidth = 3; for (const d of [-8, 0, 8]) { g.beginPath(); g.moveTo(tx + k + d - 4, ty - 30); g.lineTo(tx + k + d + 4, ty - 22); g.stroke(); }
        g.strokeStyle = LINE; g.lineWidth = 5;
      }
      break;
    }
    case 'coin': { // a big brass quarter pinched in the mitten
      const tx = x + side * 2, ty = y - 16;
      g.fillStyle = '#D9B04E'; g.lineWidth = 4.5; g.beginPath(); g.arc(tx, ty, 15, 0, 7); g.fill(); g.stroke();
      g.strokeStyle = '#A07A26'; g.lineWidth = 2.5; g.beginPath(); g.arc(tx, ty, 10.5, 0, 7); g.stroke();
      g.fillStyle = '#7A5A1A'; g.font = '900 11px sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('25', tx, ty + 1);
      g.strokeStyle = LINE; g.lineWidth = 5;
      break;
    }
    case 'bottle': { // a small amber tonic bottle with a cork and a paper label
      const tx = x + side * 4, ty = y - 30;
      g.fillStyle = '#A0521C'; g.lineWidth = 4.5; g.beginPath(); g.roundRect(tx - 15, ty - 22, 30, 44, 7); g.fill(); g.stroke();
      g.beginPath(); g.roundRect(tx - 6, ty - 36, 12, 16, 3); g.fill(); g.stroke();
      g.fillStyle = '#C49A6C'; g.beginPath(); g.roundRect(tx - 6, ty - 44, 12, 9, 2); g.fill(); g.stroke();
      g.fillStyle = '#F1E6C8'; g.fillRect(tx - 12, ty - 8, 24, 16);
      g.fillStyle = '#7A1F1F'; g.font = '900 9px sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('TONIC', tx, ty);
      g.fillStyle = 'rgba(255,255,255,0.45)'; g.fillRect(tx - 11, ty - 18, 4, 30);
      break;
    }
    case 'loaf': { // one round loaf held out in the mitten, scored top
      const tx = x + side * 6, ty = y - 18;
      g.fillStyle = '#D89A4E'; g.lineWidth = 5; g.beginPath(); g.ellipse(tx, ty, 30, 21, 0, 0, 7); g.fill(); g.stroke();
      g.strokeStyle = '#F4D9A4'; g.lineWidth = 3.5; for (const d of [-11, 0, 11]) { g.beginPath(); g.moveTo(tx + d - 5, ty - 12); g.lineTo(tx + d + 5, ty - 2); g.stroke(); }
      g.strokeStyle = LINE; g.lineWidth = 5;
      break;
    }
    case 'cabbage': { // a cabbage, about to be thrown
      const tx = x + side * 4, ty = y - 22;
      g.fillStyle = '#8DBA5A'; g.lineWidth = 5; g.beginPath(); g.arc(tx, ty, 22, 0, 7); g.fill(); g.stroke();
      g.strokeStyle = '#5E8A3A'; g.lineWidth = 3; g.beginPath(); g.arc(tx - 6, ty + 2, 14, -1.2, 1.2); g.stroke(); g.beginPath(); g.arc(tx + 8, ty, 12, 1.9, 4.4); g.stroke();
      g.strokeStyle = LINE; g.lineWidth = 5;
      break;
    }
    case 'paddle': { // round bid paddle on a short handle, the bid written big
      g.lineWidth = 7; g.strokeStyle = '#6b4320'; g.beginPath(); g.moveTo(x, y + 8); g.lineTo(x + side * 4, y - 46); g.stroke();
      g.strokeStyle = LINE; g.fillStyle = '#FBF7EE'; g.lineWidth = 6; g.beginPath(); g.arc(x + side * 6, y - 92, 50, 0, 7); g.fill(); g.stroke();
      g.strokeStyle = PADDLE_RING; g.lineWidth = 6; g.beginPath(); g.arc(x + side * 6, y - 92, 41, 0, 7); g.stroke();
      g.fillStyle = PADDLE_INK; g.textAlign = 'center'; g.textBaseline = 'middle';
      fitText(g, PADDLE_TXT, x + side * 6, y - 90, 70, 40, 900, SIGN_FONT);
      break;
    }
    case 'cash': { // a fat fan of green bills
      for (let i = -2; i <= 2; i++) {
        g.save(); g.translate(x, y - 8); g.rotate(i * 0.16 - 0.1 * side);
        g.fillStyle = i % 2 ? '#8FBF83' : '#A8D19A'; g.lineWidth = 3.5; g.beginPath(); g.rect(-15, -64, 30, 64); g.fill(); g.stroke();
        g.strokeStyle = '#4f7a46'; g.lineWidth = 2.5; g.strokeRect(-10, -58, 20, 52); g.strokeStyle = LINE; g.restore();
      }
      break;
    }
    case 'bill': { // one dollar bill pinched between mittens, held flat
      g.save(); g.translate(x - side * 30, y - 16); g.rotate(-0.08 * side);
      g.fillStyle = '#A8D19A'; g.lineWidth = 4; g.beginPath(); g.rect(-46, -20, 92, 40); g.fill(); g.stroke();
      g.strokeStyle = '#4f7a46'; g.lineWidth = 2.5; g.strokeRect(-40, -15, 80, 30);
      g.fillStyle = '#F2EBD2'; g.beginPath(); g.ellipse(0, 0, 13, 12, 0, 0, 7); g.fill(); g.strokeStyle = '#4f7a46'; g.stroke();
      g.fillStyle = '#2f5a2a'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.font = `900 17px ${SIGN_FONT}`; g.fillText('1', -30, -6); g.fillText('1', 30, 7);
      g.restore();
      break;
    }
    case 'flask': { // the physician's glass urine flask, held up to the light
      const fx = x + side * 4, fy = y - 40;
      g.fillStyle = 'rgba(240,200,80,0.85)'; g.lineWidth = 4; g.beginPath(); g.arc(fx, fy, 20, 0, 7); g.fill(); g.stroke();
      g.fillStyle = 'rgba(230,240,245,0.6)'; g.beginPath(); g.roundRect(fx - 6, fy - 44, 12, 28, 3); g.fill(); g.stroke();
      g.fillStyle = 'rgba(255,255,255,0.8)'; g.beginPath(); g.ellipse(fx - 7, fy - 7, 4, 7, 0.4, 0, 7); g.fill();
      break;
    }
    case 'egg': // a hen's egg, for scale
      g.fillStyle = '#FBF4E4'; g.lineWidth = 4; g.beginPath(); g.ellipse(x + side * 2, y - 22, 14, 19, 0, 0, 7); g.fill(); g.stroke();
      g.fillStyle = 'rgba(255,255,255,0.9)'; g.beginPath(); g.ellipse(x + side * 2 - 5, y - 30, 3, 6, 0.3, 0, 7); g.fill();
      break;
    case 'posy': { // a fat bunch of flowers on short stems
      g.strokeStyle = '#4f7a36'; g.lineWidth = 4; for (const k of [-8, 0, 8]) { g.beginPath(); g.moveTo(x, y + 6); g.lineTo(x + k - side * 26, y - 22); g.stroke(); }
      const F = [[-16, -30, '#E2557A'], [0, -40, '#F2C94C'], [16, -30, '#B85CD6'], [-8, -48, '#F28C3A'], [9, -50, '#E2557A'], [0, -26, '#FBF6EA']] as [number, number, string][];
      g.strokeStyle = LINE; g.lineWidth = 3;
      for (const [dx, dy, c] of F) { g.fillStyle = c; g.beginPath(); g.arc(x + dx - side * 26, y + dy, 11, 0, 7); g.fill(); g.stroke(); g.fillStyle = '#F7E27A'; g.beginPath(); g.arc(x + dx - side * 26, y + dy, 3.5, 0, 7); g.fill(); }
      break;
    }
    case 'juniper': { // a smouldering juniper bundle, smoke curling off it
      g.save(); g.translate(x, y - 10); g.rotate(side * 0.3);
      g.fillStyle = '#3f5a34'; g.lineWidth = 4;
      for (const k of [-10, 0, 10]) { g.beginPath(); g.ellipse(k * 0.6, -30 + Math.abs(k), 9, 26, k * 0.04, 0, 7); g.fill(); g.stroke(); }
      g.fillStyle = '#E8692E'; g.beginPath(); g.arc(0, -56, 8, 0, 7); g.fill();
      g.restore();
      break;
    }
    case 'towel': // a striped towel over the arm
      g.fillStyle = '#F4EFE2'; g.lineWidth = 4; g.beginPath(); g.roundRect(x - 18, y - 12, 36, 70, 8); g.fill(); g.stroke();
      g.fillStyle = '#5E8FB0'; g.fillRect(x - 16, y + 34, 32, 6); g.fillRect(x - 16, y + 44, 32, 4);
      break;
    case 'candle': // a tallow candle in a dish
      g.fillStyle = '#B88A4A'; g.lineWidth = 4; g.beginPath(); g.ellipse(x, y - 4, 22, 7, 0, 0, 7); g.fill(); g.stroke();
      g.fillStyle = '#F3E6C4'; g.beginPath(); g.roundRect(x - 7, y - 40, 14, 36, 3); g.fill(); g.stroke();
      g.fillStyle = '#FFC24A'; g.beginPath(); g.ellipse(x, y - 52, 6, 11, 0, 0, 7); g.fill();
      break;
    case 'coinCup': { // a paper cup with the exact change heaped in it
      const cx = x + side * 6, cy = y - 20;
      g.fillStyle = '#F6F1E4'; g.lineWidth = 5; g.beginPath(); g.moveTo(cx - 22, cy - 30); g.lineTo(cx + 22, cy - 30); g.lineTo(cx + 15, cy + 20); g.lineTo(cx - 15, cy + 20); g.closePath(); g.fill(); g.stroke();
      g.fillStyle = '#C8392F'; g.fillRect(cx - 19, cy - 14, 38, 8);
      for (const [dx, dy, c] of [[-12, -34, '#E8C25A'], [0, -38, '#D9D9D2'], [12, -33, '#E8C25A'], [-4, -30, '#C9894A'], [7, -41, '#D9D9D2']] as [number, number, string][]) {
        g.fillStyle = c; g.lineWidth = 3; g.beginPath(); g.ellipse(cx + dx, cy + dy, 9, 5, 0, 0, 7); g.fill(); g.stroke();
      }
      break;
    }
    case 'coke': { // a plain red soda can
      const cx = x + side * 4, cy = y - 22;
      g.fillStyle = '#C8262C'; g.lineWidth = 5; g.beginPath(); g.roundRect(cx - 15, cy - 26, 30, 52, 6); g.fill(); g.stroke();
      g.fillStyle = '#D8D8D8'; g.beginPath(); g.ellipse(cx, cy - 26, 13, 4, 0, 0, 7); g.fill(); g.stroke();
      g.strokeStyle = '#FBF6EA'; g.lineWidth = 3.5; g.beginPath(); g.moveTo(cx - 12, cy + 4); g.quadraticCurveTo(cx, cy - 8, cx + 12, cy + 2); g.stroke();
      g.fillStyle = 'rgba(255,255,255,0.45)'; g.fillRect(cx - 10, cy - 20, 4, 34);
      break;
    }
    case 'phone': { // a black phone held up, screen glowing
      const cx = x + side * 4, cy = y - 30;
      g.fillStyle = '#1d1f26'; g.lineWidth = 4; g.beginPath(); g.roundRect(cx - 14, cy - 26, 28, 50, 6); g.fill(); g.stroke();
      g.fillStyle = '#7fd0a0'; g.fillRect(cx - 10, cy - 21, 20, 38);
      g.strokeStyle = '#1d6a3a'; g.lineWidth = 3; g.beginPath(); g.moveTo(cx - 8, cy + 12); g.lineTo(cx - 2, cy + 2); g.lineTo(cx + 2, cy + 6); g.lineTo(cx + 8, cy - 16); g.stroke();
      break;
    }
    case 'sign': { // the banker's pitch board, held up high; a red NO stamped across it
      g.save(); g.translate(x + side * 40, y - 66); g.rotate(-0.06 * side);   // beside the head, painted over it (see the end of drawChar)
      g.fillStyle = '#FBF7EC'; g.lineWidth = 5; g.beginPath(); g.rect(-78, -50, 156, 96); g.fill(); g.stroke();
      g.fillStyle = '#1E7A44'; g.textAlign = 'center'; g.textBaseline = 'middle';
      const L = SIGN_TXT.split('/');
      L.forEach((ln, i) => fitText(g, ln, 0, -2 + (i - (L.length - 1) / 2) * 36, 138, 34, 900, SIGN_FONT));
      if (STAMP > 0) {
        const k = Math.min(1, STAMP);
        g.globalAlpha = k; g.save(); g.rotate(-0.28); g.scale(1.5 - 0.5 * k, 1.5 - 0.5 * k);
        g.strokeStyle = '#D0262B'; g.lineWidth = 7; g.beginPath(); g.roundRect(-62, -30, 124, 60, 10); g.stroke();
        g.fillStyle = '#D0262B'; g.font = `900 54px ${SIGN_FONT}`; g.fillText('NO', 0, 3); g.restore(); g.globalAlpha = 1;
      }
      g.restore();
      break;
    }
    case 'planner': { // a planner crammed so full the notes burst out of it
      g.save(); g.translate(x - side * 44, y - 40); g.rotate(-0.08 * side);
      g.fillStyle = '#2C4A7A'; g.lineWidth = 5; g.beginPath(); g.rect(-70, -56, 140, 104); g.fill(); g.stroke();
      g.fillStyle = '#FBF7EC'; g.beginPath(); g.rect(-64, -50, 128, 92); g.fill(); g.stroke();
      g.strokeStyle = '#B33A2E'; g.lineWidth = 2.5;
      for (let i = 0; i < 9; i++) { g.beginPath(); g.moveTo(-58, -40 + i * 10); for (let k = 0; k < 10; k++) g.lineTo(-58 + k * 12, -40 + i * 10 + (k % 2 ? 3 : -3)); g.stroke(); }
      g.fillStyle = '#F2D45C'; g.strokeStyle = LINE; g.lineWidth = 3;
      for (const [dx, dy, a] of [[-58, -62, -0.4], [40, -64, 0.5], [70, 10, 0.9]] as [number, number, number][]) { g.save(); g.translate(dx, dy); g.rotate(a); g.fillRect(-14, -12, 28, 24); g.strokeRect(-14, -12, 28, 24); g.restore(); }
      g.restore();
      break;
    }
    case 'scroll': { // a parchment scroll held up beside the head: rolled ends, ink words (signTxt, '/' = new line)
      g.save(); g.translate(x + side * 44, y - 70); g.rotate(-0.05 * side);
      g.fillStyle = '#F1E2BE'; g.lineWidth = 5; g.beginPath(); g.rect(-74, -58, 148, 112); g.fill(); g.stroke();
      g.fillStyle = 'rgba(150,100,40,0.18)'; for (let i = 0; i < 9; i++) { g.beginPath(); g.arc(-60 + ((i * 37) % 120), -40 + ((i * 53) % 90), 6 + (i % 3) * 3, 0, 7); g.fill(); }
      for (const yy of [-58, 54]) { g.fillStyle = '#E2CC98'; g.beginPath(); g.roundRect(-82, yy - 9, 164, 18, 9); g.fill(); g.stroke(); }
      g.fillStyle = '#3A1E10'; g.textAlign = 'center'; g.textBaseline = 'middle';
      const L = SIGN_TXT.split('/');
      L.forEach((ln, i) => fitText(g, ln, 0, -2 + (i - (L.length - 1) / 2) * 27, 132, i === 0 ? 27 : 22, 800, SIGN_FONT));
      if (STAMP > 0) { g.fillStyle = '#B3261E'; g.beginPath(); g.arc(50, 34, 13, 0, 7); g.fill(); }
      g.restore();
      break;
    }
    case 'rifle': { // the SMLE Mk III: walnut furniture to the muzzle, blued barrel stub, magazine, bolt, sling (held slanted across the body)
      const a = side * -0.1, c = Math.cos(a), sn = Math.sin(a);   // slung steep, the butt tucked against the hip (at -0.55 it stuck out 6 cm into wire, parapets and fire steps)
      const P = (u: number, v: number): [number, number] => [x + u * sn + v * c, y - u * c + v * sn];
      const poly = (pts: [number, number][]) => { g.beginPath(); pts.forEach(([u, v], i) => { const [X, Y] = P(u, v); i ? g.lineTo(X, Y) : g.moveTo(X, Y); }); g.closePath(); };
      g.lineWidth = 4.5; g.fillStyle = '#6E4424';
      poly([[-118, -9], [-60, -7], [-52, -12], [120, -6], [120, 6], [-52, 8], [-70, 14], [-118, 16]]); g.fill(); g.stroke(); // stock and fore-end
      g.fillStyle = '#2A2C30'; poly([[120, -4], [150, -3], [150, 3], [120, 4]]); g.fill(); g.stroke(); // muzzle
      g.fillStyle = '#34363A'; poly([[-30, 8], [-6, 8], [-8, 30], [-26, 30]]); g.fill(); g.stroke(); // magazine
      g.lineWidth = 3; const [bx, by] = P(-40, -10); const [bx2, by2] = P(-40, -26); g.beginPath(); g.moveTo(bx, by); g.lineTo(bx2, by2); g.stroke(); g.fillStyle = '#2A2C30'; g.beginPath(); g.arc(bx2, by2, 5, 0, 7); g.fill(); g.stroke(); // bolt
      g.strokeStyle = 'rgba(30,20,10,0.55)'; g.lineWidth = 2; for (const u of [-100, -84, 40, 80]) { const [X1, Y1] = P(u, -6); const [X2, Y2] = P(u, 6); g.beginPath(); g.moveTo(X1, Y1); g.lineTo(X2, Y2); g.stroke(); } // grain and bands
      g.strokeStyle = '#B49A6A'; g.lineWidth = 3.5; { const [s1, t1] = P(-96, 16); const [s2, t2] = P(70, 8); g.beginPath(); g.moveTo(s1, t1); g.quadraticCurveTo((s1 + s2) / 2 + 10, (t1 + t2) / 2 + 30, s2, t2); g.stroke(); } // the webbing sling
      break;
    }
    case 'spade': { // the entrenching spade: an ash shaft with a D-grip, a pressed-steel blade caked with chalky earth
      y -= 72;   // carried by the shaft near its balance point, so the blade hangs clear of the boards (it used to drag through them)
      g.lineWidth = 7; g.strokeStyle = '#9A6A3A'; g.beginPath(); g.moveTo(x - side * 14, y - 96); g.lineTo(x + side * 20, y + 104); g.stroke();
      g.strokeStyle = LINE; g.lineWidth = 4; g.fillStyle = '#9A6A3A'; g.beginPath(); g.ellipse(x - side * 16, y - 104, 14, 9, side * 0.2, 0, 7); g.fill(); g.stroke();
      g.fillStyle = '#2A2622'; g.beginPath(); g.ellipse(x - side * 16, y - 104, 7, 3.5, side * 0.2, 0, 7); g.fill();
      g.fillStyle = '#7A7A78'; g.beginPath(); g.moveTo(x + side * 6, y + 98); g.lineTo(x + side * 36, y + 92); g.lineTo(x + side * 44, y + 142); g.quadraticCurveTo(x + side * 30, y + 160, x + side * 18, y + 148); g.closePath(); g.fill(); g.stroke();
      g.fillStyle = '#C8B898'; g.beginPath(); g.ellipse(x + side * 30, y + 138, 12, 8, 0.3, 0, 7); g.fill(); // chalky earth on the blade
      break;
    }
    case 'hoe': // a long wooden hoe, iron blade at the bottom
      g.lineWidth = 7; g.strokeStyle = '#8A5A2E'; g.beginPath(); g.moveTo(x - side * 18, y - 110); g.lineTo(x + side * 22, y + 120); g.stroke();
      g.strokeStyle = LINE; g.fillStyle = '#6E6A66'; g.lineWidth = 4; g.beginPath(); g.moveTo(x + side * 22, y + 116); g.lineTo(x + side * 56, y + 124); g.lineTo(x + side * 52, y + 138); g.lineTo(x + side * 20, y + 128); g.closePath(); g.fill(); g.stroke();
      break;
    case 'wheat': { // a sheaf of golden wheat, tied in the middle
      g.lineWidth = 3;
      for (let i = -4; i <= 4; i++) { g.strokeStyle = '#C99A3A'; g.beginPath(); g.moveTo(x + i * 2, y + 30); g.lineTo(x + i * 7, y - 46); g.stroke(); }
      g.strokeStyle = LINE;
      for (let i = -4; i <= 4; i++) { g.fillStyle = i % 2 ? '#E8B84A' : '#F2C95A'; g.beginPath(); g.ellipse(x + i * 7.5, y - 56 - Math.abs(i) * 2, 5, 13, i * 0.12, 0, 7); g.fill(); g.lineWidth = 2.5; g.stroke(); }
      g.fillStyle = '#8A5A2E'; g.fillRect(x - 12, y - 6, 24, 7);
      break;
    }
    case 'charcoal': // a stick of black charcoal
      g.save(); g.translate(x + side * 6, y - 14); g.rotate(side * 0.6);
      g.fillStyle = '#2A2626'; g.lineWidth = 3; g.beginPath(); g.roundRect(-6, -26, 12, 36, 4); g.fill(); g.stroke(); g.restore();
      break;
    case 'books': { // a tall tower of books hugged against the chest, a wobble on top
      const cols = ['#8C2F2F', '#2C4A7A', '#3E6A3E', '#B8862E', '#5A3A6A', '#8C5A2F'];
      for (let i = 0; i < 6; i++) {
        const w = 74 - (i % 3) * 6, bx0 = x - side * 30 + ((i * 7) % 11) - 5 - w / 2, by0 = y - 4 - i * 19;
        g.fillStyle = cols[i]; g.lineWidth = 4; g.beginPath(); g.roundRect(bx0, by0 - 17, w, 17, 3); g.fill(); g.stroke();
        g.fillStyle = '#F1E2BE'; g.fillRect(bx0 + 6, by0 - 12, 6, 7);
      }
      break;
    }
    case 'toise': { // the French measuring stick: a long varnished rod, brass ends, tick marks, held upright
      g.save(); g.translate(x + side * 4, y); g.rotate(side * 0.04);
      g.fillStyle = '#C8964E'; g.lineWidth = 4; g.beginPath(); g.rect(-8, -250, 16, 300); g.fill(); g.stroke();
      g.fillStyle = '#D8B04A'; g.fillRect(-8, -250, 16, 12); g.fillRect(-8, 38, 16, 12); g.strokeRect(-8, -250, 16, 12); g.strokeRect(-8, 38, 16, 12);
      g.strokeStyle = LINE; g.lineWidth = 2; for (let k = 0; k < 24; k++) { const yy = -232 + k * 11.5; g.beginPath(); g.moveTo(-8, yy); g.lineTo(k % 6 ? -2 : 4, yy); g.stroke(); }
      g.restore();
      break;
    }
    case 'quill': // a white feather quill, nib down
      g.save(); g.translate(x, y - 8); g.rotate(side * 0.5);
      g.fillStyle = '#FBF7EE'; g.lineWidth = 3.5; g.beginPath(); g.moveTo(0, 18); g.quadraticCurveTo(-16, -30, 4, -78); g.quadraticCurveTo(14, -30, 0, 18); g.fill(); g.stroke();
      g.beginPath(); g.moveTo(0, 18); g.lineTo(3, -70); g.stroke(); g.restore();
      break;
    case 'snowball':
      g.fillStyle = '#FFFFFF'; g.lineWidth = 4; g.beginPath(); g.arc(x + side * 4, y - 14, 16, 0, 7); g.fill(); g.stroke();
      g.fillStyle = 'rgba(150,180,220,0.5)'; g.beginPath(); g.arc(x + side * 8, y - 9, 8, 0, 7); g.fill();
      break;
    case 'straw': // a long stalk of straw, poked forward
      g.save(); g.translate(x, y - 6); g.rotate(side * -1.1);
      g.strokeStyle = LINE; g.lineWidth = 8; g.beginPath(); g.moveTo(0, 0); g.lineTo(0, -92); g.stroke();
      g.strokeStyle = '#F0C94A'; g.lineWidth = 4.5; g.beginPath(); g.moveTo(0, 0); g.lineTo(0, -92); g.stroke();
      g.strokeStyle = LINE; g.lineWidth = 2.5; for (const yy of [-30, -62]) { g.beginPath(); g.moveTo(-4, yy); g.lineTo(4, yy); g.stroke(); }
      g.fillStyle = '#E8B84A'; g.beginPath(); g.ellipse(0, -100, 5, 12, 0, 0, 7); g.fill(); g.lineWidth = 2.5; g.stroke();
      g.restore();
      break;
    case 'cushion': case 'cushionCrown': { // a red velvet cushion held flat on both hands, gold tassels, the crown on it
      const cx = x + side * 30, cy = y - 8;
      g.fillStyle = '#A3202C'; g.lineWidth = 5; g.beginPath(); g.ellipse(cx, cy, 58, 15, 0, 0, 7); g.fill(); g.stroke();
      g.fillStyle = '#E0B040'; for (const k of [-1, 1]) { g.beginPath(); g.arc(cx + k * 58, cy + 4, 6, 0, 7); g.fill(); g.stroke(); g.fillRect(cx + k * 58 - 3, cy + 8, 6, 14); }
      if (p === 'cushionCrown') crownShape(g, cx, cy - 8, 0.62);
      break;
    }
    case 'crownHeld': // the gold crown raised up in the mitten
      crownShape(g, x, y - 24, 0.7);
      break;
    case 'flag': { // a little tricolour on a short staff
      g.strokeStyle = '#6A4A2A'; g.lineWidth = 6; g.beginPath(); g.moveTo(x, y + 20); g.lineTo(x, y - 120); g.stroke();
      const fx0 = x + side * 2, fw = side * 66;
      for (const [k, c] of [[0, '#2B4C9B'], [1, '#FBF7EE'], [2, '#C8282E']] as [number, string][]) { g.fillStyle = c; g.fillRect(fx0 + (fw / 3) * k, y - 120, fw / 3, 44); }
      g.strokeStyle = LINE; g.lineWidth = 4; g.strokeRect(fx0, y - 120, fw, 44);
      g.fillStyle = '#E0B040'; g.beginPath(); g.arc(x, y - 124, 6, 0, 7); g.fill(); g.stroke();
      break;
    }
    case 'hanky': // a white handkerchief, waved
      g.save(); g.translate(x, y - 10); g.rotate(side * 0.3);
      g.fillStyle = '#FBF7EE'; g.lineWidth = 4; g.beginPath(); g.moveTo(0, 0); g.quadraticCurveTo(side * 30, -40, side * 10, -62); g.quadraticCurveTo(side * 40, -50, side * 46, -20); g.quadraticCurveTo(side * 20, -14, 0, 0); g.fill(); g.stroke();
      g.restore();
      break;
    case 'sack': { // a filled sandbag (hessian, tied neck) slung up onto the shoulder: held by its neck, body over the shoulder
      g.save(); g.translate(x - side * 4, y - 30); g.rotate(-side * 0.5);
      g.fillStyle = '#C9B48A'; g.strokeStyle = LINE; g.lineWidth = 5;
      g.beginPath(); g.moveTo(-34, 10); g.quadraticCurveTo(-44, -40, -20, -62); g.quadraticCurveTo(10, -78, 34, -60); g.quadraticCurveTo(50, -30, 36, 10); g.quadraticCurveTo(0, 22, -34, 10); g.closePath(); g.fill(); g.stroke();
      g.strokeStyle = 'rgba(90,70,40,0.45)'; g.lineWidth = 1.6; // the hessian weave
      for (let k = -40; k < 40; k += 7) { g.beginPath(); g.moveTo(k, -70); g.lineTo(k + 6, 14); g.stroke(); }
      for (let k = -66; k < 12; k += 7) { g.beginPath(); g.moveTo(-40, k); g.lineTo(44, k + 3); g.stroke(); }
      g.fillStyle = '#E8E2D0'; g.beginPath(); g.ellipse(-8, -40, 9, 5, 0.3, 0, 7); g.fill(); // a chalk crumb poking through
      g.strokeStyle = LINE; g.lineWidth = 4; g.fillStyle = '#B8A276'; g.beginPath(); g.moveTo(-10, 10); g.lineTo(-6, 26); g.lineTo(8, 26); g.lineTo(10, 10); g.closePath(); g.fill(); g.stroke(); // the tied neck
      g.strokeStyle = '#6A5634'; g.lineWidth = 3; g.beginPath(); g.moveTo(-9, 16); g.lineTo(9, 18); g.stroke();
      g.restore(); break;
    }
    case 'grenade': { // M1916 Stielhandgranate: a thin steel can (7 cm) with its belt clip on a wooden handle (25 cm), cord cap at the end
      g.save(); g.translate(x, y); g.rotate(side * 0.35);
      g.strokeStyle = LINE; g.lineWidth = 4; g.fillStyle = '#B08452'; g.beginPath(); g.roundRect(-5, -6, 10, 60, 3); g.fill(); g.stroke();
      g.fillStyle = '#8A8C80'; g.beginPath(); g.roundRect(-8, 50, 16, 8, 2); g.fill(); g.stroke(); // screw cap
      g.fillStyle = '#5E6456'; g.beginPath(); g.roundRect(-17, -44, 34, 40, 5); g.fill(); g.stroke(); // the head
      g.strokeStyle = '#3E4238'; g.lineWidth = 2; g.beginPath(); g.moveTo(-17, -36); g.lineTo(17, -36); g.moveTo(-17, -12); g.lineTo(17, -12); g.stroke();
      g.strokeStyle = LINE; g.lineWidth = 3; g.fillStyle = '#9A9C90'; g.beginPath(); g.roundRect(13, -40, 6, 22, 2); g.fill(); g.stroke(); // belt clip
      g.restore(); break;
    }
    case 'letterpad': { // a pencilled letter on a writing pad, held up in front of the chest by its edge (in a 1.1 m trench
      // there is no room to hold it out to the side: the pad's far edge reached the front-wall boards)
      g.save(); g.translate(x - side * 34, y - 40); g.rotate(0.04 * side);
      g.fillStyle = '#7A5A38'; g.strokeStyle = LINE; g.lineWidth = 4; g.beginPath(); g.rect(-52, -66, 104, 128); g.fill(); g.stroke(); // the pad's card back
      g.fillStyle = '#F3EBD6'; g.lineWidth = 3; g.beginPath(); g.rect(-46, -60, 92, 116); g.fill(); g.stroke();
      g.strokeStyle = 'rgba(80,110,160,0.35)'; g.lineWidth = 1; for (let k = -40; k < 52; k += 11) { g.beginPath(); g.moveTo(-42, k); g.lineTo(42, k); g.stroke(); }
      g.fillStyle = '#3A3446'; g.textAlign = 'left'; g.textBaseline = 'alphabetic';
      g.font = `700 12px 'Open Sans'`; g.fillText('Dear Mum,', -40, -44);
      g.font = `700 10px 'Open Sans'`;
      for (const [k, txt] of ['The LUMP got', 'me AGAIN.', 'Tripped. Banged', 'my head. I hate', 'the Lump.', '   - Alfie x'].entries()) g.fillText(txt, -40, -28 + k * 12);
      g.restore(); break;
    }
    case 'paper':
      g.save(); g.translate(x, y - 20); g.rotate(0.12 * side);
      g.fillStyle = '#EFE7D2'; g.lineWidth = 4; g.beginPath(); g.rect(-38, -50, 76, 96); g.fill(); g.stroke();
      g.fillStyle = LINE; g.textAlign = 'center'; g.font = `900 15px ${SIGN_FONT}`; g.fillText('THE FIELD', 0, -30);
      g.fillStyle = '#9a9384'; for (let i = 0; i < 5; i++) g.fillRect(-30, -18 + i * 12, 60, 4); g.restore();
      break;
  }
  g.restore();
}

// ---------- Albert's hair: a cloud of puffs around the head, wisps flying off it ----------
const rr = (i: number) => { const x = Math.sin(i * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x); };
export const HAIR = '#FBFAF6', HAIR_SH = '#D3D9E2', HAIR_DK = '#9AA3B0';
type Lock = { x: number; y: number; a: number; L: number; W: number; c: number };
// one tapered lock of hair: wide at the root, S-curving to a soft point
function lockPath(g: CanvasRenderingContext2D, k: Lock) {
  const dx = Math.cos(k.a), dy = Math.sin(k.a), px = -dy, py = dx, L = k.L, W = k.W, c = k.c;
  const at = (f: number, o: number) => [k.x + dx * L * f + px * o, k.y + dy * L * f + py * o];
  const [tx, ty] = at(1, c * 0.55);
  const [a1x, a1y] = at(0.33, c * 0.7 + W * 0.45), [a2x, a2y] = at(0.68, -c * 0.25 + W * 0.22);
  const [b2x, b2y] = at(0.68, -c * 0.25 - W * 0.14), [b1x, b1y] = at(0.33, c * 0.7 - W * 0.38);
  g.beginPath();
  g.moveTo(k.x + px * W * 0.5, k.y + py * W * 0.5);
  g.bezierCurveTo(a1x, a1y, a2x, a2y, tx, ty);
  g.bezierCurveTo(b2x, b2y, b1x, b1y, k.x - px * W * 0.5, k.y - py * W * 0.5);
  g.closePath();
}
function hairLocks(s: CharSpec, hx: number, hy: number) {
  const ph = s.hairPh ?? 0, fl = s.float ?? 0, tn = s.turn ?? 0;
  const back: Lock[] = [], front: Lock[] = [], over: Lock[] = [];
  const mk = (list: Lock[], n: number, a0: number, a1: number, R: number, Lb: number, Wb: number, seed: number) => {
    for (let i = 0; i < n; i++) {
      const u = n === 1 ? 0.5 : i / (n - 1), base = a0 + u * (a1 - a0) + (rr(i + seed + 21) - 0.5) * 0.12;
      const side = Math.cos(base), lowness = Math.max(0, Math.sin(base));
      // locks on the sides sweep up and out; the lowest ones flick outward
      let a = base - Math.sign(side) * (0.28 + 0.2 * lowness) + (rr(i + seed) - 0.5) * 0.35;
      // no gravity: every lock turns toward the sky and stretches
      if (fl > 0) { let d = -Math.PI / 2 - a; while (d > Math.PI) d -= Math.PI * 2; while (d < -Math.PI) d += Math.PI * 2; a += d * 0.55 * fl; }
      const L = Lb * (0.8 + 0.45 * Math.abs(side) + 0.25 * rr(i + seed + 7)) * (1 - 0.35 * lowness) + fl * 26;
      const x = hx + Math.cos(base) * R - tn * 16 + Math.sin(ph + i) * 1.5, y = hy + Math.sin(base) * R * 0.95 - 6 - fl * 14;
      list.push({ x, y, a: a + Math.sin(ph * 1.2 + i * 0.7) * 0.05, L: L * (0.75 + 0.5 * rr(i + seed + 11)), W: Wb * (0.85 + 0.35 * rr(i + seed + 3)), c: (rr(i + seed + 5) - 0.5) * 60 - Math.sign(side) * 10 });
    }
  };
  mk(back, 15, Math.PI - 0.55, Math.PI * 2 + 0.55, 58, 96, 72, 0);   // the big grey-white mass behind
  mk(front, 10, Math.PI - 0.4, Math.PI * 2 + 0.4, 66, 76, 60, 40); // brighter locks on top of it
  if (s.back) mk(over, 9, Math.PI - 0.2, Math.PI * 2 + 0.2, 26, 64, 60, 80);          // from behind, hair covers the whole head
  return { back, front, over };
}
function hairDraw(g: CanvasRenderingContext2D, locks: Lock[][], s: CharSpec, ph: number) {
  const all = locks.flat();
  g.lineJoin = 'round';
  g.strokeStyle = LINE; g.lineWidth = 15; for (const k of all) { lockPath(g, k); g.stroke(); } // one outline round the whole mane
  locks.forEach((list, li) => {
    for (const k of list) {
      lockPath(g, k); g.fillStyle = s.tint ?? (li === 0 ? HAIR_SH : HAIR); g.fill();
      if (s.tint) continue;
      if (li > 0) { g.strokeStyle = 'rgba(120,130,145,0.55)'; g.lineWidth = 2.5; g.stroke(); }
      // two streaks down each lock
      const dx = Math.cos(k.a), dy = Math.sin(k.a), px = -dy, py = dx;
      g.strokeStyle = li === 0 ? 'rgba(130,140,155,0.6)' : 'rgba(150,160,175,0.6)'; g.lineWidth = 2.4;
      for (const o of [0.02]) {
        const sx = k.x + px * k.W * o + dx * k.L * 0.15, sy = k.y + py * k.W * o + dy * k.L * 0.15;
        g.beginPath(); g.moveTo(sx, sy); g.quadraticCurveTo(k.x + dx * k.L * 0.55 + px * (k.c * 0.5 + k.W * o * 0.6), k.y + dy * k.L * 0.55 + py * (k.c * 0.5 + k.W * o * 0.6), k.x + dx * k.L * 0.82 + px * k.c * 0.8, k.y + dy * k.L * 0.82 + py * k.c * 0.8); g.stroke();
      }
    }
  });
  // flyaway strands off the tips
  g.strokeStyle = LINE; g.lineCap = 'round';
  locks[0].forEach((k, i) => {
    if (i % 2) return;
    const dx = Math.cos(k.a), dy = Math.sin(k.a), px = -dy, py = dx;
    const tx = k.x + dx * k.L + px * k.c, ty = k.y + dy * k.L + py * k.c;
    const L = 16 + 16 * rr(i + 90), cv = (rr(i + 91) - 0.5) * 24 + Math.sin(ph + i) * 4;
    g.lineWidth = 3.5;
    g.beginPath(); g.moveTo(tx - dx * 4, ty - dy * 4); g.quadraticCurveTo(tx + dx * L * 0.5 + px * cv, ty + dy * L * 0.5 + py * cv, tx + dx * L, ty + dy * L); g.stroke();
  });
}
function hairFront(g: CanvasRenderingContext2D, s: CharSpec, hx: number, hy: number) {
  // small locks over the temples tie the mane to the head; the forehead stays high and bare
  const fl = s.float ?? 0, tn = s.turn ?? 0, ph = s.hairPh ?? 0;
  // two springy strands from the crown
  g.strokeStyle = LINE; g.lineWidth = 4;
  for (const [k, L] of [[-0.18, 44], [0.2, 36]] as [number, number][]) {
    const x0 = hx + k * 60 - tn * 12, y0 = hy - 76 - fl * 6, sg = Math.sign(k);
    g.beginPath(); g.moveTo(x0, y0); g.bezierCurveTo(x0 + sg * 22, y0 - L * 0.4, x0 - sg * 6, y0 - L * 0.8, x0 + sg * 8 + Math.sin(ph) * 3, y0 - L - fl * 16); g.stroke();
  }
}

// Head and body silhouettes. Their heads are never perfect circles: a wide bean (broad crown, flatter jaw), a rounded
// square, an egg. Built as a superellipse with a wider top, a flattened bottom and a slight tilt.
const HEADS = {
  round: { rx: 1.0, ry: 1.0, n: 2.0, top: 0, bot: 1, jaw: 0 },
  bean: { rx: 1.12, ry: 0.9, n: 2.35, top: 0.05, bot: 0.9, jaw: 0.07 },
  squircle: { rx: 1.0, ry: 0.94, n: 2.8, top: 0.0, bot: 0.97, jaw: 0.03 },
  egg: { rx: 0.96, ry: 1.0, n: 2.1, top: 0.07, bot: 0.92, jaw: 0.1 },
  // the leader (from photos): wide, pear-shaped, narrower crown, full cheeks and a heavy jaw
  kim: { rx: 1.12, ry: 0.96, n: 2.5, top: -0.1, bot: 1.06, jaw: -0.07 },
};
export function headPath(g: CanvasRenderingContext2D, s: CharSpec, hx: number, hy: number, r: number, k = 1) {
  const H = HEADS[s.headShape ?? 'round'], tilt = s.headTilt ?? 0;
  g.beginPath();
  for (let i = 0; i <= 96; i++) {
    const a = (i / 96) * Math.PI * 2, c = Math.cos(a), sn = Math.sin(a);
    let x = H.rx * r * Math.sign(c) * Math.pow(Math.abs(c), 2 / H.n);
    let y = H.ry * r * Math.sign(sn) * Math.pow(Math.abs(sn), 2 / H.n);
    if (sn < 0) x *= 1 + H.top * -sn; else { y *= H.bot; x *= 1 - H.jaw * sn; }
    x *= k; y *= k;
    const xr = x * Math.cos(tilt) - y * Math.sin(tilt), yr = x * Math.sin(tilt) + y * Math.cos(tilt);
    if (i === 0) g.moveTo(hx + xr, hy + yr); else g.lineTo(hx + xr, hy + yr);
  }
  g.closePath();
}
// bodies: a flared coat (bell), a rounded barrel, or the old bean
export function bodyPath(g: CanvasRenderingContext2D, s: CharSpec) {
  g.beginPath();
  if (s.bodyShape === 'bell') {
    g.moveTo(98, 188); g.quadraticCurveTo(128, 180, 158, 188); g.quadraticCurveTo(170, 250, 184, 312);
    g.quadraticCurveTo(128, 324, 72, 312); g.quadraticCurveTo(86, 250, 98, 188);
  } else if (s.bodyShape === 'barrel') {
    g.moveTo(92, 190); g.quadraticCurveTo(128, 180, 164, 190); g.quadraticCurveTo(178, 250, 168, 304);
    g.quadraticCurveTo(128, 320, 88, 304); g.quadraticCurveTo(78, 250, 92, 190);
  } else if (s.bodyShape === 'stout') { // heavy: wide sloped shoulders, a round belly, wide at the hips
    g.moveTo(84, 192); g.quadraticCurveTo(128, 178, 172, 192); g.quadraticCurveTo(196, 254, 180, 308);
    g.quadraticCurveTo(128, 326, 76, 308); g.quadraticCurveTo(60, 254, 84, 192);
  } else g.ellipse(128, 250, 46, 62, 0, 0, Math.PI * 2);
  g.closePath();
}
// an outline that is heavier at the bottom: the path stroked, then stroked again a little lower-right
const heavyStroke = (g: CanvasRenderingContext2D, path: () => void, w: number) => {
  g.save(); g.translate(1.2, 2.8); path(); g.lineWidth = w * 0.85; g.stroke(); g.restore();
  path(); g.lineWidth = w; g.stroke();
};

export function drawChar(g: CanvasRenderingContext2D, s: CharSpec) {
  LINE = LOOK === 'locked' ? LINE_LOCKED : LINE_BASE;
  try { drawCharInner(g, s); } finally { LINE = LINE_BASE; }
}

// shade side for the baked character shade: fixed per shot in the reference, not driven by the scene light.
// Light from the upper left, so the shade falls lower right.
const SHADE = { x: 0.71, y: 0.71 };

let CUR: CharSpec = {} as CharSpec;
function drawCharInner(g: CanvasRenderingContext2D, s: CharSpec) {
  CUR = s;
  const lk = LOOK === 'locked';
  g.lineCap = 'round'; g.lineJoin = 'round'; g.strokeStyle = LINE;
  const tn = s.turn ?? 0;
  // the mane sits behind everything: body, arms and props are drawn over it
  if (s.hair === 'albert' && !s.back) { const H = hairLocks(s, 128, 112); hairDraw(g, [H.back, H.front], s, s.hairPh ?? 0); }
  // legs
  const lean = s.lean ?? 0, bx = s.bodyX ?? 0, by0 = s.bodyY ?? 0, sq = s.sq ?? 0;
  const bodyT = (x: number, y: number): [number, number] => { // the body transform applied to one point
    const lx = (x - 128) * (1 - sq * 0.5), ly = (y - 300) * (1 + sq);
    return [128 + bx + lx * Math.cos(lean) - ly * Math.sin(lean), 300 + by0 + lx * Math.sin(lean) + ly * Math.cos(lean)];
  };
  for (const [hx, a] of (s.mounted || s.tail !== undefined ? [] : [[117, s.legL], [139, s.legR]]) as [number, number][]) {
    g.strokeStyle = LINE; g.lineWidth = LOOK === 'locked' ? 8.5 : 7;
    const side = hx < 128 ? -1 : 1;
    const lb = (s.legBend ?? (LOOK === 'locked' ? 7 : 4)) * side;
    const fx = hx + Math.sin(a) * 128, fy = 300 + Math.cos(a) * 128;   // planted foot
    const [px, py] = bodyT(hx, 300);                                    // hip, riding on the body
    const d = Math.hypot(fx - px, fy - py), knee = Math.sqrt(Math.max(0, 128 * 128 - d * d)) * 0.55;
    const ang = Math.atan2(fx - px, fy - py), nx = Math.cos(ang), ny = -Math.sin(ang), bend = lb + side * knee;
    g.beginPath(); g.moveTo(px, py);
    g.bezierCurveTo(px + (fx - px) / 3 + nx * bend, py + (fy - py) / 3 + ny * bend, px + (fx - px) * 2 / 3 + nx * (bend * 0.7 - lb * 0.8), py + (fy - py) * 2 / 3 + ny * (bend * 0.7 - lb * 0.8), fx, fy);
    g.stroke();
    if (s.bootCol) { // Mongol gutal: tall boots with an upturned toe
      const b1 = bend, b2 = bend * 0.7 - lb * 0.8;
      const c1x = px + (fx - px) / 3 + nx * b1, c1y = py + (fy - py) / 3 + ny * b1, c2x = px + (fx - px) * 2 / 3 + nx * b2, c2y = py + (fy - py) * 2 / 3 + ny * b2;
      const B = (u: number) => { const v = 1 - u; return [v * v * v * px + 3 * v * v * u * c1x + 3 * v * u * u * c2x + u * u * u * fx, v * v * v * py + 3 * v * v * u * c1y + 3 * v * u * u * c2y + u * u * u * fy]; };
      gutal(g, B, fx, fy, s.bootCol, LINE, side);
      g.strokeStyle = LINE; continue;
    }
    if (s.puttees || s.boots) { // the lower leg: wool puttees wound in a spiral, or a tall black marching boot
      const B = (u: number) => { const v = 1 - u, b1 = bend, b2 = bend * 0.7 - lb * 0.8;
        const c1x = px + (fx - px) / 3 + nx * b1, c1y = py + (fy - py) / 3 + ny * b1, c2x = px + (fx - px) * 2 / 3 + nx * b2, c2y = py + (fy - py) * 2 / 3 + ny * b2;
        return [v * v * v * px + 3 * v * v * u * c1x + 3 * v * u * u * c2x + u * u * u * fx, v * v * v * py + 3 * v * v * u * c1y + 3 * v * u * u * c2y + u * u * u * fy]; };
      g.lineCap = 'round';
      g.beginPath(); for (let u = 0.52; u <= 1.001; u += 0.04) { const [x, y] = B(u); if (u === 0.52) g.moveTo(x, y); else g.lineTo(x, y); }
      g.strokeStyle = LINE; g.lineWidth = 17; g.stroke();
      if (s.puttees) { // British: wool puttees wound spirally from the ankle boot to below the knee, tied off with tape at the top
        const seg = (u0: number, u1: number) => { g.beginPath(); for (let u = u0; u <= u1 + 0.001; u += 0.02) { const [x, y] = B(u); if (u === u0) g.moveTo(x, y); else g.lineTo(x, y); } };
        g.strokeStyle = s.puttees; g.lineWidth = 11.5; seg(0.52, 0.9); g.stroke();
        g.strokeStyle = 'rgba(255,240,200,0.16)'; g.lineWidth = 3; seg(0.55, 0.88); g.stroke();
        g.strokeStyle = 'rgba(20,14,16,0.6)'; g.lineWidth = 1.7;
        for (let u = 0.57; u < 0.89; u += 0.042) { const [x, y] = B(u); g.beginPath(); g.moveTo(x - 6.5, y - 2.5); g.quadraticCurveTo(x, y + 2.5, x + 6.5, y + 2); g.stroke(); }
        { const [x, y] = B(0.55); g.strokeStyle = shadeHex(s.puttees, 0.62); g.lineWidth = 2.4; g.beginPath(); g.moveTo(x - 6.5, y); g.lineTo(x + 6.5, y + 1); g.moveTo(x - 6.5, y + 3); g.lineTo(x + 6.5, y + 4); g.stroke(); } // the tape
        if (s.boots) { g.strokeStyle = '#2B1E16'; g.lineWidth = 12; seg(0.9, 1.0); g.stroke(); } // the ankle boot's upper
      } else { g.strokeStyle = '#1E1B1C'; g.lineWidth = 11; g.stroke(); g.strokeStyle = 'rgba(255,255,255,0.22)'; g.lineWidth = 2; const [x0, y0] = B(0.6), [x1, y1] = B(0.9); g.beginPath(); g.moveTo(x0 - 3, y0); g.lineTo(x1 - 3, y1); g.stroke(); }
      g.strokeStyle = LINE;
    }
    if (s.shoes === 'sandal') { // bare feet in brown sandals: no socks, ever
      g.fillStyle = '#5a3a22'; g.beginPath(); g.ellipse(fx + 5, fy + 4, 18, 7, 0, 0, 7); g.fill();
      g.fillStyle = SKIN; g.lineWidth = 4; g.beginPath(); g.ellipse(fx + 5, fy - 1, 15, 7.5, 0, 0, 7); g.fill(); g.stroke();
      g.strokeStyle = '#7A4A2A'; g.lineWidth = 5; g.beginPath(); g.moveTo(fx - 4, fy - 6); g.lineTo(fx + 10, fy + 4); g.moveTo(fx + 12, fy - 7); g.lineTo(fx + 2, fy + 4); g.stroke();
    } else if (s.boots) { // leather field boots: a toe cap, a thick hobnailed sole, polish catching the light
      const dir = side;
      g.fillStyle = LINE; g.beginPath(); g.ellipse(fx + 4 * dir, fy + 1, 17, 8.5, 0, 0, Math.PI * 2); g.fill();
      g.fillStyle = s.puttees ? '#33231A' : '#1E1B1C'; g.beginPath(); g.ellipse(fx + 4 * dir, fy - 0.5, 14, 6.2, 0, 0, Math.PI * 2); g.fill();
      g.strokeStyle = 'rgba(0,0,0,0.55)'; g.lineWidth = 1.4; g.beginPath(); g.arc(fx + 10 * dir, fy - 0.5, 6, Math.PI * 0.6, Math.PI * 1.4); g.stroke(); // toe cap seam
      g.strokeStyle = 'rgba(255,235,205,0.4)'; g.lineWidth = 1.8; g.beginPath(); g.ellipse(fx + 3 * dir, fy - 2.5, 8, 2.4, 0, Math.PI * 1.1, Math.PI * 1.75); g.stroke(); // polish
      g.fillStyle = '#9A958A'; for (const k of [-8, -3, 2, 7, 12]) { g.beginPath(); g.arc(fx + 4 * dir + k * dir, fy + 6.2, 1, 0, 7); g.fill(); } // hobnails on the sole edge
      g.strokeStyle = LINE;
    } else { g.fillStyle = LINE; g.beginPath(); g.ellipse(fx + 4, fy, 14, 7, 0, 0, Math.PI * 2); g.fill(); }
  }
  g.save(); g.translate(128 + bx, 300 + by0); g.rotate(lean); g.scale(1 - sq * 0.5, 1 + sq); g.translate(-128, -300);
  if (s.tail !== undefined) kitTail(g, s, LINE);
  if (isDeel(s)) mongolSkirt(g, s, LINE);
  if (s.robe) { // a long gown to the ankles, painted on: feet just peeping out
    g.fillStyle = s.coat; g.strokeStyle = LINE; g.lineWidth = 7;
    const skirt = () => { g.beginPath(); g.moveTo(78, 262); g.lineTo(58, 362); g.quadraticCurveTo(128, 378, 198, 362); g.lineTo(178, 262); g.closePath(); };
    if (s.outfit === 'corsican') { // a full red wool skirt: pleats, two ochre bands at the hem, a darker underlayer, baked shade
      g.fillStyle = s.trousers; skirt(); g.fill();
      g.save(); skirt(); g.clip();
      g.strokeStyle = 'rgba(40,10,14,0.35)'; g.lineWidth = 2.6; for (let k = -5; k <= 5; k++) { g.beginPath(); g.moveTo(128 + k * 10, 266); g.lineTo(128 + k * 13.5, 372); g.stroke(); }
      g.strokeStyle = 'rgba(255,220,200,0.18)'; g.lineWidth = 2; for (let k = -5; k <= 5; k++) { g.beginPath(); g.moveTo(131 + k * 10, 266); g.lineTo(132 + k * 13.5, 372); g.stroke(); }
      for (const [y, hh] of [[340, 7], [351, 4]] as [number, number][]) { g.fillStyle = '#D89A34'; g.fillRect(50, y, 160, hh); g.fillStyle = 'rgba(60,30,10,0.45)'; g.fillRect(50, y + hh - 1.5, 160, 1.5); }
      const sg = g.createLinearGradient(70, 0, 196, 0); sg.addColorStop(0, 'rgba(255,255,255,0)'); sg.addColorStop(0.55, 'rgba(255,255,255,0)'); sg.addColorStop(1, 'rgba(30,8,14,0.4)');
      g.fillStyle = sg; g.fillRect(50, 262, 160, 120);
      g.restore(); g.strokeStyle = LINE; g.lineWidth = 7; skirt(); g.stroke();
    } else {
      skirt(); g.fill(); g.stroke();
      g.strokeStyle = 'rgba(0,0,0,0.25)'; g.lineWidth = 4; for (const k of [-30, 0, 30]) { g.beginPath(); g.moveTo(128 + k * 0.6, 300); g.lineTo(128 + k, 366); g.stroke(); }
    }
    g.fillStyle = LINE; for (const k of [-1, 1]) { g.beginPath(); g.ellipse(128 + k * 26, 374, 15, 7, 0, 0, 7); g.fill(); }
  }
  if (s.outfit === 'tommy' && !s.back) {
    // 1908 webbing below the belt (ref: Wikipedia "1908 pattern webbing"): the entrenching-tool helve and the bayonet scabbard in its
    // web frog on the left hip, the felt-covered water bottle in its web carrier on the right hip
    g.lineCap = 'round';
    g.strokeStyle = LINE; g.lineWidth = 9; g.beginPath(); g.moveTo(92, 270); g.lineTo(72, 336); g.stroke();
    g.strokeStyle = '#9A6C3E'; g.lineWidth = 5; g.beginPath(); g.moveTo(92, 270); g.lineTo(72, 336); g.stroke();
    g.strokeStyle = 'rgba(255,230,190,0.35)'; g.lineWidth = 1.4; g.beginPath(); g.moveTo(90, 274); g.lineTo(73, 330); g.stroke();
    g.strokeStyle = LINE; g.lineWidth = 11; g.beginPath(); g.moveTo(86, 268); g.lineTo(58, 354); g.stroke();
    g.strokeStyle = '#2E2218'; g.lineWidth = 7; g.beginPath(); g.moveTo(86, 268); g.lineTo(58, 354); g.stroke();
    g.strokeStyle = '#9EA09C'; g.lineWidth = 7; g.beginPath(); g.moveTo(61.6, 343); g.lineTo(58, 354); g.stroke(); // steel chape
    g.strokeStyle = 'rgba(255,240,215,0.3)'; g.lineWidth = 1.5; g.beginPath(); g.moveTo(84, 274); g.lineTo(64, 336); g.stroke();
    g.fillStyle = '#B8A47A'; g.strokeStyle = LINE; g.lineWidth = 2; g.save(); g.translate(82, 282); g.rotate(0.32); g.beginPath(); g.roundRect(-8, -9, 16, 18, 2); g.fill(); g.stroke(); g.restore(); // the frog
    g.fillStyle = '#8C8266'; g.strokeStyle = LINE; g.lineWidth = 4; g.beginPath(); g.ellipse(172, 292, 17, 22, -0.12, 0, 7); g.fill(); g.stroke();
    g.strokeStyle = '#B8A47A'; g.lineWidth = 5; g.beginPath(); g.moveTo(158, 278); g.lineTo(186, 306); g.moveTo(186, 278); g.lineTo(158, 306); g.moveTo(155, 292); g.lineTo(189, 292); g.stroke();
    g.strokeStyle = 'rgba(255,240,210,0.3)'; g.lineWidth = 2; g.beginPath(); g.ellipse(176, 286, 8, 12, -0.12, Math.PI * 1.2, Math.PI * 1.8); g.stroke();
    g.lineCap = 'butt';
  }
  g.strokeStyle = LINE;
  // arms (angle 0 = straight down, + = out to the side, PI = up)
  let lx: number, ly: number, rx: number, ry: number;
  g.lineWidth = LOOK === 'locked' ? 8.5 : 7;
  if (s.ears) {
    g.beginPath(); g.moveTo(84, 222); g.quadraticCurveTo(10, 190, 50, 128); g.stroke();
    g.beginPath(); g.moveTo(172, 222); g.quadraticCurveTo(246, 190, 206, 128); g.stroke();
    [lx, ly, rx, ry] = [50, 124, 206, 124];
  } else {
    [lx, ly] = limb(g, 90, 220, -s.armL, 80, -(s.bendL ?? (LOOK === 'locked' ? 20 : 8)));
    [rx, ry] = limb(g, 166, 220, s.armR, 80, s.bendR ?? (LOOK === 'locked' ? 20 : 8));
  }
  if (s.pack) {
    g.fillStyle = s.pack; g.strokeStyle = LINE; g.lineWidth = 7;
    g.beginPath(); g.roundRect(150, 186, 62, 96, 18); g.fill(); g.stroke();
    g.fillStyle = 'rgba(0,0,0,0.18)'; g.beginPath(); g.roundRect(170, 236, 36, 34, 8); g.fill();
    g.strokeStyle = '#8a5a12'; g.lineWidth = 6; g.beginPath(); g.moveTo(186, 186); g.quadraticCurveTo(200, 160, 212, 194); g.stroke();
    g.strokeStyle = LINE;
  }
  // body bean: clothes painted on, trousers at the bottom
  g.save();
  bodyPath(g, s);
  g.fillStyle = s.coat; g.fill(); g.clip();
  g.fillStyle = s.trousers; g.fillRect(60, 292, 140, 40);
  const weave = () => {
    g.strokeStyle = 'rgba(35,24,14,0.2)'; g.lineWidth = 2;
    for (let yy = 182; yy < 296; yy += 7) for (let xx = 66; xx < 194; xx += 9) { const k = Math.floor(xx / 9) % 2 ? 1 : -1; g.beginPath(); g.moveTo(xx, yy); g.lineTo(xx + 5, yy + 3.5 * k); g.stroke(); }
  };
  if (s.outfit === 'sport') { // 1959 houndstooth sport coat: a broken-check tooth pattern in two browns
    g.fillStyle = shadeHex(s.coat, 0.62);
    for (let yy = 176; yy < 300; yy += 10) for (let xx = 56; xx < 204; xx += 10) {
      const o = ((yy / 10) % 2) * 5; g.beginPath(); g.moveTo(xx + o, yy); g.lineTo(xx + o + 5, yy); g.lineTo(xx + o + 8, yy + 3); g.lineTo(xx + o + 5, yy + 5); g.lineTo(xx + o + 5, yy + 8); g.lineTo(xx + o, yy + 5); g.closePath(); g.fill();
    }
  }
  if (s.outfit === 'tweed' && s.back) { // back of the jacket: a plain seam and the collar
    weave();
    g.strokeStyle = 'rgba(0,0,0,0.3)'; g.lineWidth = 3; g.beginPath(); g.moveTo(128, 196); g.lineTo(128, 292); g.stroke();
    g.fillStyle = '#5E4E3C'; g.beginPath(); g.ellipse(128, 190, 46, 12, 0, 0, 7); g.fill();
  } else if (s.outfit === 'tweed') {
    const ox = tn * 14;
    weave();
    // oatmeal knit sweater in the V
    g.fillStyle = '#CDB88E'; g.beginPath(); g.moveTo(96 + ox, 184); g.lineTo(160 + ox, 184); g.lineTo(140 + ox, 276); g.lineTo(116 + ox, 276); g.closePath(); g.fill();
    g.strokeStyle = 'rgba(90,70,40,0.35)'; g.lineWidth = 2.5; for (let k = -3; k <= 3; k++) { g.beginPath(); g.moveTo(128 + ox + k * 7, 222); g.lineTo(128 + ox + k * 5, 274); g.stroke(); }
    // shirt collar and a loose, crooked tie
    g.fillStyle = '#FBF6EA'; g.strokeStyle = LINE; g.lineWidth = 3;
    g.beginPath(); g.moveTo(110 + ox, 186); g.lineTo(128 + ox, 200); g.lineTo(118 + ox, 214); g.closePath(); g.fill(); g.stroke();
    g.beginPath(); g.moveTo(146 + ox, 186); g.lineTo(128 + ox, 200); g.lineTo(140 + ox, 214); g.closePath(); g.fill(); g.stroke();
    g.fillStyle = '#6A2C33'; g.beginPath(); g.moveTo(123 + ox, 198); g.lineTo(134 + ox, 198); g.lineTo(132 + ox, 208); g.lineTo(125 + ox, 208); g.closePath(); g.fill(); g.stroke();
    g.beginPath(); g.moveTo(125 + ox, 208); g.lineTo(132 + ox, 208); g.lineTo(138 + ox, 246); g.lineTo(130 + ox, 254); g.lineTo(122 + ox, 244); g.closePath(); g.fill(); g.stroke();
    // wide rumpled lapels
    g.fillStyle = '#5E4E3C'; g.lineWidth = 3;
    g.beginPath(); g.moveTo(94 + ox, 184); g.lineTo(112 + ox, 186); g.lineTo(118 + ox, 268); g.lineTo(98 + ox, 222); g.lineTo(86 + ox, 214); g.closePath(); g.fill(); g.stroke();
    g.beginPath(); g.moveTo(162 + ox, 184); g.lineTo(144 + ox, 186); g.lineTo(138 + ox, 268); g.lineTo(158 + ox, 222); g.lineTo(170 + ox, 214); g.closePath(); g.fill(); g.stroke();
    // patch pocket, fountain pen, one button hanging on
    g.fillStyle = '#6E5D49'; g.beginPath(); g.roundRect(150 + ox, 236, 24, 20, 3); g.fill(); g.stroke();
    g.strokeStyle = '#D9A93A'; g.lineWidth = 3; g.beginPath(); g.moveTo(156 + ox, 238); g.lineTo(156 + ox, 226); g.stroke();
    g.fillStyle = '#2b2118'; g.beginPath(); g.arc(141 + ox, 282, 3.5, 0, 7); g.fill();
  } else if ((s.outfit === 'suit' || s.outfit === 'sport') && !s.back) {
    const dk = shadeHex(s.coat, 0.78);
    // white shirt in the V, the tie (knot + blade), notched lapels, a pocket square, two buttons
    g.fillStyle = '#FBF8F0'; g.beginPath(); g.moveTo(104, 184); g.lineTo(152, 184); g.lineTo(133, 258); g.lineTo(123, 258); g.closePath(); g.fill();
    const tie = s.tie ?? '#A01E2C';
    g.fillStyle = tie; g.strokeStyle = LINE; g.lineWidth = 3;
    g.beginPath(); g.moveTo(121, 190); g.lineTo(135, 190); g.lineTo(132, 202); g.lineTo(124, 202); g.closePath(); g.fill(); g.stroke();
    g.beginPath(); g.moveTo(124, 202); g.lineTo(132, 202); g.lineTo(138, 246); g.lineTo(128, 258); g.lineTo(118, 246); g.closePath(); g.fill(); g.stroke();
    if (s.tie && s.tie.toUpperCase() === '#A01E2C') { g.strokeStyle = '#E8C46A'; g.lineWidth = 2.2; for (const yy of [214, 228, 242]) { g.beginPath(); g.moveTo(121, yy + 3); g.lineTo(135, yy - 4); g.stroke(); } }
    g.fillStyle = '#FBF8F0'; g.strokeStyle = LINE; g.lineWidth = 3;
    g.beginPath(); g.moveTo(106, 183); g.lineTo(121, 189); g.lineTo(114, 206); g.lineTo(102, 194); g.closePath(); g.fill(); g.stroke();
    g.beginPath(); g.moveTo(150, 183); g.lineTo(135, 189); g.lineTo(142, 206); g.lineTo(154, 194); g.closePath(); g.fill(); g.stroke();
    for (const k of [1, -1]) {
      const X = (x: number) => (k > 0 ? x : 256 - x);
      g.fillStyle = dk; g.beginPath(); g.moveTo(X(104), 186); g.lineTo(X(94), 194); g.lineTo(X(92), 208); g.lineTo(X(100), 210); g.lineTo(X(90), 222);
      g.lineTo(X(123), 268); g.closePath(); g.fill(); g.strokeStyle = LINE; g.lineWidth = 3.2; g.stroke();
    }
    g.fillStyle = '#FBF8F0'; g.beginPath(); g.moveTo(146, 236); g.lineTo(150, 226); g.lineTo(155, 233); g.lineTo(160, 225); g.lineTo(164, 235); g.closePath(); g.fill(); g.lineWidth = 2.5; g.stroke();
    g.beginPath(); g.moveTo(144, 236); g.lineTo(166, 235); g.stroke();
    g.fillStyle = LINE; for (const yy of [276, 296]) { g.beginPath(); g.arc(128, yy, 4, 0, 7); g.fill(); }
  } else if (s.outfit === 'apron') {
    g.fillStyle = '#3E6FA8'; for (let xx = 64; xx < 196; xx += 16) g.fillRect(xx, 180, 7, 120); // striped shirt
    g.fillStyle = '#F7F4EC'; g.strokeStyle = LINE; g.lineWidth = 3;
    g.beginPath(); g.moveTo(98, 214); g.lineTo(158, 214); g.lineTo(170, 300); g.lineTo(86, 300); g.closePath(); g.fill(); g.stroke();
    g.beginPath(); g.moveTo(104, 214); g.lineTo(110, 186); g.moveTo(152, 214); g.lineTo(146, 186); g.stroke();
    g.fillStyle = 'rgba(210,190,150,0.5)'; for (const [cx, cy, r] of [[112, 240, 7], [146, 262, 9], [120, 278, 5]]) { g.beginPath(); g.arc(cx, cy, r, 0, 7); g.fill(); }
  } else if (s.outfit === 'uniform') { // the general: dark coat, red collar with gold, white waistcoat, gilt buttons, a medal
    g.fillStyle = '#F4EEDC'; g.beginPath(); g.moveTo(110, 186); g.lineTo(146, 186); g.lineTo(141, 294); g.lineTo(115, 294); g.closePath(); g.fill();
    g.strokeStyle = LINE; g.lineWidth = 3.5; g.beginPath(); g.moveTo(110, 188); g.lineTo(114, 300); g.moveTo(146, 188); g.lineTo(142, 300); g.stroke();
    g.fillStyle = '#D8A93A'; for (const yy of [214, 238, 262]) { g.beginPath(); g.arc(128, yy, 4.5, 0, 7); g.fill(); g.lineWidth = 2; g.stroke(); }
    g.fillStyle = '#E0B040'; for (const yy of [206, 230, 254, 278]) for (const xx of [104, 152]) { g.beginPath(); g.arc(xx, yy, 3.6, 0, 7); g.fill(); }
    g.fillStyle = '#B8262E'; g.beginPath(); g.roundRect(98, 180, 60, 15, 5); g.fill(); g.lineWidth = 3; g.stroke();
    g.strokeStyle = '#E8C04A'; g.lineWidth = 2.5; g.beginPath(); g.moveTo(102, 190); g.lineTo(154, 190); g.stroke();
    g.fillStyle = '#C8282E'; g.fillRect(156, 214, 10, 9); g.strokeStyle = LINE; g.lineWidth = 2; g.strokeRect(156, 214, 10, 9);
    g.fillStyle = '#FBF7EE'; star(g, 161, 232, 9); g.lineWidth = 2; g.stroke();
  } else if (s.outfit === 'greatcoat') { // the grey field coat over the green uniform: two rows of buttons, a deep collar
    g.fillStyle = '#2E5A3E'; g.beginPath(); g.moveTo(114, 182); g.lineTo(142, 182); g.lineTo(128, 214); g.closePath(); g.fill();
    g.fillStyle = '#B8262E'; g.fillRect(116, 180, 24, 8);
    g.fillStyle = shadeHex(s.coat, 0.8); g.strokeStyle = LINE; g.lineWidth = 3.2;
    for (const k of [1, -1]) { const X = (x: number) => (k > 0 ? x : 256 - x); g.beginPath(); g.moveTo(X(96), 184); g.lineTo(X(114), 184); g.lineTo(X(126), 222); g.lineTo(X(112), 232); g.lineTo(X(96), 206); g.closePath(); g.fill(); g.stroke(); }
    g.fillStyle = LINE; for (const yy of [242, 262, 282]) for (const xx of [114, 142]) { g.beginPath(); g.arc(xx, yy, 4, 0, 7); g.fill(); }
    g.strokeStyle = 'rgba(0,0,0,0.3)'; g.lineWidth = 3; g.beginPath(); g.moveTo(128, 232); g.lineTo(128, 300); g.stroke();
  } else if (s.outfit === 'coronation') { // crimson velvet with gold bees, an ermine cape, a gold chain
    g.fillStyle = '#E8B83A'; for (let i = 0; i < 9; i++) { const bx2 = 82 + ((i * 41) % 96), by2 = 238 + Math.floor(i / 3) * 24; g.beginPath(); g.ellipse(bx2, by2, 4, 6, 0, 0, 7); g.fill(); g.fillRect(bx2 - 7, by2 - 3, 14, 2.5); }
    g.fillStyle = '#FBF7EE'; g.strokeStyle = LINE; g.lineWidth = 4; g.beginPath(); g.moveTo(66, 200); g.quadraticCurveTo(128, 170, 190, 200); g.lineTo(196, 224); g.quadraticCurveTo(128, 238, 60, 224); g.closePath(); g.fill(); g.stroke();
    g.fillStyle = LINE; for (let i = 0; i < 8; i++) { const ex2 = 74 + i * 15.5, ey2 = 206 + (i % 2) * 10; g.beginPath(); g.moveTo(ex2, ey2); g.lineTo(ex2 - 3, ey2 + 9); g.lineTo(ex2 + 3, ey2 + 9); g.closePath(); g.fill(); }
    g.strokeStyle = '#E0B040'; g.lineWidth = 4; g.beginPath(); g.arc(128, 206, 30, 0.35, Math.PI - 0.35); g.stroke();
    g.fillStyle = '#E0B040'; g.beginPath(); g.arc(128, 238, 8, 0, 7); g.fill(); g.lineWidth = 2; g.strokeStyle = LINE; g.stroke();
  } else if (s.outfit === 'tunic') { // plain field-grey double-breasted tunic: two rows of brass buttons, stitched pocket flaps, belt and cross strap. No insignia.
    const dk = shadeHex(s.coat, 0.8);
    g.fillStyle = '#F2EEE4'; g.beginPath(); g.moveTo(116, 182); g.lineTo(140, 182); g.lineTo(128, 200); g.closePath(); g.fill(); // shirt collar
    g.fillStyle = '#2A2622'; g.beginPath(); g.moveTo(124, 192); g.lineTo(132, 192); g.lineTo(130, 206); g.lineTo(126, 206); g.closePath(); g.fill(); // dark tie
    g.fillStyle = dk; g.strokeStyle = LINE; g.lineWidth = 3;
    for (const k of [1, -1]) { const X = (x: number) => (k > 0 ? x : 256 - x); g.beginPath(); g.moveTo(X(98), 184); g.lineTo(X(116), 182); g.lineTo(X(124), 210); g.lineTo(X(108), 222); g.lineTo(X(96), 204); g.closePath(); g.fill(); g.stroke(); }
    for (const [x, y] of [[90, 226], [142, 226]] as [number, number][]) { g.fillStyle = dk; g.beginPath(); g.roundRect(x, y, 24, 9, 2); g.fill(); g.stroke(); g.fillStyle = s.accent; g.beginPath(); g.arc(x + 12, y + 5, 2.6, 0, 7); g.fill(); }
    g.fillStyle = s.accent; for (const yy of [232, 252]) for (const xx of [112, 144]) { g.beginPath(); g.arc(xx, yy, 4, 0, 7); g.fill(); g.lineWidth = 1.6; g.stroke(); }
    g.fillStyle = '#5A3A22'; g.fillRect(62, 264, 132, 11); g.lineWidth = 2; g.strokeRect(62, 264, 132, 11); // belt
    g.fillStyle = s.accent; g.fillRect(121, 262, 14, 15); g.strokeRect(121, 262, 14, 15);
    g.strokeStyle = '#5A3A22'; g.lineWidth = 6; g.beginPath(); g.moveTo(152, 186); g.lineTo(100, 264); g.stroke(); // cross strap
    g.strokeStyle = LINE; g.lineWidth = 1.6; for (const o of [-3.4, 3.4]) { g.beginPath(); g.moveTo(152 + o, 186); g.lineTo(100 + o, 264); g.stroke(); }
  } else if (s.outfit === 'tommy') {
    // 1916 British service dress under 1908 pattern webbing (refs: Wikipedia "1908 pattern webbing"; IWM Q 3990, Ovillers 1916).
    // Khaki serge twill, a stand-and-fall collar with brass collar badges, five brass buttons, box-pleated breast pockets with
    // pointed flaps. Webbing: a 3-inch belt with the brass two-piece buckle, 2-inch braces with brass buckles, five cartridge
    // pouches a side (two upper, three lower) with press-stud flaps. Stripes = sergeant.
    const dk = shadeHex(s.coat, 0.78), web = '#B8A47A', webDk = '#8E7C56', webLt = '#D2C29A', brass = '#C9A23A', brassLt = '#F2D688';
    g.strokeStyle = 'rgba(40,30,10,0.13)'; g.lineWidth = 1.4; for (let k = -150; k < 150; k += 4) { g.beginPath(); g.moveTo(60 + k, 178); g.lineTo(60 + k + 140, 318); g.stroke(); }
    // the skirt of the tunic below the belt, its hem stitched
    g.strokeStyle = 'rgba(30,22,8,0.4)'; g.lineWidth = 1.5; g.setLineDash([3, 3]); g.beginPath(); g.moveTo(80, 288); g.quadraticCurveTo(128, 298, 176, 288); g.stroke(); g.setLineDash([]);
    g.strokeStyle = 'rgba(30,22,8,0.35)'; g.lineWidth = 2; g.beginPath(); g.moveTo(80, 291); g.quadraticCurveTo(128, 301, 176, 291); g.stroke();
    // collar with brass collar badges
    g.fillStyle = dk; g.strokeStyle = LINE; g.lineWidth = 3; g.beginPath(); g.moveTo(100, 182); g.quadraticCurveTo(128, 176, 156, 182); g.lineTo(150, 200); g.lineTo(128, 196); g.lineTo(106, 200); g.closePath(); g.fill(); g.stroke();
    for (const x of [111, 145]) { g.fillStyle = brass; g.lineWidth = 1.2; g.beginPath(); g.ellipse(x, 191, 3.4, 2.6, 0, 0, 7); g.fill(); g.stroke(); g.fillStyle = brassLt; g.beginPath(); g.arc(x - 1, 190, 1, 0, 7); g.fill(); }
    // breast pockets: box pleat, pointed flap, brass button
    for (const x of [90, 142]) { g.fillStyle = dk; g.strokeStyle = LINE; g.lineWidth = 2.4; g.beginPath(); g.roundRect(x, 210, 26, 26, 3); g.fill(); g.stroke();
      g.strokeStyle = 'rgba(20,14,4,0.45)'; g.lineWidth = 1.3; g.beginPath(); g.moveTo(x + 9, 222); g.lineTo(x + 9, 236); g.moveTo(x + 17, 222); g.lineTo(x + 17, 236); g.stroke(); g.strokeStyle = LINE;
      g.beginPath(); g.moveTo(x, 210); g.lineTo(x + 26, 210); g.lineTo(x + 26, 218); g.lineTo(x + 13, 223); g.lineTo(x, 218); g.closePath(); g.fillStyle = s.coat; g.fill(); g.lineWidth = 2.4; g.stroke();
      g.fillStyle = brass; g.beginPath(); g.arc(x + 13, 219, 2.6, 0, 7); g.fill(); g.lineWidth = 1; g.stroke(); }
    g.fillStyle = brass; for (const yy of [206, 226, 246, 284, 300]) { g.beginPath(); g.arc(128, yy, 3.6, 0, 7); g.fill(); g.lineWidth = 1.4; g.strokeStyle = LINE; g.stroke(); g.fillStyle = brassLt; g.beginPath(); g.arc(127, yy - 1.2, 1.1, 0, 7); g.fill(); g.fillStyle = brass; }
    // braces over the shoulders down to the upper pouches, woven, with brass buckles
    for (const [x0, x1] of [[101, 104], [155, 152]] as [number, number][]) {
      g.strokeStyle = LINE; g.lineWidth = 11; g.beginPath(); g.moveTo(x0, 180); g.lineTo(x1, 228); g.stroke();
      g.strokeStyle = web; g.lineWidth = 8; g.beginPath(); g.moveTo(x0, 180); g.lineTo(x1, 228); g.stroke();
      g.strokeStyle = webDk; g.lineWidth = 1; for (let yy = 184; yy < 226; yy += 4) { const u = (yy - 180) / 48, xx = x0 + (x1 - x0) * u; g.beginPath(); g.moveTo(xx - 3, yy); g.lineTo(xx + 3, yy + 1.5); g.stroke(); }
      const xb = x0 + (x1 - x0) * 0.66; g.fillStyle = brass; g.strokeStyle = LINE; g.lineWidth = 1.4; g.beginPath(); g.roundRect(xb - 6.5, 208, 13, 8, 1.5); g.fill(); g.stroke();
      g.fillStyle = 'rgba(40,28,8,0.7)'; g.fillRect(xb - 3.5, 210.5, 7, 3); g.fillStyle = brassLt; g.fillRect(xb - 5, 208.8, 4, 1.2);
    }
    // cartridge pouches: two upper and three lower each side, press-stud flaps
    const pouch = (x: number, y: number, w: number, h: number) => {
      g.fillStyle = web; g.strokeStyle = LINE; g.lineWidth = 1.8; g.beginPath(); g.roundRect(x, y, w, h, 2); g.fill(); g.stroke();
      g.fillStyle = webDk; g.beginPath(); g.moveTo(x + 0.8, y + 0.8); g.lineTo(x + w - 0.8, y + 0.8); g.lineTo(x + w - 0.8, y + 6); g.quadraticCurveTo(x + w / 2, y + 9, x + 0.8, y + 6); g.closePath(); g.fill();
      g.strokeStyle = LINE; g.lineWidth = 1; g.beginPath(); g.moveTo(x + 0.8, y + 6); g.quadraticCurveTo(x + w / 2, y + 9, x + w - 0.8, y + 6); g.stroke();
      g.fillStyle = webLt; g.fillRect(x + 1.5, y + h - 3, w - 3, 1); // worn edge
      g.fillStyle = brass; g.beginPath(); g.arc(x + w / 2, y + 6.5, 1.5, 0, 7); g.fill();
    };
    for (const x of [92, 105, 139, 152]) pouch(x, 226, 12, 17);
    for (const x of [85, 97.5, 110, 134, 146.5, 159]) pouch(x, 243, 12, 19);
    // the 3-inch belt and its brass two-piece buckle
    g.fillStyle = web; g.strokeStyle = LINE; g.lineWidth = 2; g.fillRect(62, 262, 132, 13); g.strokeRect(62, 262, 132, 13);
    g.strokeStyle = webDk; g.lineWidth = 0.9; for (const yy of [265.5, 271.5]) { g.beginPath(); g.moveTo(62, yy); g.lineTo(194, yy); g.stroke(); }
    g.fillStyle = brass; g.strokeStyle = LINE; g.lineWidth = 1.6; g.beginPath(); g.roundRect(117, 259.5, 22, 18, 2.5); g.fill(); g.stroke();
    g.fillStyle = 'rgba(40,28,8,0.75)'; g.fillRect(121, 263, 6, 11); g.fillRect(129, 263, 6, 11);
    g.fillStyle = brassLt; g.fillRect(119, 261, 9, 1.6);
    if (s.stripes) { g.fillStyle = '#E8DCC0'; g.strokeStyle = LINE; g.lineWidth = 2.2; for (let i = 0; i < s.stripes; i++) { const yy = 190 + i * 9; g.beginPath(); g.moveTo(58, yy + 6); g.lineTo(70, yy); g.lineTo(82, yy + 6); g.lineTo(82, yy + 11); g.lineTo(70, yy + 5); g.lineTo(58, yy + 11); g.closePath(); g.fill(); g.stroke(); } }
  } else if (s.outfit === 'poilu') {
    // 1916 French infantry: the horizon-blue capote, double-breasted, two rows of brass buttons, a turned-down collar with
    // yellow-numbered tabs, the skirts buttoned back at the hem, a brown leather belt with three cartridge pouches, Y-straps,
    // the canvas musette strap across the chest. Wool twill painted on.
    const dk = shadeHex(s.coat, 0.78), lt = shadeHex(s.coat, 1.12);
    g.strokeStyle = 'rgba(30,40,60,0.12)'; g.lineWidth = 1.4;
    for (let k = -150; k < 150; k += 4) { g.beginPath(); g.moveTo(60 + k, 178); g.lineTo(60 + k + 140, 318); g.stroke(); }
    g.fillStyle = dk; g.beginPath(); g.moveTo(128, 196); g.lineTo(150, 186); g.lineTo(144, 300); g.lineTo(128, 300); g.closePath(); g.fill(); // the overlapping front
    g.strokeStyle = LINE; g.lineWidth = 2.6; g.beginPath(); g.moveTo(140, 192); g.lineTo(136, 300); g.stroke();
    g.fillStyle = s.coat; g.strokeStyle = LINE; g.lineWidth = 3; // the collar
    for (const k of [1, -1]) { const X = (x: number) => (k > 0 ? x : 256 - x); g.beginPath(); g.moveTo(X(96), 184); g.lineTo(X(124), 186); g.lineTo(X(130), 204); g.lineTo(X(104), 210); g.lineTo(X(92), 196); g.closePath(); g.fill(); g.stroke(); }
    for (const k of [1, -1]) { const X = (x: number) => (k > 0 ? x : 256 - x); g.fillStyle = '#3E4F6E'; g.beginPath(); g.moveTo(X(104), 194); g.lineTo(X(118), 194); g.lineTo(X(120), 203); g.lineTo(X(106), 205); g.closePath(); g.fill(); g.fillStyle = '#E8C040'; g.fillRect(X(110) - (k > 0 ? 0 : 4), 196, 4, 6); }
    g.fillStyle = '#D9A93A'; for (const yy of [214, 234, 254, 274]) for (const xx of [114, 150]) { g.beginPath(); g.arc(xx, yy, 3.6, 0, 7); g.fill(); g.lineWidth = 1.5; g.stroke(); }
    // the skirts turned back at the hem: two darker lining triangles
    g.fillStyle = '#5B6A86'; for (const k of [1, -1]) { const X = (x: number) => (k > 0 ? x : 256 - x); g.beginPath(); g.moveTo(X(90), 300); g.lineTo(X(112), 282); g.lineTo(X(118), 300); g.closePath(); g.fill(); g.lineWidth = 2; g.stroke(); }
    // Y-straps, belt, cartridge pouches
    g.strokeStyle = '#6B4628'; g.lineWidth = 6; g.beginPath(); g.moveTo(98, 186); g.lineTo(108, 264); g.moveTo(158, 186); g.lineTo(148, 264); g.stroke();
    g.strokeStyle = '#B8A27A'; g.lineWidth = 5; g.beginPath(); g.moveTo(154, 184); g.lineTo(96, 286); g.stroke(); // musette strap
    g.strokeStyle = 'rgba(80,60,30,0.6)'; g.lineWidth = 1.2; g.setLineDash([3, 3]); g.beginPath(); g.moveTo(152, 186); g.lineTo(95, 284); g.stroke(); g.setLineDash([]);
    g.fillStyle = '#6B4628'; g.fillRect(62, 262, 132, 10); g.strokeStyle = LINE; g.lineWidth = 2; g.strokeRect(62, 262, 132, 10);
    g.fillStyle = '#C9CBD0'; g.fillRect(122, 261, 12, 12); g.strokeRect(122, 261, 12, 12);
    for (const x of [88, 146]) { g.fillStyle = '#74502E'; g.beginPath(); g.roundRect(x, 256, 22, 22, 3); g.fill(); g.lineWidth = 2.4; g.stroke(); g.fillStyle = '#5A3C22'; g.fillRect(x, 256, 22, 7); g.fillStyle = '#C9CBD0'; g.beginPath(); g.arc(x + 11, 266, 2, 0, 7); g.fill(); }
    g.strokeStyle = lt; g.lineWidth = 1.6; g.beginPath(); g.moveTo(70, 226); g.quadraticCurveTo(84, 232, 92, 226); g.stroke(); // a fold
  } else if (s.outfit === 'feldgrau') {
    // 1916 German field blouse (M1915): field grey, a fly front with no visible buttons, a darker stand-and-fall collar,
    // two buttoned pocket flaps, a black belt with two banks of three ammo pouches, black Y-straps. No insignia.
    const dk = shadeHex(s.coat, 0.72);
    g.strokeStyle = 'rgba(20,24,16,0.13)'; g.lineWidth = 1.4;
    for (let k = -150; k < 150; k += 4) { g.beginPath(); g.moveTo(60 + k, 318); g.lineTo(60 + k + 140, 178); g.stroke(); }
    g.fillStyle = dk; g.strokeStyle = LINE; g.lineWidth = 3; g.beginPath(); g.moveTo(100, 182); g.quadraticCurveTo(128, 176, 156, 182); g.lineTo(152, 198); g.quadraticCurveTo(128, 204, 104, 198); g.closePath(); g.fill(); g.stroke();
    g.strokeStyle = 'rgba(0,0,0,0.35)'; g.lineWidth = 2.5; g.beginPath(); g.moveTo(128, 202); g.lineTo(128, 300); g.stroke(); // fly front
    for (const x of [92, 140]) { g.fillStyle = dk; g.strokeStyle = LINE; g.lineWidth = 2.4; g.beginPath(); g.moveTo(x, 222); g.lineTo(x + 24, 222); g.lineTo(x + 22, 232); g.lineTo(x + 12, 236); g.lineTo(x + 2, 232); g.closePath(); g.fill(); g.stroke(); g.fillStyle = '#8C8E84'; g.beginPath(); g.arc(x + 12, 229, 2.4, 0, 7); g.fill(); }
    g.strokeStyle = '#1C1A1A'; g.lineWidth = 5.5; g.beginPath(); g.moveTo(100, 186); g.lineTo(108, 262); g.moveTo(156, 186); g.lineTo(148, 262); g.stroke();
    g.fillStyle = '#1C1A1A'; g.fillRect(62, 262, 132, 10);
    g.fillStyle = '#A8A89C'; g.fillRect(122, 260, 12, 14); g.strokeStyle = LINE; g.lineWidth = 1.6; g.strokeRect(122, 260, 12, 14);
    for (const x0 of [76, 140]) for (let i = 0; i < 3; i++) { g.fillStyle = '#26221F'; g.beginPath(); g.roundRect(x0 + i * 13, 257, 12, 18, 2); g.fill(); g.strokeStyle = 'rgba(255,255,255,0.18)'; g.lineWidth = 1; g.beginPath(); g.moveTo(x0 + i * 13 + 2, 262); g.lineTo(x0 + i * 13 + 10, 262); g.stroke(); }
  } else if (s.outfit === 'overalls') { // canvas overalls over a rolled-sleeve shirt: a bib, two straps, a patch, mud at the hem
    g.fillStyle = s.accent; g.fillRect(60, 176, 140, 50); // shirt
    g.strokeStyle = 'rgba(0,0,0,0.25)'; g.lineWidth = 2; for (let x = 70; x < 190; x += 12) { g.beginPath(); g.moveTo(x, 178); g.lineTo(x, 224); g.stroke(); }
    g.fillStyle = s.coat; g.strokeStyle = LINE; g.lineWidth = 3;
    g.beginPath(); g.moveTo(100, 214); g.lineTo(156, 214); g.lineTo(160, 300); g.lineTo(96, 300); g.closePath(); g.fill(); g.stroke();
    g.fillRect(60, 250, 136, 50);
    for (const xx of [104, 152]) { g.beginPath(); g.moveTo(xx, 214); g.lineTo(xx + (xx < 128 ? -6 : 6), 180); g.lineWidth = 7; g.strokeStyle = s.coat; g.stroke(); g.lineWidth = 2; g.strokeStyle = LINE; g.stroke(); }
    g.fillStyle = shadeHex(s.coat, 0.82); g.beginPath(); g.roundRect(116, 226, 24, 18, 3); g.fill(); g.lineWidth = 2; g.stroke();
    g.fillStyle = 'rgba(92,70,44,0.55)'; for (const [cx, cy, r] of [[84, 292, 9], [168, 290, 11], [130, 296, 7]]) { g.beginPath(); g.arc(cx, cy, r, 0, 7); g.fill(); }
  } else if (s.outfit === 'cadet') { // the school's blue coat: red collar and cuffs, a row of white buttons
    g.fillStyle = '#F4EEDC'; g.beginPath(); g.moveTo(116, 186); g.lineTo(140, 186); g.lineTo(128, 214); g.closePath(); g.fill();
    g.fillStyle = '#B8262E'; g.beginPath(); g.roundRect(102, 180, 52, 12, 5); g.fill(); g.strokeStyle = LINE; g.lineWidth = 3; g.stroke();
    g.fillStyle = '#FBF7EE'; for (const yy of [222, 242, 262, 282]) { g.beginPath(); g.arc(128, yy, 4, 0, 7); g.fill(); g.lineWidth = 2; g.stroke(); }
  } else if (s.outfit === 'grenadier' || s.outfit === 'soldier') { // the blue coat: white lapels (guard) or white crossbelts (line)
    if (s.outfit === 'grenadier') {
      g.fillStyle = '#FBF7EE'; g.beginPath(); g.roundRect(104, 186, 48, 78, 8); g.fill(); g.strokeStyle = LINE; g.lineWidth = 3; g.stroke();
      g.fillStyle = '#E0B040'; for (const yy of [200, 220, 240]) for (const xx of [112, 144]) { g.beginPath(); g.arc(xx, yy, 3.6, 0, 7); g.fill(); }
      g.fillStyle = '#B8262E'; g.beginPath(); g.roundRect(100, 180, 56, 11, 4); g.fill(); g.stroke();
    } else {
      g.strokeStyle = '#FBF7EE'; g.lineWidth = 11; g.beginPath(); g.moveTo(88, 196); g.lineTo(168, 296); g.moveTo(168, 196); g.lineTo(88, 296); g.stroke();
      g.strokeStyle = LINE; g.lineWidth = 2.5; for (const o of [-5.5, 5.5]) { g.beginPath(); g.moveTo(88, 196 + o); g.lineTo(168, 296 + o); g.moveTo(168, 196 + o); g.lineTo(88, 296 + o); g.stroke(); }
      g.fillStyle = '#E0B040'; g.beginPath(); g.arc(128, 246, 8, 0, 7); g.fill(); g.lineWidth = 2; g.stroke();
      g.fillStyle = '#B8262E'; g.beginPath(); g.roundRect(102, 180, 52, 11, 4); g.fill(); g.stroke();
    }
    g.fillStyle = '#FBF7EE'; g.fillRect(70, 286, 116, 8);
  } else if (s.outfit === 'doctor' || s.outfit === 'gent') { // a dark tailcoat, a waistcoat (accent) and a white cravat
    g.fillStyle = s.accent; g.beginPath(); g.moveTo(108, 186); g.lineTo(148, 186); g.lineTo(140, 280); g.lineTo(116, 280); g.closePath(); g.fill();
    g.fillStyle = LINE; for (const yy of [222, 242, 262]) { g.beginPath(); g.arc(128, yy, 3.5, 0, 7); g.fill(); }
    g.fillStyle = shadeHex(s.coat, 0.75); g.strokeStyle = LINE; g.lineWidth = 3;
    for (const k of [1, -1]) { const X = (x: number) => (k > 0 ? x : 256 - x); g.beginPath(); g.moveTo(X(100), 186); g.lineTo(X(110), 188); g.lineTo(X(118), 262); g.lineTo(X(96), 214); g.closePath(); g.fill(); g.stroke(); }
    g.fillStyle = '#FBF8F0'; g.beginPath(); g.moveTo(110, 182); g.quadraticCurveTo(128, 176, 146, 182); g.lineTo(140, 196); g.quadraticCurveTo(128, 214, 116, 196); g.closePath(); g.fill(); g.stroke();
  } else if (s.outfit === 'pope') { // white cassock with a gold stole
    g.fillStyle = '#E0B040'; for (const xx of [108, 140]) { g.fillRect(xx, 184, 12, 112); }
    g.strokeStyle = LINE; g.lineWidth = 2.5; for (const xx of [108, 140]) { g.strokeRect(xx, 184, 12, 112); }
    g.fillStyle = '#B8262E'; for (const xx of [114, 146]) { g.fillRect(xx - 1.5, 270, 3, 14); g.fillRect(xx - 6, 275, 12, 3); }
  } else if (s.outfit === 'corsican') { // 1760s Corsican: white chemise, a dark laced bodice with a red stomacher, red skirt at the waist
    g.fillStyle = '#FBF6EA'; g.fillRect(60, 176, 140, 34);
    g.strokeStyle = 'rgba(120,100,80,0.45)'; g.lineWidth = 1.4; for (let x = 98; x < 160; x += 5) { g.beginPath(); g.moveTo(x, 184); g.lineTo(x + 1.5, 204); g.stroke(); }
    g.fillStyle = s.coat; g.beginPath(); g.moveTo(56, 202); g.quadraticCurveTo(128, 216, 200, 202); g.lineTo(200, 266); g.quadraticCurveTo(128, 278, 56, 266); g.closePath(); g.fill();
    g.strokeStyle = 'rgba(255,255,255,0.12)'; g.lineWidth = 1.5; for (const x of [84, 100, 156, 172]) { g.beginPath(); g.moveTo(x, 210); g.lineTo(x + (x < 128 ? 4 : -4), 266); g.stroke(); } // boning seams
    g.fillStyle = s.accent; g.strokeStyle = LINE; g.lineWidth = 2.5; g.beginPath(); g.moveTo(110, 207); g.lineTo(146, 207); g.lineTo(128, 270); g.closePath(); g.fill(); g.stroke();
    g.strokeStyle = '#F2E2B0'; g.lineWidth = 2; g.beginPath();
    for (let i = 0; i < 6; i++) { const y = 211 + i * 8.5, w = 13 - i * 2; g.moveTo(128 - w, y); g.lineTo(128 + w - 2, y + 8.5); g.moveTo(128 + w, y); g.lineTo(128 - w + 2, y + 8.5); }
    g.stroke();
    g.fillStyle = '#D8A93A'; for (let i = 0; i < 7; i++) { const y = 211 + i * 8.5, w = 13 - i * 2; for (const k of [-1, 1]) { g.beginPath(); g.arc(128 + k * w, y, 1.8, 0, 7); g.fill(); } }
    g.strokeStyle = '#C89A3A'; g.lineWidth = 2.5; g.beginPath(); g.moveTo(56, 203); g.quadraticCurveTo(128, 217, 200, 203); g.stroke();
    g.fillStyle = s.trousers; g.fillRect(56, 268, 144, 70);
    g.strokeStyle = 'rgba(40,10,14,0.35)'; g.lineWidth = 2.4; for (let k = -5; k <= 5; k++) { g.beginPath(); g.moveTo(128 + k * 10, 276); g.lineTo(128 + k * 10.5, 330); g.stroke(); }
  } else if (s.outfit === 'lady' && !s.back) { // 1959 wool suit jacket: a white Peter Pan collar, three big covered buttons, a fitted waist seam
    g.strokeStyle = 'rgba(0,0,0,0.22)'; g.lineWidth = 2; for (const x of [96, 160]) { g.beginPath(); g.moveTo(x, 196); g.quadraticCurveTo(x + (x < 128 ? 6 : -6), 250, x, 286); g.stroke(); }
    g.strokeStyle = LINE; g.lineWidth = 3; g.beginPath(); g.moveTo(128, 196); g.lineTo(128, 292); g.stroke();
    g.fillStyle = '#FBF8F0'; for (const k of [-1, 1]) { g.beginPath(); g.moveTo(128, 186); g.quadraticCurveTo(128 + k * 30, 180, 128 + k * 34, 194); g.quadraticCurveTo(128 + k * 22, 210, 128, 198); g.closePath(); g.fill(); g.stroke(); }
    for (const yy of [222, 248, 274]) { g.fillStyle = shadeHex(s.coat, 0.7); g.beginPath(); g.arc(128, yy, 7, 0, 7); g.fill(); g.lineWidth = 2.5; g.stroke(); g.fillStyle = 'rgba(255,255,255,0.35)'; g.beginPath(); g.arc(126, yy - 2, 2.4, 0, 7); g.fill(); }
    g.strokeStyle = 'rgba(0,0,0,0.3)'; g.lineWidth = 2.5; g.beginPath(); g.moveTo(64, 262); g.quadraticCurveTo(128, 272, 192, 262); g.stroke();
  } else if (s.outfit === 'prison' && !s.back) { // a blue chambray work shirt: placket, two flap pockets, the stencilled number
    g.strokeStyle = 'rgba(255,255,255,0.12)'; g.lineWidth = 1.2; for (let yy = 180; yy < 296; yy += 3) { g.beginPath(); g.moveTo(60, yy); g.lineTo(200, yy); g.stroke(); }
    g.fillStyle = shadeHex(s.coat, 0.85); g.fillRect(122, 186, 12, 110); g.strokeStyle = LINE; g.lineWidth = 2.5; g.strokeRect(122, 186, 12, 110);
    g.fillStyle = '#F2EEE0'; for (const yy of [206, 232, 258, 284]) { g.beginPath(); g.arc(128, yy, 3, 0, 7); g.fill(); }
    for (const k of [-1, 1]) { g.fillStyle = shadeHex(s.coat, 0.9); g.beginPath(); g.roundRect(128 + k * 34 - 15, 214, 30, 26, 3); g.fill(); g.stroke(); g.beginPath(); g.moveTo(128 + k * 34 - 15, 222); g.lineTo(128 + k * 34 + 15, 222); g.stroke(); }
    g.fillStyle = shadeHex(s.coat, 0.8); for (const k of [-1, 1]) { g.beginPath(); g.moveTo(128, 184); g.lineTo(128 + k * 28, 180); g.lineTo(128 + k * 18, 200); g.closePath(); g.fill(); g.stroke(); }
    g.fillStyle = '#F4F0E2'; g.font = '900 15px "Open Sans"'; g.textAlign = 'center'; g.fillText('4471', 94, 262); g.textAlign = 'left';
  } else if (s.outfit === 'waiter' && !s.back) { // a short white mess jacket: two rows of brass buttons, shawl lapels, a black bow tie
    g.fillStyle = shadeHex(s.coat, 0.9); g.strokeStyle = LINE; g.lineWidth = 3;
    for (const k of [1, -1]) { const X = (x: number) => (k > 0 ? x : 256 - x); g.beginPath(); g.moveTo(X(106), 186); g.quadraticCurveTo(X(92), 214, X(110), 250); g.lineTo(X(124), 250); g.lineTo(X(120), 190); g.closePath(); g.fill(); g.stroke(); }
    g.fillStyle = '#FBF8F0'; g.beginPath(); g.moveTo(118, 188); g.lineTo(138, 188); g.lineTo(128, 214); g.closePath(); g.fill();
    for (const yy of [228, 252, 276]) for (const k of [-1, 1]) { g.fillStyle = '#D8A23A'; g.beginPath(); g.arc(128 + k * 18, yy, 4.5, 0, 7); g.fill(); g.lineWidth = 2; g.stroke(); }
    g.strokeStyle = shadeHex(s.coat, 0.7); g.lineWidth = 2.5; g.beginPath(); g.moveTo(64, 290); g.lineTo(192, 290); g.stroke();
  } else if (s.outfit === 'sweeper' && !s.back) { // a grey municipal coat, a cloth band at the chest, a scarf
    g.strokeStyle = LINE; g.lineWidth = 3; g.beginPath(); g.moveTo(128, 196); g.lineTo(128, 296); g.stroke();
    g.fillStyle = s.accent; g.fillRect(64, 236, 128, 12); g.strokeRect(64, 236, 128, 12);
    g.fillStyle = LINE; for (const yy of [214, 262, 284]) { g.beginPath(); g.arc(128, yy, 3.5, 0, 7); g.fill(); }
  } else if (isSea(s) && !s.back) {
    seaBody(g, s, LINE);
  } else if (isAcw(s) && !s.back) {
    acwBody(g, s, LINE);
  } else if (isKit(s) && !s.back) {
    kitBody(g, s, LINE);
  } else if (s.back) { // back of a coat: a centre seam
    g.strokeStyle = 'rgba(0,0,0,0.28)'; g.lineWidth = 3; g.beginPath(); g.moveTo(128, 192); g.lineTo(128, 292); g.stroke();
  } else {
    g.fillStyle = s.accent; g.beginPath(); g.moveTo(108, 188); g.lineTo(148, 188); g.lineTo(140, 286); g.lineTo(116, 286); g.closePath(); g.fill();
    g.fillStyle = '#FBF6EA'; g.beginPath(); g.moveTo(114, 186); g.lineTo(142, 186); g.lineTo(128, 214); g.closePath(); g.fill();
    g.strokeStyle = lk ? LINE : 'rgba(0,0,0,0.28)'; g.lineWidth = lk ? 3.5 : 4; g.beginPath(); g.moveTo(108, 190); g.lineTo(102, 300); g.moveTo(148, 190); g.lineTo(154, 300); g.stroke();
    g.fillStyle = lk ? LINE : 'rgba(0,0,0,0.45)'; for (const yy of [234, 256, 278]) { g.beginPath(); g.arc(128, yy, lk ? 4 : 3.5, 0, 7); g.fill(); }
  }
  if (isDeel(s) && !s.back) mongolBody(g, s, LINE);
  if (lk && !s.back) { // Locked-look pass: cloth that reads as cloth: a fine twill, a stitched hem, trim per outfit
    g.strokeStyle = 'rgba(0,0,0,0.075)'; g.lineWidth = 1.5;
    for (let k = -150; k < 150; k += 5) { g.beginPath(); g.moveTo(60 + k, 178); g.lineTo(60 + k + 140, 318); g.stroke(); }
    g.strokeStyle = 'rgba(255,255,255,0.4)'; g.lineWidth = 1.6; g.setLineDash([5, 4]);
    g.beginPath(); g.moveTo(64, 287); g.lineTo(192, 287); g.stroke(); g.setLineDash([]);
    if (s.outfit === 'uniform') {
      g.strokeStyle = '#E0B040'; g.lineWidth = 2.6; // gold piping down both coat fronts
      g.beginPath(); g.moveTo(107, 186); g.lineTo(111, 292); g.moveTo(149, 186); g.lineTo(145, 292); g.stroke();
      const band = (y: number, col: string) => { g.fillStyle = col; g.fillRect(64, y, 128, 5); };
      band(266, '#2B4FA0'); band(271, '#F4EEDC'); band(276, '#C8282E'); // the general's tricolour sash
      g.strokeStyle = LINE; g.lineWidth = 2; g.strokeRect(64, 266, 128, 15);
      g.fillStyle = '#E0B040'; g.beginPath(); g.ellipse(150, 274, 7, 9, 0, 0, 7); g.fill(); g.stroke();
      g.strokeStyle = '#E0B040'; g.lineWidth = 2.2; for (const dx of [-3, 0, 3]) { g.beginPath(); g.moveTo(150 + dx, 282); g.lineTo(152 + dx * 1.6, 300); g.stroke(); }
    } else if (s.outfit === 'cadet') {
      g.fillStyle = '#5A3A22'; g.fillRect(64, 268, 128, 11); g.strokeStyle = LINE; g.lineWidth = 2; g.strokeRect(64, 268, 128, 11);
      g.fillStyle = '#D8B050'; g.fillRect(122, 266, 14, 15); g.strokeRect(122, 266, 14, 15);
      g.strokeStyle = 'rgba(255,255,255,0.45)'; g.lineWidth = 1.2; g.setLineDash([3, 3]); g.beginPath(); g.moveTo(66, 271); g.lineTo(120, 271); g.moveTo(138, 271); g.lineTo(190, 271); g.stroke(); g.setLineDash([]);
    } else if (!s.outfit && s.robe) { // a working apron with a stitched edge and a pocket
      g.fillStyle = '#EDE2CC'; g.beginPath(); g.moveTo(100, 224); g.lineTo(156, 224); g.lineTo(166, 300); g.lineTo(90, 300); g.closePath(); g.fill();
      g.strokeStyle = LINE; g.lineWidth = 2.5; g.stroke();
      g.strokeStyle = 'rgba(120,90,60,0.6)'; g.lineWidth = 1.4; g.setLineDash([4, 3]); g.beginPath(); g.moveTo(104, 230); g.lineTo(152, 230); g.stroke(); g.setLineDash([]);
      g.strokeStyle = LINE; g.lineWidth = 2; g.strokeRect(112, 254, 22, 16);
    }
  }
  if (lk) { // baked body shade: multiply across the width, dark edge about x0.68, hue kept
    const shx = SHADE.x * (s.shadeSide ?? 1);
    const sg = g.createLinearGradient(128 - 56 * shx, 250 - 64 * SHADE.y, 128 + 56 * shx, 250 + 64 * SHADE.y);
    sg.addColorStop(0, '#FFFFFF'); sg.addColorStop(0.45, '#FFFFFF'); sg.addColorStop(1, 'rgb(168,172,180)');
    g.globalCompositeOperation = 'multiply'; g.fillStyle = sg; g.fillRect(60, 180, 140, 140);
    g.globalCompositeOperation = 'source-over';
  }
  g.restore();
  if (s.starry) {
    g.save(); bodyPath(g, s); g.clip();
    g.fillStyle = 'rgba(255,255,255,0.85)';
    for (const [sx, sy] of [[92, 214], [160, 220], [120, 262], [88, 288], [168, 280], [140, 300]] as [number, number][]) star(g, sx, sy, 7);
    g.restore();
  }
  g.strokeStyle = LINE; g.lineWidth = lk ? 7 : 8;
  if (lk) heavyStroke(g, () => bodyPath(g, s), 8.5); else { bodyPath(g, s); g.stroke(); }
  if (s.outfit === 'lady') { // the jacket's peplum: a short flare over the skirt's top
    g.fillStyle = s.coat; g.strokeStyle = LINE; g.lineWidth = 5;
    g.beginPath(); g.moveTo(70, 262); g.quadraticCurveTo(128, 274, 186, 262); g.lineTo(198, 300); g.quadraticCurveTo(128, 314, 58, 300); g.closePath(); g.fill(); g.stroke();
    g.strokeStyle = 'rgba(0,0,0,0.25)'; g.lineWidth = 2.5; for (const k of [-36, 0, 36]) { g.beginPath(); g.moveTo(128 + k * 0.9, 274); g.lineTo(128 + k * 1.2, 306); g.stroke(); }
  }
  if (isDeel(s) && !s.back) mongolOver(g, s, LINE);
  if (s.mounted) seatLeg(g, s, LINE, s.seatDir ?? 1);
  if (s.outfit === 'corsican' && !s.back) {
    // puffed chemise sleeves at the shoulders
    for (const [x, k] of [[88, -1], [168, 1]] as [number, number][]) {
      g.fillStyle = '#FBF6EA'; g.strokeStyle = LINE; g.lineWidth = 4; g.beginPath(); g.ellipse(x, 212, 15, 13, k * 0.4, 0, 7); g.fill(); g.stroke();
      g.strokeStyle = 'rgba(120,100,80,0.5)'; g.lineWidth = 1.4; for (const d of [-5, 0, 5]) { g.beginPath(); g.moveTo(x + d, 202); g.lineTo(x + d * 1.3, 222); g.stroke(); }
    }
    // the apron: unbleached linen, a cross-stitched band, a pocket with a red flower, a scalloped lace hem; ribbon ties at the waist
    const ap = () => { g.beginPath(); g.moveTo(98, 270); g.lineTo(158, 270); g.lineTo(172, 346); g.lineTo(84, 346); g.closePath(); };
    g.fillStyle = '#F2EBDC'; ap(); g.fill();
    g.save(); ap(); g.clip();
    g.fillStyle = 'rgba(150,120,80,0.10)'; for (let y = 272; y < 346; y += 4) g.fillRect(80, y, 100, 1.2);
    g.fillStyle = '#2E5A9A'; g.fillRect(80, 324, 100, 9);
    g.fillStyle = '#C8282E'; for (let x = 84; x < 178; x += 9) { g.beginPath(); g.moveTo(x, 328.5); g.lineTo(x + 3, 325); g.lineTo(x + 6, 328.5); g.lineTo(x + 3, 332); g.closePath(); g.fill(); }
    const ag = g.createLinearGradient(84, 0, 172, 0); ag.addColorStop(0, 'rgba(0,0,0,0)'); ag.addColorStop(0.6, 'rgba(0,0,0,0)'); ag.addColorStop(1, 'rgba(60,50,70,0.28)');
    g.fillStyle = ag; g.fillRect(80, 268, 100, 80);
    g.restore();
    g.strokeStyle = LINE; g.lineWidth = 3; ap(); g.stroke();
    g.fillStyle = '#FBF8F0'; for (let x = 87; x < 170; x += 10) { g.beginPath(); g.arc(x + 5, 347, 5, 0, Math.PI); g.fill(); g.lineWidth = 1.6; g.stroke(); }
    g.fillStyle = '#F2EBDC'; g.lineWidth = 2.4; g.beginPath(); g.roundRect(134, 286, 22, 20, 4); g.fill(); g.stroke();
    g.fillStyle = '#C8282E'; for (let i = 0; i < 5; i++) { const a = i * 1.257; g.beginPath(); g.arc(145 + Math.cos(a) * 3.5, 296 + Math.sin(a) * 3.5, 2.6, 0, 7); g.fill(); } g.fillStyle = '#F2C040'; g.beginPath(); g.arc(145, 296, 2, 0, 7); g.fill();
    g.strokeStyle = '#8A1E26'; g.lineWidth = 5; g.beginPath(); g.moveTo(70, 270); g.quadraticCurveTo(128, 278, 186, 270); g.stroke();
    g.fillStyle = '#8A1E26'; g.strokeStyle = LINE; g.lineWidth = 2; for (const k of [-1, 1]) { g.beginPath(); g.ellipse(178 + k * 7, 272, 7, 4.5, k * 0.5, 0, 7); g.fill(); g.stroke(); }
    g.lineWidth = 4; g.strokeStyle = '#8A1E26'; g.beginPath(); g.moveTo(178, 274); g.quadraticCurveTo(182, 290, 176, 304); g.moveTo(178, 274); g.quadraticCurveTo(188, 288, 190, 300); g.stroke();
    // a coral bead necklace with a little gold cross
    g.fillStyle = '#E0503A'; g.strokeStyle = LINE; g.lineWidth = 1.2;
    for (let i = 0; i <= 10; i++) { const u = i / 10, x = 104 + u * 48, y = 190 + Math.sin(u * Math.PI) * 11; g.beginPath(); g.arc(x, y, 3.2, 0, 7); g.fill(); g.stroke(); }
    g.fillStyle = '#E0B040'; g.fillRect(126.5, 202, 3, 11); g.fillRect(123, 205, 10, 3);
  }
  if (s.epaulettes && !s.back) { // fringed epaulettes on both shoulders
    for (const k of [-1, 1]) {
      const ex0 = 128 + k * 40;
      g.strokeStyle = s.epaulettes; g.lineWidth = 3.2; for (let i = -4; i <= 4; i++) { g.beginPath(); g.moveTo(ex0 + i * 4.5, 196); g.lineTo(ex0 + i * 5.2, 216); g.stroke(); }
      g.fillStyle = s.epaulettes; g.strokeStyle = LINE; g.lineWidth = 4; g.beginPath(); g.ellipse(ex0, 192, 24, 10, k * 0.12, 0, 7); g.fill(); g.stroke();
      g.lineWidth = 2; g.beginPath(); g.moveTo(ex0 - 22, 214); g.lineTo(ex0 + 22, 214); g.stroke();
    }
  }
  if (s.blanket) {
    g.fillStyle = s.blanket; g.lineWidth = 7;
    g.beginPath(); g.moveTo(52, 206); g.quadraticCurveTo(128, 188, 204, 206); g.lineTo(212, 384); g.quadraticCurveTo(128, 396, 44, 384); g.closePath(); g.fill(); g.stroke();
    g.fillStyle = 'rgba(255,255,255,0.9)';
    for (let i = 0; i < 14; i++) star(g, 66 + (i * 47) % 130, 226 + Math.floor(i / 3) * 34 + (i % 2) * 10, 7);
    g.fillStyle = '#C9463D'; g.fillRect(48, 360, 162, 12);
  }
  if (s.scarf) {
    g.fillStyle = s.scarf; g.strokeStyle = LINE; g.lineWidth = 6;
    g.beginPath(); g.ellipse(128, 194, 52, 16, 0, 0, Math.PI * 2); g.fill(); g.stroke();
    g.beginPath(); g.moveTo(150, 200); g.lineTo(172, 262); g.lineTo(150, 268); g.lineTo(134, 206); g.closePath(); g.fill(); g.stroke();
    g.strokeStyle = 'rgba(0,0,0,0.22)'; g.lineWidth = 3;
    for (const k of [-30, -12, 6, 24]) { g.beginPath(); g.moveTo(128 + k, 182); g.lineTo(128 + k + 4, 206); g.stroke(); }
    g.beginPath(); g.moveTo(152, 238); g.lineTo(168, 234); g.moveTo(156, 252); g.lineTo(170, 250); g.stroke();
    g.strokeStyle = LINE;
  }
  if (s.bowtie && !s.back) { // the professor's gold bow tie
    g.fillStyle = s.bowtie; g.strokeStyle = LINE; g.lineWidth = 5;
    g.beginPath(); g.moveTo(128, 196); g.lineTo(96, 180); g.lineTo(96, 214); g.closePath(); g.fill(); g.stroke();
    g.beginPath(); g.moveTo(128, 196); g.lineTo(160, 180); g.lineTo(160, 214); g.closePath(); g.fill(); g.stroke();
    g.beginPath(); g.roundRect(120, 187, 16, 18, 4); g.fill(); g.stroke();
  }
  // props held behind the mittens
  PADDLE_TXT = s.paddleTxt ?? ''; PADDLE_RING = s.paddleCol ?? '#C8392F'; PADDLE_INK = s.paddleCol ?? '#2A1C12';
  SIGN_TXT = s.signTxt ?? ''; STAMP = s.stamp ?? 0; PAPER_TXT = s.paperTxt ?? ''; PAPER_HEAD = s.paperHead ?? '';
  if (!s.back) [lx, ly, rx, ry] = kitHands(g, s, lx, ly, rx, ry, LINE);
  if (s.propR && s.propR !== 'none' && s.propR !== 'sign' && s.propR !== 'scroll') drawProp(g, s.propR, rx, ry, 1);
  if (s.propL && s.propL !== 'none' && s.propL !== 'sign' && s.propL !== 'scroll') drawProp(g, s.propL, lx, ly, -1);
  // mittens
  for (const [x, y] of [[lx, ly], [rx, ry]]) {
    g.fillStyle = LINE; g.beginPath(); g.arc(x, y, 11, 0, Math.PI * 2); g.fill();
  }
  if (s.hat === 'hood' && !s.back) { // the hood's shoulder cape, under the head
    g.fillStyle = s.hatCol ?? '#E3A72F'; g.strokeStyle = LINE; g.lineWidth = 7;
    g.beginPath(); g.moveTo(62, 200); g.quadraticCurveTo(128, 168, 194, 200); g.lineTo(206, 236); g.lineTo(184, 226); g.lineTo(166, 244); g.lineTo(146, 228); g.lineTo(128, 246); g.lineTo(110, 228); g.lineTo(90, 244); g.lineTo(72, 226); g.lineTo(50, 236); g.closePath(); g.fill(); g.stroke();
  }
  if (s.collar && !s.back) { g.fillStyle = '#FBF6EA'; g.strokeStyle = LINE; g.lineWidth = 5; g.beginPath(); g.roundRect(108, 184, 40, 18, 6); g.fill(); g.stroke(); }
  const hx = 128, hy = 112, hr = 80;
  const headT = () => { g.translate(128 + (s.headDX ?? 0), 190 + (s.headDY ?? 0)); g.rotate(s.headRot ?? 0); g.translate(-128, -190); };
  g.save(); headT();
  if (s.beard && s.beardStyle === 'chin' && !s.back) chinBeard(g, s, hx, hy, hr, LINE);
  if (s.braids && !s.back) braids(g, s, hx, hy, LINE);
  // head
  if (lk && RING) { // dark separation ring: 1.08 r, warm brown-black, alpha 0.25, blurred ~0.04 r
    g.save(); g.filter = `blur(${0.04 * hr}px)`; g.fillStyle = 'rgba(26,16,16,0.25)';
    headPath(g, s, hx, hy, hr, 1.08); g.fill(); g.restore();
  }
  if (s.bigEars && !s.back) { // big ears set a little low, same flat off-white as the head
    for (const k of [-1, 1]) {
      const cx = hx + k * (s.headShape === 'kim' ? 90 : 78), cy = hy + (s.headShape === 'kim' ? 2 : 10);
      g.fillStyle = '#F3ECE8'; g.strokeStyle = LINE; g.lineWidth = 6.5; g.beginPath(); g.ellipse(cx, cy, 14, 23, k * 0.16, 0, 7); g.fill(); g.stroke();
      g.lineWidth = 3.5; g.beginPath(); g.arc(cx + k * 2, cy, 8, k > 0 ? -1.2 : Math.PI - 1.2, k > 0 ? 1.2 : Math.PI + 1.2); g.stroke();
    }
  }
  if (lk && !s.tint) {
    // flat plateau, no radial gradient; a soft lilac shade on the outer ~15-20% away from the light
    g.fillStyle = '#FCF9F4'; headPath(g, s, hx, hy, hr); g.fill();
    g.save(); headPath(g, s, hx, hy, hr); g.clip();
    // soft warm-grey falloff toward the jaw and the far side (light from above, a little left)
    // the reference shorts side shadow: a soft lilac-grey crescent down one side of the face (screen-right by
    // default) curling under the jaw, made by filling the head with the shade and laying a blurred, offset lit head over it
    const side = s.shadeSide ?? 1;
    g.fillStyle = '#E2D3DB'; g.fillRect(hx - hr * 1.4, hy - hr * 1.4, hr * 2.8, hr * 2.8);
    g.filter = `blur(${Math.round(hr * 0.16)}px)`; g.fillStyle = '#FCF9F4';
    headPath(g, s, hx - side * 0.36 * hr, hy - 0.2 * hr, hr * 1.0); g.fill(); g.filter = 'none';
    const lx0 = hx - side * 0.12 * hr, ly0 = hy - 0.32 * hr;
    const sh = g.createRadialGradient(lx0, ly0, 0.78 * hr, lx0, ly0, 1.32 * hr);
    sh.addColorStop(0, 'rgba(226,214,212,0)'); sh.addColorStop(1, 'rgba(214,200,200,0.6)');
    g.fillStyle = sh; g.fillRect(hx - hr * 1.3, hy - hr * 1.2, hr * 2.6, hr * 2.4); g.restore();
  } else {
    const grad = g.createRadialGradient(hx - 26, hy - 30, 10, hx, hy, hr);
    grad.addColorStop(0, s.tint ? '#c7a0dc' : '#FFFCF4'); grad.addColorStop(1, s.tint ?? '#E6D9BE');
    g.fillStyle = grad; g.beginPath(); if (lk) headPath(g, s, hx, hy, hr); else g.arc(hx, hy, hr, 0, Math.PI * 2); g.fill();
  }
  if (s.beard && s.beardStyle !== 'chin' && s.beardStyle !== 'stache') {
    g.save(); headPath(g, s, hx, hy, hr - 3); g.clip();
    g.fillStyle = s.beard; g.beginPath(); g.moveTo(hx - 78, hy + 4); g.quadraticCurveTo(hx - 70, hy + 96, hx, hy + 100);
    g.quadraticCurveTo(hx + 70, hy + 96, hx + 78, hy + 4); g.quadraticCurveTo(hx + 40, hy + 30, hx + 22, hy + 30);
    g.quadraticCurveTo(hx, hy + 22, hx - 22, hy + 30); g.quadraticCurveTo(hx - 40, hy + 30, hx - 78, hy + 4); g.fill();
    g.fillStyle = s.tint ?? (lk ? '#F6F0EE' : '#F1E6CF'); g.beginPath(); g.ellipse(hx, hy + 50, 26, 14, 0, 0, 7); g.fill();
    g.restore();
  }
  if (s.chops) {
    g.save(); headPath(g, s, hx, hy, hr - 3); g.clip(); g.fillStyle = '#5a3d29';
    g.beginPath(); g.ellipse(hx - 66, hy + 22, 18, 40, 0.2, 0, 7); g.ellipse(hx + 66, hy + 22, 18, 40, -0.2, 0, 7); g.fill(); g.restore();
  }
  if (s.hairStyle && !s.back) hairLocked(g, s, hx, hy, hr);
  g.strokeStyle = LINE;
  if (lk) heavyStroke(g, () => headPath(g, s, hx, hy, hr), 8); else { g.lineWidth = 9; g.beginPath(); g.arc(hx, hy, hr, 0, Math.PI * 2); g.stroke(); }
  if (s.back) {
    if (s.hair === 'albert') { // from behind: the mane, then a round cap of hair over the whole skull, streaked
      const H = hairLocks(s, hx, hy); hairDraw(g, [H.back, H.front], s, s.hairPh ?? 0);
      const cy = hy - 4 - (s.float ?? 0) * 8;
      g.fillStyle = s.tint ?? HAIR_SH; g.strokeStyle = LINE; g.lineWidth = 9; g.beginPath(); g.arc(hx, cy, 84, 0, 7); g.fill(); g.stroke();
      if (!s.tint) {
        g.fillStyle = HAIR; g.beginPath(); g.arc(hx - 8, cy - 14, 64, 0, 7); g.fill();
        g.strokeStyle = 'rgba(130,140,155,0.6)'; g.lineWidth = 2.6;
        for (let i = 0; i < 9; i++) { const a = -Math.PI * 0.95 + i * 0.24; g.beginPath(); g.moveTo(hx + Math.cos(a) * 14, cy + 30 + Math.sin(a) * 10); g.quadraticCurveTo(hx + Math.cos(a) * 50 + 8, cy + Math.sin(a) * 50, hx + Math.cos(a) * 78, cy + Math.sin(a) * 74); g.stroke(); }
      }
    }
  } else {
    drawFace(g, s, hx, hy, tn);
    if (s.earrings) { g.strokeStyle = '#E0B040'; g.lineWidth = 3.4; for (const k of [-1, 1]) { g.beginPath(); g.arc(hx + k * 79, hy + 26, 6.5, 0, 7); g.stroke(); } g.strokeStyle = LINE; }
    if (s.hair === 'albert') hairFront(g, s, hx, hy);
  }
  if (s.tufts) { // two tufts of hair over the ears (the professor) 
    g.fillStyle = s.tufts; g.strokeStyle = LINE; g.lineWidth = 5;
    for (const k of [-1, 1]) { g.beginPath(); g.ellipse(hx + k * 74, hy - 22, 16, 26, k * 0.35, 0, 7); g.fill(); g.stroke(); }
  }
  g.save(); g.translate(0, -(s.hatLift ?? 0)); g.rotate((s.hatLift ?? 0) * 0.002); drawHat(g, s, hx, hy); g.restore();
  if (s.tearDrops) { // the caricature's tantrum: tears spraying off both eyes
    g.fillStyle = '#7EC8F0'; g.strokeStyle = LINE; g.lineWidth = 3.5;
    for (const k of [-1, 1]) for (let i = 0; i < 3; i++) { const tx = 128 + k * (52 + i * 22), ty = 96 + i * 10 - (s.tearDrops % 1) * 16; g.beginPath(); g.moveTo(tx, ty - 10); g.quadraticCurveTo(tx + k * 10, ty + 6, tx, ty + 9); g.quadraticCurveTo(tx - k * 10, ty + 6, tx, ty - 10); g.fill(); g.stroke(); }
  }
  if (s.beans) { // the lunch tin's revenge: a spray of beans and sauce across the face (drawn on the head, so it tilts with it)
    const n = Math.round(6 + 10 * Math.min(1, s.beans));
    for (let i = 0; i < n; i++) {
      const a = i * 2.39996, d = 12 + ((i * 37) % 52), x = 128 + Math.cos(a) * d, y = 112 + Math.sin(a) * d * 0.8 + 8;
      g.fillStyle = '#B8471E'; g.beginPath(); g.ellipse(x, y, 7 + (i % 3) * 2, 5 + (i % 2) * 2, a, 0, 7); g.fill();
      g.fillStyle = '#E8B070'; g.strokeStyle = LINE; g.lineWidth = 1.6; g.beginPath(); g.ellipse(x + 1, y - 1, 4.2, 2.8, a + 0.5, 0, 7); g.fill(); g.stroke();
    }
    g.strokeStyle = LINE;
  }
  if (s.sweat) {
    g.fillStyle = '#9ed2ef'; g.strokeStyle = LINE; g.lineWidth = 4;
    g.beginPath(); g.moveTo(206, 54); g.quadraticCurveTo(222, 82, 206, 90); g.quadraticCurveTo(190, 82, 206, 54); g.fill(); g.stroke();
  }
  g.restore();
  if (s.handFront && !s.back) {
    g.strokeStyle = LINE; g.lineWidth = LOOK === 'locked' ? 8.5 : 7;
    const [hx2, hy2] = limb(g, 166, 220, s.armR, 80, s.bendR ?? 20);
    if (s.propR && s.propR !== 'none') drawProp(g, s.propR, hx2, hy2, 1);
    g.fillStyle = LINE; g.beginPath(); g.arc(hx2, hy2, 11, 0, Math.PI * 2); g.fill();
  }
  if (s.soot && !s.back) { g.fillStyle = 'rgba(40,34,30,0.35)'; for (const [x, y, r] of [[92, 140, 14], [160, 92, 10], [150, 150, 8], [104, 70, 7]]) { g.beginPath(); g.arc(x, y, r, 0, 7); g.fill(); } }
  if (s.lump) { // the swelling in the armpit
    g.fillStyle = '#B04A4A'; g.strokeStyle = LINE; g.lineWidth = 5; g.beginPath(); g.arc(70, 222, 15 * s.lump, 0, 7); g.fill(); g.stroke();
    g.fillStyle = 'rgba(255,220,220,0.5)'; g.beginPath(); g.arc(66, 217, 5 * s.lump, 0, 7); g.fill();
  }
  if (s.itch !== undefined) { // scratch marks round the scratching mitten
    const k = Math.sin(s.itch) * 5; g.strokeStyle = LINE; g.lineWidth = 4;
    for (const [dx, dy, a] of [[-22, -6, -0.6], [22, -10, 0.6], [0, -26, 0]] as [number, number, number][]) {
      g.save(); g.translate(rx + dx + k, ry + dy); g.rotate(a); g.beginPath(); g.moveTo(-6, 0); g.lineTo(6, 0); g.stroke(); g.restore();
    }
  }
  if (s.propR === 'juniper' || s.propL === 'juniper') { // grey-blue juniper smoke curling up
    const [sx, sy] = s.propR === 'juniper' ? [rx, ry] : [lx, ly]; const ph = s.smokePh ?? 0;
    g.strokeStyle = 'rgba(60,60,70,0.5)'; g.lineWidth = 3;
    for (let i = 0; i < 5; i++) {
      const u = ((ph * 0.6 + i / 5) % 1), r = 10 + u * 22;
      g.fillStyle = `rgba(205,210,215,${0.75 * (1 - u)})`; g.beginPath(); g.arc(sx + Math.sin(u * 7 + i) * 14, sy - 70 - u * 150, r, 0, 7); g.fill(); g.stroke();
    }
  }
  if (s.steam) {
    g.fillStyle = '#ffffff'; g.strokeStyle = LINE; g.lineWidth = 4;
    for (const [x, y, r] of [[30, 30, 18], [50, 12, 13], [226, 30, 18], [206, 12, 13]]) { g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); g.fill(); g.stroke(); }
  }
  if (s.sand) { // sand that came down on the helmet: a chalky heap on the crown, grains on the brim and shoulders
    const k = s.sand; g.fillStyle = '#E4D6B4'; g.strokeStyle = LINE; g.lineWidth = 3;
    g.beginPath(); g.ellipse(hx + 6, hy - 100, 40 * k, 16 * k, 0.05, Math.PI, 0); g.closePath(); g.fill(); g.stroke();
    g.fillStyle = '#D9C9A2'; for (let i = 0; i < 16; i++) { const a = rr(i * 3.1) * 2 - 1; g.beginPath(); g.arc(hx + a * 92, hy - 70 + rr(i * 7.7) * 16 + (i > 10 ? 110 : 0), 3 + rr(i) * 3, 0, 7); g.fill(); }
  }
  if (s.dizzy !== undefined) { // stars circling after the bonk
    g.fillStyle = '#F6CF4A'; g.strokeStyle = LINE; g.lineWidth = 3;
    for (let i = 0; i < 3; i++) {
      const a = s.dizzy + (i * Math.PI * 2) / 3, x = hx + Math.cos(a) * 84, y = hy - 112 + Math.sin(a) * 16;
      star(g, x, y, 15); g.stroke();
    }
  }
  // the banker's pitch board goes on last, so the head never hides its words; the mitten grips its corner
  for (const [p, x, y, sd] of [[s.propR, rx, ry, 1], [s.propL, lx, ly, -1]] as [string | undefined, number, number, 1 | -1][]) {
    if (p !== 'sign' && p !== 'scroll') continue;
    drawProp(g, p as Prop, x, y, sd);
    g.fillStyle = LINE; g.beginPath(); g.arc(x, y, 11, 0, Math.PI * 2); g.fill();
  }
  g.restore();
}

const shadeHex = (h: string, k: number) => { const n = parseInt(h.slice(1, 7), 16); const c = (v: number) => Math.max(0, Math.min(255, Math.round(v * k))).toString(16).padStart(2, '0'); return '#' + c(n >> 16) + c((n >> 8) & 255) + c(n & 255); };
// hair painted inside the head shape: Buffett's thin silver hair combed back from a receding line, or the banker's slick black
function hairLocked(g: CanvasRenderingContext2D, s: CharSpec, hx: number, hy: number, hr: number) {
  g.save(); headPath(g, s, hx, hy, hr - 1); g.clip();
  if (s.hairStyle === 'swept') {
    const line = () => { g.moveTo(hx - 90, hy + 2); g.lineTo(hx - 76, hy - 10); g.quadraticCurveTo(hx - 70, hy - 48, hx - 46, hy - 57); g.quadraticCurveTo(hx - 24, hy - 68, hx - 2, hy - 64);
      g.quadraticCurveTo(hx + 22, hy - 70, hx + 46, hy - 58); g.quadraticCurveTo(hx + 70, hy - 48, hx + 76, hy - 10); g.lineTo(hx + 90, hy + 2); };
    g.fillStyle = s.hairCol ?? '#D8DAE0'; g.beginPath(); line(); g.lineTo(hx + 90, hy - 120); g.lineTo(hx - 90, hy - 120); g.closePath(); g.fill();
    // fuller at the sides, over the ears
    for (const k of [-1, 1]) { g.beginPath(); g.ellipse(hx + k * 80, hy - 2, 16, 34, 0, 0, 7); g.fill(); }
    g.strokeStyle = '#9EA2AE'; g.lineWidth = 2.6;
    for (const [x0, y0, cx, cy, x1, y1] of [[-40, -58, -34, -70, -18, -80], [-14, -64, -8, -74, 10, -84], [12, -64, 20, -74, 36, -82], [36, -58, 46, -66, 58, -74], [-62, -44, -64, -58, -54, -70], [62, -44, 66, -56, 64, -68]]) {
      g.beginPath(); g.moveTo(hx + x0, hy + y0); g.quadraticCurveTo(hx + cx, hy + cy, hx + x1, hy + y1); g.stroke();
    }
    g.strokeStyle = LINE; g.lineWidth = 3.6; g.beginPath(); line(); g.stroke();
  } else if (s.hairStyle === 'side') {
    // short dark hair, parted high on the right, one flat flap swept down toward the left temple; it stops above the brow
    const hc = s.hairCol ?? '#1E1A1C';
    const line = () => { g.moveTo(hx - 92, hy + 4); g.lineTo(hx - 84, hy - 30); g.quadraticCurveTo(hx - 72, hy - 44, hx - 52, hy - 46);
      g.quadraticCurveTo(hx - 10, hy - 50, hx + 30, hy - 64); g.quadraticCurveTo(hx + 62, hy - 58, hx + 80, hy - 34); g.lineTo(hx + 92, hy + 4); };
    g.fillStyle = hc; g.beginPath(); line(); g.lineTo(hx + 92, hy - 130); g.lineTo(hx - 92, hy - 130); g.closePath(); g.fill();
    for (const k of [-1, 1]) { g.beginPath(); g.ellipse(hx + k * 86, hy - 8, 10, 22, 0, 0, 7); g.fill(); }
    // comb lines sweeping from the part, and the part itself
    g.strokeStyle = shadeHex(hc, 2.2); g.lineWidth = 2.6;
    for (const [x0, y0, cx, cy, x1, y1] of [[24, -70, -8, -62, -48, -52], [20, -80, -14, -72, -58, -62], [36, -82, 52, -76, 64, -60], [12, -92, -20, -86, -50, -76]]) {
      g.beginPath(); g.moveTo(hx + x0, hy + y0); g.quadraticCurveTo(hx + cx, hy + cy, hx + x1, hy + y1); g.stroke();
    }
    g.strokeStyle = '#F2E8DA'; g.lineWidth = 2; g.beginPath(); g.moveTo(hx + 30, hy - 66); g.lineTo(hx + 34, hy - 100); g.stroke();
    g.strokeStyle = LINE; g.lineWidth = 3.6; g.beginPath(); line(); g.stroke();
  } else if (s.hairStyle === 'forelock' || s.hairStyle === 'curls' || s.hairStyle === 'bun') {
    // short dark hair with a widow's-peak forelock, a messy mop (the boys), or hair parted to a bun
    const hc = s.hairCol ?? '#3A2A22';
    g.fillStyle = hc; g.beginPath(); g.moveTo(hx - 92, hy + 6); g.lineTo(hx - 80, hy - 36);
    g.quadraticCurveTo(hx - 50, hy - 58, hx - 16, hy - 56); g.quadraticCurveTo(hx + 2, hy - 46, hx + 12, hy - 58);
    g.quadraticCurveTo(hx + 52, hy - 62, hx + 80, hy - 36); g.lineTo(hx + 92, hy + 6); g.lineTo(hx + 92, hy - 130); g.lineTo(hx - 92, hy - 130); g.closePath(); g.fill();
    for (const k of [-1, 1]) { g.beginPath(); g.ellipse(hx + k * 84, hy - 6, 12, 26, 0, 0, 7); g.fill(); }
    g.strokeStyle = shadeHex(hc, 1.8); g.lineWidth = 3;
    if (s.hairStyle === 'forelock') { g.beginPath(); g.moveTo(hx - 8, hy - 56); g.quadraticCurveTo(hx + 10, hy - 44, hx - 4, hy - 36); g.stroke(); }
    if (s.hairStyle === 'curls') for (const xx of [-56, -24, 14, 46]) { g.beginPath(); g.arc(hx + xx, hy - 60, 9, 0.3, 4.2); g.stroke(); }
    if (s.hairStyle === 'bun') { g.beginPath(); g.moveTo(hx, hy - 80); g.lineTo(hx, hy - 56); g.stroke(); }
    g.strokeStyle = LINE; g.lineWidth = 3.4; g.beginPath(); g.moveTo(hx - 80, hy - 36); g.quadraticCurveTo(hx - 50, hy - 58, hx - 16, hy - 56); g.quadraticCurveTo(hx + 2, hy - 46, hx + 12, hy - 58); g.quadraticCurveTo(hx + 52, hy - 62, hx + 80, hy - 36); g.stroke();
    if (s.hairStyle === 'forelock') { g.fillStyle = hc; g.beginPath(); g.moveTo(hx - 14, hy - 56); g.quadraticCurveTo(hx + 12, hy - 50, hx + 4, hy - 34); g.quadraticCurveTo(hx - 4, hy - 44, hx - 14, hy - 56); g.fill(); g.lineWidth = 3; g.stroke(); }
    g.restore();
    if (s.hairStyle === 'bun') { g.fillStyle = s.hairCol ?? '#3A2A22'; g.strokeStyle = LINE; g.lineWidth = 5; g.beginPath(); g.arc(hx + 6, hy - 84, 24, 0, 7); g.fill(); g.stroke(); }
    return;
  } else {
    const line = () => { g.moveTo(hx - 90, hy - 6); g.lineTo(hx - 76, hy - 10); g.quadraticCurveTo(hx - 70, hy - 40, hx - 30, hy - 42); g.lineTo(hx - 14, hy - 52);
      g.quadraticCurveTo(hx + 50, hy - 50, hx + 74, hy - 12); g.lineTo(hx + 90, hy - 6); };
    g.fillStyle = s.hairCol ?? '#1E1B22'; g.beginPath(); line(); g.lineTo(hx + 90, hy - 120); g.lineTo(hx - 90, hy - 120); g.closePath(); g.fill();
    g.strokeStyle = '#6C6A78'; g.lineWidth = 5; g.beginPath(); g.arc(hx + 14, hy - 26, 46, -2.5, -1.45); g.stroke();
    g.strokeStyle = '#0C0A0E'; g.lineWidth = 3; g.beginPath(); g.moveTo(hx - 14, hy - 52); g.quadraticCurveTo(hx - 20, hy - 70, hx - 10, hy - 84); g.stroke();
    g.strokeStyle = LINE; g.lineWidth = 3.6; g.beginPath(); line(); g.stroke();
  }
  g.restore();
}

function drawFace(g: CanvasRenderingContext2D, s: CharSpec, hx: number, hy: number, tn: number) {
  const lk = (s.look ?? 0) * 7;
  const fx = hx + tn * 24;
  // lk (faces-a/b.md, r = 80): eyes at +-0.28 r, -0.1 r; dot eye an upright oval 0.25 x 0.33 r; ring eye d 0.49 r with a
  // 0.14 r pupil; brows 0.14 r thick, 0.45 r long, at about -0.47 r
  const rk = LOOK === 'locked';
  const es = s.glasses ? 28 : 24;
  const ex = rk ? [fx - es + tn * 5, fx + es - tn * 5] : [fx - 28 + tn * 6, fx + 28 - tn * 6], ey = rk ? hy - (s.glasses ? 9 : 11) : hy + 2;
  if (s.blush) { g.fillStyle = 'rgba(232,128,110,0.28)'; for (const x of ex) { g.beginPath(); g.arc(x + (x < fx ? -16 : 16), ey + 26, 13, 0, 7); g.fill(); } }
  if (s.bags) { // forehead lines and tired, kind eye bags
    g.strokeStyle = 'rgba(26,23,20,0.32)'; g.lineWidth = 3.5;
    for (const yy of [-52, -42]) { g.beginPath(); g.moveTo(fx - 30, hy + yy + 3); g.quadraticCurveTo(fx, hy + yy - 4, fx + 30, hy + yy + 3); g.stroke(); }
    for (const x of ex) { g.beginPath(); g.arc(x, ey + 9, 12, Math.PI * 0.2, Math.PI * 0.8); g.stroke(); }
  }
  g.lineWidth = 6; g.fillStyle = LINE; g.strokeStyle = LINE;
  for (const x of ex) {
    if (s.eyes === 'dot' && rk) { g.beginPath(); g.ellipse(x + lk, ey + 2, 10.2, 13.6, 0, 0, Math.PI * 2); g.fill(); g.fillStyle = '#FFFFFF'; g.beginPath(); g.arc(x + lk + 3, ey - 3, 2.6, 0, 7); g.fill(); g.fillStyle = LINE; }
    else if (s.eyes === 'dot') { g.beginPath(); g.arc(x + lk, ey, s.bags ? 8.5 : 7.5, 0, Math.PI * 2); g.fill(); if (s.bags) { g.fillStyle = '#fff'; g.beginPath(); g.arc(x + lk + 2.5, ey - 3, 2.6, 0, 7); g.fill(); g.fillStyle = LINE; } }
    if (s.eyes === 'ring' && rk) { g.fillStyle = '#fff'; g.beginPath(); g.arc(x, ey, 19.5, 0, Math.PI * 2); g.fill(); g.lineWidth = 4.5; g.stroke(); g.fillStyle = LINE; g.beginPath(); g.arc(x + lk * 0.8, ey, 5.6, 0, Math.PI * 2); g.fill(); }
    else if (s.eyes === 'ring') { g.fillStyle = '#fff'; g.beginPath(); g.arc(x, ey, 16, 0, Math.PI * 2); g.fill(); g.lineWidth = 5; g.stroke(); g.fillStyle = LINE; g.beginPath(); g.arc(x + lk * 0.8, ey, 6, 0, Math.PI * 2); g.fill(); }
    if (s.eyes === 'half' && rk) { const o = x < fx ? -1.5 : 1.5; g.beginPath(); g.ellipse(x + lk * 0.5 + o, ey - 7, 12.4, 16.5, 0, 0, Math.PI); g.fill(); }
    else if (s.eyes === 'half') { g.beginPath(); g.arc(x + lk, ey + 2, 9, 0, Math.PI); g.fill(); g.lineWidth = 6; g.beginPath(); g.moveTo(x - 13, ey); g.lineTo(x + 13, ey); g.stroke(); }
    if (s.eyes === 'arc') { g.lineWidth = 7.5; g.lineCap = 'round'; g.beginPath(); g.arc(x, ey + 7, 12.5, Math.PI * 1.1, Math.PI * 1.9); g.stroke(); g.lineCap = 'butt'; }
    if (s.eyes === 'line') { g.lineWidth = rk ? 7.5 : 6; const w = rk ? 15 : 10; g.beginPath(); g.moveTo(x - w, ey); g.lineTo(x + w, ey); g.stroke(); }
    if (s.eyes === 'shut') { const d = x < fx ? 1 : -1; g.lineWidth = 7.5; g.lineJoin = 'round'; g.lineCap = 'round'; g.beginPath(); g.moveTo(x - d * 11, ey - 9); g.lineTo(x + d * 7, ey); g.lineTo(x - d * 11, ey + 9); g.stroke(); g.lineJoin = 'miter'; g.lineCap = 'butt'; }
    if (s.eyes === 'sparkle') { g.fillStyle = '#E8B84A'; star(g, x + lk * 0.5, ey, 15); g.lineWidth = 4; g.stroke(); g.fillStyle = '#FFF6D0'; g.beginPath(); g.arc(x + lk * 0.5 - 3, ey - 4, 3.2, 0, 7); g.fill(); g.fillStyle = LINE; }
    if (s.eyes === 'wedge') { const d = x < fx ? 1 : -1; if (d > 0) { g.beginPath(); g.ellipse(x + lk, ey + 2, 10.2, 13.6, 0, 0, Math.PI * 2); g.fill(); } else { g.lineWidth = 7.5; g.lineCap = 'round'; g.beginPath(); g.moveTo(x - 13, ey - 5); g.lineTo(x + 2, ey + 1); g.lineTo(x - 13, ey + 7); g.stroke(); g.lineCap = 'butt'; } }
  }
  if (s.glasses) { // the hero marker: heavy browline glasses (thick top rim, thin lower rim), a glint
    for (const x of ex) {
      g.fillStyle = 'rgba(205,228,242,0.2)'; g.beginPath(); g.roundRect(x - 23, ey - 22, 46, 37, 10); g.fill();
      g.strokeStyle = LINE; g.lineWidth = 4; g.stroke();
      g.lineWidth = 10; g.beginPath(); g.moveTo(x - 22, ey - 17); g.quadraticCurveTo(x, ey - 25, x + 22, ey - 17); g.stroke();
      g.strokeStyle = '#FFFFFF'; g.lineWidth = 3; g.beginPath(); g.moveTo(x - 15, ey + 4); g.lineTo(x - 9, ey - 3); g.stroke();
    }
    g.strokeStyle = LINE; g.lineWidth = 5; g.beginPath(); g.moveTo(ex[0] + 22, ey - 12); g.quadraticCurveTo(fx, ey - 17, ex[1] - 22, ey - 12); g.stroke();
    g.lineWidth = 4.5; for (const k of [-1, 1]) { g.beginPath(); g.moveTo(fx + k * 51, ey - 15); g.lineTo(fx + k * 74, ey - 10); g.stroke(); }
  }
  kitFace(g, s, ex, ey, LINE);
  if (s.specs) {
    g.strokeStyle = '#3b3326'; g.lineWidth = 4;
    for (const x of ex) { g.beginPath(); g.arc(x, ey, 19, 0, Math.PI * 2); g.stroke(); }
    g.beginPath(); g.moveTo(ex[0] + 19, ey - 2); g.quadraticCurveTo(fx, ey - 10, ex[1] - 19, ey - 2); g.stroke();
    g.strokeStyle = LINE;
  }
  // brows (positive = angry, inner ends down)
  const by = rk && s.glasses ? (s.eyes === 'ring' ? ey - 38 : ey - 33) : rk ? (s.eyes === 'ring' ? ey - 32 : s.eyes === 'half' ? ey - 15 : s.eyes === 'sparkle' ? ey - 26 : ey - 24) : s.eyes === 'ring' ? ey - 30 : ey - 26;
  const bw = rk ? 18 : 0; // lk brows: 36 px long (0.45 r)
  const bp = (i: number) => rk
    ? (i === 0 ? [ex[0] - bw, by - s.brow * 9, ex[0] + bw, by + s.brow * 9] : [ex[1] - bw, by + s.brow * 9, ex[1] + bw, by - s.brow * 9])
    : i === 0
    ? [ex[0] - 17, by - s.brow * 8, ex[0] + 14, by + s.brow * 8]
    : [ex[1] - 14, by + s.brow * 8, ex[1] + 17, by - s.brow * 8];
  if (s.browCol) { // big bushy white brows with a tuft at the outer end
    for (let i = 0; i < 2; i++) {
      const [x0, y0, x1, y1] = bp(i);
      const ox = i === 0 ? x0 : x1, oy = i === 0 ? y0 : y1, d = i === 0 ? -1 : 1;
      for (const [w, c] of [[19, LINE], [11, s.browCol]] as [number, string][]) {
        g.strokeStyle = c; g.lineWidth = w; g.beginPath(); g.moveTo(x0, y0); g.quadraticCurveTo((x0 + x1) / 2, Math.min(y0, y1) - 7, x1, y1); g.stroke();
        g.beginPath(); g.moveTo(ox, oy); g.lineTo(ox + d * 9, oy - 9); g.stroke();
      }
    }
  } else if (rk) {
    // tapered brow: thick in the middle, pointed ends, a slight arch; inner end drops when cross (brow > 0)
    for (let i = 0; i < 2; i++) {
      const cx = ex[i] + (i === 0 ? -3 : 3), side = i === 0 ? -1 : 1, half = 21;
      const lift = (u: number) => -3.2 * Math.sin(Math.PI * u) - side * (u - 0.5) * s.brow * 30;
      const thick = (u: number) => (2.2 + 9.4 * Math.pow(Math.sin(Math.PI * u), 0.7)) * (s.glasses ? 1.2 : 1);
      g.fillStyle = LINE; g.beginPath();
      for (let k = 0; k <= 20; k++) { const u = k / 20; g.lineTo(cx - half + 2 * half * u, by + lift(u) - thick(u) / 2); }
      for (let k = 20; k >= 0; k--) { const u = k / 20; g.lineTo(cx - half + 2 * half * u, by + lift(u) + thick(u) / 2); }
      g.closePath(); g.fill();
    }
  } else {
    g.lineWidth = rk ? 11 : 9; g.strokeStyle = LINE;
    const [a0, a1, a2, a3] = bp(0), [b0, b1, b2, b3] = bp(1);
    g.beginPath(); g.moveTo(a0, a1); g.lineTo(a2, a3); g.moveTo(b0, b1); g.lineTo(b2, b3); g.stroke();
  }
  if (s.nose) {
    const nx = fx + tn * 14;
    g.strokeStyle = LINE; g.lineWidth = 5; g.beginPath(); g.moveTo(nx - 3, hy + 6); g.quadraticCurveTo(nx - 14, hy + 26, nx - 2, hy + 27); g.quadraticCurveTo(nx + 10, hy + 28, nx + 9, hy + 19); g.stroke();
  }
  if (s.mustache && !s.walrus) {
    g.fillStyle = s.beard ?? LINE; g.strokeStyle = LINE; g.lineWidth = 3;
    g.beginPath(); g.ellipse(fx - 15, hy + 34, 18, 7, 0.25, 0, Math.PI * 2); g.ellipse(fx + 15, hy + 34, 18, 7, -0.25, 0, Math.PI * 2); g.fill(); g.stroke();
  }
  if (s.brush) { // a small square mustache, flat on top, just under where a nose would be
    g.fillStyle = s.beard ?? '#1E1A1C'; g.strokeStyle = LINE; g.lineWidth = 3;
    g.beginPath(); g.roundRect(fx - 12, hy + 6, 24, 12, 2.5); g.fill(); g.stroke();
  }
  const my = hy + (s.walrus ? 60 : s.brush ? 30 : LOOK === 'locked' ? 24 : 50); g.lineWidth = 6; g.strokeStyle = LINE;
  const MS = LOOK === 'locked' ? 1.32 : 1;
  g.save(); g.translate(fx, my); g.scale(MS, MS); g.translate(-fx, -my); g.lineCap = 'round';
  drawMouth(g, s, fx, my);
  g.restore();
  if (s.walrus) { // the walrus mustache, drooping over the lip
    const m = fx, y = hy + 36;
    g.beginPath(); g.moveTo(m, y - 8);
    g.quadraticCurveTo(m - 22, y - 18, m - 40, y - 4); g.quadraticCurveTo(m - 52, y + 10, m - 46, y + 22);
    g.quadraticCurveTo(m - 28, y + 12, m - 10, y + 13); g.quadraticCurveTo(m, y + 9, m + 10, y + 13);
    g.quadraticCurveTo(m + 28, y + 12, m + 46, y + 22); g.quadraticCurveTo(m + 52, y + 10, m + 40, y - 4);
    g.quadraticCurveTo(m + 22, y - 18, m, y - 8); g.closePath();
    g.fillStyle = s.tint ? s.tint : HAIR; g.fill(); g.strokeStyle = LINE; g.lineWidth = 5; g.stroke();
    g.strokeStyle = HAIR_DK; g.lineWidth = 2.5;
    for (let k = -4; k <= 4; k++) { if (!k) continue; const x0 = m + k * 9; g.beginPath(); g.moveTo(x0, y - 4 + Math.abs(k) * 0.5); g.lineTo(x0 + k * 1.6, y + 9 + Math.abs(k) * 1.2); g.stroke(); }
  }
}

function drawMouth(g: CanvasRenderingContext2D, s: CharSpec, hx: number, my: number) {
  switch (s.mouth) {
    case 'line': if (LOOK === 'locked') { // a small leaf: pointed ends, fuller underside
        g.fillStyle = LINE; g.beginPath(); g.moveTo(hx - 14, my); g.quadraticCurveTo(hx, my - 5, hx + 14, my); g.quadraticCurveTo(hx, my + 9, hx - 14, my); g.fill();
      } else { g.beginPath(); g.moveTo(hx - 14, my); g.lineTo(hx + 14, my); g.stroke(); } break;
    case 'smirk': if (LOOK === 'locked') { // a short leaf tilted up to one side
        g.save(); g.translate(hx + 7, my - 1); g.rotate(-0.38); g.fillStyle = LINE; g.beginPath(); g.moveTo(-10, 0); g.quadraticCurveTo(0, -4, 10, 0); g.quadraticCurveTo(0, 7, -10, 0); g.fill(); g.restore(); break;
      }
      g.beginPath(); g.moveTo(hx - 16, my + 2); g.quadraticCurveTo(hx + 4, my + 6, hx + 20, my - 8); g.stroke(); break;
    case 'o': g.fillStyle = '#6A1E2C'; g.beginPath(); g.ellipse(hx, my + 3, 8.5, 10.5, 0, 0, Math.PI * 2); g.fill(); g.save(); g.clip(); g.fillStyle = '#E0708A'; g.beginPath(); g.ellipse(hx, my + 12, 7, 5, 0, 0, 7); g.fill(); g.restore(); g.lineWidth = 4.5; g.beginPath(); g.ellipse(hx, my + 3, 8.5, 10.5, 0, 0, Math.PI * 2); g.stroke(); break;
    case 'open': g.fillStyle = '#6A1E2C'; g.beginPath(); g.ellipse(hx, my + 4, 16, 14, 0, 0, Math.PI * 2); g.fill(); g.save(); g.clip(); g.fillStyle = '#E0708A'; g.beginPath(); g.ellipse(hx + 2, my + 16, 11, 7, 0, 0, 7); g.fill(); g.fillStyle = '#FFFFFF'; g.fillRect(hx - 12, my - 12, 24, 6); g.restore(); g.lineWidth = 4.5; g.beginPath(); g.ellipse(hx, my + 4, 16, 14, 0, 0, Math.PI * 2); g.stroke(); break;
    case 'laughHold': g.fillStyle = '#5a1f2a'; g.beginPath(); g.ellipse(hx, my + 2, 14, 10, 0, 0, Math.PI * 2); g.fill(); g.stroke();
      g.fillStyle = LINE; g.beginPath(); g.arc(hx + 18, my + 4, 13, 0, 7); g.fill(); break;
    case 'squiggle': g.beginPath(); g.moveTo(hx - 20, my); for (let i = 0; i < 5; i++) g.lineTo(hx - 20 + (i + 1) * 8, my + (i % 2 ? 0 : 6)); g.stroke(); break;
    case 'teeth': {
      g.fillStyle = '#fff'; g.beginPath(); g.roundRect(hx - 26, my - 8, 52, 20, 6); g.fill(); g.lineWidth = 5; g.stroke();
      g.lineWidth = 3; g.beginPath(); g.moveTo(hx - 26, my + 2); g.lineTo(hx + 26, my + 2);
      for (let i = -2; i <= 2; i++) { g.moveTo(hx + i * 9, my - 8); g.lineTo(hx + i * 9, my + 12); } g.stroke(); break;
    }
    case 'grin': g.beginPath(); g.moveTo(hx - 24, my - 6); g.quadraticCurveTo(hx - 2, my + 16, hx + 24, my - 10); g.stroke(); break;
    case 'smile': g.beginPath(); g.arc(hx, my - 10, 18, Math.PI * 0.2, Math.PI * 0.8); g.stroke(); break;
    case 'yawn': g.fillStyle = '#5a1f2a'; g.beginPath(); g.ellipse(hx, my + 6, 13, 19, 0, 0, Math.PI * 2); g.fill(); g.stroke(); break;
    case 'chew': {
      const ph = s.chewPh ?? 0, dx = ph * 6;
      g.fillStyle = '#F1E4CA'; g.lineWidth = 5;
      for (const k of [-1, 1]) { g.beginPath(); g.arc(hx + k * 40, my - 4, 17 + (k * ph > 0 ? 3 : 0), 0, 7); g.fill(); g.stroke(); }
      g.lineWidth = 6; g.beginPath(); g.moveTo(hx - 16 + dx, my + 2); g.quadraticCurveTo(hx + dx, my + 8 - ph * 4, hx + 16 + dx, my + 2); g.stroke();
      break;
    }
  }
}

// a point on the head outline at angle a (0 = right, PI/2 = chin), scaled by k: the same maths as headPath
function headPt(s: CharSpec, hx: number, hy: number, r: number, a: number, k: number): [number, number] {
  const H = HEADS[s.headShape ?? 'round'], tilt = s.headTilt ?? 0, c = Math.cos(a), sn = Math.sin(a);
  let x = H.rx * r * Math.sign(c) * Math.pow(Math.abs(c), 2 / H.n), y = H.ry * r * Math.sign(sn) * Math.pow(Math.abs(sn), 2 / H.n);
  if (sn < 0) x *= 1 + H.top * -sn; else { y *= H.bot; x *= 1 - H.jaw * sn; }
  x *= k; y *= k;
  return [hx + x * Math.cos(tilt) - y * Math.sin(tilt), hy + x * Math.sin(tilt) + y * Math.cos(tilt)];
}
// a leather helmet chin strap: from the liner under the brim, down in front of the ears, cupping the chin; stitched, with a brass buckle
function chinStrap(g: CanvasRenderingContext2D, s: CharSpec, hx: number, hy: number, a0: number, k: number, leather: string, LINE: string) {
  const N = 48, pts: [number, number][] = [];
  for (let i = 0; i <= N; i++) pts.push(headPt(s, hx, hy, 80, Math.PI + a0 - (i / N) * (Math.PI + 2 * a0), k));
  const path = () => { g.beginPath(); pts.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y))); };
  g.lineCap = 'round'; g.lineJoin = 'round';
  g.strokeStyle = LINE; g.lineWidth = 10.5; path(); g.stroke();
  g.strokeStyle = leather; g.lineWidth = 6.5; path(); g.stroke();
  g.strokeStyle = 'rgba(255,225,180,0.45)'; g.lineWidth = 1; g.setLineDash([2.5, 2.5]); path(); g.stroke(); g.setLineDash([]);
  // the buckle on the near cheek (the side toward the lens-left), turned along the strap
  const i = Math.round(N * 0.2), [bx, by] = pts[i], [nx, ny] = pts[i + 1], ang = Math.atan2(ny - by, nx - bx);
  g.save(); g.translate(bx, by); g.rotate(ang);
  g.fillStyle = '#C9A23A'; g.strokeStyle = LINE; g.lineWidth = 1.8; g.beginPath(); g.roundRect(-6, -6, 12, 12, 2); g.fill(); g.stroke();
  g.fillStyle = leather; g.fillRect(-3.2, -3.2, 6.4, 6.4); g.strokeStyle = '#F2D688'; g.lineWidth = 1; g.beginPath(); g.moveTo(0, -5); g.lineTo(0, 5); g.stroke();
  g.restore();
  for (const j of [0, N]) { const [x, y] = pts[j]; g.fillStyle = '#2A2016'; g.beginPath(); g.arc(x, y, 3, 0, 7); g.fill(); } // the split rivets at the liner
  g.strokeStyle = LINE; g.lineCap = 'butt';
}

function drawHat(g: CanvasRenderingContext2D, s: CharSpec, hx: number, hy: number) {
  const hc = s.hatCol ?? '#22202a';
  g.lineWidth = 7; g.strokeStyle = LINE;
  if (mongolHat(g, s, hx, hy, LINE)) return;
  if (acwHat(g, s, hx, hy, LINE)) return;
  if (seaHat(g, s, hx, hy, LINE)) return;
  if (kitHat(g, s, hx, hy, LINE, () => headPath(g, s, hx, hy, 80))) return;
  if (s.hat === 'kerchief') { // a Corsican fazzoletto: a dotted madder-and-ochre headscarf draped over the bun, a rolled front
    // hem at the hairline, knotted low at the side with two tails hanging past the ear
    const kp = () => { g.beginPath(); g.moveTo(hx - 84, hy - 14); g.bezierCurveTo(hx - 98, hy - 128, hx + 70, hy - 140, hx + 92, hy - 20); g.quadraticCurveTo(hx + 60, hy - 58, hx + 4, hy - 60); g.quadraticCurveTo(hx - 54, hy - 56, hx - 84, hy - 14); g.closePath(); };
    for (const [dx, a, L] of [[0, 0.18, 52], [10, 0.5, 44]] as [number, number, number][]) { // tails
      g.fillStyle = shadeHex(hc, 0.82); g.strokeStyle = LINE; g.lineWidth = 4.5;
      g.save(); g.translate(hx + 86 + dx * 0.4, hy - 12); g.rotate(a); g.beginPath(); g.moveTo(-7, 0); g.quadraticCurveTo(-11, L * 0.55, -1, L); g.lineTo(9, L - 5); g.quadraticCurveTo(9, L * 0.45, 7, 0); g.closePath(); g.fill(); g.stroke();
      g.strokeStyle = '#FBF2DC'; g.lineWidth = 2; g.beginPath(); g.moveTo(-1, L - 1); g.lineTo(9, L - 6); g.stroke(); g.restore();
    }
    g.fillStyle = hc; kp(); g.fill();
    g.save(); kp(); g.clip();
    const hsh = (i: number) => { const x = Math.sin(i * 91.7 + 13.1) * 43758.5; return x - Math.floor(x); };
    g.fillStyle = '#FBF2DC'; for (let i = 0; i < 60; i++) { const x = hx - 92 + hsh(i) * 184, y = hy - 130 + hsh(i + 50) * 120; g.beginPath(); g.arc(x, y, 2.2 + hsh(i + 9) * 1.2, 0, 7); g.fill(); }
    g.fillStyle = '#8A2A22'; for (let i = 0; i < 18; i++) { const x = hx - 92 + hsh(i + 200) * 184, y = hy - 130 + hsh(i + 260) * 120; g.beginPath(); g.arc(x, y, 3, 0, 7); g.fill(); }
    g.strokeStyle = shadeHex(hc, 0.68); g.lineWidth = 3; for (const [x0, y0, x1, y1] of [[-52, -48, -40, -104], [-6, -60, 6, -116], [44, -52, 58, -100]]) { g.beginPath(); g.moveTo(hx + x0, hy + y0); g.quadraticCurveTo(hx + (x0 + x1) / 2 + 9, hy + (y0 + y1) / 2, hx + x1, hy + y1); g.stroke(); }
    const kg = g.createLinearGradient(hx - 90, hy - 120, hx + 90, hy); kg.addColorStop(0, 'rgba(255,240,210,0.12)'); kg.addColorStop(0.5, 'rgba(0,0,0,0)'); kg.addColorStop(1, 'rgba(40,16,8,0.4)');
    g.fillStyle = kg; g.fillRect(hx - 100, hy - 150, 200, 150);
    g.restore();
    g.strokeStyle = LINE; g.lineWidth = 7; kp(); g.stroke();
    // the rolled hem along the front edge
    g.strokeStyle = shadeHex(hc, 0.72); g.lineWidth = 7; g.beginPath(); g.moveTo(hx - 80, hy - 18); g.quadraticCurveTo(hx - 52, hy - 54, hx + 4, hy - 56); g.quadraticCurveTo(hx + 58, hy - 54, hx + 86, hy - 24); g.stroke();
    g.strokeStyle = LINE; g.lineWidth = 2.5; g.beginPath(); g.moveTo(hx - 78, hy - 12); g.quadraticCurveTo(hx - 50, hy - 49, hx + 4, hy - 51); g.quadraticCurveTo(hx + 56, hy - 49, hx + 84, hy - 19); g.stroke();
    g.fillStyle = hc; g.lineWidth = 4.5; g.beginPath(); g.ellipse(hx + 88, hy - 14, 11, 9, 0.3, 0, 7); g.fill(); g.stroke(); // the knot
    return;
  }
  if (s.hat === 'bicorne') { // worn sideways ("en bataille"): a wide black crescent, a grey edge, the tricolour cockade
    const path = (k: number) => { g.beginPath(); g.moveTo(hx - 120 * k, hy - 44); g.quadraticCurveTo(hx - 74 * k, hy - 150, hx, hy - 152); g.quadraticCurveTo(hx + 74 * k, hy - 150, hx + 120 * k, hy - 44);
      g.quadraticCurveTo(hx + 62 * k, hy - 70, hx, hy - 64); g.quadraticCurveTo(hx - 62 * k, hy - 70, hx - 120 * k, hy - 44); g.closePath(); };
    g.fillStyle = hc; path(1); g.fill(); g.lineWidth = 8; g.stroke();
    g.strokeStyle = '#5A5664'; g.lineWidth = 3.5; g.beginPath(); g.moveTo(hx - 104, hy - 54); g.quadraticCurveTo(hx - 66, hy - 138, hx, hy - 140); g.quadraticCurveTo(hx + 66, hy - 138, hx + 104, hy - 54); g.stroke();
    g.strokeStyle = 'rgba(0,0,0,0.5)'; g.lineWidth = 3; g.beginPath(); g.moveTo(hx - 4, hy - 140); g.lineTo(hx - 2, hy - 68); g.stroke();
    const cx = hx + 58, cy = hy - 92;
    g.strokeStyle = '#E0B040'; g.lineWidth = 4; g.beginPath(); g.moveTo(cx, cy); g.lineTo(cx + 6, hy - 66); g.stroke();
    g.strokeStyle = LINE; g.lineWidth = 3;
    for (const [r, c] of [[17, '#C8282E'], [12, '#FBF7EE'], [6.5, '#2B4C9B']] as [number, string][]) { g.fillStyle = c; g.beginPath(); g.arc(cx, cy, r, 0, 7); g.fill(); if (r === 17) g.stroke(); }
    return;
  }
  if (s.hat === 'crown') { crownShape(g, hx, hy - 54, 0.86); return; }
  if (s.hat === 'bearskin') { // the Guard's tall black fur bonnet: a red plume, white cords, a brass plate (kept inside the paint canvas)
    g.fillStyle = hc; g.beginPath(); g.moveTo(hx - 78, hy - 40); g.quadraticCurveTo(hx - 92, hy - 140, hx - 64, hy - 186); g.quadraticCurveTo(hx, hy - 214, hx + 64, hy - 186);
    g.quadraticCurveTo(hx + 92, hy - 140, hx + 78, hy - 40); g.quadraticCurveTo(hx, hy - 58, hx - 78, hy - 40); g.closePath(); g.fill(); g.lineWidth = 8; g.stroke();
    g.strokeStyle = '#4A4552'; g.lineWidth = 2.5; for (let i = 0; i < 24; i++) { const fx = hx - 64 + ((i * 37) % 128), fy = hy - 70 - ((i * 53) % 128); g.beginPath(); g.arc(fx, fy, 7, 0.2, 2.4); g.stroke(); }
    g.fillStyle = '#D8A93A'; g.strokeStyle = LINE; g.lineWidth = 3.5; g.beginPath(); g.moveTo(hx - 32, hy - 50); g.lineTo(hx + 32, hy - 50); g.lineTo(hx + 24, hy - 98); g.quadraticCurveTo(hx, hy - 112, hx - 24, hy - 98); g.closePath(); g.fill(); g.stroke();
    g.fillStyle = '#9A6A1A'; g.beginPath(); g.arc(hx, hy - 76, 9, 0, 7); g.fill();
    g.strokeStyle = '#FBF7EE'; g.lineWidth = 4; g.beginPath(); g.moveTo(hx - 72, hy - 112); g.quadraticCurveTo(hx, hy - 90, hx + 72, hy - 120); g.stroke();
    g.fillStyle = '#C8282E'; g.strokeStyle = LINE; g.lineWidth = 4; g.beginPath(); g.ellipse(hx - 72, hy - 164, 12, 38, -0.12, 0, 7); g.fill(); g.stroke();
    return;
  }
  if (s.hat === 'shako') { // the line infantry's black shako: brass plate, peak, red pompom
    g.fillStyle = hc; g.beginPath(); g.moveTo(hx - 56, hy - 50); g.lineTo(hx - 64, hy - 150); g.lineTo(hx + 64, hy - 150); g.lineTo(hx + 56, hy - 50); g.closePath(); g.fill(); g.lineWidth = 7; g.stroke();
    g.beginPath(); g.ellipse(hx + 8, hy - 50, 70, 12, 0.04, 0, Math.PI); g.fill(); g.stroke();
    g.fillStyle = '#D8A93A'; g.lineWidth = 3.5; g.beginPath(); g.moveTo(hx, hy - 128); g.lineTo(hx + 22, hy - 98); g.lineTo(hx, hy - 66); g.lineTo(hx - 22, hy - 98); g.closePath(); g.fill(); g.stroke();
    g.fillStyle = '#FBF7EE'; g.fillRect(hx - 60, hy - 146, 120, 8);
    g.fillStyle = '#C8282E'; g.lineWidth = 4; g.beginPath(); g.ellipse(hx, hy - 166, 16, 14, 0, 0, 7); g.fill(); g.stroke();
    return;
  }
  if (s.hat === 'mitre') { // the bishop's tall white mitre with gold bands
    g.fillStyle = '#FBF7EE'; g.beginPath(); g.moveTo(hx - 62, hy - 48); g.lineTo(hx - 52, hy - 150); g.quadraticCurveTo(hx - 20, hy - 188, hx, hy - 204); g.quadraticCurveTo(hx + 20, hy - 188, hx + 52, hy - 150); g.lineTo(hx + 62, hy - 48); g.quadraticCurveTo(hx, hy - 60, hx - 62, hy - 48); g.closePath(); g.fill(); g.lineWidth = 7; g.stroke();
    g.fillStyle = '#E0B040'; g.lineWidth = 3; g.beginPath(); g.rect(hx - 10, hy - 184, 20, 132); g.fill(); g.stroke();
    g.beginPath(); g.moveTo(hx - 62, hy - 48); g.lineTo(hx - 60, hy - 72); g.quadraticCurveTo(hx, hy - 84, hx + 60, hy - 72); g.lineTo(hx + 62, hy - 48); g.quadraticCurveTo(hx, hy - 60, hx - 62, hy - 48); g.fill(); g.stroke();
    g.fillStyle = '#C8282E'; g.fillRect(hx - 3, hy - 146, 6, 30); g.fillRect(hx - 11, hy - 136, 22, 6);
    return;
  }
  if (s.hat === 'adrian') { // the French M1915 Adrian: pressed-steel dome, a raised comb on top, peaks front and back, the grenade badge
    const dk = shadeHex(hc, 0.72), lt = shadeHex(hc, 1.18);
    // brim (the front peak dips a little toward us, the back peak shows past both sides)
    g.fillStyle = dk; g.beginPath(); g.moveTo(hx - 106, hy - 60); g.quadraticCurveTo(hx - 60, hy - 74, hx, hy - 72); g.quadraticCurveTo(hx + 60, hy - 74, hx + 108, hy - 58);
    g.quadraticCurveTo(hx + 60, hy - 46, hx, hy - 50); g.quadraticCurveTo(hx - 60, hy - 47, hx - 106, hy - 60); g.closePath(); g.fill(); g.lineWidth = 6; g.stroke();
    // dome
    const dome = () => { g.beginPath(); g.moveTo(hx - 76, hy - 62); g.bezierCurveTo(hx - 80, hy - 150, hx + 80, hy - 150, hx + 76, hy - 62); g.quadraticCurveTo(hx, hy - 70, hx - 76, hy - 62); g.closePath(); };
    g.fillStyle = hc; dome(); g.fill();
    g.save(); dome(); g.clip();
    const hgr = g.createLinearGradient(hx - 70, hy - 140, hx + 70, hy - 60); hgr.addColorStop(0, 'rgba(255,255,255,0.22)'); hgr.addColorStop(0.5, 'rgba(255,255,255,0)'); hgr.addColorStop(1, 'rgba(10,16,30,0.35)');
    g.fillStyle = hgr; g.fillRect(hx - 90, hy - 160, 180, 110);
    g.strokeStyle = dk; g.lineWidth = 3; g.beginPath(); g.moveTo(hx - 74, hy - 70); g.quadraticCurveTo(hx, hy - 80, hx + 74, hy - 70); g.stroke(); // the rim band
    g.restore();
    g.lineWidth = 6.5; dome(); g.stroke();
    // the comb: a raised ridge from front to back, seen three-quarter
    g.fillStyle = lt; g.lineWidth = 4.5; g.beginPath(); g.moveTo(hx - 46, hy - 124); g.quadraticCurveTo(hx - 6, hy - 166, hx + 44, hy - 130);
    g.quadraticCurveTo(hx - 2, hy - 150, hx - 46, hy - 124); g.closePath(); g.fill(); g.stroke();
    g.fillStyle = 'rgba(255,255,255,0.5)'; g.beginPath(); g.arc(hx - 18, hy - 146, 2.5, 0, 7); g.arc(hx + 14, hy - 144, 2.5, 0, 7); g.fill();
    // the flaming-grenade badge on the front
    g.fillStyle = dk; g.lineWidth = 2.5; g.beginPath(); g.arc(hx, hy - 96, 9, 0, 7); g.fill(); g.stroke();
    g.beginPath(); g.moveTo(hx - 7, hy - 102); g.quadraticCurveTo(hx - 10, hy - 116, hx - 3, hy - 122); g.quadraticCurveTo(hx, hy - 112, hx + 2, hy - 124); g.quadraticCurveTo(hx + 10, hy - 114, hx + 7, hy - 102); g.closePath(); g.fill(); g.stroke();
    g.fillStyle = 'rgba(255,255,255,0.35)'; g.beginPath(); g.arc(hx - 3, hy - 99, 3, 0, 7); g.fill();
    if (s.dent) { // the bullet hole: torn steel, bright edges, sky through it
      g.fillStyle = '#F2EEE6'; g.beginPath(); g.ellipse(hx + 40, hy - 116, 11, 9, 0.3, 0, 7); g.fill();
      g.fillStyle = '#1A1416'; g.beginPath(); g.ellipse(hx + 40, hy - 116, 7.5, 6, 0.3, 0, 7); g.fill();
      g.strokeStyle = '#E8ECF2'; g.lineWidth = 2.2; for (const a of [0.2, 1.6, 2.7, 4.1, 5.3]) { g.beginPath(); g.moveTo(hx + 40 + Math.cos(a) * 9, hy - 116 + Math.sin(a) * 8); g.lineTo(hx + 40 + Math.cos(a) * 15, hy - 116 + Math.sin(a) * 13); g.stroke(); }
      g.strokeStyle = LINE;
    }
    return;
  }
  if (s.hat === 'brodie') { // the British Mk I steel helmet ("Brodie"; ref Wikipedia "Brodie helmet", IWM): a shallow pressed-steel bowl, a
    // wide flat brim with a separate folded rim, a leather liner, matte khaki paint finished with sand, a leather chin strap
    const dk = shadeHex(hc, 0.7), lt = shadeHex(hc, 1.2), steel = '#3A3830';
    if (!s.back) { // the leather liner band showing under the brim, across the forehead
      g.save(); headPath(g, s, hx, hy, 80); g.clip();
      g.strokeStyle = '#4A3020'; g.lineWidth = 9; g.beginPath(); g.ellipse(hx, hy - 70, 104, 25, 0, 0.12, Math.PI - 0.12); g.stroke();
      g.strokeStyle = 'rgba(210,170,120,0.55)'; g.lineWidth = 1.1; g.setLineDash([3, 3]); g.beginPath(); g.ellipse(hx, hy - 70, 104, 23.5, 0, 0.18, Math.PI - 0.18); g.stroke(); g.setLineDash([]);
      g.restore(); g.strokeStyle = LINE;
    }
    const brim = () => { g.beginPath(); g.ellipse(hx, hy - 70, 122, 26, 0, 0, Math.PI * 2); };
    g.fillStyle = dk; brim(); g.fill();
    g.save(); brim(); g.clip(); // the underside: darker toward the bowl, the liner's shadow
    const ug = g.createRadialGradient(hx, hy - 70, 20, hx, hy - 70, 122); ug.addColorStop(0, 'rgba(10,8,4,0.55)'); ug.addColorStop(0.7, 'rgba(10,8,4,0.12)'); ug.addColorStop(1, 'rgba(10,8,4,0)');
    g.fillStyle = ug; g.fillRect(hx - 124, hy - 98, 248, 56); g.restore();
    g.lineWidth = 6.5; brim(); g.stroke();
    g.strokeStyle = lt; g.lineWidth = 2.5; g.beginPath(); g.ellipse(hx, hy - 72, 114, 21, 0, Math.PI * 1.05, Math.PI * 1.95); g.stroke(); // rim catching light, far side
    g.strokeStyle = shadeHex(hc, 0.5); g.lineWidth = 2; g.beginPath(); g.ellipse(hx, hy - 70, 114, 21.5, 0, 0.08, Math.PI - 0.08); g.stroke(); // the separate folded rim's seam, near side
    g.strokeStyle = 'rgba(255,240,200,0.35)'; g.lineWidth = 1.6; g.beginPath(); g.ellipse(hx, hy - 69, 118, 24, 0, 0.3, Math.PI - 0.3); g.stroke();
    g.fillStyle = steel; for (const [a, r] of [[0.55, 2.2], [1.9, 1.8], [2.55, 2.4], [0.95, 1.5]] as [number, number][]) { g.beginPath(); g.arc(hx + Math.cos(a) * 117, hy - 70 + Math.sin(a) * 23, r, 0, 7); g.fill(); } // paint chipped off the rim
    g.strokeStyle = LINE;
    const dome = () => { g.beginPath(); g.moveTo(hx - 82, hy - 74); g.bezierCurveTo(hx - 84, hy - 140, hx + 84, hy - 140, hx + 82, hy - 74); g.quadraticCurveTo(hx, hy - 62, hx - 82, hy - 74); g.closePath(); };
    g.fillStyle = hc; dome(); g.fill();
    g.save(); dome(); g.clip();
    const hgr = g.createLinearGradient(hx - 70, hy - 136, hx + 80, hy - 66); hgr.addColorStop(0, 'rgba(255,250,230,0.24)'); hgr.addColorStop(0.55, 'rgba(255,255,255,0)'); hgr.addColorStop(1, 'rgba(20,16,6,0.38)');
    g.fillStyle = hgr; g.fillRect(hx - 92, hy - 150, 184, 96);
    for (let i = 0; i < 140; i++) { // the sanded matte finish: fine light and dark grit
      const a = (i * 2.399) % 6.283, r = ((i * 53) % 86), x = hx + Math.cos(a) * r, y = hy - 102 + Math.sin(a) * r * 0.36;
      g.fillStyle = i % 3 ? 'rgba(50,42,22,0.22)' : 'rgba(255,245,215,0.2)'; g.beginPath(); g.arc(x, y, i % 5 ? 1.1 : 1.8, 0, 7); g.fill();
    }
    g.strokeStyle = 'rgba(255,248,225,0.35)'; g.lineWidth = 3; g.beginPath(); g.moveTo(hx - 60, hy - 108); g.quadraticCurveTo(hx - 30, hy - 128, hx + 6, hy - 130); g.stroke(); // the pressed bowl's sheen
    g.restore();
    g.lineWidth = 6.5; g.strokeStyle = LINE; dome(); g.stroke();
    g.fillStyle = '#3A2E20'; g.beginPath(); g.arc(hx, hy - 128, 4.2, 0, 7); g.fill(); g.fillStyle = 'rgba(255,240,200,0.45)'; g.beginPath(); g.arc(hx - 1.2, hy - 129.4, 1.4, 0, 7); g.fill(); // the liner rivet
    if (!s.back) chinStrap(g, s, hx, hy, 0.66, 0.87, '#6A4428', LINE);
    return;
  }
  if (s.hat === 'stahlhelm') { // the German M1916 steel helmet: deep dome, skirt flared over the ears, short visor, side lugs
    const dk = shadeHex(hc, 0.7);
    const sh = () => { g.beginPath(); g.moveTo(hx - 100, hy - 6); g.quadraticCurveTo(hx - 96, hy - 44, hx - 84, hy - 72); g.bezierCurveTo(hx - 76, hy - 168, hx + 76, hy - 168, hx + 84, hy - 72);
      g.quadraticCurveTo(hx + 96, hy - 44, hx + 100, hy - 6); g.quadraticCurveTo(hx + 86, hy - 10, hx + 72, hy - 40); g.quadraticCurveTo(hx + 50, hy - 64, hx, hy - 60); g.quadraticCurveTo(hx - 50, hy - 64, hx - 72, hy - 40); g.quadraticCurveTo(hx - 86, hy - 10, hx - 100, hy - 6); g.closePath(); };
    g.fillStyle = hc; sh(); g.fill();
    g.save(); sh(); g.clip();
    const hgr = g.createLinearGradient(hx - 80, hy - 150, hx + 90, hy - 20); hgr.addColorStop(0, 'rgba(255,255,240,0.2)'); hgr.addColorStop(0.5, 'rgba(255,255,255,0)'); hgr.addColorStop(1, 'rgba(10,12,6,0.4)');
    g.fillStyle = hgr; g.fillRect(hx - 110, hy - 170, 220, 170);
    g.strokeStyle = dk; g.lineWidth = 3; g.beginPath(); g.moveTo(hx - 84, hy - 72); g.quadraticCurveTo(hx, hy - 88, hx + 84, hy - 72); g.stroke(); // the step where the skirt flares
    g.restore();
    g.lineWidth = 6.5; sh(); g.stroke();
    g.fillStyle = '#4A4E44'; g.lineWidth = 2.5; for (const k of [-1, 1]) { g.beginPath(); g.arc(hx + k * 74, hy - 92, 7, 0, 7); g.fill(); g.stroke(); } // ventilation lugs
    g.fillStyle = '#141212'; g.beginPath(); g.moveTo(hx - 46, hy - 60); g.quadraticCurveTo(hx, hy - 50, hx + 46, hy - 60); g.quadraticCurveTo(hx, hy - 58, hx - 46, hy - 60); g.fill();
    if (!s.back) chinStrap(g, s, hx, hy, 0.25, 0.88, '#3C2A1C', LINE);
    return;
  }
  if (s.hat === 'porkpie' || s.hat === 'fedora') { // a 1950s porkpie: flat telescoped crown, short snap brim, wide band; tipped back so the brows show
    const lift = s.hat === 'porkpie' ? -8 : 0;
    g.fillStyle = hc; g.beginPath(); g.ellipse(hx, hy - 64 + lift, 90, 13, -0.04, 0, Math.PI * 2); g.fill(); g.stroke();
    g.beginPath(); g.moveTo(hx - 58, hy - 66 + lift); g.lineTo(hx - 56, hy - (s.hat === 'fedora' ? 126 : 112) + lift);
    if (s.hat === 'fedora') { g.quadraticCurveTo(hx - 30, hy - 140 + lift, hx, hy - 120 + lift); g.quadraticCurveTo(hx + 30, hy - 140 + lift, hx + 56, hy - 126 + lift); }
    else g.lineTo(hx + 56, hy - 112 + lift);
    g.lineTo(hx + 58, hy - 66 + lift); g.closePath(); g.fill(); g.stroke();
    if (s.hat === 'porkpie') { g.strokeStyle = 'rgba(0,0,0,0.35)'; g.lineWidth = 3; g.beginPath(); g.ellipse(hx, hy - 110 + lift, 44, 5, 0, 0, Math.PI * 2); g.stroke(); g.strokeStyle = LINE; }
    g.fillStyle = s.accent === s.hatCol ? '#2A1E16' : '#3A2A1E'; g.lineWidth = 3; g.beginPath(); g.roundRect(hx - 57, hy - 86 + lift, 114, 16, 3); g.fill(); g.stroke();
    g.fillStyle = '#E04A2A'; g.beginPath(); g.moveTo(hx + 30, hy - 86 + lift); g.lineTo(hx + 44, hy - 102 + lift); g.lineTo(hx + 40, hy - 84 + lift); g.closePath(); g.fill(); g.lineWidth = 2; g.stroke();
    return;
  }
  if (s.hat === 'pillbox') { // a small red pillbox perched toward the back of the head, a short net veil at the front
    g.fillStyle = hc; g.lineWidth = 5; g.beginPath(); g.roundRect(hx - 40, hy - 112, 80, 34, 8); g.fill(); g.stroke();
    g.beginPath(); g.ellipse(hx, hy - 112, 40, 9, 0, 0, Math.PI * 2); g.fill(); g.stroke();
    g.strokeStyle = 'rgba(30,20,20,0.45)'; g.lineWidth = 1.2; for (let i = -3; i <= 3; i++) { g.beginPath(); g.moveTo(hx - 40 + i * 4, hy - 80); g.lineTo(hx - 64 + i * 4, hy - 56); g.stroke(); g.beginPath(); g.moveTo(hx - 64, hy - 80 + i * 4 + 12); g.lineTo(hx - 30, hy - 80 + i * 4 + 12); g.stroke(); }
    g.strokeStyle = LINE; return;
  }
  if (s.hat === 'top') {
    g.fillStyle = hc; g.beginPath(); g.ellipse(hx, hy - 62, 84, 15, 0, 0, Math.PI * 2); g.fill(); g.stroke();
    g.beginPath(); g.moveTo(hx - 50, hy - 64); g.lineTo(hx - 56, hy - 190); g.lineTo(hx + 56, hy - 190); g.lineTo(hx + 50, hy - 64); g.closePath(); g.fill(); g.stroke();
    g.fillStyle = s.accent; g.fillRect(hx - 50, hy - 94, 100, 16);
    g.beginPath(); g.ellipse(hx, hy - 190, 56, 10, 0, 0, Math.PI * 2); g.fillStyle = hc; g.fill(); g.stroke();
  } else if (s.hat === 'bowler') {
    g.fillStyle = hc; g.beginPath(); g.ellipse(hx, hy - 58, 86, 13, 0, 0, Math.PI * 2); g.fill(); g.stroke();
    g.beginPath(); g.moveTo(hx - 56, hy - 60); g.bezierCurveTo(hx - 58, hy - 150, hx + 58, hy - 150, hx + 56, hy - 60); g.closePath(); g.fill(); g.stroke();
  } else if (s.hat === 'peaked') { // a plain peaked cap: wide flat crown, dark band, black visor. No badge.
    g.fillStyle = hc; g.beginPath(); g.moveTo(hx - 70, hy - 58); g.quadraticCurveTo(hx - 104, hy - 104, hx - 40, hy - 112); g.quadraticCurveTo(hx + 20, hy - 120, hx + 96, hy - 104);
    g.quadraticCurveTo(hx + 104, hy - 80, hx + 70, hy - 58); g.closePath(); g.fill(); g.stroke();
    g.fillStyle = '#2A2622'; g.beginPath(); g.roundRect(hx - 72, hy - 72, 144, 18, 5); g.fill(); g.stroke();
    g.fillStyle = '#141214'; g.beginPath(); g.moveTo(hx - 54, hy - 56); g.quadraticCurveTo(hx, hy - 36, hx + 58, hy - 56); g.quadraticCurveTo(hx, hy - 50, hx - 54, hy - 56); g.fill(); g.stroke();
    g.strokeStyle = 'rgba(255,255,255,0.35)'; g.lineWidth = 2; g.beginPath(); g.moveTo(hx - 30, hy - 52); g.quadraticCurveTo(hx, hy - 44, hx + 30, hy - 52); g.stroke(); g.strokeStyle = LINE;
  } else if (s.hat === 'cap') {
    g.fillStyle = hc; g.beginPath(); g.ellipse(hx, hy - 54, 80, 34, 0, Math.PI, 0); g.closePath(); g.fill(); g.stroke();
    g.beginPath(); g.ellipse(hx + 30, hy - 54, 54, 11, 0.05, 0, Math.PI * 2); g.fill(); g.stroke();
  } else if (s.hat === 'beanie') {
    g.fillStyle = hc; g.beginPath(); g.moveTo(hx - 80, hy - 34); g.bezierCurveTo(hx - 82, hy - 132, hx + 82, hy - 132, hx + 80, hy - 34); g.closePath(); g.fill(); g.stroke();
    g.fillStyle = s.accent; g.beginPath(); g.roundRect(hx - 84, hy - 50, 168, 26, 10); g.fill(); g.stroke();
    g.strokeStyle = 'rgba(0,0,0,0.25)'; g.lineWidth = 4; for (let i = -3; i <= 3; i++) { g.beginPath(); g.moveTo(hx + i * 20, hy - 54); g.lineTo(hx + i * 16, hy - 100); g.stroke(); }
    g.strokeStyle = LINE; g.lineWidth = 6; g.fillStyle = '#FFF4E0'; g.beginPath(); g.arc(hx, hy - 124, 20, 0, 7); g.fill(); g.stroke();
  } else if (s.hat === 'hood') { // a medieval chaperon: hood round the face, a long tail (liripipe) off the back
    g.fillStyle = hc; g.strokeStyle = LINE; g.lineWidth = 7;
    g.beginPath(); g.moveTo(hx + 40, hy - 74); g.quadraticCurveTo(hx + 120, hy - 110, hx + 138, hy - 30); g.lineTo(hx + 120, hy - 26); g.quadraticCurveTo(hx + 108, hy - 80, hx + 56, hy - 64); g.closePath(); g.fill(); g.stroke();
    if (s.back) { g.beginPath(); g.arc(hx, hy, 94, 0, Math.PI * 2); g.fill(); g.stroke(); }
    else {
      g.beginPath(); g.arc(hx, hy, 94, 0, Math.PI * 2); g.ellipse(hx, hy + 14, 64, 70, 0, 0, Math.PI * 2, true); g.fill('evenodd');
      g.beginPath(); g.arc(hx, hy, 94, 0, Math.PI * 2); g.stroke(); g.lineWidth = 5; g.beginPath(); g.ellipse(hx, hy + 14, 64, 70, 0, 0, Math.PI * 2); g.stroke();
    }
    g.strokeStyle = 'rgba(0,0,0,0.18)'; g.lineWidth = 4; for (const a of [-2.4, -1.57, -0.74]) { g.beginPath(); g.moveTo(hx + Math.cos(a) * 70, hy + 14 + Math.sin(a) * 76); g.lineTo(hx + Math.cos(a) * 90, hy + Math.sin(a) * 90); g.stroke(); }
  } else if (s.hat === 'coif') { // the physician's black round cap
    g.fillStyle = hc; g.beginPath(); g.ellipse(hx, hy - 52, 76, 36, 0, Math.PI, 0); g.closePath(); g.fill(); g.stroke();
    g.beginPath(); g.ellipse(hx, hy - 52, 80, 11, 0, 0, Math.PI * 2); g.fill(); g.stroke();
  } else if (s.hat === 'nightcap') { // long floppy nightcap with a pompom
    g.fillStyle = hc; g.beginPath(); g.moveTo(hx - 82, hy - 36); g.bezierCurveTo(hx - 70, hy - 150, hx + 60, hy - 170, hx + 132, hy - 70); g.quadraticCurveTo(hx + 70, hy - 98, hx + 82, hy - 36); g.closePath(); g.fill(); g.stroke();
    g.fillStyle = '#FBF6EA'; g.beginPath(); g.roundRect(hx - 86, hy - 52, 172, 24, 10); g.fill(); g.stroke();
    g.beginPath(); g.arc(hx + 136, hy - 64, 17, 0, 7); g.fill(); g.stroke();
  } else if (s.hat === 'visor') { // the cashier's red visor, following the head's crown
    g.fillStyle = hc; g.beginPath(); g.roundRect(hx - 86, hy - 66, 172, 22, 8); g.fill(); g.stroke();
    g.beginPath(); g.ellipse(hx + 30, hy - 46, 64, 12, 0.06, 0, Math.PI); g.fill(); g.stroke();
  } else if (s.hat === 'chef') { // tall puffy chef's toque
    g.fillStyle = '#FBF9F3';
    for (const [dx, dy, r] of [[-40, -132, 32], [0, -150, 38], [40, -132, 32]] as [number, number, number][]) { g.beginPath(); g.arc(hx + dx, hy + dy, r, 0, 7); g.fill(); g.stroke(); }
    g.beginPath(); g.roundRect(hx - 52, hy - 118, 104, 60, 8); g.fill(); g.stroke();
    g.fillRect(hx - 46, hy - 134, 92, 26);
    g.strokeStyle = 'rgba(0,0,0,0.18)'; g.lineWidth = 3; for (const k of [-24, 0, 24]) { g.beginPath(); g.moveTo(hx + k, hy - 106); g.lineTo(hx + k, hy - 64); g.stroke(); }
  }
}

export function star(g: CanvasRenderingContext2D, x: number, y: number, r: number) {
  g.beginPath();
  for (let i = 0; i < 10; i++) { const a = -Math.PI / 2 + (i * Math.PI) / 5, rr = i % 2 ? r * 0.45 : r; g.lineTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr); }
  g.closePath(); g.fill();
}

// ---------- generic canvas textures ----------
export const canvasTex = (w: number, h: number, paint: (g: CanvasRenderingContext2D) => void, repeat?: [number, number]) => {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  const g = c.getContext('2d')!; paint(g);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
  if (repeat) { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(repeat[0], repeat[1]); }
  return t;
};
const memo = new Map<string, THREE.CanvasTexture>();
export const memoTex = (key: string, w: number, h: number, paint: (g: CanvasRenderingContext2D) => void, repeat?: [number, number]) => {
  let t = memo.get(key);
  if (!t) { t = canvasTex(w, h, paint, repeat); memo.set(key, t); }
  return t;
};
// textures that change over time: cached by key, old ones freed
const live = new Map<string, { tex: THREE.CanvasTexture; used: number }>();
export const liveTex = (key: string, w: number, h: number, paint: (g: CanvasRenderingContext2D) => void) => {
  const hit = live.get(key);
  if (hit) { hit.used = frameNo; return hit.tex; }
  if (live.size > 12) for (const [k, v] of live) if (v.used !== frameNo) { v.tex.dispose(); live.delete(k); }
  const tex = canvasTex(w, h, paint);
  live.set(key, { tex, used: frameNo });
  return tex;
};

export const fitText = (g: CanvasRenderingContext2D, txt: string, x: number, y: number, maxW: number, size: number, weight = 900, family = SIGN_FONT) => {
  let s = size;
  do { g.font = `${weight} ${s}px ${family}`; s -= 2; } while (g.measureText(txt).width > maxW && s > 8);
  g.fillText(txt, x, y);
};

// painted wooden sign board
export const signTex = (lines: string[], opts: { w?: number; h?: number; bg?: string; ink?: string; border?: string } = {}) => {
  const w = opts.w ?? 1024, h = opts.h ?? 384;
  return memoTex('sign' + lines.join('|') + w + h + (opts.bg ?? ''), w, h, (g) => {
    g.fillStyle = opts.bg ?? '#E9DDBF'; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 40; i++) { g.fillStyle = `rgba(120,90,50,${0.04 + (i % 3) * 0.02})`; g.fillRect(0, (i * 37) % h, w, 3 + (i % 4)); }
    g.strokeStyle = opts.border ?? '#5B3A22'; g.lineWidth = Math.max(10, h * 0.05); g.strokeRect(g.lineWidth / 2, g.lineWidth / 2, w - g.lineWidth, h - g.lineWidth);
    g.fillStyle = opts.ink ?? '#2A1C12'; g.textAlign = 'center'; g.textBaseline = 'middle';
    const n = lines.length;
    lines.forEach((ln, i) => {
      const size = i === 0 ? h * (n === 1 ? 0.62 : 0.4) : h * 0.26;
      fitText(g, ln, w / 2, h * ((i + 0.5) / n) + (n > 1 ? (i === 0 ? h * 0.04 : -h * 0.02) : 0), w * 0.88, size);
    });
  });
};

// ---------- chalkboard panels (the mechanism, drawn in chalk) ----------
// panel: 'flat' | 'round' | 'refract'; u = draw progress 0..1 for each stage
export type Board = { panel: 'flat' | 'round' | 'refract' | 'blank'; a: number; b: number; c: number; d: number };
export const boardTex = (s: Board) => {
  const qz = (x: number) => Math.round(x * 24) / 24;
  const n = { ...s, a: qz(s.a), b: qz(s.b), c: qz(s.c), d: qz(s.d) };
  return liveTex('board' + JSON.stringify(n), 768, 1024, (g) => drawBoard(g, n));
};
function chalk(g: CanvasRenderingContext2D, col = 'rgba(245,242,230,0.92)', w = 7) {
  g.strokeStyle = col; g.fillStyle = col; g.lineWidth = w; g.lineCap = 'round'; g.lineJoin = 'round';
}
// partial polyline by fraction
function drawPath(g: CanvasRenderingContext2D, pts: [number, number][], u: number, dashed = false) {
  if (u <= 0) return;
  let L = 0; const seg: number[] = [];
  for (let i = 1; i < pts.length; i++) { const d = Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]); seg.push(d); L += d; }
  let left = L * Math.min(1, u);
  g.setLineDash(dashed ? [22, 16] : []);
  g.beginPath(); g.moveTo(pts[0][0], pts[0][1]);
  for (let i = 1; i < pts.length && left > 0; i++) {
    const d = seg[i - 1], f = Math.min(1, left / d);
    g.lineTo(pts[i - 1][0] + (pts[i][0] - pts[i - 1][0]) * f, pts[i - 1][1] + (pts[i][1] - pts[i - 1][1]) * f);
    left -= d;
  }
  g.stroke(); g.setLineDash([]);
}
const WHITE = 'rgba(245,242,230,0.95)', BLUE = 'rgba(140,200,235,0.95)', YEL = 'rgba(250,222,110,0.97)', RED = 'rgba(240,118,104,0.97)';
function title(g: CanvasRenderingContext2D, lines: string[], a = 1) {
  chalk(g, WHITE); g.globalAlpha = Math.min(1, a); g.textAlign = 'center';
  lines.forEach((ln, i) => { g.font = `700 ${i ? 58 : 70}px ${CHALK_FONT}`; g.fillText(ln, 384, 130 + i * 72); });
  g.globalAlpha = 1;
}
function drawBoard(g: CanvasRenderingContext2D, s: Board) {
  const W = 768, H = 1024;
  g.fillStyle = '#26352e'; g.fillRect(0, 0, W, H);
  for (let i = 0; i < 300; i++) { g.fillStyle = `rgba(255,255,255,${0.012 + (i % 5) * 0.006})`; g.beginPath(); g.ellipse((i * 211.7) % W, (i * 97.3) % H, 40 + (i % 7) * 12, 8 + (i % 3) * 4, (i % 9) * 0.3, 0, 7); g.fill(); }
  g.strokeStyle = '#6b4a2b'; g.lineWidth = 30; g.strokeRect(15, 15, W - 30, H - 30);
  if (s.panel === 'blank') return;
  g.textAlign = 'center'; g.textBaseline = 'alphabetic';
  const xs = [104, 384, 664], BASE = 600, AMP = 100, H13p = 200;
  const water = (x: number, round: boolean) => (round ? BASE - AMP * (1 - ((x - 384) / 310) ** 2) : BASE);
  const post = (x: number, w0: number, u: number, red: boolean) => {
    chalk(g, WHITE); drawPath(g, [[x, w0], [x, w0 - H13p * u]], 1);
    if (u >= 1) { g.beginPath(); g.arc(x, w0 - H13p, 24, 0, 7); g.fillStyle = red ? RED : WHITE; g.fill(); }
  };
  if (s.panel === 'flat') {
    title(g, ['If the water is flat...'], s.a * 3);
    chalk(g, BLUE, 10); drawPath(g, [[50, BASE], [718, BASE]], s.a * 1.4);
    xs.forEach((x, i) => { const u = Math.min(1, Math.max(0, s.b * 3 - i)); if (u > 0) post(x, BASE, u, i === 1); });
    chalk(g, YEL, 7); drawPath(g, [[xs[0], BASE - H13p], [xs[2], BASE - H13p]], s.c, true);
    if (s.c > 0.95) { chalk(g, YEL); g.font = `700 60px ${CHALK_FONT}`; g.fillText('all three line up', 384, BASE - H13p - 70); }
    chalk(g, WHITE); g.font = `700 44px ${CHALK_FONT}`; g.globalAlpha = Math.min(1, s.b * 2); g.fillText('each 13 ft above the water', 384, BASE + 90); g.globalAlpha = 1;
  }
  if (s.panel === 'round') {
    title(g, ['On a round Earth...'], s.a * 3);
    const arc: [number, number][] = []; for (let x = 50; x <= 718; x += 10) arc.push([x, water(x, true)]);
    chalk(g, BLUE, 10); drawPath(g, arc, s.a * 1.3);
    chalk(g, 'rgba(245,242,230,0.55)', 4); drawPath(g, [[xs[0], water(xs[0], true)], [xs[2], water(xs[2], true)]], s.b, true);
    if (s.b > 0.6) {
      const top = water(384, true), base = water(xs[0], true);
      chalk(g, YEL, 6); g.beginPath(); g.moveTo(430, top); g.lineTo(430, base); g.moveTo(414, top); g.lineTo(446, top); g.moveTo(414, base); g.lineTo(446, base); g.stroke();
      g.textAlign = 'left'; g.font = `700 52px ${CHALK_FONT}`; g.fillText('about 6 ft', 460, (top + base) / 2 + 18); g.textAlign = 'center';
    }
    xs.forEach((x, i) => { const u = Math.min(1, Math.max(0, s.c * 3 - i)); if (u > 0) post(x, water(x, true), u, i === 1); });
    chalk(g, YEL, 7); drawPath(g, [[xs[0], water(xs[0], true) - H13p], [xs[2], water(xs[2], true) - H13p]], s.d, true);
    if (s.d > 0.95) {
      chalk(g, RED); g.font = `700 52px ${CHALK_FONT}`; g.fillText('the middle one pokes up', 384, water(384, true) - H13p - 60);
    }
    chalk(g, 'rgba(245,242,230,0.65)'); g.font = `700 40px ${CHALK_FONT}`; g.fillText('six miles', 384, BASE + 80);
    g.font = `700 32px ${CHALK_FONT}`; g.fillText('(curve not to scale)', 384, BASE + 130);
  }
  if (s.panel === 'refract') {
    title(g, ['1838: sighted', 'eight inches up'], 1);
    const arc: [number, number][] = []; for (let x = 50; x <= 718; x += 10) arc.push([x, water(x, true)]);
    chalk(g, BLUE, 10); drawPath(g, arc, 1);
    // cool air hugging the water
    if (s.a > 0) {
      g.globalAlpha = Math.min(1, s.a);
      g.fillStyle = 'rgba(120,190,240,0.25)'; g.beginPath(); g.moveTo(50, water(50, true));
      for (let x = 50; x <= 718; x += 10) g.lineTo(x, water(x, true) - 46);
      g.lineTo(718, water(718, true)); g.closePath(); g.fill();
      chalk(g, BLUE); g.font = `700 46px ${CHALK_FONT}`; g.fillText('cool air', 384, BASE + 80);
      g.globalAlpha = 1;
    }
    // low scope at the left, a flag far right
    const tx = 92, ty = water(92, true) - 20;
    chalk(g, WHITE, 6); g.beginPath(); g.moveTo(tx - 34, ty + 4); g.lineTo(tx + 22, ty - 4); g.stroke();
    g.font = `700 38px ${CHALK_FONT}`; g.fillText('8 in', tx + 10, ty + 60);
    const fx = 676, fy = water(676, true);
    chalk(g, WHITE, 6); g.beginPath(); g.moveTo(fx, fy); g.lineTo(fx, fy - 70); g.stroke(); g.fillStyle = RED; g.fillRect(fx, fy - 70, 36, 26);
    // light bent over the bump
    const bent: [number, number][] = []; for (let x = fx; x >= tx + 22; x -= 8) bent.push([x, water(x, true) - 30]);
    chalk(g, YEL, 7); drawPath(g, bent, s.b);
    if (s.b > 0.95) { chalk(g, YEL); g.font = `700 46px ${CHALK_FONT}`; g.fillText('light bends over the bump', 384, water(384, true) - 80); }
    // Wallace: high and straight
    if (s.c > 0) {
      const hy = water(xs[0], true) - H13p - 60;
      chalk(g, YEL, 7); drawPath(g, [[xs[0], hy], [xs[2], hy]], s.c, true);
      chalk(g, WHITE); g.font = `700 46px ${CHALK_FONT}`; g.globalAlpha = Math.min(1, s.c * 2); g.fillText('Wallace: 13 ft up', 384, hy - 26); g.globalAlpha = 1;
    }
  }
}

// ---------- Hampden's sketch: through his own scope ----------
export const sketchTex = (u: number) => liveTex('sketch' + Math.round(u * 20), 512, 640, (g) => {
  g.fillStyle = '#F5EEDB'; g.fillRect(0, 0, 512, 640);
  g.strokeStyle = 'rgba(120,150,190,0.4)'; g.lineWidth = 2; for (let y = 80; y < 640; y += 34) { g.beginPath(); g.moveTo(20, y); g.lineTo(492, y); g.stroke(); }
  g.fillStyle = '#2A1C12'; g.textAlign = 'center'; g.font = `700 44px ${CHALK_FONT}`; g.fillText('Our view', 256, 66);
  const cx = 256, cy = 330, r = 180;
  g.strokeStyle = '#2A1C12'; g.lineWidth = 6; g.beginPath(); g.arc(cx, cy, r, 0, 7); g.stroke();
  g.lineWidth = 3; g.beginPath(); g.moveTo(cx - r, cy); g.lineTo(cx + r, cy); g.moveTo(cx, cy - r); g.lineTo(cx, cy + r); g.stroke();
  // three marks stacked, the middle one above the line (as their own sketch showed)
  const k = Math.min(1, u * 1.2);
  if (k > 0.1) { g.fillStyle = '#2A1C12'; g.fillRect(cx - 34, cy - 8, 68, 16); }
  if (k > 0.45) { g.fillStyle = '#B23A2E'; g.beginPath(); g.arc(cx, cy - 92, 22, 0, 7); g.fill(); }
  if (k > 0.8) { g.strokeStyle = '#B23A2E'; g.lineWidth = 4; g.beginPath(); g.moveTo(cx + 40, cy - 92); g.quadraticCurveTo(cx + 120, cy - 60, cx + 90, cy - 10); g.stroke(); g.font = `700 34px ${CHALK_FONT}`; g.fillStyle = '#B23A2E'; g.fillText('higher?', cx + 140, cy - 40); }
  g.fillStyle = '#2A1C12'; g.font = `700 30px ${CHALK_FONT}`; g.fillText('March 1870', 256, 600);
});

// ---------- calendar on the bridge ----------
export const calTex = (year: number) => memoTex('cal' + year, 384, 448, (g) => {
  g.fillStyle = '#F4EBD6'; g.fillRect(0, 0, 384, 448);
  g.fillStyle = '#8C2F2F'; g.fillRect(0, 0, 384, 110);
  g.fillStyle = '#F4EBD6'; g.textAlign = 'center'; g.textBaseline = 'middle'; fitText(g, 'CALENDAR', 192, 58, 320, 54);
  g.fillStyle = '#2A1C12'; fitText(g, String(year), 192, 270, 340, 170);
  g.strokeStyle = LINE; g.lineWidth = 10; g.strokeRect(5, 5, 374, 438);
});

// ---------- angry letters ----------
export const letterTex = (word: string) => memoTex('letter' + word, 512, 320, (g) => {
  g.fillStyle = '#F2E6CC'; g.fillRect(0, 0, 512, 320);
  g.strokeStyle = 'rgba(0,0,0,0.25)'; g.lineWidth = 4; g.beginPath(); g.moveTo(0, 0); g.lineTo(256, 150); g.lineTo(512, 0); g.stroke();
  g.strokeStyle = LINE; g.lineWidth = 12; g.strokeRect(6, 6, 500, 308);
  g.fillStyle = '#A3271F'; g.textAlign = 'center'; g.textBaseline = 'middle';
  g.save(); g.translate(256, 200); g.rotate(-0.08); fitText(g, word, 0, 0, 440, 96, 900, SIGN_FONT); g.restore();
});

// ---------- ground textures ----------
export const grassTex = () => memoTex('grass', 512, 512, (g) => {
  g.fillStyle = '#6f9a55'; g.fillRect(0, 0, 512, 512);
  for (let i = 0; i < 2600; i++) { g.fillStyle = `rgba(${40 + (i % 50)},${90 + (i % 60)},${30 + (i % 30)},0.35)`; g.fillRect((i * 97.13) % 512, (i * 53.71) % 512, 2, 7); }
  for (let i = 0; i < 300; i++) { g.fillStyle = `rgba(230,220,140,0.25)`; g.fillRect((i * 31.7) % 512, (i * 71.3) % 512, 3, 3); }
}, [1, 1]);
export const fieldTex = () => memoTex('field', 1024, 1024, (g) => {
  const cols = ['#7d8f4d', '#5f7d43', '#8f7a4b', '#6c8a4a', '#a28b52', '#58733f'];
  for (let i = 0; i < 16; i++) { g.fillStyle = cols[(i * 7) % cols.length]; g.fillRect(0, i * 64, 1024, 64); }
  for (let i = 0; i < 16; i++) for (let k = 0; k < 40; k++) { g.fillStyle = 'rgba(40,30,20,0.12)'; g.fillRect(0, i * 64 + k * 1.6, 1024, 0.8); }
  g.fillStyle = 'rgba(60,80,40,0.6)'; for (let i = 0; i < 16; i++) g.fillRect(0, i * 64, 1024, 3);
  for (let x = 0; x < 1024; x += 256) { g.fillRect(x, 0, 4, 1024); }
}, [1, 1]);
export const waterTex = () => memoTex('water', 512, 512, (g) => {
  g.fillStyle = '#ffffff'; g.fillRect(0, 0, 512, 512);
  for (let i = 0; i < 420; i++) {
    g.strokeStyle = `rgba(255,255,255,0.0)`;
    g.fillStyle = i % 3 ? 'rgba(220,235,240,0.55)' : 'rgba(170,195,205,0.5)';
    g.beginPath(); g.ellipse((i * 137.1) % 512, (i * 71.9) % 512, 18 + (i % 5) * 6, 1.6, 0, 0, 7); g.fill();
  }
}, [1, 1]);
export const brickTex = () => memoTex('brick', 512, 256, (g) => {
  g.fillStyle = '#9a5a3e'; g.fillRect(0, 0, 512, 256);
  for (let r = 0; r < 8; r++) for (let c = 0; c < 9; c++) {
    const x = c * 64 - (r % 2) * 32, y = r * 32;
    g.fillStyle = ['#a8603f', '#94523a', '#b06a48', '#8b4c35'][(r * 3 + c) % 4]; g.fillRect(x + 3, y + 3, 58, 26);
  }
}, [1, 1]);

// Optional: the face features alone (no head fill, no outline, no hair or hat) on a transparent 256x256 body-space
// canvas centred on the head, for projecting onto a 3D head. Same drawFace as the cards, so the face kit and acting carry over.
const faceCache = new Map<string, THREE.CanvasTexture>();
export const faceTexture = (s: CharSpec) => {
  const n = { ...s, look: q(s.look ?? 0) };
  const key = JSON.stringify(n);
  const hit = faceCache.get(key); if (hit) return hit;
  if (faceCache.size > 20) { for (const v of faceCache.values()) v.dispose(); faceCache.clear(); }
  const c = document.createElement('canvas'); c.width = 512; c.height = 512;
  const g = c.getContext('2d')!; g.scale(2, 2); g.translate(0, 16); // head centre (128,112) -> canvas centre
  const prevLook = LOOK; LOOK = 'locked'; LINE = LINE_LOCKED; CUR = n;
  g.lineCap = 'round'; g.lineJoin = 'round'; g.strokeStyle = LINE;
  try { drawFace(g, n, 128, 112, 0); } finally { LINE = LINE_BASE; LOOK = prevLook; }
  const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 8;
  faceCache.set(key, tex); return tex;
};
