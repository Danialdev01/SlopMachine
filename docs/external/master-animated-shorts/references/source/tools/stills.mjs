// node tools/stills.mjs <prefix> <frame> [frame...]  -> out/stills/<prefix>_<frame>.jpg (bundles once)
import path from 'node:path';
import { bundle } from '@remotion/bundler';
import { selectComposition, renderStill } from '@remotion/renderer';

const [prefix, ...frames] = process.argv.slice(2);
const root = path.resolve(import.meta.dirname, '..');
const serveUrl = await bundle({ entryPoint: path.join(root, 'src/index.ts') });
const inputProps = { noAudio: true, noCaptions: process.env.CAPTIONS !== '1' };
const composition = await selectComposition({ serveUrl, id: process.env.COMP || 'Film', inputProps, chromiumOptions: { gl: 'angle' } });
for (const f of frames) {
  const output = path.join(root, 'out/stills', `${prefix}_${f}.jpg`);
  await renderStill({ serveUrl, composition, frame: Number(f), output, inputProps, imageFormat: 'jpeg', jpegQuality: 88, chromiumOptions: { gl: 'angle' }, timeoutInMilliseconds: 180000 });
  console.log('wrote', output);
}
