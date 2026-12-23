/**
 * The explainer-video backend: one scene module written by the owner's AI, drawn with the explainer-video
 * engine (doorlessai, MIT) at its pinned commit. Started by render.mjs inside isolate.py, so the page has no
 * network and can read only the engine folder. The scene may import the engine's runtime and three, nothing else.
 */
import {build} from 'esbuild';
import {execFileSync} from 'node:child_process';
import {existsSync, realpathSync} from 'node:fs';
import {dirname, join, resolve, sep} from 'node:path';
import {fileURLToPath} from 'node:url';
import {launch, drawingTab} from './graphics.mjs';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
export const MAX_SCENE = 200_000;

/** Words a caption should not end on (English and Malay): the phrase reads on into the next word. */
const LEADS = new Set(['a', 'an', 'the', 'of', 'to', 'and', 'or', 'but', 'for', 'nor', 'so', 'in', 'on', 'at', 'by', 'with', 'from', 'into', 'onto',
    'after', 'before', 'than', 'that', 'as', 'if', 'his', 'her', 'their', 'its', 'our', 'your', 'my', 'is', 'are', 'was', 'were', 'be', 'will', 'can',
    'yang', 'dan', 'atau', 'di', 'ke', 'dari', 'untuk', 'dengan', 'pada', 'kepada', 'dalam', 'tetapi', 'tapi', 'sebab', 'kerana', 'bila', 'apabila', 'macam', 'seperti', 'ini', 'para', 'si', 'sang']);
const bare = w => w.toLowerCase().replace(/[^\p{L}\p{N}']/gu, '');

/**
 * One shot's words split into captions of at most `size` words. Breaks favour punctuation, even lengths and no
 * lone words, and never leave a caption ending on a word that leads into the next one when another split fits.
 */
export function phrases(words, size = 4) {
    const n = words.length;
    if (n <= size) return n ? [words] : [];
    const target = n / Math.ceil(n / size);
    const cost = (from, to) => {
        const len = to - from, last = words[to - 1].w;
        return 3 + (len - target) ** 2 + (len === 1 ? 6 : 0)
            + (to < n && LEADS.has(bare(last)) ? 12 : 0) + (to < n && /[,.;:!?…]["'”’)]*$/.test(last) ? -2 : 0);
    };
    const best = [0], from = [0];
    for (let i = 1; i <= n; i++) {
        best[i] = Infinity;
        for (let len = 1; len <= Math.min(size, i); len++) {
            const c = best[i - len] + cost(i - len, i);
            if (c < best[i]) [best[i], from[i]] = [c, i - len];
        }
    }
    const out = [];
    for (let i = n; i > 0; i = from[i]) out.unshift(words.slice(from[i], i));
    return out;
}

/** Words grouped into short captions, from the timeline's word timings. */
export function captions(timeline, size = 4) {
    return timeline.shots.flatMap(shot => phrases(shot.words, size).map(group => ({text: group.map(w => w.w).join(' '), start: group[0].s, end: group.at(-1).e})));
}

/**
 * What the scene reads as window.FILM. Times are seconds from the start of the video. With `items` it is the
 * design sheet: mode "sheet", one character, set or object per shot, and no captions.
 */
export function filmData(film, timeline, fps, items = null) {
    return {
        mode: items ? 'sheet' : 'film', title: film.title, language: film.language, fps, duration: timeline.duration, width: 1080, height: 1920,
        shots: timeline.shots.map((s, i) => ({start: s.start, end: s.end, beat: film.shots[s.shot].beat, line: film.shots[s.shot].line, visual: film.shots[s.shot].visual,
            ...(items ? {kind: items[i].kind, id: items[i].id, name: items[i].name} : {})})),
        captions: items ? [] : captions(timeline),
    };
}

/** Bundle the scene with the engine into one page. */
export async function page(folder, scene) {
    const engine = realpathSync(folder);
    if (!existsSync(join(engine, 'core/runtime/stage.js')) || !existsSync(join(engine, 'node_modules/three/build/three.module.js')))
        throw Error('The explainer-video engine is incomplete');
    if (typeof scene !== 'string' || scene.length < 50 || scene.length > MAX_SCENE) throw Error('The scene is missing or too long');
    const inside = path => path === engine || path.startsWith(engine + sep);
    const self = join(engine, '__scene__.js'); // what esbuild names the scene as an importer
    let out;
    try {
        out = await build({
            stdin: {contents: scene, sourcefile: '__scene__.js', resolveDir: engine, loader: 'js'},
            bundle: true, write: false, format: 'iife', target: 'chrome120', minify: false, logLevel: 'silent', absWorkingDir: root,
            plugins: [{name: 'engine', setup(b) {
                b.onResolve({filter: /.*/}, a => {
                    const p = a.path;
                    if (p === 'three' || p === '/node_modules/three/build/three.module.js') return {path: join(engine, 'node_modules/three/build/three.module.js')};
                    const addon = /^(?:three\/addons|\/node_modules\/three\/examples\/jsm)\/([\w/.-]+\.js)$/.exec(p);
                    if (addon && !addon[1].includes('..')) return {path: join(engine, 'node_modules/three/examples/jsm', addon[1])};
                    if (p === 'engine:stage') return {path: join(engine, 'core/runtime/stage.js')};
                    const runtime = /^\/core\/runtime\/([\w-]+\.js)$/.exec(p);
                    // The scene's stage is always 9:16, in capture mode and as long as the film.
                    if (runtime?.[1] === 'stage.js' && a.importer === self) return {path: 'stage', namespace: 'shim'};
                    if (runtime) return {path: join(engine, 'core/runtime', runtime[1])};
                    // Engine files may import their neighbours; the scene may not import anything else.
                    if (a.importer && a.importer !== self && inside(a.importer) && p.startsWith('.')) {
                        const target = resolve(dirname(a.importer), p);
                        if (inside(target)) return {path: target};
                    }
                    return {errors: [{text: `scene.js may only import "three", "three/addons/…" and "/core/runtime/….js", not "${p.slice(0, 60)}"`}]};
                });
                b.onLoad({filter: /.*/, namespace: 'shim'}, () => ({resolveDir: engine, loader: 'js', contents:
                    'import {ExplainerStage as Base} from "engine:stage"; export * from "engine:stage";'
                    + 'export class ExplainerStage extends Base { constructor(o = {}) { super({...o, aspect: "9:16", capture: true, duration: window.FILM.duration, fps: window.FILM.fps}); } }'}));
            }}],
        });
    } catch (e) {
        const first = e.errors?.[0];
        throw Error(first ? `scene.js ${first.location ? `line ${first.location.line}: ` : ''}${first.text}`.replaceAll('__scene__.js', 'scene.js') : String(e.message).split('\n')[0]);
    }
    return code => `<!doctype html><meta charset="utf-8"><style>html,body{margin:0;background:#000}</style><body><script>window.FILM=${JSON.stringify(code).replaceAll('<', '\\u003c')};</script><script>${out.outputFiles[0].text.replaceAll('</script', '<\\/script')}</script>`;
}

/** A browser showing the scene. draw(t) returns one scaled JPEG. */
export async function open(html, data, width = 1080) {
    const browser = await launch({width: 1080, height: 1920, deviceScaleFactor: width / 1080});
    try {
        const tab = await drawingTab(browser), problems = [];
        tab.on('pageerror', e => problems.push(String(e.message ?? e).split('\n')[0]));
        tab.on('error', () => problems.push('the drawing page ran out of memory'));
        await tab.setOfflineMode(true);
        await tab.setContent(html(data), {waitUntil: 'load', timeout: 120000});
        try {
            await tab.waitForFunction(() => window.STAGE && window.READY, {timeout: 60000, polling: 200});
        } catch {
            throw Error(problems[0] ?? 'The scene never started its stage: create an ExplainerStage and call stage.start(render)');
        }
        if (problems.length) throw Error(problems[0]);
        // A page screenshot is the fastest way out: reading the canvases in the page means a slow WebGL readback.
        return {browser, async draw(t, {quality = .9} = {}) {
            await tab.evaluate(async at => {
                await window.STAGE.seekTo(at);
                await new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)));
            }, t);
            if (problems.length) throw Error(`At ${t.toFixed(2)} s: ${problems[0]}`);
            return {jpeg: Buffer.from(await tab.screenshot({type: 'jpeg', quality: Math.round(quality * 100), clip: {x: 0, y: 0, width: 1080, height: 1920}}))};
        }};
    } catch (e) { await browser.close().catch(() => {}); throw e; }
}

/** A frame of almost one colour: the scene drew nothing there. */
export function blank(file) {
    const stats = execFileSync('ffmpeg', ['-nostdin', '-v', 'error', '-i', file, '-vf', 'scale=64:-1,format=gray,signalstats,metadata=print:file=-', '-f', 'null', '-'], {encoding: 'utf8'});
    return Number(/YMAX=(\d+)/.exec(stats)?.[1] ?? 0) - Number(/YMIN=(\d+)/.exec(stats)?.[1] ?? 0) < 24;
}
