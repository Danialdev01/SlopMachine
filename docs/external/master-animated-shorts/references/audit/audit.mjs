// node tools/audit.mjs [from] [to]  -> out/audit.jsonl (one line per frame), summary to stdout
// Picture-based overlap audit: see src/audit.tsx.
import path from 'node:path';
import fs from 'node:fs';
import os from 'node:os';
import { bundle } from '@remotion/bundler';
import { selectComposition, renderFrames } from '@remotion/renderer';

const root = path.resolve(import.meta.dirname, '..');
const serveUrl = await bundle({ entryPoint: path.join(root, 'src/index.ts') });
const inputProps = { noAudio: true, noCaptions: true, audit: true };
const composition = await selectComposition({ serveUrl, id: process.env.COMP || 'Film', inputProps, chromiumOptions: { gl: 'angle' } });
const a = Number(process.argv[2] ?? 0), b = Number(process.argv[3] ?? composition.durationInFrames - 1);
const outFile = path.join(root, process.env.AUDIT_OUT || 'out/audit.jsonl');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'audit-'));
const rows = new Map();
await renderFrames({
  serveUrl, composition, inputProps, imageFormat: 'jpeg', jpegQuality: 10, outputDir: tmp, frameRange: [a, b],
  concurrency: Number(process.env.CONC || 4), chromiumOptions: { gl: 'angle' }, timeoutInMilliseconds: 180000,
  onStart: () => {}, onFrameUpdate: () => {},
  onBrowserLog: (l) => { if (l.text.startsWith('AUDIT ')) { const r = JSON.parse(l.text.slice(6)); rows.set(r.f, r); } },
});
fs.rmSync(tmp, { recursive: true, force: true });
const list = [...rows.values()].sort((x, y) => x.f - y.f);
fs.writeFileSync(outFile, list.map((r) => JSON.stringify(r)).join('\n'));
const bad = list.filter((r) => r.hits.length || r.pairs.length);
console.log(`${list.length} frames audited (${b - a + 1} asked), ${bad.length} with overlaps -> ${outFile}`);
