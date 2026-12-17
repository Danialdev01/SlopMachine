import {build} from 'esbuild';
import {existsSync, readFileSync, realpathSync} from 'node:fs';
import {dirname, join, resolve} from 'node:path';
import {fileURLToPath} from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const font = (pack, file) => readFileSync(join(root, 'node_modules/@fontsource', pack, 'files', file)).toString('base64');

/**
 * Builds the page in memory. The licensed kit is read from the folder in the request. Its files ask
 * for parts of its example film (`./cues`, `./cast`); those names are answered by our own modules.
 */
export async function bundle(folder) {
    const kit = realpathSync(folder);
    for (const file of ['draw.ts', 'lightkit.tsx', 'lookmotion.ts', 'nature.ts', 'envkit.tsx', 'lookworld.tsx', 'props.ts', 'rimcard.tsx'])
        if (!existsSync(join(kit, file))) throw Error(`The 3D kit is incomplete: ${file} is missing`);
    const out = await build({
        entryPoints: [join(root, 'engine/main.jsx')], bundle: true, write: false, format: 'iife', target: 'chrome120', jsx: 'automatic', minify: true,
        define: {'process.env.NODE_ENV': '"production"'}, nodePaths: [join(root, 'node_modules')], logLevel: 'silent', absWorkingDir: root,
        plugins: [{name: 'kit', setup(b) {
            b.onResolve({filter: /^kit\//}, a => ({path: ['.ts', '.tsx'].map(x => join(kit, a.path.slice(4) + x)).find(existsSync)}));
            b.onResolve({filter: /^\.\/(cues|cast)$/}, a => a.importer.startsWith(kit) ? {path: join(root, 'engine/shims', a.path.slice(2) + '.js')} : undefined);
            b.onResolve({filter: /^(remotion|@remotion\/.*)$/}, () => { throw Error('Remotion is not used'); });
            // Packages asked for by the kit come from this worker's own folder, never from folders above the kit.
            b.onResolve({filter: /^[@a-z]/}, a => a.importer.startsWith(kit) && !a.pluginData ? b.resolve(a.path, {resolveDir: root, kind: a.kind, pluginData: 1}) : undefined);
        }}],
    });
    const face = (name, weight, data) => `@font-face{font-family:"${name}";font-weight:${weight};src:url(data:font/woff2;base64,${data})}`;
    const css = face('Inter', 900, font('inter', 'inter-latin-900-normal.woff2')) + face('Open Sans', 700, font('open-sans', 'open-sans-latin-700-normal.woff2'))
        + face('Open Sans', 800, font('open-sans', 'open-sans-latin-800-normal.woff2')) + face('Open Sans', 900, font('open-sans', 'open-sans-latin-800-normal.woff2'));
    return `<!doctype html><meta charset="utf-8"><style>${css}html,body{margin:0;background:#10141c}</style><body><script>${out.outputFiles[0].text.replaceAll('</script', '<\\/script')}</script>`;
}
