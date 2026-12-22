#!/usr/bin/env node
/**
 * Builds the style catalog and preview covers from a checkout of doorlessai/explainer-video (MIT).
 * Run by hand when the pinned commit changes:
 *   node scripts/explainer-styles.mjs /path/to/explainer-video
 * The checkout needs `npm ci --ignore-scripts` (for three and playwright-core) and Chromium at CHROME_PATH or /usr/bin/chromium.
 * Each preview is a real 9:16 frame of the style's own demo, drawn offline at 1080x1920 and saved as 360x640 WebP.
 * Writes contracts/film/styles.v1.json, public/styles/<id>.webp and public/styles/LICENSE.txt.
 */
import {execFileSync} from 'node:child_process';
import {mkdirSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync} from 'node:fs';
import {createServer} from 'node:http';
import {extname, join, normalize} from 'node:path';

const source = process.argv[2] ?? process.exit(console.error('Usage: node scripts/explainer-styles.mjs <explainer-video checkout>') ?? 1);
const root = new URL('..', import.meta.url).pathname;
const commit = execFileSync('git', ['-C', source, 'rev-parse', 'HEAD'], {encoding: 'utf8'}).trim();
const clean = (s, max) => String(s ?? '').replace(/\s+/g, ' ').trim().slice(0, max);

const styles = readdirSync(join(source, 'styles'), {withFileTypes: true}).filter((d) => d.isDirectory()).map((d) => {
    const s = JSON.parse(readFileSync(join(source, 'styles', d.name, 'style.json'), 'utf8'));
    if (!/^[a-z0-9-]{1,32}$/.test(s.id) || s.id !== d.name) throw Error(`Bad style id ${s.id}`);
    const channel = s.benchmarkChannel?.name ? {name: clean(s.benchmarkChannel.name, 60), subscribers: clean(s.benchmarkChannel.subscribersDisplay, 12)} : null;
    return {
        id: s.id, collection: s.station, order: s.order, title: clean(s.titleEn, 80), tagline: clean(s.taglineEn, 200),
        palette: (s.palette ?? []).filter((c) => /^#[0-9A-Fa-f]{6}$/.test(c)).slice(0, 8),
        best_for: (s.bestForEn ?? []).map((b) => clean(b, 100)).slice(0, 4), inspired_by: channel,
    };
}).sort((a, b) => a.order - b.order);

const collections = [...new Map(readdirSync(join(source, 'styles'), {withFileTypes: true}).filter((d) => d.isDirectory())
    .map((d) => JSON.parse(readFileSync(join(source, 'styles', d.name, 'style.json'), 'utf8')))
    .map((s) => [s.station, {id: s.station, title: clean(s.stationTitleEn, 60)}])).values()].sort((a, b) => a.id.localeCompare(b.id));

writeFileSync(join(root, 'contracts/film/styles.v1.json'), JSON.stringify({
    schema: 'styles.v1', source: 'https://github.com/doorlessai/explainer-video', commit, license: 'MIT', collections, styles,
}, null, 1) + '\n');

const out = join(root, 'public/styles');
// Previews already drawn are kept, so a stopped run can resume. Pass --fresh to draw them all again.
if (process.argv.includes('--fresh')) rmSync(out, {recursive: true, force: true});
mkdirSync(out, {recursive: true});
for (const file of readdirSync(out)) if (file.endsWith('.webp') && !styles.some((s) => `${s.id}.webp` === file)) rmSync(join(out, file));

// Serve the checkout to the browser on loopback only; the demos import /core and /node_modules by absolute path.
const types = {'.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.json': 'application/json', '.css': 'text/css', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.webp': 'image/webp', '.woff2': 'font/woff2', '.mp3': 'audio/mpeg', '.wav': 'audio/wav'};
const server = createServer((req, res) => {
    const path = join(source, normalize(decodeURIComponent(new URL(req.url, 'http://x').pathname)).replace(/^([/\\.])+/, ''));
    try {
        if (!path.startsWith(source) || !statSync(path).isFile()) throw Error();
        res.writeHead(200, {'content-type': types[extname(path)] ?? 'application/octet-stream'}).end(readFileSync(path));
    } catch { res.writeHead(404).end(); }
}).listen(0, '127.0.0.1');
await new Promise((r) => server.once('listening', r));
const {chromium} = await import(join(source, 'node_modules/playwright-core/index.mjs'));
const launch = () => chromium.launch({executablePath: process.env.CHROME_PATH || '/usr/bin/chromium',
    args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist']});
let browser = await launch();
const blank = (file) => {
    // A frame of almost one colour (a fade or a loading screen) is a poor preview.
    const stats = execFileSync('ffmpeg', ['-nostdin', '-v', 'error', '-i', file, '-vf', 'scale=64:-1,format=gray,signalstats,metadata=print:file=-', '-f', 'null', '-'], {encoding: 'utf8'});
    const range = Number(/YMAX=(\d+)/.exec(stats)?.[1] ?? 0) - Number(/YMIN=(\d+)/.exec(stats)?.[1] ?? 0);
    return range < 40;
};
try {
    for (const [n, s] of styles.entries()) {
        if (readdirSync(out).includes(`${s.id}.webp`)) continue;
        let page = await browser.newPage({viewport: {width: 1080, height: 1920}});
        const png = join(out, `${s.id}.png`);
        const base = `http://127.0.0.1:${server.address().port}`;
        try {
            try {
                await page.goto(`${base}/styles/${s.id}/demo/index.html?aspect=9:16&capture=1&hud=0`, {waitUntil: 'load', timeout: 90000});
                await page.waitForFunction(() => window.STAGE && window.DUR, null, {timeout: 90000});
                for (const at of [0.45, 0.62, 0.3, 0.8]) {
                    // A demo can spin forever on a software GPU; evaluate has no timeout of its own.
                    await Promise.race([
                        page.evaluate(async (t) => { await window.seekTo(t * window.DUR); await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))); }, at),
                        new Promise((_, no) => setTimeout(() => no(Error('the frame took over 60 s')), 60000)),
                    ]);
                    await page.screenshot({path: png, timeout: 60000});
                    if (!blank(png)) break;
                }
            } catch (e) {
                // The demo would not start here: use the first frame of its animated gallery card, cropped to 9:16.
                console.warn(`${s.id}: demo failed (${String(e.message).split('\n')[0]}), using its card`);
                // A stuck demo can freeze the whole browser: start a new one for the card.
                const stuck = browser;
                stuck.close().catch(() => {});
                browser = await launch();
                page = await browser.newPage({viewport: {width: 1080, height: 1920}});
                const card = readFileSync(join(source, 'docs/cards', `${s.id}.webp`)).toString('base64');
                await page.setContent(`<body style="margin:0;background:#000"><img src="data:image/webp;base64,${card}" style="width:1080px;height:1920px;object-fit:cover"></body>`, {waitUntil: 'load', timeout: 60000});
                await page.screenshot({path: png});
            }
            execFileSync('ffmpeg', ['-nostdin', '-v', 'error', '-y', '-i', png, '-vf', 'scale=360:640:flags=lanczos', '-c:v', 'libwebp', '-quality', '74', join(out, `${s.id}.webp`)]);
            rmSync(png);
            console.log(`${n + 1}/${styles.length} ${s.id}`);
        } finally { await Promise.race([page.close(), new Promise((r) => setTimeout(r, 5000))]).catch(() => {}); }
    }
} finally { await browser.close(); server.close(); }
writeFileSync(join(out, 'LICENSE.txt'), `Preview frames drawn from the demos of doorlessai/explainer-video at ${commit}, resized.\n\n` + readFileSync(join(source, 'LICENSE'), 'utf8'));
console.log(`${styles.length} styles in ${collections.length} collections from ${commit}`);
