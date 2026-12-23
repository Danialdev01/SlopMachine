/**
 * Reads one request on stdin and draws stills or a whole video. Started by isolate.py in a private folder.
 * The plan is data: it is only measured, placed and painted, never run.
 *
 * A video can also be drawn on several machines: each runs "video-part" for its share of the frame ranges,
 * and one runs "video-join" with every part-NNN.mp4 (and cover.jpg) in its folder.
 */
import {execFileSync, spawn} from 'node:child_process';
import {createHash} from 'node:crypto';
import {once} from 'node:events';
import {lstatSync, readFileSync, readdirSync, renameSync, rmSync, writeFileSync} from 'node:fs';
import {launch, drawingTab, encoder as selectEncoder, metrics} from './graphics.mjs';
import {ENCODE, checkMix, master, measure} from '../../hyperframes/src/audio.mjs';
import {bundle} from './bundle.mjs';
import * as explainer from './explainer.mjs';
import * as orbital from './orbital.mjs';
import {stage} from './stage.mjs';
import {MAX_SECONDS, checkRequest} from './request.mjs';
import {active, frames, layout} from './timeline.mjs';

const RATE = 48000;
const fail = message => { throw Error(message); };
const sha = file => createHash('sha256').update(readFileSync(file)).digest('hex');
const ff = (...args) => execFileSync('ffmpeg', ['-nostdin', '-v', 'error', '-threads', '2', '-filter_threads', '2', '-y', ...args], {maxBuffer: 1 << 28});
const progress = (done, total, step) => { writeFileSync('progress.tmp', JSON.stringify({done, total, step})); renameSync('progress.tmp', 'progress.json'); };
const started = performance.now();

async function open(html, film) {
    const browser = await launch({width: 360, height: 640});
    try {
        const page = await drawingTab(browser), problems = [];
        page.on('pageerror', e => problems.push(String(e.message ?? e).split('\n')[0]));
        page.on('error', () => problems.push('the drawing page ran out of memory'));
        await page.setOfflineMode(true);
        await page.setContent(html);
        const gl = await page.evaluate(data => window.setup(data), film);
        if (gl === 'no webgl2') fail('Chromium has no WebGL 2');
        return {browser, async draw(t, options) {
            const {jpeg, text, poster} = await page.evaluate((a, b) => window.draw(a, b), t, options);
            if (problems.length) fail(problems[0]);
            return {jpeg: Buffer.from(jpeg, 'base64'), text, poster};
        }};
    } catch (e) { await browser.close().catch(() => {}); throw e; }
}

/** Run `jobs` on up to `count` browsers. A browser is replaced after a long run so its memory stays small. */
async function pool(html, film, jobs, count, work, opener = open) {
    const queue = [...jobs];
    await Promise.all(Array.from({length: Math.min(count, queue.length)}, async () => {
        let page = null, used = 0;
        try {
            while (queue.length) {
                const job = queue.shift();
                if (page && used > 8) { await page.browser.close(); page = null; used = 0; }
                page ??= await opener(html, film); used++;
                await work(page, job);
            }
        } catch (e) { queue.length = 0; throw e; } finally { await page?.browser.close().catch(() => {}); }
    }));
}

/** Studio voices: the narrator, then one distinct voice per cast member (variant and pitch). */
const VOICES = [['', 42], ['+m3', 30], ['+f2', 62], ['+m5', 36], ['+f4', 54]];

/** One take per line. Each line is trimmed to its sound. */
async function speech(film, voice, speakers = []) {
    const takes = [];
    for (const [i, shot] of film.shots.entries()) {
        progress(i, film.shots.length, 'voice');
        let file = voice?.get(i);
        if (voice) {
            if (!lstatSync(file, {throwIfNoEntry: false})?.isFile()) fail(`The recorded line for shot ${i + 1} is missing`);
        } else {
            const {default: speak} = await import('espeak-ng');
            const [variant, pitch] = VOICES[speakers[i] ?? 0] ?? VOICES[0];
            const said = await speak({arguments: ['-w', 'said.wav', '-s', '178', '-p', String(pitch), '-v', (film.language === 'ms' ? 'ms' : 'en-us') + variant, '--', shot.line]});
            writeFileSync(file = 'said.wav', Buffer.from(said.FS.readFile('said.wav')));
        }
        let pcm;
        try { pcm = ff('-i', file, '-vn', '-ar', String(RATE), '-ac', '1', '-f', 's16le', '-'); } catch { fail(`The recorded line for shot ${i + 1} cannot be read`); }
        const sound = active(pcm, RATE) ?? fail(`The recorded line for shot ${i + 1} is silent`);
        takes.push(pcm.subarray(sound[0] * 2, sound[1] * 2));
    }
    rmSync('said.wav', {force: true});
    return takes;
}

/** What draws the pictures: the 3D kit or the explainer scene, with the page, its data and its opener. */
async function source(req, timeline, size) {
    if (req.backend === 'orbital') {
        const view = {width: req.width, height: req.height, samples: req.samples};
        return {html: await orbital.page(req.kit, req.words, req.width), opener: html => orbital.open(html, view), cover: {}, data: null};
    }
    if (req.backend === 'explainer') {
        return {html: await explainer.page(req.kit, req.scene), opener: (html, data) => explainer.open(html, data, req.width), cover: {},
            data: explainer.filmData(req.film, timeline, req.fps, req.sheet ? req.items : null)};
    }
    const html = await bundle(req.kit);
    timeline.words = timeline.shots.flatMap(s => s.words);
    return {html, opener: open, cover: {captions: false}, data: {timeline, stages: req.film.shots.map((_, i) => stage(req.film, i)), fps: req.fps, out: [req.width, req.height], size}};
}

async function stills(req) {
    const timeline = layout(req.film.shots), files = [];
    if (req.width > 540) req = {...req, width: 540, height: 960};
    const {html, data, opener} = await source(req, timeline, [req.width, req.height]);
    // A still is the shot's key moment; Orbital names its moments in `times`.
    const moment = i => req.backend === 'orbital' ? req.times[i] : timeline.shots[i].start + (timeline.shots[i].end - timeline.shots[i].start) * .64;
    progress(0, req.only.length, 'frames');
    await pool(html, data, req.only, req.browsers, async (page, i) => {
        const file = `shot-${i}.jpg`;
        const start = performance.now();
        writeFileSync(file, (await page.draw(moment(i), {quality: .9, ...(req.backend === '3d' && req.captions === false ? {captions: false} : {})})).jpeg);
        metrics.drawMs += performance.now() - start;
        files.push({shot: i, file, sha256: sha(file)});
        progress(files.length, req.only.length, 'frames');
    }, opener).catch(e => fail(e.message));
    if (req.backend === 'explainer' && files.every(f => explainer.blank(f.file))) fail('The scene draws nothing: every still is one flat colour');
    return {ok: true, files: files.sort((a, b) => a.shot - b.shot)};
}

/** The voice, the timeline it sets and the frame ranges, the same on every machine for the same request. */
async function prepare(req) {
    const takes = await speech(req.film, req.voice, req.speakers);
    if (req.backend === 'orbital') orbital.fit(takes, RATE);
    // Orbital's film is fixed: its four beats set the timeline, and each line must fit inside its beat.
    const timeline = req.backend === 'orbital'
        ? {duration: orbital.DURATION, total: Math.round(orbital.DURATION * req.fps), shots: orbital.BEATS.map(([a, b], shot) => ({shot, from: Math.round(a * req.fps), to: Math.round(b * req.fps)}))}
        : frames(layout(req.film.shots, takes.map(t => t.length / 2 / RATE)), req.fps), total = timeline.total;
    if (timeline.duration > MAX_SECONDS) fail(`The film is ${Math.round(timeline.duration)} seconds long; the limit is ${MAX_SECONDS}. Shorten the lines`);
    // Ranges small enough that every browser on every machine stays busy, never across a shot, at most 100 frames.
    const workers = req.browsers * (req.part?.count ?? 1);
    // Short films also need enough frame ranges for all assigned containers.
    const minimum = req.part ? Math.min(24, Math.max(1, Math.floor(total / (2 * req.part.count)))) : 24;
    const size = Math.max(minimum, Math.min(100, Math.ceil(total / (workers * 3))));
    const jobs = timeline.shots.flatMap(s => { const list = [], n = Math.max(1, Math.round((s.to - s.from) / size)); for (let i = 0; i < n; i++) list.push([s.from + Math.round((s.to - s.from) * i / n), s.from + Math.round((s.to - s.from) * (i + 1) / n)]); return list; })
        .filter(([a, b]) => b > a).map(([from, to], id) => ({id, from, to, file: `part-${String(id).padStart(3, '0')}.mp4`}));
    return {takes, timeline, total, jobs};
}

/** Draw and encode `jobs`, one part file each; the range starting at frame 0 also gives the cover. */
async function draw(req, timeline, jobs) {
    const {html, data, opener, cover} = await source(req, timeline, [req.width, req.height]);
    const total = jobs.reduce((n, j) => n + j.to - j.from, 0), first = timeline.shots[0];
    const codec = selectEncoder(req);
    let done = 0;
    progress(0, total, 'frames');
    await pool(html, data, jobs, req.browsers, async (page, job) => {
        // Part zero owns the cover even if its timestamp falls in a different part.
        const posterFrame = Math.round(first.from + (first.to - first.from) * .6);
        const reuse = job.from === 0 && posterFrame < job.to && req.backend !== 'explainer';
        if (job.from === 0 && !reuse) writeFileSync('cover.jpg', (await page.draw(posterFrame / req.fps, {quality: .92, ...cover})).jpeg);
        const encoder = spawn('ffmpeg', ['-v', 'error', '-y', '-f', 'image2pipe', '-framerate', String(req.fps), '-vcodec', 'mjpeg', '-i', '-', '-vf', 'scale=in_range=full:out_range=tv:out_color_matrix=bt709', '-threads', '2', ...codec,
            '-pix_fmt', 'yuv420p', '-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709', '-color_range', 'tv', '-bf', '0', '-video_track_timescale', '90000', job.file], {stdio: ['pipe', 'ignore', 'inherit']});
        const closed = once(encoder, 'close');
        encoder.stdin.on('error', () => {});
        try {
            let drain;
            for (let n = job.from; n < job.to; n++) {
                const capture = reuse && n === posterFrame;
                // Overlap one browser capture with backpressure from the previous JPEG.
                const start = performance.now();
                const [{jpeg, poster}] = await Promise.all([
                    page.draw(n / req.fps, {quality: .93, cover: capture}).then(frame => {
                        metrics.drawMs += performance.now() - start;
                        return frame;
                    }), drain,
                ]);
                if (encoder.exitCode !== null || encoder.stdin.destroyed) fail('Video encoding failed');
                if (capture) writeFileSync('cover.jpg', req.backend === 'orbital' ? jpeg : Buffer.from(poster, 'base64'));
                drain = undefined;
                if (!encoder.stdin.write(jpeg)) {
                    const at = performance.now();
                    drain = new Promise(resolve => encoder.stdin.once('drain', resolve));
                    drain = Promise.race([drain, closed]).then(() => { metrics.drainMs += performance.now() - at; });
                }
                progress(++done, total, 'frames');
            }
        } finally { encoder.stdin.end(); }
        if ((await closed)[0] !== 0) fail('Video encoding failed');
    }, opener);
}

/** Part files and the mastered voice become film.mp4, checked frame for frame. */
function join(req, {takes, timeline, total}, parts) {
    progress(total, total, 'finishing');
    let track;
    if (req.backend === 'orbital') track = orbital.mix(ff, req.kit, takes, RATE);
    else {
        track = Buffer.alloc(Math.ceil(total / req.fps * RATE) * 2);
        takes.forEach((t, i) => t.copy(track, Math.round(timeline.shots[i].voice * RATE) * 2));
    }
    writeFileSync('speech.raw', track);
    master(ff, 'speech.raw', 'mastered.raw');
    if (!lstatSync('cover.jpg', {throwIfNoEntry: false})?.isFile()) fail('The cover is missing');
    writeFileSync('parts.txt', parts.map(f => `file '${f}'\n`).join(''));
    // An MP4 states its length in whole milliseconds, so concat leaves a gap after most parts: time every frame by its number.
    ff('-f', 'concat', '-safe', '1', '-i', 'parts.txt', '-f', 's16le', '-ar', String(RATE), '-ac', '1', '-i', 'mastered.raw', '-map', '0:v', '-map', '1:a', '-c:v', 'copy', '-bsf:v', `setts=ts=N/(${req.fps}*TB):duration=1/(${req.fps}*TB)`, ...ENCODE, '-movflags', '+faststart', 'film.mp4');
    const {streams} = JSON.parse(execFileSync('ffprobe', ['-v', 'error', '-count_packets', '-show_streams', '-of', 'json', 'film.mp4']));
    const v = streams.find(s => s.codec_type === 'video'), a = streams.find(s => s.codec_type === 'audio');
    if (v?.width !== req.width || v.height !== req.height || +v.nb_read_packets !== total || !a || Math.abs(+a.duration - total / req.fps) > .1) fail('The finished video did not pass its check');
    const {lufs, true_peak} = checkMix(measure('-i', 'film.mp4'));
    for (const file of ['speech.raw', 'mastered.raw', 'parts.txt', ...parts]) rmSync(file, {force: true});
    return {ok: true, video: 'film.mp4', cover: 'cover.jpg', sha256: sha('film.mp4'), cover_sha256: sha('cover.jpg'), duration_ms: Math.round(total / req.fps * 1000), frames: total,
        loudness: {lufs, true_peak}, shots: timeline.shots.map(s => ({shot: s.shot, start_ms: Math.round(s.from / req.fps * 1000), end_ms: Math.round(s.to / req.fps * 1000)}))};
}

async function main() {
    const chunks = [];
    for await (const chunk of process.stdin) chunks.push(chunk);
    let input;
    try { input = JSON.parse(Buffer.concat(chunks).toString('utf8')); } catch { fail('The request is not valid JSON'); }
    const req = checkRequest(input);
    progress(0, 0, 'preparing');
    if (req.mode === 'stills') return stills(req);
    const plan = await prepare(req);
    if (req.mode === 'video-part') {
        const mine = plan.jobs.filter(j => j.id % req.part.count === req.part.index);
        await draw(req, plan.timeline, mine);
        return {ok: true, parts: mine.map(j => j.file), frames: plan.total};
    }
    if (req.mode === 'video-join') {
        const parts = plan.jobs.map(j => j.file);
        const missing = parts.find(f => !lstatSync(f, {throwIfNoEntry: false})?.isFile());
        if (missing) fail(`A part of the video is missing: ${missing}`);
        if (readdirSync('.').some(f => /^part-\d{3}\.mp4$/.test(f) && !parts.includes(f))) fail('A part of the video belongs to another drawing');
        return join(req, plan, parts);
    }
    await draw(req, plan.timeline, plan.jobs);
    return join(req, plan, plan.jobs.map(j => j.file));
}

main().then(result => { process.stdout.write(JSON.stringify({...result, performance: {...metrics, wallMs: performance.now() - started}}) + '\n', () => process.exit(0)); },
    e => { process.stderr.write(String(e?.stack ?? e).slice(0, 8000).replace(/^/gm, 'log: ') + '\nError: ' + String(e?.message ?? e).split('\n')[0].slice(0, 280) + '\n', () => process.exit(1)); });
