import React, { useEffect, useState } from 'react';
import { AbsoluteFill, Audio, staticFile, useCurrentFrame, delayRender, continueRender, getInputProps } from 'remotion';
import { ThreeCanvas } from '@remotion/three';
import { loadFont as loadInter } from '@remotion/google-fonts/Inter';
import { Scene } from './Scene';
import { FPS, camAt, clamp, shotStart } from './cues';
import words from './words.json';

const inter = loadInter('normal', { weights: ['700', '900'] });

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
      }}>{W[i].w.replace(/["“”]/g, '').replace(/[.,!?:;]+$/, '')}</span>
    </div>
  );
};

// white comic speed lines when the camera moves fast
const SpeedLines: React.FC<{ t: number }> = ({ t }) => {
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

export const Video: React.FC = () => {
  const frame = useCurrentFrame();
  const t = frame / FPS;
  const [handle] = useState(() => delayRender('fonts'));
  const [ready, setReady] = useState(false);
  useEffect(() => {
    Promise.all([inter.waitUntilDone(), document.fonts.ready]).then(() => { setReady(true); continueRender(handle); });
  }, [handle]);
  const props = getInputProps() as { noCaptions?: boolean; noAudio?: boolean };
  return (
    <AbsoluteFill style={{ backgroundColor: '#10141c' }}>
      {ready && (
        <ThreeCanvas width={1080} height={1920} dpr={1} gl={{ antialias: false, preserveDrawingBuffer: true }} camera={{ fov: 40, position: [0, 2, 6] }} shadows>
          <Scene t={t} frame={frame} />
        </ThreeCanvas>
      )}
      {!props.noCaptions && <Captions t={t} />}
      {!props.noAudio && <Audio src={staticFile('mix.wav')} />}
    </AbsoluteFill>
  );
};
