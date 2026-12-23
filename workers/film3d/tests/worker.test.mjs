import assert from 'node:assert/strict';
import {execFileSync, spawn} from 'node:child_process';
import {createHash} from 'node:crypto';
import {copyFileSync, existsSync, mkdtempSync, readFileSync, rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {test} from 'node:test';
import {checkRequest, words} from '../src/request.mjs';
import {FAR, PERSON, SIZE, cameraAt, stage} from '../src/stage.mjs';
import {active, frames, layout, shown, spread, tokens} from '../src/timeline.mjs';
import {coverage} from './coverage.mjs';
import {KIT, run} from './run.mjs';

const en = JSON.parse(readFileSync(new URL('./fixtures/short.en.json', import.meta.url), 'utf8'));
const request = film => ({mode: 'stills', film, kit: KIT, width: 1080, height: 1920, fps: 30});

/** Screen position (0-1 across, 0-1 down) of a world point seen by `view`, or null behind the lens. */
function project(view, point) {
    const [px, py, pz] = view.p, f = norm(sub(view.l, view.p)), r0 = norm(cross(f, [0, 1, 0])), u0 = cross(r0, f);
    const c = Math.cos(view.roll), s = Math.sin(view.roll), r = add(scale(r0, c), scale(u0, s)), u = add(scale(u0, c), scale(r0, -s));
    const d = sub(point, [px, py, pz]), z = dot(d, f);
    if (z <= .01) return null;
    const tan = Math.tan(view.fov * Math.PI / 360);
    return [.5 + dot(d, r) / z / (tan * 9 / 16) / 2, .5 - dot(d, u) / z / tan / 2];
}
const sub = (a, b) => a.map((v, i) => v - b[i]), add = (a, b) => a.map((v, i) => v + b[i]), scale = (a, k) => a.map(v => v * k), dot = (a, b) => a.reduce((s, v, i) => s + v * b[i], 0);
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], norm = a => scale(a, 1 / Math.hypot(...a));

test('lines are laid end to end and words share each line by length', () => {
    const t = layout(en.shots);
    assert.equal(t.shots.length, en.shots.length);
    for (const [i, s] of t.shots.entries()) {
        assert.ok(s.end - s.start >= 1.2, 'every shot lasts at least 1.2 s');
        if (i) assert.equal(s.start, t.shots[i - 1].end);
        assert.equal(s.words.length, tokens(en.shots[i].line).length);
        assert.ok(s.words.every((w, k) => w.e > w.s && (!k || w.s === s.words[k - 1].e)), 'words follow each other');
        assert.ok(s.words[0].s >= s.start && s.words.at(-1).e <= s.end);
    }
    const long = spread('a extraordinary b.', 0, 3);
    assert.ok(long[1].e - long[1].s > long[0].e - long[0].s, 'a longer word takes longer');
    assert.equal(shown('"Hello,"'), 'Hello');
    assert.equal(shown('loudest.'), 'loudest');
    const f = frames(layout(en.shots, en.shots.map(() => 1.5)), 30);
    assert.ok(f.shots.every((s, i) => Number.isInteger(s.from) && (!i || s.from === f.shots[i - 1].to)));
    assert.equal(f.total, f.shots.at(-1).to);
});

test('word timing comes from the sound itself', () => {
    const pcm = Buffer.alloc(48000 * 2 * 2);
    for (let i = 24000; i < 72000; i++) pcm.writeInt16LE(Math.round(8000 * Math.sin(i / 7)), i * 2);
    const [a, b] = active(pcm, 48000);
    assert.ok(a >= 24000 - 2400 && a <= 24000 && b >= 72000 && b <= 72000 + 4800);
    assert.equal(active(Buffer.alloc(9600), 48000), null);
});

test('the coverage film uses every vocabulary word and passes the request check', () => {
    const film = coverage(), used = {};
    const mark = (name, v) => (used[name] ??= new Set()).add(v);
    for (const c of film.cast) for (const k of ['outfit', 'hat', 'head', 'build', 'facial_hair', 'hair']) mark(k, c[k]);
    for (const o of film.objects) for (const p of o.parts) { mark('shape', p.shape); mark('material', p.material); }
    for (const s of film.shots) {
        for (const k of ['set', 'time', 'light', 'effect']) mark(k, s[k]);
        mark('framing', s.camera.framing); mark('move', s.camera.move);
        for (const a of s.actors) for (const k of ['mood', 'action', 'held']) mark(k, a[k]);
        for (const p of s.props) { mark('prop', p.kind); mark('motion', p.motion); }
    }
    mark('story', 'inside');
    for (const [name, list] of Object.entries(words)) if (Array.isArray(list) && name !== 'story') for (const w of list) assert.ok(used[name]?.has(w), `${name} "${w}" is never used`);
    assert.doesNotThrow(() => checkRequest(request(film)));
    assert.doesNotThrow(() => checkRequest(request(en)));
    assert.deepEqual(Object.keys(SIZE).sort(), [...words.prop].sort(), 'every prop word has a size');
    const engine = readFileSync(new URL('../engine/props.js', import.meta.url), 'utf8');
    for (const p of words.prop) assert.match(engine, new RegExp(`\\n    ${p}: `), `prop ${p} has a builder`);
    const sets = readFileSync(new URL('../engine/sets.jsx', import.meta.url), 'utf8');
    for (const s of words.set) assert.match(sets, new RegExp(`\\n    ${s}\\(c\\)`), `set ${s} has a builder`);
});

/** A plan written by a careless AI: piled up, out of bounds, not numbers, inside each other. */
function hostile(seed) {
    let a = seed;
    const r = () => { a = (a * 1103515245 + 12345) % 2147483648; return a / 2147483648; };
    const wild = () => [NaN, 1e9, -1e9, 0, 50, -50, 'x', null, r() * 30 - 15][Math.floor(r() * 9)];
    const film = coverage();
    film.shots = film.shots.map((s, i) => ({...s,
        camera: {...s.camera, framing: words.framing[i % 5], move: words.move[i % 7], focus: i % 4 === 3 ? s.props[0].kind : s.actors[0].id},
        actors: Array.from({length: 1 + (i % 4)}, (_, k) => ({id: film.cast[(i + k) % 12].id, at: k % 2 ? [wild(), wild()] : [0, 0], facing: k % 2 ? 'left' : 'right', mood: 'shocked', action: 'point', held: 'umbrella'})),
        props: Array.from({length: 8}, (_, k) => ({kind: words.prop[(i * 3 + k) % 25], at: k < 3 ? [0, 0] : [wild(), wild()], scale: [1, 9, .01, NaN, 4][k % 5], turn: wild(), color: '', motion: 'none', text: ''}))}));
    return film;
}

test('hostile coordinates still give a readable picture', () => {
    for (const seed of [1, 7, 42, 99]) {
        const film = hostile(seed);
        film.shots.forEach((_, i) => {
            const st = stage(film, i), cam = st.camera, where = `seed ${seed} shot ${i} (${cam.framing}, ${cam.move})`;
            const people = [...st.actors].sort((a, b) => a.x - b.x);
            for (let k = 1; k < people.length; k++) assert.ok(people[k].x - people[k - 1].x >= .99, `${where}: people overlap`);
            for (const p of st.props) for (const a of st.actors) if (Math.abs(p.z - a.z) < Math.min(.9, p.half + .35)) assert.ok(Math.abs(p.x - a.x) >= p.half + PERSON.half - .01, `${where}: ${p.kind} stands in a person`);
            for (const u of [0, .1, .25, .5, .75, 1]) {
                const v = cameraAt(cam, u, 3, i, st.inside);
                for (const p of st.props) {
                    const inside = Math.hypot(v.p[0] - p.x, v.p[2] - p.z) < p.half + .15 && v.p[1] < p.height + .1;
                    assert.ok(!inside, `${where}: camera inside ${p.kind} at ${u}`);
                }
                for (const a of st.actors) {
                    const wide = cam.framing === 'wide' || cam.framing === 'high', close = !wide && a.id !== cam.subject && !(cam.subject === 'scene');
                    const face = project(v, [a.x, 1.38, a.z]), feet = project(v, [a.x, .1, a.z]);
                    assert.ok(face, `${where}: ${a.id} behind the lens`);
                    if (close) continue;
                    assert.ok(face[0] > .04 && face[0] < .96 && face[1] > .04 && face[1] < .6, `${where}: face of ${a.id} at ${face.map(n => n.toFixed(2))} u=${u}`);
                    if (cam.framing === 'wide' || cam.framing === 'high') assert.ok(feet[1] < 1.02, `${where}: feet cut`);
                    const size = feet[1] - project(v, [a.x, 1.72, a.z])[1];
                    assert.ok(size > (cam.framing === 'wide' || cam.framing === 'high' ? .12 : .3), `${where}: ${a.id} too small (${size.toFixed(2)})`);
                }
                if (st.hero && !st.actors.length) { const c = project(v, [st.hero.x, st.hero.height / 2, st.hero.z]); assert.ok(c && c[0] > .1 && c[0] < .9 && c[1] > .05 && c[1] < .95, `${where}: focus prop out of frame`); }
            }
        });
    }
});

test('the request check refuses words it does not know', () => {
    const bad = structuredClone(en);
    bad.shots[0].set = 'moon base';
    assert.throws(() => checkRequest(request(bad)), /not a known set/);
    assert.throws(() => checkRequest({...request(en), width: 1000}), /9:16|size/);
    assert.deepEqual(checkRequest({...request(en), speakers: [0, 1, 2]}).speakers, [0, 1, 2]);
    assert.throws(() => checkRequest({...request(en), speakers: [0, 9]}), /speakers/);
    assert.throws(() => checkRequest({...request(en), only: [99]}), /does not exist/);
    assert.throws(() => checkRequest({...request(en), mode: 'video', voice: [{shot: 0, file: '../x.mp3'}]}), /missing|wrong/);
});

const jpeg = file => { const b = readFileSync(file); return b[0] === 0xff && b[1] === 0xd8 && b.at(-2) === 0xff && b.at(-1) === 0xd9; };
test('stills: the contract, end to end through the supervisor', {timeout: 600000}, async () => {
    const job = await run({mode: 'stills', film: en, only: [1, 4]});
    try {
        assert.equal(job.code, 0, job.err);
        assert.deepEqual(job.out.files.map(f => [f.shot, f.file]), [[1, 'shot-1.jpg'], [4, 'shot-4.jpg']]);
        for (const f of job.out.files) {
            const path = join(job.dir, f.file);
            assert.ok(jpeg(path));
            assert.equal(f.sha256, createHash('sha256').update(readFileSync(path)).digest('hex'));
            assert.equal(execFileSync('ffprobe', ['-v', 'error', '-show_entries', 'stream=width,height', '-of', 'csv=p=0', path], {encoding: 'utf8'}).trim(), '540,960');
        }
        const p = JSON.parse(readFileSync(join(job.dir, 'progress.json'), 'utf8'));
        assert.deepEqual([p.done, p.total, p.step], [2, 2, 'frames']);
        // A design picture is the same moment without the spoken caption over it.
        const plain = await run({mode: 'stills', film: en, only: [1], captions: false});
        try {
            assert.equal(plain.code, 0, plain.err);
            assert.ok(jpeg(join(plain.dir, 'shot-1.jpg')));
            assert.notEqual(plain.out.files[0].sha256, job.out.files[0].sha256);
        } finally { plain.clean(); }
    } finally { job.clean(); }
});

// Keep the full pixel and lighting cost while limiting the benchmark to six video frames.
for (const mode of ['stills', 'video']) {
    test(`full resolution: ${mode} and poster`, {
        timeout: 900000,
        skip: !process.env.FILM3D_BENCH && 'set FILM3D_BENCH=1 for the 1080p benchmark',
    }, async t => {
        const film = {...en, shots: [{...en.shots[0], line: 'Hi'}]};
        const job = await run({film, mode, fps: 5});
        try {
            assert.equal(job.code, 0, job.err);
            const file = join(job.dir, mode === 'video' ? job.out.cover : job.out.files[0].file);
            assert.ok(jpeg(file));
            t.diagnostic(createHash('sha256').update(readFileSync(file)).digest('hex'));
            for (const path of mode === 'video' ? [file, join(job.dir, job.out.video)] : [file]) {
                const dimensions = execFileSync('ffprobe', ['-v', 'error', '-select_streams', 'v:0', '-show_entries', 'stream=width,height', '-of', 'csv=p=0', path], {encoding: 'utf8'});
                assert.equal(dimensions.trim(), '1080,1920');
            }
            if (mode === 'video') assert.equal(job.out.frames, 6);
        } finally { job.clean(); }
    });
}

test('video: two shots decode with synchronized picture and sound', {
    timeout: 900000,
    skip: !process.env.FILM3D_VIDEO && 'set FILM3D_VIDEO=1 to render the short MP4',
}, async () => {
    const film = {...en, shots: en.shots.slice(0, 2)};
    // At 6 fps a frame is not a whole number of milliseconds, so parts that join with a gap show up.
    const job = await run({mode: 'video', film, width: 180, height: 320, fps: 6});
    try {
        assert.equal(job.code, 0, job.err);
        const path = join(job.dir, job.out.video);
        const {streams} = JSON.parse(execFileSync('ffprobe', ['-v', 'error', '-show_streams', '-of', 'json', path]));
        const video = streams.find(s => s.codec_type === 'video');
        const audio = streams.find(s => s.codec_type === 'audio');
        assert.deepEqual([video.codec_name, audio.codec_name], ['h264', 'aac']);
        assert.equal(+video.nb_frames, job.out.frames);
        assert.equal(video.avg_frame_rate, '6/1', 'every frame lasts the same time across the joins');
        assert.ok(Math.abs(+video.duration - audio.duration) < .1);
        execFileSync('ffmpeg', ['-nostdin', '-v', 'error', '-xerror', '-i', path, '-f', 'null', '-']);
    } finally { job.clean(); }
});

/** Runs render.mjs straight in `dir`, as a Modal container does (no supervisor there: Modal is the sandbox). */
async function direct(request, dir) {
    const child = spawn(process.execPath, [join(import.meta.dirname, '../src/render.mjs')], {cwd: dir, env: {PATH: process.env.PATH, HOME: dir}});
    let out = '', err = '';
    child.stdout.on('data', d => { out += d; }); child.stderr.on('data', d => { err += d; });
    child.stdin.end(JSON.stringify({kit: KIT, ...request}));
    const code = await new Promise(done => child.on('close', done));
    return {code, err, out: code === 0 ? JSON.parse(out.trim().split('\n').at(-1)) : null};
}

test('video: parts drawn on two machines join into the same checked film', {
    timeout: 900000,
    skip: !process.env.FILM3D_VIDEO && 'set FILM3D_VIDEO=1 to render the short MP4',
}, async () => {
    const film = {...en, shots: en.shots.slice(0, 2)}, base = {film, width: 180, height: 320, fps: 5, browsers: 1};
    const dirs = [0, 1, 2].map(() => mkdtempSync(join(tmpdir(), 'film3d-part-')));
    try {
        const parts = await Promise.all([0, 1].map(index => direct({...base, mode: 'video-part', part: {index, count: 2}}, dirs[index])));
        parts.forEach(p => assert.equal(p.code, 0, p.err));
        assert.ok(parts.every(p => p.out.parts.length >= 1) && parts[0].out.frames === parts[1].out.frames);
        assert.ok(existsSync(join(dirs[0], 'cover.jpg')) && !existsSync(join(dirs[1], 'cover.jpg')), 'the part with frame 0 draws the cover');
        const files = [...parts[0].out.parts.map(f => [0, f]), ...parts[1].out.parts.map(f => [1, f]), [0, 'cover.jpg']];
        // One part missing: the join refuses.
        for (const [i, f] of files.slice(1)) copyFileSync(join(dirs[i], f), join(dirs[2], f));
        const missing = await direct({...base, mode: 'video-join', part: {index: 0, count: 2}}, dirs[2]);
        assert.equal(missing.code, 1);
        assert.match(missing.err, /A part of the video is missing/);
        copyFileSync(join(dirs[files[0][0]], files[0][1]), join(dirs[2], files[0][1]));
        const joined = await direct({...base, mode: 'video-join', part: {index: 0, count: 2}}, dirs[2]);
        assert.equal(joined.code, 0, joined.err);
        assert.equal(joined.out.frames, parts[0].out.frames);
        const path = join(dirs[2], joined.out.video);
        const {streams} = JSON.parse(execFileSync('ffprobe', ['-v', 'error', '-count_packets', '-show_streams', '-of', 'json', path]));
        assert.equal(+streams.find(s => s.codec_type === 'video').nb_read_packets, joined.out.frames);
        execFileSync('ffmpeg', ['-nostdin', '-v', 'error', '-xerror', '-i', path, '-f', 'null', '-']);
    } finally { dirs.forEach(d => rmSync(d, {recursive: true, force: true})); }
});

test('the request check knows parts, browsers and the design sheet', () => {
    const base = {kit: KIT, film: en};
    assert.throws(() => checkRequest({...base, mode: 'video-part'}), /video-part needs a part/);
    assert.throws(() => checkRequest({...base, mode: 'video-part', part: {index: 2, count: 2}}), /part needs/);
    assert.throws(() => checkRequest({...base, mode: 'stills', browsers: 0}), /browsers/);
    assert.throws(() => checkRequest({...base, mode: 'stills', sheet: true, items: []}), /design sheet/);
    assert.equal(checkRequest({...base, mode: 'stills'}).browsers, 2);
    assert.deepEqual([checkRequest({...base, mode: 'stills'}).captions, checkRequest({...base, mode: 'stills', captions: false}).captions], [true, false]);
    assert.deepEqual(checkRequest({...base, mode: 'video-join', part: {index: 0, count: 4}}).part, {index: 0, count: 4});
});

test('every word draws without an error', {timeout: 3600000, skip: !process.env.FILM3D_FULL && 'set FILM3D_FULL=1 to draw all 25 coverage stills'}, async () => {
    const job = await run({mode: 'stills', film: coverage()});
    try { assert.equal(job.code, 0, job.err); assert.equal(job.out.files.length, 25); } finally { job.clean(); }
});

const failing = async (req, pattern, options) => {
    const job = await run(req, options);
    try {
        assert.notEqual(job.code, 0);
        const lines = job.err.trim().split('\n');
        assert.match(lines.at(-1), /^Error: /);
        assert.match(lines.at(-1), pattern);
    } finally { job.clean(); }
};
test('failures exit non-zero with one Error line', {timeout: 300000}, async t => {
    await t.test('not JSON', () => failing({}, /not valid JSON/, {raw: '{oops'}));
    await t.test('unknown mode', () => failing({mode: 'gif', film: en}, /mode/));
    await t.test('missing kit', () => failing({mode: 'stills', film: en, kit: '/nowhere'}, /kit/));
    await t.test('unknown word', () => { const bad = structuredClone(en); bad.shots[2].effect = 'lava'; return failing({mode: 'stills', film: bad}, /not a known effect/); });
    await t.test('missing recorded line', () => failing({mode: 'video', film: en, voice: en.shots.map((_, i) => ({shot: i, file: `line-${i}.mp3`}))}, /line for shot 1 is missing/));
    await t.test('unreadable recorded line', () => failing({mode: 'video', film: en, voice: en.shots.map((_, i) => ({shot: i, file: `line-${i}.mp3`}))}, /cannot be read/, {files: Object.fromEntries(en.shots.map((_, i) => [`line-${i}.mp3`, 'not sound']))}));
    await t.test('a stray file in the work folder', () => failing({mode: 'stills', film: en}, /work folder must be empty/, {files: {'notes.txt': 'x'}}));
});

test('no kit or skill file is copied into the worker', () => {
    const kit = new Set(execFileSync('ls', [KIT], {encoding: 'utf8'}).split('\n').filter(Boolean));
    const ours = execFileSync('git', ['ls-files', '--others', '--cached', '--exclude-standard', '.'], {cwd: new URL('..', import.meta.url), encoding: 'utf8'}).split('\n').filter(Boolean);
    for (const f of ours) assert.ok(!kit.has(f.split('/').at(-1)), `${f} shares a name with a kit file`);
    for (const f of ours.filter(f => /\.(m?jsx?|py)$/.test(f) && !f.endsWith('worker.test.mjs'))) {
        const text = readFileSync(new URL('../' + f, import.meta.url), 'utf8');
        assert.doesNotMatch(text, /LOCKED LOOK|The Lighthouse in Pyjamas|Mediterranean mother/, `${f} quotes the skill`);
    }
    assert.ok(existsSync(join(KIT, 'draw.ts')), 'the kit is installed for the render tests');
});
