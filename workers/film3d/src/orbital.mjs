/**
 * The Orbital backend: the owner's licensed Orbital film (docs/external/orbital, its assets folder is the kit),
 * drawn with the owner's own words. The kit's film.js is bundled here in memory at run time and never copied:
 * its words.json import is answered from the request, three.js comes from this worker's own packages.
 * Started by render.mjs inside isolate.py, so the page has no network and reads only the kit.
 */
import {build} from 'esbuild';
import {existsSync, readFileSync, realpathSync} from 'node:fs';
import {dirname, join, resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {launch, drawingTab} from './graphics.mjs';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
export const FPS = 30, FRAMES = 381, DURATION = 12.7;
/** The film's four beats, in seconds. The voice line of each beat must end inside it. */
export const BEATS = [[0, 2.52], [2.52, 5.1], [5.1, 10.5], [10.5, 12.7]];
const FILES = ['film.js', 'music.mp3', 'inter.ttf', 'Anton-Regular.ttf'];

/** The words, checked the way the kit's own build checks them. */
export function checkWords(words) {
    const list = (k, n) => Array.isArray(words?.[k]) && words[k].length === n && words[k].every(x => typeof x === 'string' && x.trim() && x.length <= 40);
    if (!list('hook', 5) || !list('questions', 4) || !list('win', 4)) throw Error('Orbital needs 5 hook words, 4 questions and 4 beats');
    if (typeof words.action !== 'string' || !words.action.trim() || words.action.length > 40) throw Error('Orbital needs an action word');
    if (typeof words.keyword !== 'string' || [...words.keyword].length !== 4) throw Error('The Orbital keyword must have four letters');
    return {hook: words.hook, questions: words.questions, win: words.win, action: words.action, keyword: words.keyword};
}

/** Bundle the kit's film with these words into one page. */
export async function page(folder, words, width = 1080) {
    if (!Number.isInteger(width) || width % 18 || width < 180 || width > 1080) throw Error('The Orbital frame width must be a multiple of 18 up to 1080');
    const kit = realpathSync(folder);
    for (const file of FILES) if (!existsSync(join(kit, file))) throw Error(`The Orbital kit is incomplete: ${file} is missing`);
    let out;
    try {
        out = await build({
            entryPoints: [join(kit, 'film.js')], bundle: true, write: false, format: 'esm', target: 'es2022', minify: true, logLevel: 'silent', absWorkingDir: root,
            // A vertical frame of this width, drawn for export (the film reads both from the address).
            define: {'location.search': JSON.stringify(`?render&w=${width}`)},
            plugins: [{name: 'orbital', setup(b) {
                b.onResolve({filter: /^\.\/words\.json$/}, () => ({path: 'words', namespace: 'words'}));
                b.onLoad({filter: /.*/, namespace: 'words'}, () => ({contents: JSON.stringify(checkWords(words)), loader: 'json'}));
                // three and its addons come from this worker, never from folders above the kit.
                b.onResolve({filter: /^three(\/.*)?$/}, a => a.pluginData ? undefined : b.resolve(a.path, {resolveDir: root, kind: a.kind, pluginData: 1}));
                b.onResolve({filter: /^[@a-z]/}, a => a.path.startsWith('three') ? undefined : {errors: [{text: `film.js may only import three, not "${a.path.slice(0, 40)}"`}]});
            }}],
        });
    } catch (e) {
        throw Error('The Orbital film did not build: ' + String(e.errors?.[0]?.text ?? e.message).split('\n')[0]);
    }
    const font = file => 'data:font/ttf;base64,' + readFileSync(join(kit, file)).toString('base64');
    const fonts = JSON.stringify({inter: font('inter.ttf'), 'Anton-Regular': font('Anton-Regular.ttf')});
    return `<!doctype html><meta charset="utf-8"><style>html,body{margin:0;background:#000}canvas{display:block}</style><body><script>window.bundledFonts=${fonts};</script>`
        + `<script type="module">${out.outputFiles[0].text.replaceAll('</script', '<\\/script')}</script>`;
}

/** A browser showing the film. draw(t) returns one JPEG of the page's size, blended from `samples` moments. */
export async function open(html, {width = 1080, height = 1920, samples = 8} = {}) {
    const browser = await launch({width, height});
    try {
        const tab = await drawingTab(browser), problems = [];
        tab.on('pageerror', e => problems.push(String(e.message ?? e).split('\n')[0]));
        tab.on('error', () => problems.push('the drawing page ran out of memory'));
        await tab.setOfflineMode(true);
        await tab.setContent(html, {waitUntil: 'load', timeout: 120000});
        try {
            await tab.waitForFunction(() => window.ready, {timeout: 180000, polling: 250});
        } catch {
            throw Error(problems[0] ?? 'The Orbital film never got ready');
        }
        return {browser, async draw(t) {
            const jpeg = await tab.evaluate((at, n) => window.frame(at, n, true), Math.min(t, DURATION - 1 / FPS), samples);
            if (problems.length) throw Error(`At ${t.toFixed(2)} s: ${problems[0]}`);
            return {jpeg: Buffer.from(jpeg, 'base64')};
        }};
    } catch (e) { await browser.close().catch(() => {}); throw e; }
}

/**
 * The film's music with the voice lines: each line starts 0.15 s into its beat and must end 0.1 s before
 * the beat ends; the music dips 8 dB under the voice. 48 kHz mono 16-bit PCM, exactly the film's length.
 */
/** Fail before drawing when a spoken line cannot fit inside its beat. */
export function fit(takes, rate) {
    takes.forEach((take, i) => {
        const [from, to] = BEATS[i];
        if (Math.round((from + .15) * rate) + take.length / 2 > Math.round((to - .1) * rate)) throw Error(`Line ${i + 1} is too long for its beat. Shorten it`);
    });
}

export function mix(ff, kit, takes, rate) {
    fit(takes, rate);
    const total = Math.round(DURATION * rate);
    const music = ff('-i', join(realpathSync(kit), 'music.mp3'), '-vn', '-ar', String(rate), '-ac', '1', '-f', 's16le', '-');
    const voice = new Int16Array(total), duck = new Float32Array(total).fill(1);
    takes.forEach((take, i) => {
        const [from, to] = BEATS[i], start = Math.round((from + .15) * rate), samples = take.length / 2;
        if (start + samples > Math.round((to - .1) * rate)) throw Error(`Line ${i + 1} is too long for its beat. Shorten it`);
        for (let k = 0; k < samples; k++) voice[start + k] = take.readInt16LE(k * 2);
        const low = 10 ** (-8 / 20), ramp = Math.round(.12 * rate);
        for (let k = Math.max(0, start - ramp); k < Math.min(total, start + samples + ramp); k++) {
            const edge = k < start ? (start - k) / ramp : k >= start + samples ? (k - start - samples) / ramp : 0;
            duck[k] = Math.min(duck[k], low + (1 - low) * edge);
        }
    });
    const out = Buffer.alloc(total * 2);
    for (let k = 0; k < total; k++) {
        const m = k * 2 + 1 < music.length ? music.readInt16LE(k * 2) : 0;
        out.writeInt16LE(Math.max(-32768, Math.min(32767, Math.round(m * duck[k] * .6 + voice[k]))), k * 2);
    }
    return out;
}
