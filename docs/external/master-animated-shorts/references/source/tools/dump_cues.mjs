// node tools/dump_cues.mjs -> voice/cues.json: the cuts, word anchors and length from src/cues.ts, for tools/mix.py.
// Run it again after any change to words.json or the cuts, so the sound follows the picture.
import { buildSync } from 'esbuild';
import fs from 'node:fs';
buildSync({ entryPoints: ['src/cues.ts'], bundle: true, format: 'esm', platform: 'node', outfile: 'out/_cues.mjs', loader: { '.json': 'json' }, logLevel: 'error' });
const C = await import('../out/_cues.mjs?' + Date.now());
fs.mkdirSync('voice', { recursive: true });
fs.writeFileSync('voice/cues.json', JSON.stringify({ duration: C.DURATION, fps: C.FPS, cuts: C.CUTS(), anchors: C.T, todOf: C.CUTS().map((_, i) => C.todOf(i + 1)) }, null, 1));
console.log('cuts', C.CUTS().map((x) => x.toFixed(2)).join(' '), ' duration', C.DURATION);
