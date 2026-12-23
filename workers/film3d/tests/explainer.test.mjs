/**
 * The explainer-video backend, drawn for real in the sandbox. Needs the engine from scripts/fetch-explainer-video.sh
 * (EXPLAINER_ROOT, default storage/app/explainer-video); skipped without it. FILM3D_VIDEO=1 also renders a short MP4.
 */
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {existsSync, readFileSync} from 'node:fs';
import {join, resolve} from 'node:path';
import {test} from 'node:test';
import {captions, filmData, page, phrases} from '../src/explainer.mjs';
import {layout} from '../src/timeline.mjs';
import {run} from './run.mjs';

const ENGINE = resolve(process.env.EXPLAINER_ROOT ?? resolve(import.meta.dirname, '../../../storage/app/explainer-video'));
const ready = existsSync(join(ENGINE, 'core/runtime/stage.js')) && existsSync(join(ENGINE, 'node_modules/three/build/three.module.js'));
const en = JSON.parse(readFileSync(new URL('./fixtures/short.en.json', import.meta.url), 'utf8'));
const scene = readFileSync(new URL('./fixtures/explainer-scene.js', import.meta.url), 'utf8');
const request = (more = {}) => ({mode: 'stills', film: en, kit: ENGINE, backend: 'explainer', scene, ...more});
const spread = file => {
    const stats = execFileSync('ffmpeg', ['-v', 'error', '-i', file, '-vf', 'scale=64:-1,format=gray,signalstats,metadata=print:file=-', '-f', 'null', '-'], {encoding: 'utf8'});
    return Number(/YMAX=(\d+)/.exec(stats)[1]) - Number(/YMIN=(\d+)/.exec(stats)[1]);
};

test('the scene reads shot times and short captions from window.FILM', () => {
    const t = layout(en.shots), data = filmData(en, t, 30);
    assert.equal(data.shots.length, en.shots.length);
    assert.equal(data.duration, t.duration);
    assert.deepEqual([data.width, data.height], [1080, 1920]);
    assert.ok(captions(t).every(c => c.end > c.start && c.text.split(' ').length <= 4));
});

test('captions break at phrases, not every fourth word', () => {
    const split = line => phrases(line.split(' ').map(w => ({w, s: 0, e: 1}))).map(g => g.map(x => x.w).join(' '));
    assert.deepEqual(split('This baker put out baking for minutes after the oven door opens.'), ['This baker put out', 'baking for minutes', 'after the oven', 'door opens.']);
    assert.deepEqual(split('Dengan satu jari, kita boleh hilangkan Gaza dalam sesaat.'), ['Dengan satu jari,', 'kita boleh hilangkan', 'Gaza dalam sesaat.']);
    assert.deepEqual(split('Short line.'), ['Short line.']);
    for (const line of [en.shots.map(s => s.line).join(' '), 'a b c d e f g h i j k l m n o p q']) {
        const groups = split(line);
        assert.equal(groups.join(' '), line, 'every word once, in order');
        assert.ok(groups.every(g => g.split(' ').length <= 4));
    }
});

test('the design sheet is the same scene in sheet mode: one item per shot and no captions', () => {
    const t = layout(en.shots), items = en.shots.map((_, i) => ({kind: 'cast', id: `c${i}`, name: `Cast ${i}`}));
    const film = filmData(en, t, 30), sheet = filmData(en, t, 30, items);
    assert.deepEqual([film.mode, sheet.mode], ['film', 'sheet']);
    assert.deepEqual(sheet.captions, []);
    assert.deepEqual([sheet.shots[2].kind, sheet.shots[2].id, sheet.shots[2].name], ['cast', 'c2', 'Cast 2']);
});

test('a scene may import only the engine and three', {skip: !ready && 'no explainer-video engine'}, async () => {
    for (const bad of ["import 'node:fs';", "import x from 'https://cdn.example/x.js';", "import x from '/core/runtime/../../package.json';", "import x from './core/runtime/stage.js';"])
        await assert.rejects(page(ENGINE, bad + scene), /may only import/);
    assert.equal(typeof await page(ENGINE, scene), 'function');
});

test('stills of a scene are drawn at 540x960 in the sandbox', {skip: !ready && 'no explainer-video engine'}, async () => {
    const r = await run(request({only: [0, 3]}));
    try {
        assert.equal(r.code, 0, r.err);
        assert.deepEqual(r.out.files.map(f => f.shot), [0, 3]);
        for (const f of r.out.files) {
            const [w, h] = execFileSync('ffprobe', ['-v', 'error', '-select_streams', 'v', '-show_entries', 'stream=width,height', '-of', 'csv=p=0', join(r.dir, f.file)], {encoding: 'utf8'}).trim().split(',').map(Number);
            assert.deepEqual([w, h], [540, 960]);
            assert.ok(spread(join(r.dir, f.file)) > 40, 'the still shows something');
        }
    } finally { r.clean(); }
});

test('a scene that throws or draws nothing fails with its own message', {skip: !ready && 'no explainer-video engine'}, async () => {
    let r = await run(request({only: [0], scene: scene.replace('st.start((t, s) => {', 'st.start((t, s) => { if (t > 0.5) missingThing();')}));
    assert.equal(r.code, 1);
    assert.match(r.err, /missingThing is not defined/);
    r.clean();
    r = await run(request({only: [0], scene: "import { ExplainerStage } from '/core/runtime/stage.js';\nconst st = new ExplainerStage({ bg: '#222' });\nst.start(() => {});\n// an empty scene"}));
    assert.equal(r.code, 1);
    assert.match(r.err, /draws nothing/);
    r.clean();
});

test('a scene becomes a checked 1080x1920 video with sound', {skip: (!ready || !process.env.FILM3D_VIDEO) && 'set FILM3D_VIDEO=1 with the engine installed', timeout: 1800000}, async () => {
    const film = {...en, shots: en.shots.slice(0, 2)};
    const r = await run(request({mode: 'video', film}));
    try {
        assert.equal(r.code, 0, r.err);
        assert.equal(r.out.video, 'film.mp4');
        assert.ok(Math.abs(r.out.loudness.lufs + 14) < 1.5);
    } finally { r.clean(); }
});
