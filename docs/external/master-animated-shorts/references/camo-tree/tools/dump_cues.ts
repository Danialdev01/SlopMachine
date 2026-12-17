// npx tsx tools/dump_cues.ts  -> ../voice/cues.json: the word anchors, cut times and duration the picture uses, for tools/mix.py
import fs from 'node:fs';
import path from 'node:path';
import { T, CUTS_T, DURATION, sawStrokes, povOf, shotNo } from '../src/cues';

const cuts = CUTS_T();
const pov: Record<number, string | null> = {};
for (let n = 1; n <= cuts.length; n++) pov[n] = povOf(cuts[n - 1] + 0.05);
const out = { T, cuts, dur: DURATION, saw: sawStrokes(), pov, check: shotNo(cuts[5] + 0.01) };
const dst = path.resolve(import.meta.dirname, '../../voice/cues.json');
fs.writeFileSync(dst, JSON.stringify(out, null, 1));
console.log('wrote', dst, 'shots', cuts.length, 'dur', DURATION);
