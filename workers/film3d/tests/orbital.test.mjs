/**
 * The Orbital backend, drawn for real in the sandbox. Needs the owner's kit in docs/external/orbital (ORBITAL_KIT);
 * skipped without it. FILM3D_VIDEO=1 also renders the whole 12.7 s film at 360 x 640 with one sample per frame.
 */
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {existsSync} from 'node:fs';
import {join, resolve} from 'node:path';
import {test} from 'node:test';
import {checkWords, FRAMES, page} from '../src/orbital.mjs';
import {checkRequest} from '../src/request.mjs';
import {run} from './run.mjs';

const KIT = resolve(process.env.ORBITAL_KIT ?? resolve(import.meta.dirname, '../../../docs/external/orbital'), 'assets');
const ready = existsSync(join(KIT, 'film.js'));
const words = {hook: ['WHY', 'DO', 'CATS', 'LOVE', 'BOXES'], questions: ['SAFETY?', 'WARMTH?', 'CURIOSITY?', 'ALL.'], win: ['ONE|BOX', 'HIDE', 'NAP', 'POUNCE'], action: 'FOLLOW', keyword: 'MEOW'};
const lines = ['Why do cats love boxes?', 'Safety? Warmth? All of it.', 'One box is a hideout, a bed and a hunting blind.', 'Follow for more cats.'];
const film = (said = lines) => ({schema: 'orbital.v1', language: 'en', title: 'Cats', cast: [], objects: [], shots: said.map(line => ({line, speaker: 'narrator', beat: 'x'}))});
const request = (more = {}) => ({mode: 'stills', film: film(), kit: KIT, backend: 'orbital', words, samples: 1, times: [1.4, 7.6], ...more});
const spread = file => {
    const stats = execFileSync('ffmpeg', ['-v', 'error', '-i', file, '-vf', 'scale=64:-1,format=gray,signalstats,metadata=print:file=-', '-f', 'null', '-'], {encoding: 'utf8'});
    return Number(/YMAX=(\d+)/.exec(stats)[1]) - Number(/YMIN=(\d+)/.exec(stats)[1]);
};

test('the words are checked the way the kit builds them', () => {
    assert.doesNotThrow(() => checkWords(words));
    assert.throws(() => checkWords({...words, keyword: 'CAT'}), /keyword must have four letters/);
    assert.throws(() => checkWords({...words, hook: ['ONE']}), /5 hook words/);
});

test('the request needs an Orbital film, words and moments', () => {
    assert.throws(() => checkRequest(request({film: {...film(), schema: 'film.v1'}})), /orbital/i);
    assert.throws(() => checkRequest(request({times: []})), /times/);
    assert.throws(() => checkRequest(request({samples: 40})), /samples/);
    assert.equal(checkRequest(request({samples: undefined})).samples, 8);
});

test('the film is bundled with these words and nothing else from outside the kit', {skip: !ready && 'no Orbital kit'}, async () => {
    const html = await page(KIT, words, 360);
    assert.match(html, /MEOW/);
    assert.match(html, /bundledFonts/);
    await assert.rejects(page(KIT, words, 361), /multiple of 18 up to 1080/);
});

test('stills: each moment is a full-size frame of the film', {skip: !ready && 'no Orbital kit', timeout: 600000}, async () => {
    const job = await run(request());
    try {
        assert.equal(job.code, 0, job.err);
        assert.deepEqual(job.out.files.map(f => f.shot), [0, 1]);
        for (const f of job.out.files) {
            const path = join(job.dir, f.file);
            assert.equal(execFileSync('ffprobe', ['-v', 'error', '-show_entries', 'stream=width,height', '-of', 'csv=p=0', path], {encoding: 'utf8'}).trim(), '540,960');
            assert.ok(spread(path) > 40, `${f.file} is not flat`);
        }
    } finally { job.clean(); }
});

test('video: a spoken line too long for its beat fails with its message', {skip: !ready && 'no Orbital kit', timeout: 600000}, async () => {
    const long = [...lines];
    long[0] = 'Why do cats love boxes so much more than anything else in the whole house, honestly?';
    const job = await run(request({mode: 'video', film: film(long), width: 360, height: 640, times: undefined}));
    try {
        assert.notEqual(job.code, 0);
        assert.match(job.err, /Line 1 is too long for its beat/);
    } finally { job.clean(); }
});

test('video: 381 frames with the music and the voice at -14 LUFS', {
    skip: (!ready && 'no Orbital kit') || (!process.env.FILM3D_VIDEO && 'set FILM3D_VIDEO=1 to render the Orbital film'),
    timeout: 3600000,
}, async () => {
    const job = await run(request({mode: 'video', width: 360, height: 640, times: undefined}));
    try {
        assert.equal(job.code, 0, job.err);
        assert.equal(job.out.frames, FRAMES);
        assert.ok(Math.abs(job.out.loudness.lufs + 14) <= 1, `loudness ${job.out.loudness.lufs}`);
        const path = join(job.dir, job.out.video);
        const {streams} = JSON.parse(execFileSync('ffprobe', ['-v', 'error', '-count_packets', '-show_streams', '-of', 'json', path]));
        assert.equal(+streams.find(s => s.codec_type === 'video').nb_read_packets, FRAMES);
        assert.ok(streams.some(s => s.codec_type === 'audio'));
    } finally { job.clean(); }
});
