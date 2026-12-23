// Loaded before the pack's own check tools (node --import). It changes how they start Chrome, not the tools themselves:
// software graphics, no sandbox (the container is the sandbox), and no time limits, because our own runner has one.
// With STUDIO_NO_DRAW=1 the page runs normally but its draw calls do nothing. The camera and frame checks read numbers, not pixels.
import { existsSync } from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

// The places tools/render.mjs loads it from, so this is the same object.
const file = [['lib', 'esm', 'puppeteer'], ['lib', 'puppeteer']].map(p => path.join(process.cwd(), 'node_modules', 'puppeteer-core', ...p, 'puppeteer-core.js')).find(existsSync);
if (file && process.argv[1]?.endsWith('render.mjs')) {
  const puppeteer = (await import(pathToFileURL(file).href)).default, launch = puppeteer.launch.bind(puppeteer);
  puppeteer.launch = async options => {
    const browser = await launch({ ...options, protocolTimeout: 0, timeout: 120_000,
      args: [...(options.args ?? []), '--no-sandbox', '--disable-dev-shm-usage', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
    const newPage = browser.newPage.bind(browser);
    browser.newPage = async () => {
      const tab = await newPage(), wait = tab.waitForFunction.bind(tab);
      tab.setDefaultTimeout(0);
      tab.setDefaultNavigationTimeout(0);
      tab.waitForFunction = (what, settings, ...rest) => wait(what, { ...settings, timeout: 0 }, ...rest);
      if (process.env.STUDIO_NO_DRAW === '1') await tab.evaluateOnNewDocument(() => {
        for (const name of ['drawArrays', 'drawElements', 'drawArraysInstanced', 'drawElementsInstanced', 'drawRangeElements', 'blitFramebuffer', 'generateMipmap'])
          WebGL2RenderingContext.prototype[name] = () => {};
      });
      return tab;
    };
    return browser;
  };
}
