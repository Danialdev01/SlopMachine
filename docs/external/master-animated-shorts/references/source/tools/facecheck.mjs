// node tools/facecheck.mjs [lead-id-prefix ...]   (default: every character)
// Reads the acting in src/cast.ts frame by frame (no rendering) and checks it against the locked face rules:
//   LEAK   a face on screen for 1 frame: a gap between two time windows let the base face flash through
//   FLAP   a mouth that changes more than 6 times in a second: that character must be making a sound you can hear in the mix
//   STILL  a lead whose head stays within 3 degrees for a whole shot
// Then prints the hold lengths and head tilts, so a twitchy or frozen performance shows up as numbers.
import { buildSync } from 'esbuild';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
const lead = process.argv.slice(2);
buildSync({ stdin: { contents: "export { castAt } from './src/cast'; export { DURATION, FPS, camAt } from './src/cues';", resolveDir: process.cwd(), loader: 'ts' }, bundle: true, format: 'esm', platform: 'node', outfile: 'out/_cast.mjs', loader: { '.json': 'json' }, logLevel: 'error' });
const C = await import(pathToFileURL(path.resolve('out/_cast.mjs')).href);
const N = Math.round(C.DURATION * C.FPS), tracks = new Map();
for (let f = 0; f < N; f++) {
  const t = f / C.FPS;
  for (const a of C.castAt(t, C.camAt(t).p)) {
    if (lead.length && !lead.some((p) => a.id.startsWith(p))) continue;
    if (!tracks.has(a.id)) tracks.set(a.id, []);
    tracks.get(a.id).push({ f, face: a.spec.eyes + '/' + a.spec.mouth, mouth: a.spec.mouth, rot: (a.spec.headRot ?? 0) * 57.2958, lie: a.lie });
  }
}
const q = (a, p) => { const s = [...a].sort((x, y) => x - y); return s[Math.floor((s.length - 1) * p)]; };
const holds = [], tilts = []; let bad = 0;
for (const [id, tr] of tracks) {
  const runs = [];
  for (const x of tr) { const r = runs.at(-1); if (r && r.face === x.face) r.n++; else runs.push({ face: x.face, f: x.f, n: 1 }); tilts.push(Math.abs(x.rot)); }
  let flap = 0;
  for (let i = 0; i < tr.length; i++) { let n = 0; for (let k = i + 1; k < Math.min(tr.length, i + 30); k++) if (tr[k].mouth !== tr[k - 1].mouth) n++; flap = Math.max(flap, n); }
  if (flap > 6) console.log(`FLAP  ${id}: ${flap} mouth changes in a second (from f${tr[0].f}); is this character's own sound in the mix?`);
  else runs.forEach((r, i) => { if (r.n === 1 && i > 0 && i < runs.length - 1) { bad++; console.log(`LEAK  ${id} f${r.f}: ${runs[i - 1].face} -> ${r.face} (1 frame) -> ${runs[i + 1].face}`); } });
  const rots = tr.map((x) => x.rot);
  if (tr.length > 45 && !tr[0].lie && lead.length && Math.max(...rots) - Math.min(...rots) < 3) { bad++; console.log(`STILL ${id}: the head moves under 3 degrees over ${tr.length} frames`); }
  if (flap <= 6) holds.push(...runs.map((r) => r.n));
}
console.log(`holds (frames, flapping mouths left out): shortest tenth ${q(holds, 0.1)}, middle ${q(holds, 0.5)}, longest tenth ${q(holds, 0.9)}`);
console.log(`head tilt (degrees): middle ${q(tilts, 0.5).toFixed(0)}, top tenth ${q(tilts, 0.9).toFixed(0)}, biggest ${Math.max(...tilts).toFixed(0)}`);
console.log(bad ? `${bad} to fix` : 'no leaks or frozen heads');
