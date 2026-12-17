// Painted textures for the medieval short: ground, thatch, daub, stone, timber, and the in-world signs that carry the story.
import { memoTex, liveTex, fitText, SIGN_FONT, LINE, headPath } from './draw';

const rr = (i: number) => { const x = Math.sin(i * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x); };
const F = SIGN_FONT;
const INK = '#160C0E';

export const glowTex = () => memoTex('glow', 128, 128, (g) => {
  const gr = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.25, 'rgba(255,255,255,0.45)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = gr; g.fillRect(0, 0, 128, 128);
});
export const puffTex = () => memoTex('puff', 128, 128, (g) => {
  const gr = g.createRadialGradient(56, 54, 4, 64, 64, 60);
  gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.7, 'rgba(240,240,240,0.92)'); gr.addColorStop(0.86, 'rgba(150,150,160,0.75)'); gr.addColorStop(1, 'rgba(150,150,160,0)');
  g.fillStyle = gr; g.beginPath(); g.arc(64, 64, 62, 0, 7); g.fill();
});
export const flameTex = (ph: number) => liveTex('flame' + ph, 64, 128, (g) => {
  const w = 1 + 0.12 * Math.sin(ph * 1.7);
  const gr = g.createLinearGradient(0, 128, 0, 0);
  gr.addColorStop(0, '#FFF2B0'); gr.addColorStop(0.45, '#FFB040'); gr.addColorStop(1, 'rgba(230,80,20,0.0)');
  g.fillStyle = gr; g.beginPath(); g.moveTo(32 - 24 * w, 118); g.quadraticCurveTo(32 - 30 * w, 60, 32 + 6 * Math.sin(ph), 4); g.quadraticCurveTo(32 + 28 * w, 60, 32 + 24 * w, 118); g.closePath(); g.fill();
  g.fillStyle = 'rgba(255,255,230,0.9)'; g.beginPath(); g.ellipse(32, 98, 10 * w, 18, 0, 0, 7); g.fill();
});
export const moonTex = () => memoTex('moon', 256, 256, (g) => {
  const gr = g.createRadialGradient(128, 128, 40, 128, 128, 128); gr.addColorStop(0, 'rgba(220,230,255,0.55)'); gr.addColorStop(1, 'rgba(220,230,255,0)');
  g.fillStyle = gr; g.fillRect(0, 0, 256, 256);
  g.fillStyle = '#F4F1E2'; g.beginPath(); g.arc(128, 128, 46, 0, 7); g.fill();
  g.fillStyle = 'rgba(180,176,160,0.5)'; for (const [x, y, r] of [[112, 116, 9], [142, 140, 7], [130, 104, 5]]) { g.beginPath(); g.arc(x, y, r, 0, 7); g.fill(); }
});
export const starTex = () => memoTex('stars', 1024, 512, (g) => {
  g.clearRect(0, 0, 1024, 512);
  for (let i = 0; i < 260; i++) { g.fillStyle = `rgba(255,255,240,${0.4 + rr(i) * 0.6})`; g.beginPath(); g.arc(rr(i + 1) * 1024, rr(i + 2) * 512, 0.8 + rr(i + 3) * 1.8, 0, 7); g.fill(); }
});

// ---------- ground ----------
export const grassTex = () => memoTex('grassM', 512, 512, (g) => {
  g.fillStyle = '#86A85A'; g.fillRect(0, 0, 512, 512);
  for (let i = 0; i < 1100; i++) { g.fillStyle = `rgba(${rr(i) > 0.5 ? '60,100,40' : '180,205,110'},${0.12 + rr(i + 1) * 0.16})`; g.fillRect(rr(i + 2) * 512, rr(i + 3) * 512, 3, 8 + rr(i + 4) * 8); }
  for (let i = 0; i < 40; i++) { g.fillStyle = ['#F2E8D0', '#F2C94C', '#D88AB0'][i % 3]; g.beginPath(); g.arc(rr(i + 90) * 512, rr(i + 91) * 512, 2.5, 0, 7); g.fill(); }
}, [30, 30]);
export const dirtTex = (rep: [number, number] = [20, 2]) => memoTex('dirt' + rep, 512, 512, (g) => {
  g.fillStyle = '#9A7A52'; g.fillRect(0, 0, 512, 512);
  for (let i = 0; i < 1600; i++) { g.fillStyle = `rgba(${rr(i) > 0.5 ? '70,48,28' : '200,170,120'},${0.08 + rr(i + 1) * 0.12})`; g.beginPath(); g.arc(rr(i + 2) * 512, rr(i + 3) * 512, 1 + rr(i + 4) * 4, 0, 7); g.fill(); }
  g.strokeStyle = 'rgba(70,46,24,0.25)'; g.lineWidth = 6; for (const y of [150, 360]) { g.beginPath(); g.moveTo(0, y); for (let x = 0; x <= 512; x += 32) g.lineTo(x, y + Math.sin(x * 0.03) * 6); g.stroke(); }
}, rep);
export const floorDirtTex = () => memoTex('floordirt', 512, 512, (g) => {
  g.fillStyle = '#6E5236'; g.fillRect(0, 0, 512, 512);
  for (let i = 0; i < 1400; i++) { g.fillStyle = `rgba(${rr(i) > 0.5 ? '40,26,14' : '170,140,96'},${0.08 + rr(i + 1) * 0.1})`; g.beginPath(); g.arc(rr(i + 2) * 512, rr(i + 3) * 512, 1 + rr(i + 4) * 5, 0, 7); g.fill(); }
  g.strokeStyle = 'rgba(220,190,110,0.5)'; g.lineWidth = 2; for (let i = 0; i < 120; i++) { const x = rr(i + 500) * 512, y = rr(i + 600) * 512, a = rr(i + 700) * 6; g.beginPath(); g.moveTo(x, y); g.lineTo(x + Math.cos(a) * 18, y + Math.sin(a) * 18); g.stroke(); }
}, [3, 3]);
export const cobbleTex = (bump = false) => memoTex('cobble' + bump, 512, 512, (g) => {
  g.fillStyle = bump ? '#202020' : '#5E5650'; g.fillRect(0, 0, 512, 512);
  for (let r = 0; r < 16; r++) for (let c = 0; c < 17; c++) {
    const x = c * 32 - (r % 2) * 16 + (rr(r * 17 + c) - 0.5) * 6, y = r * 32 + (rr(r * 31 + c) - 0.5) * 6;
    const k = 0.75 + rr(r * 7 + c * 3) * 0.4;
    g.fillStyle = bump ? `rgb(${Math.round(150 * k)},${Math.round(150 * k)},${Math.round(150 * k)})` : `rgb(${Math.round(160 * k)},${Math.round(148 * k)},${Math.round(132 * k)})`;
    g.beginPath(); g.ellipse(x + 16, y + 16, 13, 12, rr(r + c) * 3, 0, 7); g.fill();
    if (!bump) { g.fillStyle = 'rgba(255,240,220,0.12)'; g.beginPath(); g.ellipse(x + 13, y + 12, 7, 5, 0, 0, 7); g.fill(); }
  }
}, [12, 12]);

// ---------- buildings ----------
export const thatchTex = (bump = false) => memoTex('thatch' + bump, 512, 512, (g) => {
  g.fillStyle = bump ? '#808080' : '#B8924A'; g.fillRect(0, 0, 512, 512);
  for (let i = 0; i < 2600; i++) {
    const x = rr(i) * 512, y = rr(i + 1) * 512, l = 20 + rr(i + 2) * 40;
    g.strokeStyle = bump ? `rgba(${rr(i + 3) > 0.5 ? '230,230,230' : '30,30,30'},0.5)` : `rgba(${rr(i + 3) > 0.5 ? '235,205,130' : '110,80,34'},${0.25 + rr(i + 4) * 0.35})`;
    g.lineWidth = 1.5 + rr(i + 5) * 1.5; g.beginPath(); g.moveTo(x, y); g.lineTo(x + (rr(i + 6) - 0.5) * 6, y + l); g.stroke();
  }
  for (let y = 0; y < 512; y += 64) { g.fillStyle = bump ? 'rgba(0,0,0,0.5)' : 'rgba(70,48,20,0.35)'; g.fillRect(0, y + 58, 512, 6); }
}, [3, 2]);
export const daubTex = (col: string, bump = false) => memoTex('daub' + col + bump, 512, 512, (g) => {
  g.fillStyle = bump ? '#808080' : col; g.fillRect(0, 0, 512, 512);
  for (let i = 0; i < 1800; i++) { g.fillStyle = bump ? `rgba(${rr(i) > 0.5 ? '255,255,255' : '0,0,0'},0.12)` : `rgba(${rr(i) > 0.5 ? '255,240,210' : '90,64,36'},${0.04 + rr(i + 9) * 0.07})`; g.beginPath(); g.arc(rr(i + 1) * 512, rr(i + 2) * 512, 2 + rr(i + 3) * 12, 0, 7); g.fill(); }
  // cracks
  g.strokeStyle = bump ? 'rgba(0,0,0,0.6)' : 'rgba(80,56,30,0.45)'; g.lineWidth = 2;
  for (let i = 0; i < 14; i++) { let x = rr(i + 300) * 512, y = rr(i + 301) * 512; g.beginPath(); g.moveTo(x, y); for (let k = 0; k < 6; k++) { x += (rr(i * 9 + k) - 0.5) * 40; y += rr(i * 7 + k) * 26; g.lineTo(x, y); } g.stroke(); }
}, [2, 1]);
export const stoneTex = (col: string, bump = false, rep: [number, number] = [4, 3]) => memoTex('stone' + col + bump + rep, 512, 512, (g) => {
  g.fillStyle = bump ? '#202020' : '#4A4440'; g.fillRect(0, 0, 512, 512);
  const n = parseInt(col.slice(1), 16), R = n >> 16, G = (n >> 8) & 255, Bc = n & 255;
  for (let r = 0; r < 8; r++) {
    let x = -(r % 2) * 40;
    while (x < 512) {
      const w = 60 + rr(r * 31 + x) * 50, k = 0.8 + rr(r * 13 + x * 3) * 0.32;
      g.fillStyle = bump ? `rgb(${Math.round(170 * k)},${Math.round(170 * k)},${Math.round(170 * k)})` : `rgb(${Math.round(R * k)},${Math.round(G * k)},${Math.round(Bc * k)})`;
      g.beginPath(); g.roundRect(x + 3, r * 64 + 3, w - 6, 58, 8); g.fill();
      if (!bump) { g.fillStyle = 'rgba(255,245,225,0.1)'; g.fillRect(x + 8, r * 64 + 8, w - 16, 10); }
      x += w;
    }
  }
}, rep);
export const timberTex = (plaster: string, bump = false) => memoTex('timber' + plaster + bump, 512, 512, (g) => {
  g.fillStyle = bump ? '#909090' : plaster; g.fillRect(0, 0, 512, 512);
  if (!bump) for (let i = 0; i < 900; i++) { g.fillStyle = `rgba(${rr(i) > 0.5 ? '255,250,235' : '120,100,70'},${0.03 + rr(i + 9) * 0.05})`; g.beginPath(); g.arc(rr(i + 1) * 512, rr(i + 2) * 512, 3 + rr(i + 3) * 10, 0, 7); g.fill(); }
  g.fillStyle = bump ? '#303030' : '#4A2E1A';
  for (const x of [0, 248, 496]) g.fillRect(x, 0, 18, 512);
  for (const y of [0, 248, 496]) g.fillRect(0, y, 512, 18);
  g.save(); g.lineWidth = 16; g.strokeStyle = bump ? '#303030' : '#4A2E1A';
  g.beginPath(); g.moveTo(10, 250); g.lineTo(250, 10); g.moveTo(260, 10); g.lineTo(500, 250); g.moveTo(10, 260); g.lineTo(250, 500); g.moveTo(260, 500); g.lineTo(500, 260); g.stroke(); g.restore();
});
export const plankTex = (col: string, rep: [number, number] = [1, 1]) => memoTex('plank' + col + rep, 512, 512, (g) => {
  const n = parseInt(col.slice(1), 16), R = n >> 16, G = (n >> 8) & 255, Bc = n & 255;
  for (let p = 0; p < 8; p++) {
    const k = 0.82 + rr(p * 7) * 0.3; g.fillStyle = `rgb(${Math.round(R * k)},${Math.round(G * k)},${Math.round(Bc * k)})`; g.fillRect(p * 64, 0, 64, 512);
    for (let i = 0; i < 18; i++) { g.strokeStyle = `rgba(40,18,6,${0.06 + rr(p * 40 + i) * 0.1})`; g.lineWidth = 1 + rr(i) * 1.5; const x0 = p * 64 + rr(p * 50 + i) * 64; g.beginPath(); g.moveTo(x0, 0); for (let y = 0; y <= 512; y += 32) g.lineTo(x0 + Math.sin(y * 0.01 + i) * 3, y); g.stroke(); }
    g.fillStyle = 'rgba(25,10,4,0.8)'; g.fillRect(p * 64, 0, 3, 512);
  }
}, rep);
export const wheatTex = () => memoTex('wheatRow', 512, 256, (g) => {
  g.clearRect(0, 0, 512, 256);
  for (let i = 0; i < 140; i++) {
    const x = rr(i) * 512, h = 150 + rr(i + 1) * 90, lean = (rr(i + 2) - 0.5) * 30;
    g.strokeStyle = `rgba(${170 + rr(i + 3) * 40},${130 + rr(i + 4) * 30},50,1)`; g.lineWidth = 3;
    g.beginPath(); g.moveTo(x, 256); g.quadraticCurveTo(x + lean * 0.3, 256 - h * 0.6, x + lean, 256 - h); g.stroke();
    g.fillStyle = rr(i + 5) > 0.5 ? '#E8B84A' : '#D9A23A'; g.beginPath(); g.ellipse(x + lean, 256 - h - 12, 6, 18, lean * 0.02, 0, 7); g.fill();
  }
});
export const doorTex = (col = '#6A4228') => memoTex('door' + col, 256, 512, (g) => {
  g.fillStyle = col; g.fillRect(0, 0, 256, 512);
  for (let p = 0; p < 4; p++) { g.fillStyle = `rgba(0,0,0,${0.05 + rr(p) * 0.12})`; g.fillRect(p * 64, 0, 64, 512); g.fillStyle = 'rgba(20,8,2,0.8)'; g.fillRect(p * 64, 0, 3, 512); }
  g.fillStyle = '#2A2422'; for (const y of [90, 400]) { g.fillRect(10, y, 236, 18); for (const x of [30, 120, 210]) { g.beginPath(); g.arc(x, y + 9, 6, 0, 7); g.fillStyle = '#5A5450'; g.fill(); g.fillStyle = '#2A2422'; } }
});

// ---------- the signs ----------
export const board = (g: CanvasRenderingContext2D, w: number, h: number, bg = '#D9B98A') => {
  g.fillStyle = bg; g.fillRect(0, 0, w, h);
  for (let i = 0; i < 30; i++) { g.fillStyle = `rgba(90,56,26,${0.05 + (i % 3) * 0.03})`; g.fillRect(0, (i * 41) % h, w, 3 + (i % 4)); }
  g.strokeStyle = '#4A2E1A'; g.lineWidth = Math.max(10, h * 0.05); g.strokeRect(g.lineWidth / 2, g.lineWidth / 2, w - g.lineWidth, h - g.lineWidth);
  g.fillStyle = '#3A3430'; for (const [x, y] of [[22, 22], [w - 22, 22], [22, h - 22], [w - 22, h - 22]]) { g.beginPath(); g.arc(x, y, 7, 0, 7); g.fill(); }
};
export const lines = (g: CanvasRenderingContext2D, L: string[], w: number, h: number, sizes: number[], ink = INK, top = 0.5) => {
  g.fillStyle = ink; g.textAlign = 'center'; g.textBaseline = 'middle';
  const tot = sizes.reduce((a, b) => a + b * 1.18, 0);
  let y = h * top - tot / 2;
  L.forEach((ln, i) => { y += sizes[i] * 0.59; fitText(g, ln, w / 2, y, w * 0.86, sizes[i], 800, F); y += sizes[i] * 0.59; });
};
export const plaqueTex = (L: string[], sizes: number[], w = 768, h = 384, bg?: string) => memoTex('pl' + L.join('|') + w + h + bg, w, h, (g) => { board(g, w, h, bg); lines(g, L, w, h, sizes); });
export const millSignTex = () => plaqueTex(["THE LORD'S MILL", 'THE ONLY MILL'], [96, 56], 900, 300);
export const tollTex = () => plaqueTex(['TOLL:', '1 SACK IN 16', 'GOES TO THE LORD'], [64, 92, 52], 640, 400, '#E6D2A6');
export const propertyTex = () => plaqueTex(['PROPERTY OF', 'THE MANOR'], [70, 88], 640, 300);
export const tagTex = () => memoTex('serftag', 384, 256, (g) => {
  g.fillStyle = '#E6D2A6'; g.beginPath(); g.moveTo(40, 30); g.lineTo(344, 30); g.lineTo(364, 128); g.lineTo(344, 226); g.lineTo(40, 226); g.lineTo(20, 128); g.closePath(); g.fill();
  g.strokeStyle = '#4A2E1A'; g.lineWidth = 10; g.stroke();
  g.fillStyle = '#4A2E1A'; g.beginPath(); g.arc(52, 128, 12, 0, 7); g.fill();
  g.fillStyle = INK; g.textAlign = 'center'; g.textBaseline = 'middle'; fitText(g, 'SERF', 200, 100, 260, 100, 800, F); fitText(g, '(SMALL)', 200, 178, 240, 52, 800, F);
});
export const signpostTex = () => memoTex('signpost', 768, 256, (g) => {
  g.fillStyle = '#C9A06A'; g.beginPath(); g.moveTo(10, 20); g.lineTo(640, 20); g.lineTo(756, 128); g.lineTo(640, 236); g.lineTo(10, 236); g.closePath(); g.fill();
  g.strokeStyle = '#4A2E1A'; g.lineWidth = 12; g.stroke();
  for (let i = 0; i < 12; i++) { g.fillStyle = `rgba(90,56,26,${0.06 + (i % 3) * 0.03})`; g.fillRect(14, 30 + i * 17, 620, 3); }
  g.fillStyle = INK; g.textAlign = 'center'; g.textBaseline = 'middle'; fitText(g, 'TOWN', 330, 92, 560, 92, 800, F); fitText(g, '40 MILES', 330, 182, 560, 70, 800, F);
});
export const milestoneTex = (n: string) => memoTex('mile' + n, 256, 320, (g) => {
  g.fillStyle = '#9A948A'; g.beginPath(); g.moveTo(10, 320); g.lineTo(10, 110); g.quadraticCurveTo(128, -40, 246, 110); g.lineTo(246, 320); g.closePath(); g.fill();
  g.strokeStyle = '#3A3430'; g.lineWidth = 8; g.stroke();
  g.fillStyle = '#2A2420'; g.textAlign = 'center'; g.textBaseline = 'middle'; fitText(g, n, 128, 150, 200, 120, 800, F); fitText(g, 'MILES', 128, 250, 200, 50, 800, F);
});
export const charterTex = () => memoTex('charter', 1024, 820, (g) => {
  g.fillStyle = '#B8B0A0'; g.fillRect(0, 0, 1024, 820);
  for (let i = 0; i < 900; i++) { g.fillStyle = `rgba(${rr(i) > 0.5 ? '255,250,240' : '60,54,48'},${0.04 + rr(i + 1) * 0.07})`; g.beginPath(); g.arc(rr(i + 2) * 1024, rr(i + 3) * 820, 2 + rr(i + 4) * 9, 0, 7); g.fill(); }
  g.strokeStyle = '#4A443E'; g.lineWidth = 18; g.strokeRect(20, 20, 984, 780); g.lineWidth = 5; g.strokeRect(46, 46, 932, 728);
  g.fillStyle = '#2A2420'; g.textAlign = 'center'; g.textBaseline = 'middle';
  fitText(g, 'TOWN CHARTER', 512, 130, 820, 96, 800, F);
  g.fillStyle = '#5A3A2A'; g.fillRect(262, 196, 500, 6);
  g.fillStyle = '#2A2420';
  fitText(g, 'ANY SERF WHO LIVES', 512, 290, 860, 74, 800, F);
  fitText(g, 'WITHIN THESE WALLS', 512, 380, 860, 74, 800, F);
  g.fillStyle = '#8A2A1E'; fitText(g, '1 YEAR + 1 DAY', 512, 500, 880, 112, 800, F);
  g.fillStyle = '#2A2420'; fitText(g, 'UNCAUGHT', 512, 610, 860, 70, 800, F);
  fitText(g, 'IS FREE.', 512, 700, 860, 84, 800, F);
});
export const wantedTex = () => memoTex('wanted', 512, 700, (g) => {
  g.fillStyle = '#EFE0B8'; g.fillRect(0, 0, 512, 700);
  for (let i = 0; i < 60; i++) { g.fillStyle = `rgba(150,100,40,${0.05 + rr(i) * 0.08})`; g.beginPath(); g.arc(rr(i + 1) * 512, rr(i + 2) * 700, 8 + rr(i + 3) * 20, 0, 7); g.fill(); }
  g.fillStyle = INK; g.textAlign = 'center'; g.textBaseline = 'middle';
  fitText(g, 'WANTED', 256, 80, 440, 104, 800, F);
  // a crude drawing of you: bean head in a yellow hood, a mud smudge
  g.fillStyle = '#E3A72F'; g.strokeStyle = INK; g.lineWidth = 8; g.beginPath(); g.arc(256, 300, 118, 0, 7); g.fill(); g.stroke();
  g.fillStyle = '#FCF9F4'; g.beginPath(); g.ellipse(256, 312, 82, 90, 0, 0, 7); g.fill(); g.stroke();
  g.fillStyle = 'rgba(70,50,30,0.5)'; g.beginPath(); g.arc(214, 340, 18, 0, 7); g.fill();
  g.fillStyle = INK; for (const x of [224, 290]) { g.beginPath(); g.ellipse(x, 296, 9, 13, 0, 0, 7); g.fill(); }
  g.lineWidth = 6; g.beginPath(); g.moveTo(232, 356); g.quadraticCurveTo(258, 366, 282, 352); g.stroke();
  fitText(g, 'MUD BOY', 256, 492, 440, 84, 800, F);
  fitText(g, 'RETURN TO THE MANOR', 256, 572, 440, 38, 800, F);
  g.fillStyle = '#8A2A1E'; fitText(g, 'REWARD: 1 CABBAGE', 256, 636, 440, 40, 800, F);
});
export const bakerSignTex = () => memoTex('bakersign', 512, 512, (g) => {
  g.clearRect(0, 0, 512, 512);
  // a gilded pretzel on a hanging board
  g.fillStyle = '#2A4A6A'; g.strokeStyle = INK; g.lineWidth = 12; g.beginPath(); g.roundRect(26, 40, 460, 440, 40); g.fill(); g.stroke();
  g.strokeStyle = '#E8B84A'; g.lineWidth = 34; g.lineCap = 'round';
  g.beginPath(); g.moveTo(150, 360); g.bezierCurveTo(40, 200, 200, 90, 256, 230); g.bezierCurveTo(312, 90, 472, 200, 362, 360); g.stroke();
  g.beginPath(); g.moveTo(160, 330); g.lineTo(352, 250); g.moveTo(352, 330); g.lineTo(160, 250); g.stroke();
  g.fillStyle = '#F2E2B8'; g.textAlign = 'center'; g.textBaseline = 'middle'; fitText(g, 'BAKER', 256, 430, 380, 64, 800, F);
});
export const bannerTex = () => memoTex('banner', 128, 256, (g) => {
  g.fillStyle = '#8A1E2E'; g.beginPath(); g.moveTo(0, 0); g.lineTo(128, 0); g.lineTo(128, 256); g.lineTo(64, 210); g.lineTo(0, 256); g.closePath(); g.fill();
  g.fillStyle = '#E8B84A'; g.beginPath(); g.moveTo(64, 50); g.lineTo(98, 90); g.lineTo(64, 130); g.lineTo(30, 90); g.closePath(); g.fill();
});
// the bills: a long parchment that unrolls along the ground at the lens
export const billsTex = () => memoTex('bills', 512, 2048, (g) => {
  g.fillStyle = '#F1E2BE'; g.fillRect(0, 0, 512, 2048);
  for (let i = 0; i < 120; i++) { g.fillStyle = `rgba(150,100,40,${0.04 + rr(i) * 0.07})`; g.beginPath(); g.arc(rr(i + 1) * 512, rr(i + 2) * 2048, 8 + rr(i + 3) * 18, 0, 7); g.fill(); }
  g.fillStyle = INK; g.textAlign = 'center'; g.textBaseline = 'middle';
  fitText(g, 'BILLS', 256, 110, 420, 110, 800, F);
  const items = ['MILL TOLL', 'OVEN TOLL', 'BEST COW', 'WEDDING FEE', 'TAX ON SALT', 'FOREST FEE', 'COURT FINE', 'TITHE: 1/10', 'BRIDGE TOLL', 'MORE...'];
  items.forEach((it, i) => { g.fillStyle = INK; fitText(g, it, 256, 260 + i * 172, 440, 62, 800, F); g.fillStyle = 'rgba(60,30,10,0.4)'; g.fillRect(60, 320 + i * 172, 392, 4); });
});
export const sackTex = (mark: boolean) => memoTex('sack' + mark, 256, 256, (g) => {
  g.fillStyle = '#C9AE7A'; g.fillRect(0, 0, 256, 256);
  g.strokeStyle = 'rgba(90,64,30,0.25)'; g.lineWidth = 2; for (let i = 0; i < 256; i += 6) { g.beginPath(); g.moveTo(i, 0); g.lineTo(i, 256); g.stroke(); g.beginPath(); g.moveTo(0, i); g.lineTo(256, i); g.stroke(); }
  if (mark) { g.fillStyle = '#8A1E2E'; g.textAlign = 'center'; g.textBaseline = 'middle'; fitText(g, 'LORD', 128, 128, 200, 70, 800, F); }
});
export const ribbonTex = () => memoTex('ribbon', 256, 128, (g) => {
  g.fillStyle = '#2A5ABA'; g.beginPath(); g.roundRect(6, 20, 244, 88, 12); g.fill(); g.strokeStyle = INK; g.lineWidth = 6; g.stroke();
  g.fillStyle = '#F2E2B8'; g.textAlign = 'center'; g.textBaseline = 'middle'; fitText(g, 'BEST COW', 128, 66, 220, 50, 800, F);
});

// ---------- living things painted flat (more detailed than the people) ----------
// the baby (you, aged one day), in the locked look but dressed properly for 1300: a mustard linen coif (your hood's colour)
// with a lace frill and a bow under the chin, linen swaddling bands, a russet wool blanket with a woven border and fringe,
// a carved wooden rattle in one mitten, and the manor's parchment tag tied on with string, red wax seal and all.
// eyes: 'half' | 'ring' | 'line'; kick 0..1; wave 0..3
export const babyTex = (eyes: string, kick: number, wave = 0) => liveTex('baby2' + eyes + kick + wave, 1024, 1280, (g) => {
  g.clearRect(0, 0, 1024, 1280);
  g.lineJoin = 'round'; g.lineCap = 'round';
  const OL = '#160C0E', W = 18;
  const ink = (w = W) => { g.strokeStyle = OL; g.lineWidth = w; };
  const heavy = (path: () => void, w = W) => { g.save(); g.translate(2.5, 5); path(); ink(w * 0.85); g.stroke(); g.restore(); path(); ink(w); g.stroke(); };
  // feet kicking out of the bottom of the blanket, in little knitted socks
  for (const k of [-1, 1]) {
    const up = kick * (k > 0 ? 26 : 10);
    g.save(); g.translate(512 + k * 96 + k * kick * 18, 1196 - up); g.rotate(k * (0.25 + kick * 0.2));
    g.fillStyle = '#E3A72F'; g.beginPath(); g.ellipse(0, 0, 46, 30, 0, 0, 7); g.fill(); ink(12); g.stroke();
    g.strokeStyle = 'rgba(90,50,10,0.45)'; g.lineWidth = 4; for (const d of [-18, 0, 18]) { g.beginPath(); g.moveTo(d, -22); g.lineTo(d, 22); g.stroke(); }
    g.restore();
  }
  // the linen bundle
  const bundle = () => { g.beginPath(); g.ellipse(512, 800, 270, 400, 0, 0, 7); };
  bundle(); g.fillStyle = '#F1E8D6'; g.fill();
  g.save(); bundle(); g.clip();
  // swaddling bands: linen strips wound diagonally, each with a shadowed edge and a stitched hem
  for (let i = 0; i < 7; i++) {
    const y0 = 560 + i * 92, dir = i % 2 ? 1 : -1;
    g.save(); g.translate(512, y0); g.rotate(dir * 0.32);
    g.fillStyle = i % 2 ? '#E6DAC0' : '#EFE5CF'; g.fillRect(-400, -46, 800, 92);
    g.fillStyle = 'rgba(120,96,60,0.22)'; g.fillRect(-400, 30, 800, 16);
    g.strokeStyle = 'rgba(120,90,50,0.5)'; g.lineWidth = 3; g.setLineDash([12, 10]); g.beginPath(); g.moveTo(-400, -34); g.lineTo(400, -34); g.stroke(); g.setLineDash([]);
    ink(6); g.beginPath(); g.moveTo(-400, 46); g.lineTo(400, 46); g.stroke();
    g.restore();
  }
  // the russet wool blanket wrapped round the lower half, with a mustard woven border and a fringe
  g.fillStyle = '#9A4430';
  g.beginPath(); g.moveTo(200, 860); g.quadraticCurveTo(512, 760, 840, 880); g.lineTo(840, 1240); g.lineTo(180, 1240); g.closePath(); g.fill();
  g.strokeStyle = 'rgba(60,20,10,0.25)'; g.lineWidth = 3; for (let y = 880; y < 1240; y += 14) { g.beginPath(); g.moveTo(180, y); g.lineTo(840, y + 8); g.stroke(); }
  g.fillStyle = 'rgba(255,220,170,0.12)'; g.beginPath(); g.ellipse(400, 980, 120, 60, -0.3, 0, 7); g.fill();
  g.restore();
  // blanket fold line + woven border (drawn over the clip so its outline is clean)
  const fold = () => { g.beginPath(); g.moveTo(232, 872); g.quadraticCurveTo(512, 770, 806, 888); };
  g.save(); bundle(); g.clip();
  g.strokeStyle = '#E3A72F'; g.lineWidth = 34; fold(); g.stroke();
  g.strokeStyle = '#7A2A1E'; g.lineWidth = 6; g.setLineDash([16, 14]); fold(); g.stroke(); g.setLineDash([]);
  for (let k = 0; k < 9; k++) { const u = k / 8, x = 250 + u * 540, y = 880 - Math.sin(u * Math.PI) * 92 + 26; g.strokeStyle = '#E3A72F'; g.lineWidth = 6; g.beginPath(); g.moveTo(x, y); g.lineTo(x - 4, y + 30); g.stroke(); }
  g.restore();
  ink(9); fold(); g.stroke();
  heavy(bundle, W);
  // the manor's tag: parchment on a string, a red stamp and a wax seal
  g.strokeStyle = '#6B4A2E'; g.lineWidth = 7; g.beginPath(); g.moveTo(300, 690); g.quadraticCurveTo(470, 760, 560, 900); g.stroke();
  g.beginPath(); g.moveTo(724, 690); g.quadraticCurveTo(640, 780, 600, 900); g.stroke();
  g.save(); g.translate(560, 1010); g.rotate(-0.1);
  g.fillStyle = '#F2E2BC'; g.beginPath(); g.moveTo(-190, -110); g.lineTo(170, -120); g.lineTo(190, 110); g.lineTo(-180, 118); g.closePath(); g.fill(); ink(12); g.stroke();
  g.fillStyle = 'rgba(150,100,40,0.15)'; for (let i = 0; i < 8; i++) { g.beginPath(); g.arc(-150 + i * 42, -80 + (i % 3) * 70, 14, 0, 7); g.fill(); }
  g.save(); g.rotate(-0.06); g.strokeStyle = '#B3261E'; g.lineWidth = 9; g.beginPath(); g.roundRect(-160, -84, 300, 160, 16); g.stroke();
  g.fillStyle = '#B3261E'; g.textAlign = 'center'; g.textBaseline = 'middle'; fitText(g, 'PROPERTY OF', -10, -36, 270, 46, 800, F); fitText(g, 'THE MANOR', -10, 30, 280, 62, 800, F); g.restore();
  g.fillStyle = '#A01E1E'; g.beginPath(); for (let i = 0; i <= 12; i++) { const a = (i / 12) * Math.PI * 2, r = 38 + (i % 2) * 6; g.lineTo(150 + Math.cos(a) * r, 92 + Math.sin(a) * r); } g.closePath(); g.fill(); ink(8); g.stroke();
  g.fillStyle = '#D24A3A'; g.beginPath(); g.arc(150, 92, 22, 0, 7); g.fill();
  g.fillStyle = '#7A1414'; g.font = `800 26px ${F}`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('M', 150, 93);
  g.restore();
  // mittened hands up at the chin; the right one grips a carved wooden rattle
  const wv = [0, 1, 0, -1][wave % 4];
  g.save(); g.translate(330, 600 + wv * 6); g.fillStyle = '#F1E8D6'; g.beginPath(); g.ellipse(0, 0, 50, 44, 0.3, 0, 7); g.fill(); ink(12); g.stroke(); g.restore();
  g.save(); g.translate(712, 590 - wv * 8); g.rotate(0.5 + wv * 0.25);
  g.fillStyle = '#B07A43'; ink(10); g.beginPath(); g.roundRect(-10, -170, 20, 150, 8); g.fill(); g.stroke();
  g.fillStyle = '#C98A4E'; g.beginPath(); g.arc(0, -190, 44, 0, 7); g.fill(); g.stroke();
  g.strokeStyle = '#7A4A22'; g.lineWidth = 5; g.beginPath(); g.arc(0, -190, 26, 0, 7); g.stroke(); g.beginPath(); g.moveTo(-44, -190); g.lineTo(44, -190); g.stroke();
  g.fillStyle = '#E3A72F'; for (const a of [-0.7, 0.7]) { g.beginPath(); g.arc(Math.cos(a - 1.57) * 48, -190 + Math.sin(a - 1.57) * 48, 9, 0, 7); g.fill(); ink(4); g.stroke(); }
  g.restore();
  g.save(); g.translate(712, 600 - wv * 8); g.fillStyle = '#F1E8D6'; g.beginPath(); g.ellipse(0, 0, 50, 44, -0.3, 0, 7); g.fill(); ink(12); g.stroke(); g.restore();
  // the head: an egg, flat off-white with a soft grey falloff toward the jaw
  const hs = { headShape: 'egg', headTilt: 0.05 } as never;
  const hx = 512, hy = 370, hr = 188;
  headPath(g, hs, hx, hy, hr); g.fillStyle = '#FCF9F4'; g.fill();
  g.save(); headPath(g, hs, hx, hy, hr); g.clip();
  const sh = g.createRadialGradient(hx - 0.12 * hr, hy - 0.32 * hr, 0.78 * hr, hx - 0.12 * hr, hy - 0.32 * hr, 1.32 * hr);
  sh.addColorStop(0, 'rgba(226,214,212,0)'); sh.addColorStop(1, 'rgba(214,200,200,1)'); g.fillStyle = sh; g.fillRect(hx - 2 * hr, hy - 2 * hr, 4 * hr, 4 * hr);
  g.fillStyle = 'rgba(232,128,110,0.32)'; for (const x of [hx - 112, hx + 112]) { g.beginPath(); g.ellipse(x, hy + 70, 40, 28, 0, 0, 7); g.fill(); }
  g.restore();
  heavy(() => headPath(g, hs, hx, hy, hr), 19);
  // the coif: mustard linen over the crown and down the cheeks, a centre seam, a lace frill round the face
  const coif = () => { g.beginPath(); g.moveTo(hx - 205, hy + 130); g.bezierCurveTo(hx - 250, hy - 120, hx - 150, hy - 250, hx, hy - 255); g.bezierCurveTo(hx + 150, hy - 250, hx + 250, hy - 120, hx + 205, hy + 130);
    g.quadraticCurveTo(hx + 168, hy + 150, hx + 150, hy + 120); g.bezierCurveTo(hx + 170, hy - 40, hx + 120, hy - 150, hx, hy - 152); g.bezierCurveTo(hx - 120, hy - 150, hx - 170, hy - 40, hx - 150, hy + 120); g.quadraticCurveTo(hx - 168, hy + 150, hx - 205, hy + 130); g.closePath(); };
  coif(); g.fillStyle = '#E3A72F'; g.fill();
  g.save(); coif(); g.clip(); g.fillStyle = 'rgba(140,80,10,0.22)'; g.beginPath(); g.ellipse(hx + 170, hy, 90, 260, 0, 0, 7); g.fill();
  g.strokeStyle = 'rgba(255,240,190,0.5)'; g.lineWidth = 8; g.beginPath(); g.arc(hx - 40, hy - 150, 150, 3.5, 4.5); g.stroke(); g.restore();
  g.strokeStyle = '#9A6A14'; g.lineWidth = 5; g.setLineDash([14, 10]); g.beginPath(); g.moveTo(hx, hy - 252); g.lineTo(hx, hy - 160); g.stroke();
  g.beginPath(); g.moveTo(hx - 190, hy + 40); g.bezierCurveTo(hx - 200, hy - 140, hx - 120, hy - 215, hx, hy - 218); g.bezierCurveTo(hx + 120, hy - 215, hx + 200, hy - 140, hx + 190, hy + 40); g.stroke(); g.setLineDash([]);
  heavy(coif, 16);
  // lace frill: little cream scallops along the face opening
  for (let i = 0; i <= 22; i++) {
    const u = i / 22, a = Math.PI * (1.05 + 0.9 * u);
    const x = hx + Math.cos(a) * 158 * (1 + 0.04 * Math.sin(u * 9)), y = hy - 10 + Math.sin(a) * 148 + (Math.abs(u - 0.5) > 0.4 ? 30 : 0);
    g.fillStyle = '#FBF6EA'; g.beginPath(); g.arc(x, y, 17, 0, 7); g.fill(); ink(6); g.stroke();
  }
  // a curl of hair peeking out
  ink(9); g.beginPath(); g.moveTo(hx - 18, hy - 140); g.bezierCurveTo(hx - 40, hy - 110, hx + 10, hy - 90, hx + 6, hy - 118); g.stroke();
  // the chin ties and the bow
  g.fillStyle = '#E3A72F';
  for (const k of [-1, 1]) { g.beginPath(); g.moveTo(hx + k * 160, hy + 130); g.quadraticCurveTo(hx + k * 80, hy + 200, hx + k * 14, hy + 206); g.lineTo(hx + k * 14, hy + 226); g.quadraticCurveTo(hx + k * 90, hy + 220, hx + k * 186, hy + 140); g.closePath(); g.fill(); ink(9); g.stroke(); }
  for (const k of [-1, 1]) { g.beginPath(); g.moveTo(hx, hy + 214); g.quadraticCurveTo(hx + k * 70, hy + 160, hx + k * 76, hy + 222); g.quadraticCurveTo(hx + k * 66, hy + 262, hx, hy + 214); g.fill(); ink(9); g.stroke(); }
  for (const k of [-1, 1]) { g.beginPath(); g.moveTo(hx, hy + 218); g.quadraticCurveTo(hx + k * 24, hy + 270, hx + k * 44, hy + 300); g.lineTo(hx + k * 62, hy + 288); g.quadraticCurveTo(hx + k * 30, hy + 260, hx + k * 12, hy + 220); g.fill(); ink(7); g.stroke(); }
  g.fillStyle = '#C98A1E'; g.beginPath(); g.arc(hx, hy + 218, 16, 0, 7); g.fill(); ink(8); g.stroke();
  // the face kit: tapered brows, eyes hanging under them, a small leaf mouth
  const ey = hy - 20, ex = [hx - 62, hx + 62];
  g.fillStyle = OL; g.strokeStyle = OL;
  for (const x of ex) {
    const k = x < hx ? -1 : 1, by = eyes === 'ring' ? ey - 62 : ey - 36;
    g.beginPath(); g.moveTo(x - 34, by + 6 + (eyes === 'ring' ? -6 : 0) * k); g.quadraticCurveTo(x, by - 10, x + 34, by + 6 - (eyes === 'ring' ? -6 : 0) * k); g.quadraticCurveTo(x, by + 8, x - 34, by + 6); g.fill(); ink(5); g.stroke();
    if (eyes === 'ring') { g.fillStyle = '#fff'; ink(9); g.beginPath(); g.arc(x, ey, 36, 0, 7); g.fill(); g.stroke(); g.fillStyle = OL; g.beginPath(); g.arc(x + k * 3, ey + 2, 12, 0, 7); g.fill(); }
    else if (eyes === 'line') { ink(11); g.beginPath(); g.moveTo(x - 26, ey - 6); g.lineTo(x + 26, ey - 6); g.stroke(); }
    else { g.fillStyle = OL; g.beginPath(); g.ellipse(x, ey - 14, 22, 30, 0, 0, Math.PI); g.fill(); g.fillStyle = '#fff'; g.beginPath(); g.arc(x - 6, ey - 2, 5, 0, 7); g.fill(); g.fillStyle = OL; }
  }
  if (eyes === 'ring') { g.fillStyle = '#5a1f2a'; ink(9); g.beginPath(); g.ellipse(hx, hy + 92, 20, 26, 0, 0, 7); g.fill(); g.stroke(); }
  else { g.fillStyle = OL; g.beginPath(); g.moveTo(hx - 26, hy + 86); g.quadraticCurveTo(hx, hy + 108, hx + 26, hy + 86); g.quadraticCurveTo(hx, hy + 96, hx - 26, hy + 86); g.fill(); ink(6); g.stroke(); }
});
// the cow: walk phase 0..3, face 'calm' | 'sad'
export const cowTex = (ph: number, sad: boolean) => liveTex('cow' + ph + sad, 768, 512, (g) => {
  g.clearRect(0, 0, 768, 512); g.lineJoin = 'round'; g.lineCap = 'round'; g.strokeStyle = INK;
  const legs = [[230, 0], [290, 2], [500, 1], [560, 3]];
  for (const [x, k] of legs) { const a = Math.sin((ph + k) * Math.PI / 2) * 0.25; g.lineWidth = 26; g.strokeStyle = INK; g.beginPath(); g.moveTo(x, 300); g.lineTo(x + Math.sin(a) * 110, 300 + Math.cos(a) * 160); g.stroke(); g.lineWidth = 16; g.strokeStyle = '#F4EEE2'; g.beginPath(); g.moveTo(x, 300); g.lineTo(x + Math.sin(a) * 104, 300 + Math.cos(a) * 150); g.stroke(); }
  g.strokeStyle = INK;
  // tail
  g.lineWidth = 8; g.beginPath(); g.moveTo(640, 220); g.quadraticCurveTo(700, 260, 690, 340); g.stroke(); g.fillStyle = INK; g.beginPath(); g.ellipse(690, 350, 10, 18, 0, 0, 7); g.fill();
  // body
  g.fillStyle = '#F4EEE2'; g.lineWidth = 12; g.beginPath(); g.roundRect(190, 160, 460, 190, 90); g.fill(); g.stroke();
  g.fillStyle = '#3A2A22'; for (const [x, y, rx, ry] of [[300, 210, 60, 40], [470, 280, 70, 46], [580, 200, 40, 34]]) { g.beginPath(); g.ellipse(x, y, rx, ry, 0.3, 0, 7); g.fill(); }
  // udder
  g.fillStyle = '#F2A8B0'; g.lineWidth = 8; g.beginPath(); g.ellipse(470, 352, 40, 22, 0, 0, Math.PI); g.fill(); g.stroke();
  // head
  g.fillStyle = '#F4EEE2'; g.lineWidth = 12; g.beginPath(); g.ellipse(150, 200, 92, 84, -0.2, 0, 7); g.fill(); g.stroke();
  g.fillStyle = '#F2B8B0'; g.beginPath(); g.ellipse(110, 250, 66, 44, -0.2, 0, 7); g.fill(); g.stroke();
  g.fillStyle = INK; for (const x of [88, 128]) { g.beginPath(); g.ellipse(x, 252, 8, 11, 0, 0, 7); g.fill(); }
  // horns, ears
  g.fillStyle = '#EFE2C0'; g.lineWidth = 8; for (const [x, a] of [[130, -0.5], [196, 0.4]]) { g.save(); g.translate(x, 128); g.rotate(a); g.beginPath(); g.ellipse(0, -22, 12, 28, 0, 0, 7); g.fill(); g.stroke(); g.restore(); }
  g.fillStyle = '#3A2A22'; g.beginPath(); g.ellipse(232, 168, 38, 18, 0.5, 0, 7); g.fill(); g.stroke();
  // eyes: half-lidded and calm, or sad with tilted brows and a tear
  g.fillStyle = INK;
  for (const x of [130, 186]) {
    g.beginPath(); g.ellipse(x, 178, 10, 13, 0, 0, Math.PI); g.fill();
    g.lineWidth = 8; g.beginPath(); if (sad) { g.moveTo(x - 16, x < 150 ? 156 : 166); g.lineTo(x + 16, x < 150 ? 166 : 156); } else { g.moveTo(x - 16, 164); g.quadraticCurveTo(x, 158, x + 16, 164); } g.stroke();
  }
  if (sad) { g.fillStyle = '#7AC0F0'; g.beginPath(); g.moveTo(186, 196); g.quadraticCurveTo(176, 218, 186, 226); g.quadraticCurveTo(196, 218, 186, 196); g.fill(); }
  // bell
  g.fillStyle = '#C9A04A'; g.lineWidth = 6; g.beginPath(); g.arc(196, 292, 18, 0, 7); g.fill(); g.stroke();
});
// the steward's horse: walk phase 0..3
export const horseTex = (ph: number) => liveTex('horse' + ph, 768, 640, (g) => {
  g.clearRect(0, 0, 768, 640); g.lineJoin = 'round'; g.lineCap = 'round'; g.strokeStyle = INK;
  const legs = [[250, 0], [300, 2], [520, 1], [570, 3]];
  for (const [x, k] of legs) { const a = Math.sin((ph + k) * Math.PI / 2) * 0.3; g.lineWidth = 24; g.strokeStyle = INK; g.beginPath(); g.moveTo(x, 380); g.lineTo(x + Math.sin(a) * 190, 380 + Math.cos(a) * 230); g.stroke(); g.lineWidth = 14; g.strokeStyle = '#7A4A2A'; g.beginPath(); g.moveTo(x, 380); g.lineTo(x + Math.sin(a) * 184, 380 + Math.cos(a) * 220); g.stroke(); }
  g.strokeStyle = INK;
  g.fillStyle = '#2A1A12'; g.lineWidth = 10; g.beginPath(); g.moveTo(640, 290); g.quadraticCurveTo(730, 330, 700, 450); g.quadraticCurveTo(670, 380, 640, 330); g.fill(); g.stroke();
  g.fillStyle = '#8A5432'; g.lineWidth = 12; g.beginPath(); g.roundRect(210, 250, 450, 180, 90); g.fill(); g.stroke();
  // neck and head
  g.beginPath(); g.moveTo(250, 290); g.quadraticCurveTo(170, 200, 160, 110); g.lineTo(250, 90); g.quadraticCurveTo(300, 200, 330, 270); g.closePath(); g.fill(); g.stroke();
  g.beginPath(); g.ellipse(150, 120, 60, 44, -0.6, 0, 7); g.fill(); g.stroke();
  g.fillStyle = '#5A3420'; g.beginPath(); g.ellipse(112, 156, 30, 24, -0.6, 0, 7); g.fill(); g.stroke();
  g.fillStyle = '#2A1A12'; g.beginPath(); g.moveTo(250, 90); g.quadraticCurveTo(300, 150, 320, 260); g.lineTo(290, 250); g.quadraticCurveTo(270, 160, 220, 100); g.closePath(); g.fill();
  g.fillStyle = INK; g.beginPath(); g.ellipse(166, 104, 8, 10, 0, 0, 7); g.fill();
  g.fillStyle = '#8A5432'; g.lineWidth = 8; g.beginPath(); g.moveTo(200, 76); g.lineTo(214, 40); g.lineTo(226, 84); g.fill(); g.stroke();
  // purple saddle cloth with gold trim (the steward's colours)
  g.fillStyle = '#5A2E6A'; g.lineWidth = 8; g.beginPath(); g.roundRect(330, 240, 180, 120, 20); g.fill(); g.stroke();
  g.fillStyle = '#E0B040'; g.fillRect(336, 340, 168, 12);
});

// ---------- the tally wall: twelve month columns, marks in fives ----------
export const TALLY_W = 2048, TALLY_H = 900;
export const tallyTex = (n: number) => liveTex('tally' + n, TALLY_W, TALLY_H, (g) => {
  g.clearRect(0, 0, TALLY_W, TALLY_H);
  const colW = TALLY_W / 12;
  g.lineCap = 'round';
  let left = n;
  for (let m = 0; m < 12 && left > 0; m++) {
    const days = m === 11 ? 36 : 30;  // the last column ends on the extra day: 11 x 30 + 36 = 366
    const here = Math.min(days, left); left -= here;
    const x0 = m * colW + colW * 0.14;
    g.fillStyle = 'rgba(28,20,18,0.9)'; g.textAlign = 'center'; g.textBaseline = 'middle';
    fitText(g, String(m + 1), m * colW + colW / 2, 62, colW * 0.8, 64, 800, F);
    for (let d = 0; d < here; d++) {
      const grp = Math.floor(d / 5), k = d % 5, row = grp;
      const y0 = 118 + row * 96;
      g.strokeStyle = 'rgba(30,22,20,0.92)'; g.lineWidth = 9 + rr(m * 40 + d) * 3;
      if (k < 4) {
        const x = x0 + k * colW * 0.17 + (rr(m * 70 + d) - 0.5) * 6;
        g.beginPath(); g.moveTo(x, y0 + (rr(d + m) - 0.5) * 6); g.lineTo(x + (rr(d * 3 + m) - 0.5) * 8, y0 + 74); g.stroke();
      } else {
        g.beginPath(); g.moveTo(x0 - 14, y0 + 60); g.lineTo(x0 + colW * 0.58, y0 + 12); g.stroke();
      }
    }
  }
});
export const _u = [LINE];
