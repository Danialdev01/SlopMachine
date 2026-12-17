import React, { useEffect, useState } from 'react';
import { AbsoluteFill, Audio, staticFile, useCurrentFrame, delayRender, continueRender, getInputProps } from 'remotion';
import { ThreeCanvas } from '@remotion/three';
import { loadFont as loadInter } from '@remotion/google-fonts/Inter';
import { loadFont as loadCaveat } from '@remotion/google-fonts/Caveat';
import { loadFont as loadOpenSans } from '@remotion/google-fonts/OpenSans';
import { Scene } from './Scene';
import { FPS, T, camAt, clamp, shotStart, povOf, shotNo, tri } from './cues';
import words from './words.json';

const inter = loadInter('normal', { weights: ['700', '900'] });
const caveat = loadCaveat('normal', { weights: ['700'] });
const openSans = loadOpenSans('normal', { weights: ['700', '800'] });

// one word at a time, just below the middle
const Captions: React.FC<{ t: number }> = ({ t }) => {
  const W = words as { w: string; s: number; e: number }[];
  let i = -1;
  for (let k = 0; k < W.length; k++) { if (W[k].s <= t + 0.02) i = k; else break; }
  if (i < 0) return null;
  const nextS = i + 1 < W.length ? W[i + 1].s : W[i].e + 0.3;
  if (t > Math.min(W[i].e + 0.35, nextS)) return null;
  const pop = Math.min(1, (t - W[i].s + 0.02) / 0.07);
  return (
    <div style={{ position: 'absolute', left: 40, right: 40, top: 1150, textAlign: 'center' }}>
      <span style={{
        display: 'inline-block', transform: `scale(${0.82 + 0.18 * pop})`,
        fontFamily: inter.fontFamily, fontWeight: 900, fontSize: 66, lineHeight: 1.1, color: '#fff',
        WebkitTextStroke: '11px #000', paintOrder: 'stroke fill', textShadow: '0 4px 12px rgba(0,0,0,0.45)',
      }}>{W[i].w.replace(/[.,!?]+$/, '')}</span>
    </div>
  );
};

// white comic speed lines when the camera moves fast
const SpeedLines: React.FC<{ t: number }> = ({ t }) => {
  if (povOf(t)) return null;
  if (shotStart(t) !== shotStart(t + 1 / FPS) || shotStart(t) !== shotStart(t - 1 / FPS)) return null;
  const a = camAt(t), b = camAt(t + 1 / FPS);
  const v = Math.hypot(b.p[0] - a.p[0], b.p[1] - a.p[1], b.p[2] - a.p[2]) * FPS;
  const o = clamp((v - 8) / 6) * 0.4;
  if (o <= 0.01) return null;
  const lines = Array.from({ length: 28 }, (_, i) => {
    const an = (i / 28) * Math.PI * 2 + Math.sin(i * 7.3) * 0.1;
    const r0 = 560 + ((i * 97 + Math.floor(t * 20) * 31) % 200), len = 260 + ((i * 53) % 220);
    return <line key={i} x1={540 + Math.cos(an) * r0} y1={960 + Math.sin(an) * r0 * 1.4} x2={540 + Math.cos(an) * (r0 + len)} y2={960 + Math.sin(an) * (r0 + len) * 1.4} stroke="white" strokeWidth={6 + (i % 3) * 3} strokeLinecap="round" />;
  });
  return <svg width={1080} height={1920} style={{ position: 'absolute', opacity: o }}>{lines}</svg>;
};

// the German sniper scope: a round field, a dark tube edge, three heavy posts (left, right, and a pointed one from below)
const CX = 540, CY = 900, R = 500;
const Scope: React.FC<{ t: number }> = ({ t }) => {
  const n = shotNo(t);
  const kick = n === 20 && t >= T.bullet ? Math.exp(-(t - T.bullet) * 6) : 0;
  const flash = n === 20 ? tri(t, T.bullet - 0.02, T.bullet + 0.02, T.bullet + 0.18) : 0;
  return (
    <svg width={1080} height={1920} style={{ position: 'absolute' }}>
      <defs>
        <radialGradient id="tube" cx={CX} cy={CY} r={R} gradientUnits="userSpaceOnUse">
          <stop offset="0.86" stopColor="#000" stopOpacity="0" /><stop offset="0.97" stopColor="#000" stopOpacity="0.75" /><stop offset="1" stopColor="#000" stopOpacity="1" />
        </radialGradient>
        <mask id="hole"><rect width="1080" height="1920" fill="white" /><circle cx={CX} cy={CY} r={R} fill="black" /></mask>
      </defs>
      <circle cx={CX} cy={CY} r={R} fill="url(#tube)" />
      <rect width="1080" height="1920" fill="#050506" mask="url(#hole)" />
      <circle cx={CX} cy={CY} r={R + 2} fill="none" stroke="#1A1A1C" strokeWidth={10} />
      <circle cx={CX} cy={CY} r={R - 6} fill="none" stroke="rgba(120,140,170,0.25)" strokeWidth={3} />
      <g fill="#060606" transform={`translate(0 ${-kick * 60})`}>
        <rect x={CX - R} y={CY - 7} width={R - 70} height={14} />
        <rect x={CX + 70} y={CY - 7} width={R - 70} height={14} />
        <path d={`M ${CX - 13} ${CY + R} L ${CX - 13} ${CY + 60} L ${CX} ${CY + 4} L ${CX + 13} ${CY + 60} L ${CX + 13} ${CY + R} Z`} />
      </g>
      {flash > 0 && <rect width="1080" height="1920" fill="#FFE8C0" opacity={flash * 0.5} />}
    </svg>
  );
};
// the scout's brass spyglass: a smaller round field in a brass ring
const Spy: React.FC = () => (
  <svg width={1080} height={1920} style={{ position: 'absolute' }}>
    <defs>
      <radialGradient id="edge" cx={CX} cy={CY} r={470} gradientUnits="userSpaceOnUse">
        <stop offset="0.8" stopColor="#000" stopOpacity="0" /><stop offset="0.96" stopColor="#1A1206" stopOpacity="0.6" /><stop offset="1" stopColor="#000" stopOpacity="1" />
      </radialGradient>
      <linearGradient id="brass" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#FFE6A0" /><stop offset="0.45" stopColor="#B88A3A" /><stop offset="0.7" stopColor="#6A4A18" /><stop offset="1" stopColor="#D8B060" /></linearGradient>
      <mask id="spyhole"><rect width="1080" height="1920" fill="white" /><circle cx={CX} cy={CY} r={470} fill="black" /></mask>
    </defs>
    <circle cx={CX} cy={CY} r={470} fill="url(#edge)" />
    <rect width="1080" height="1920" fill="#0A0806" mask="url(#spyhole)" />
    <circle cx={CX} cy={CY} r={488} fill="none" stroke="url(#brass)" strokeWidth={36} />
    <circle cx={CX} cy={CY} r={470} fill="none" stroke="#2A1A08" strokeWidth={4} />
    <circle cx={CX} cy={CY} r={507} fill="none" stroke="#3A2810" strokeWidth={3} />
  </svg>
);

export const Video: React.FC = () => {
  const frame = useCurrentFrame();
  const t = frame / FPS;
  const [handle] = useState(() => delayRender('fonts'));
  const [ready, setReady] = useState(false);
  useEffect(() => {
    Promise.all([inter.waitUntilDone(), caveat.waitUntilDone(), openSans.waitUntilDone(), document.fonts.ready]).then(() => { setReady(true); continueRender(handle); });
  }, [handle]);
  const props = getInputProps() as { noCaptions?: boolean; noAudio?: boolean };
  const pov = povOf(t);
  return (
    <AbsoluteFill style={{ backgroundColor: '#10141c' }}>
      {ready && (
        <ThreeCanvas width={1080} height={1920} dpr={1} gl={{ antialias: false, preserveDrawingBuffer: true }} camera={{ fov: 40, position: [0, 2, 6] }} shadows>
          <Scene t={t} frame={frame} />
        </ThreeCanvas>
      )}
      {pov === 'scope' && <Scope t={t} />}
      {pov === 'spy' && <Spy />}
      <SpeedLines t={t} />
      {!props.noCaptions && <Captions t={t} />}
      {!props.noAudio && <Audio src={staticFile('mix.wav')} />}
    </AbsoluteFill>
  );
};
