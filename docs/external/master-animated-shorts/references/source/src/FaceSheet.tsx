// The locked face kit: every mood in the kit with its exact pose values, painted straight
// from draw.ts. Render: npx remotion still src/FaceSheet.tsx Faces out/face_kit.jpg
import React, { useEffect, useRef, useState } from 'react';
import { AbsoluteFill, Composition, delayRender, continueRender, registerRoot } from 'remotion';
import { loadFont as loadInter } from '@remotion/google-fonts/Inter';
import { drawChar, setLook, CharSpec } from './draw';
import { SAILOR, KEEPER } from './chars';
const inter = loadInter('normal', { weights: ['700', '900'] });
type M = [string, CharSpec, Partial<CharSpec>];
export const MOODS: M[] = [
  ['Smug', SAILOR, { eyes: 'half', mouth: 'smirk', brow: 0.25, look: 0.45, headRot: -0.16, headDY: -2, turn: 0.15 }],
  ['Proud', SAILOR, { eyes: 'half', mouth: 'grin', brow: -0.25, look: 0.25, headRot: 0.22, headDY: -4 }],
  ['Devious', SAILOR, { eyes: 'half', mouth: 'teeth', brow: 0.55, look: 0.1, headRot: -0.12, headDY: 5, turn: -0.05 }],
  ['Greedy', SAILOR, { eyes: 'dot', mouth: 'grin', brow: 0.35, look: -0.7, headRot: -0.24, headDY: 7, turn: -0.3 }],
  ['Gloating laugh', SAILOR, { eyes: 'arc', mouth: 'open', brow: -0.2, look: 0, headRot: -0.28, headDY: -6 }],
  ['Worried', SAILOR, { eyes: 'dot', mouth: 'line', brow: -0.45, look: -0.85, turn: -0.3, headRot: 0.14, headDY: 4 }],
  ['Alarm', SAILOR, { eyes: 'ring', mouth: 'o', brow: -0.4, look: -0.8, turn: -0.25, headRot: -0.1, headDY: -4 }],
  ['Shock', SAILOR, { eyes: 'ring', mouth: 'open', brow: -0.7, sweat: true, look: -0.6, turn: -0.15, headRot: -0.3, headDY: -6 }],
  ['Gulp', SAILOR, { eyes: 'dot', mouth: 'squiggle', brow: -0.55, look: -0.8, turn: -0.25, headRot: 0.12, headDY: 6 }],
  ['Rage', SAILOR, { eyes: 'half', mouth: 'teeth', brow: 0.65, steam: true, headRot: -0.22, headDY: 3 }],
  ['Brave', SAILOR, { eyes: 'half', mouth: 'line', brow: 0.4, look: 0.3, headRot: -0.2, headDY: -5 }],
  ['In love', SAILOR, { eyes: 'arc', mouth: 'grin', blush: true, brow: 0, headRot: 0.26, headDY: -3 }],
  ['Defeated', KEEPER, { eyes: 'half', mouth: 'line', brow: -0.55, headRot: 0.26, headDY: 8 }],
  ['Tender', KEEPER, { eyes: 'arc', mouth: 'smile', brow: -0.15, look: -0.5, turn: -0.25, headRot: 0.2, headDY: 3 }],
  ['Beaming', KEEPER, { eyes: 'dot', mouth: 'grin', brow: -0.35, look: 0.35, turn: 0.15, headRot: -0.14, headDY: -3, blush: true }],
  ['Belly laugh', KEEPER, { eyes: 'shut', mouth: 'open', brow: -0.3, headRot: -0.22, headDY: -5, blush: true }],
  ['Suspicion', KEEPER, { eyes: 'dot', mouth: 'line', brow: 0.15, look: 0.85, turn: 0.35, headRot: -0.04 }],
  ['Scowl', KEEPER, { eyes: 'half', mouth: 'squiggle', brow: 0.6, look: 0.8, turn: 0.3, headRot: 0.16, headDY: 5 }],
  ['Outrage', KEEPER, { eyes: 'ring', mouth: 'open', brow: -0.6, look: 0.6, turn: 0.2, headRot: -0.26, headDY: -6 }],
  ['Greed (sparkle)*', SAILOR, { eyes: 'sparkle', mouth: 'grin', brow: -0.2, headRot: 0.16 }],
  ['Wink*', SAILOR, { eyes: 'wedge', mouth: 'smirk', brow: 0.1, headRot: -0.16 }],
];
const X = 330, Y = 300, S = 1.5;
const Cell: React.FC<{ m: M; ready: boolean }> = ({ m: [name, base, p], ready }) => {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    if (!ready || !ref.current) return;
    setLook('locked', false);
    const g = ref.current.getContext('2d')!;
    g.clearRect(0, 0, X * S, Y * S); g.save(); g.scale(S, S); g.translate(37, 68);
    drawChar(g, { ...base, propR: 'none', propL: 'none', armL: 0.2, armR: 0.2, ...p }); g.restore();
  }, [ready]);
  const v = [`eyes ${p.eyes}  mouth ${p.mouth}`, `brow ${p.brow}  headRot ${p.headRot} (${Math.round((p.headRot ?? 0) * 57.3)}°)`, [p.look ? `look ${p.look}` : '', p.turn ? `turn ${p.turn}` : '', p.headDY ? `headDY ${p.headDY}` : ''].filter(Boolean).join('  ')];
  return (
    <div style={{ width: 340, textAlign: 'center', fontFamily: inter.fontFamily, color: '#2a221a' }}>
      <canvas ref={ref} width={X * S} height={Y * S} style={{ width: X, height: Y }} />
      <div style={{ fontWeight: 900, fontSize: 26 }}>{name}</div>
      {v.map((x, i) => <div key={i} style={{ fontWeight: 700, fontSize: 14, color: '#6a5a48', minHeight: 18 }}>{x}</div>)}
    </div>
  );
};
const Faces: React.FC = () => {
  const [h] = useState(() => delayRender('fonts')); const [ready, set] = useState(false);
  useEffect(() => { Promise.all([inter.waitUntilDone(), document.fonts.ready]).then(() => { set(true); requestAnimationFrame(() => requestAnimationFrame(() => continueRender(h))); }); }, [h]);
  return (
    <AbsoluteFill style={{ background: '#EFE6D4', padding: 20, display: 'flex', flexDirection: 'row', flexWrap: 'wrap', alignContent: 'flex-start', justifyContent: 'center' }}>
      {MOODS.map((m) => <Cell key={m[0]} m={m} ready={ready} />)}
      <div style={{ width: 2300, textAlign: 'center', fontFamily: inter.fontFamily, fontWeight: 700, fontSize: 18, color: '#6a5a48', marginTop: 8 }}>Values are the face kit's (see references/acting/ACTING.md). * = painted in the kit, rarely used.</div>
    </AbsoluteFill>
  );
};
registerRoot(() => <Composition id="Faces" component={Faces} durationInFrames={1} fps={30} width={2440} height={1290} />);
