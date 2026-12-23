// Renders frames [from, to) of an engine page to one MP4 part. Our own code; holds nothing from the engine.
// Run: node render_part.mjs args.json
//   workspace  folder with engine/ and node_modules/
//   from, to   frame numbers, `to` not included
//   total      frames the whole film must have
//   query      quality settings for the page, for example "s=1"
//   hardware   "cpu" or a GPU name; with a GPU, software graphics is an error
//   chrome     browser path
//   out        MP4 to write (optional when jpegDir is given)
//   progress   JSON file, rewritten after every frame: {frames, total, gpu, loadSeconds}
//   jpegDir    optional folder that also gets each frame as a JPEG
//   times      instead of from, to, total and out: moments in seconds, each saved in jpegDir under the same place in `names`
//   page       the page to draw, default engine/index.html
// Leaves with code 2, 3 or 4 when trying again cannot help: bad arguments, no graphics card, or a mistake in the scene.
import http from 'node:http';
import path from 'node:path';
import os from 'node:os';
import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import { mkdtempSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';

const args = JSON.parse(readFileSync(process.argv[2], 'utf8'));
const { times, names, from = 0, to = times?.length, total = times?.length, query, hardware = 'cpu', chrome = '/usr/bin/chromium', out, progress, jpegDir, page = 'engine/index.html' } = args;
const ROOT = path.resolve(args.workspace), FPS = 30, WIDTH = 1080, HEIGHT = 1920;
const FLAGS = hardware === 'cpu'
  ? ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader']
  : ['--use-angle=vulkan', '--enable-features=Vulkan', '--disable-vulkan-surface', '--ignore-gpu-blocklist', '--enable-gpu'];
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.json': 'application/json', '.png': 'image/png', '.jpg': 'image/jpeg', '.ttf': 'font/ttf', '.woff2': 'font/woff2' };

let browser, encoder, server;
const profile = mkdtempSync(path.join(os.tmpdir(), 'render-part-'));

// Every way out ends here. It is synchronous, so it also works inside an exit handler.
process.on('exit', () => {
  const pid = browser?.process()?.pid;
  if (pid) for (const target of [-pid, pid]) try { process.kill(target, 'SIGKILL'); } catch {}
  try { encoder?.kill('SIGKILL'); } catch {}
  try { rmSync(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 }); } catch {}
});
const leave = (code, message) => { if (message) console.error(`ERROR: ${message}`); process.exit(code); };
for (const signal of ['SIGTERM', 'SIGINT', 'SIGHUP']) process.on(signal, () => leave(143, 'The render was stopped'));
process.on('uncaughtException', e => leave(e.scene ? 4 : 1, e.message));
process.on('unhandledRejection', e => leave(e?.scene ? 4 : 1, e?.message ?? String(e)));

const state = { frames: 0, total: to - from, gpu: null, loadSeconds: null };
const report = () => { if (progress) { writeFileSync(`${progress}.tmp`, JSON.stringify(state)); renameSync(`${progress}.tmp`, progress); } };

if (!(Number.isInteger(from) && Number.isInteger(to) && from >= 0 && from < to && to <= total)) leave(2, `Bad frame range ${from} to ${to} of ${total}`);
if (!out && !jpegDir) leave(2, 'Give out or jpegDir');
report();

server = http.createServer(async (request, response) => {
  try {
    const file = path.join(ROOT, decodeURIComponent(new URL(request.url, 'http://x').pathname));
    if (!file.startsWith(ROOT + path.sep)) return response.writeHead(403).end();
    const body = await readFile(file);
    response.writeHead(200, { 'Content-Type': MIME[path.extname(file)] || 'application/octet-stream' }).end(body);
  } catch { response.writeHead(404).end(); }
});
await new Promise(ok => server.listen(0, '127.0.0.1', ok));

const puppeteer = (await import(pathToFileURL(createRequire(path.join(ROOT, 'x.js')).resolve('puppeteer-core')))).default;
browser = await puppeteer.launch({
  executablePath: chrome, headless: true, protocolTimeout: 0, timeout: 120_000, userDataDir: profile,
  args: ['--no-sandbox', '--disable-dev-shm-usage', '--no-first-run', ...FLAGS],
}).catch(e => leave(1, `Chrome did not start: ${e.message.slice(0, 1500)}`));

// Problems collect here. `broken` lets a wait end at once instead of hanging until the deadline.
const problems = new Set();
let breakNow;
const broken = new Promise((_, no) => { breakNow = no; });
broken.catch(() => {});
const problem = text => { problems.add(text); setTimeout(() => breakNow(summary()), 300); };
const summary = () => Object.assign(new Error(`Page errors: ${[...problems].slice(0, 5).join(' | ')}`), { scene: true });
const check = () => { if (problems.size) throw summary(); };
const step = work => Promise.race([work, broken]);

browser.on('disconnected', () => breakNow(new Error('Chrome closed unexpectedly')));
const tab = await browser.newPage();
tab.on('error', e => breakNow(new Error(`The page crashed: ${e.message}`)));
tab.on('pageerror', e => problem(String(e)));
tab.on('console', m => { if (m.type() === 'error' && !/favicon/.test(m.location()?.url ?? '')) problem(`console: ${m.text()}`); });
tab.on('response', r => { if (r.status() >= 400 && !/favicon/.test(r.url())) problem(`HTTP ${r.status()} ${new URL(r.url()).pathname}`); });
await tab.setViewport({ width: WIDTH, height: HEIGHT });

// Ask which graphics are in use on an empty page, before paying for the heavy one.
state.gpu = await step(tab.evaluate(() => {
  const gl = document.createElement('canvas').getContext('webgl2');
  const info = gl?.getExtension('WEBGL_debug_renderer_info');
  return gl ? String(gl.getParameter(info ? info.UNMASKED_RENDERER_WEBGL : gl.RENDERER)) : null;
}));
report();
if (!state.gpu) leave(1, 'Chrome has no WebGL');
if (hardware !== 'cpu' && (/swiftshader|llvmpipe|softpipe|software|basic render/i.test(state.gpu) || !/nvidia/i.test(state.gpu))) {
  leave(3, `The ${hardware} container has no NVIDIA graphics. Chrome uses: ${state.gpu}`);
}

const started = Date.now();
await step(tab.goto(`http://127.0.0.1:${server.address().port}/${page}?${query}`, { timeout: 0 }));
await step(tab.waitForFunction('window.READY === true', { timeout: 0 }));
state.loadSeconds = +((Date.now() - started) / 1000).toFixed(1);
report();
const length = Math.round(await step(tab.evaluate('window.DUR')) * FPS);
if (!times && length !== total) leave(4, `The film has ${length} frames, expected ${total}`);

let encoded;
if (out) {
  // Every part must use exactly these settings, or joining without re-encoding breaks. The movie timescale keeps part lengths exact; the default rounds to a millisecond.
  // JPEG frames are BT.601 full range, video is BT.709.
  encoder = spawn('ffmpeg', ['-y', '-loglevel', 'error', '-f', 'image2pipe', '-c:v', 'mjpeg', '-framerate', String(FPS), '-i', '-',
    '-vf', 'scale=in_range=pc:in_color_matrix=bt601:out_range=tv:out_color_matrix=bt709,format=yuv420p',
    '-c:v', 'libx264', '-preset', 'medium', '-crf', '16', '-r', String(FPS), '-video_track_timescale', '15360', '-movie_timescale', '15360',
    '-color_range', 'tv', '-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709', out], { stdio: ['pipe', 'inherit', 'inherit'] });
  encoder.stdin.on('error', () => {});
  encoded = new Promise((ok, no) => {
    encoder.on('error', e => no(new Error(`ffmpeg did not start: ${e.message}`)));
    encoder.on('close', code => code === 0 ? ok() : no(new Error(`ffmpeg stopped with code ${code}`)));
  });
  encoded.catch(breakNow);
}

for (let i = from; i < to; i++) {
  const { url, issues, failed } = await step(tab.evaluate(t => {
    try { window.render(t); } catch (e) { return { failed: String(e?.stack ?? e).slice(0, 1000) }; }
    return { url: window.grab(), issues: JSON.stringify(window.RIG_ISSUES ?? []) };
  }, times ? times[i] : i / FPS));
  if (failed) leave(4, `Page errors: drawing ${times ? `${times[i]} s` : `frame ${i}`} failed: ${failed.replace(/\s*\n\s*/g, ' | ')}`);
  if (issues !== '[]') leave(4, `The engine reported rig problems at frame ${i}: ${issues.slice(0, 500)}`);
  check();
  if (!url.startsWith('data:image/jpeg;base64,')) leave(1, `Frame ${i} is not a JPEG`);
  const jpeg = Buffer.from(url.slice(url.indexOf(',') + 1), 'base64');
  if (jpegDir) writeFileSync(path.join(jpegDir, names?.[i] ?? `frame-${i}.jpg`), jpeg);
  if (encoder && !encoder.stdin.write(jpeg)) await step(new Promise(ok => encoder.stdin.once('drain', ok)));
  state.frames++;
  report();
}
if (encoder) { encoder.stdin.end(); await step(encoded); }
await new Promise(ok => setTimeout(ok, 50)); // let late page errors arrive
check();
console.log(JSON.stringify(state));
leave(0);
