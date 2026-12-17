// node tools/stills.mjs <tag> <shot> [shot...] -> out/<tag>_<shot>.jpg (bundles once)
import path from 'node:path';
import { bundle } from '@remotion/bundler';
import { selectComposition, renderStill } from '@remotion/renderer';
const [tag, ...shots] = process.argv.slice(2);
const root = path.resolve(import.meta.dirname, '..');
const serveUrl = await bundle({ entryPoint: path.join(root, 'src/index.ts') });
for (const shot of shots) {
  const inputProps = { shot };
  const composition = await selectComposition({ serveUrl, id: 'EnvLab', inputProps, chromiumOptions: { gl: 'angle' } });
  const output = path.join(root, 'out', `${tag}_${shot}.jpg`);
  const t0 = Date.now();
  await renderStill({ serveUrl, composition, frame: 0, output, inputProps, imageFormat: 'jpeg', jpegQuality: 92, chromiumOptions: { gl: 'angle' }, timeoutInMilliseconds: 240000,
    onBrowserLog: (l) => { if (l.type === 'error' || l.type === 'warning') console.log('[browser]', l.text.slice(0, 400)); } });
  console.log('wrote', output, ((Date.now() - t0) / 1000).toFixed(1) + 's');
}
