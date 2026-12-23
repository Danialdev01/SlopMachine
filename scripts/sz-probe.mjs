// Times page load and single frames of an engine page, and saves each frame. Our own tool; needs no GPU.
// Run from a channel workspace: node ../../scripts/sz-probe.mjs <page> "<query>" "<t1,t2>" <outDir>
import http from 'node:http';
import path from 'node:path';
import { createRequire } from 'node:module';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
const [page, query = 's=1', times = '2.5', dir = 'qc/probe'] = process.argv.slice(2);
const ROOT = process.cwd();
const puppeteer = (await import(createRequire(path.join(ROOT, 'x.js')).resolve('puppeteer-core'))).default;
const mime = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.json': 'application/json', '.png': 'image/png', '.jpg': 'image/jpeg', '.ttf': 'font/ttf' };
const server = http.createServer(async (q, r) => {
  const { pathname } = new URL(q.url, 'http://localhost');
  const p = path.join(ROOT, decodeURIComponent(pathname));
  if (!p.startsWith(ROOT + path.sep)) return r.writeHead(403).end();
  try { const b = await readFile(p); r.writeHead(200, { 'Content-Type': mime[path.extname(p)] || 'application/octet-stream' }).end(b); } catch { r.writeHead(404).end(); }
});
await new Promise(ok => server.listen(0, '127.0.0.1', ok));
const start = Date.now(), secs = from => ((Date.now() - from) / 1000).toFixed(1);
const browser = await puppeteer.launch({ executablePath: process.env.CHROME_PATH, headless: true, protocolTimeout: 0, args: ['--ignore-gpu-blocklist'] });
let failed = false;
try {
  const tab = await browser.newPage();
  tab.on('pageerror', e => { failed = true; console.error('page error', String(e)); });
  tab.on('console', m => { if (m.type() === 'error') { failed = true; console.error('console error', m.text()); } });
  await tab.setViewport({ width: 1080, height: 1920 });
  await tab.goto(`http://127.0.0.1:${server.address().port}/${page}?${query}`, { timeout: 0 });
  await tab.waitForFunction('window.READY === true', { timeout: 0 });
  console.log(`${query}: ready after ${secs(start)} s, film ${await tab.evaluate('window.DUR')} s`);
  await mkdir(dir, { recursive: true });
  for (const t of times.split(',').map(Number)) {
    const f0 = Date.now();
    const url = await tab.evaluate(t => { window.render(t); return window.grab(); }, t);
    await writeFile(path.join(dir, `t${t.toFixed(2)}.jpg`), Buffer.from(url.split(',')[1], 'base64'));
    console.log(`t=${t}: ${secs(f0)} s`);
  }
} finally { await browser.close(); server.close(); }
process.exit(failed ? 1 : 0);
