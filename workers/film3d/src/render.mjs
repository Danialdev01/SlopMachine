/**
 * Reads one request on stdin and draws stills or a whole video. Started by isolate.py in a private folder.
 * The plan is data: it is only measured, placed and painted, never run.
 */
import {execFileSync, spawn} from 'node:child_process';
import {createHash} from 'node:crypto';
import {once} from 'node:events';
import {lstatSync, readFileSync, renameSync, rmSync, writeFileSync} from 'node:fs';
import puppeteer from 'puppeteer-core';
import {ENCODE, checkMix, master, measure} from '../../hyperframes/src/audio.mjs';
import {bundle} from './bundle.mjs';
import * as explainer from './explainer.mjs';
import {stage} from './stage.mjs';
import {MAX_SECONDS, checkRequest} from './request.mjs';
import {active, frames, layout} from './timeline.mjs';

const RATE = 48000;
const fail = message => { throw Error(message); };
const sha = file => createHash('sha256').update(readFileSync(file)).digest('hex');
const ff = (...args) => execFileSync('ffmpeg', ['-nostdin', '-v', 'error', '-threads', '2', '-filter_threads', '2', '-y', ...args], {maxBuffer: 1 << 28});
const progress = (done, total, step) => { writeFileSync('progress.tmp', JSON.stringify({done, total, step})); renameSync('progress.tmp', 'progress.json'); };

async function open(html, film) {
    const browser = await puppeteer.launch({
        executablePath: '/usr/lib/chromium/chromium', pipe: true, headless: true, protocolTimeout: 600000, defaultViewport: {width: 360, height: 640},
        args: ['--no-sandbox', '--no-zygote', '--single-process', '--in-process-gpu', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--disable-dev-shm-usage', '--disable-background-networking', '--disable-crash-reporter', '--disable-breakpad', '--disable-crashpad-for-testing', '--disable-extensions', '--mute-audio', '--js-flags=--max-old-space-size=768'],
    });
    try {
        const page = await browser.newPage(), problems = [];
        page.on('pageerror', e => problems.push(String(e.message ?? e).split('\n')[0]));
        page.on('error', () => problems.push('the drawing page ran out of memory'));
        await page.setOfflineMode(true);
        await page.setContent(html);
        const gl = await page.evaluate(data => window.setup(data), film);
        if (gl === 'no webgl2') fail('Chromium has no WebGL 2');
        return {browser, async draw(t, options) {
            const {jpeg, text} = await page.evaluate((a, b) => window.draw(a, b), t, options);
            if (problems.length) fail(problems[0]);
            return {jpeg: Buffer.from(jpeg, 'base64'), text};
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

/** One voice track. Each line is trimmed to its sound, and its words share that sound by length. */
/** Studio voices: the narrator, then one distinct voice per cast member (variant and pitch). */
let SPEAKERS = [];
const VOICES = [['', 42], ['+m3', 30], ['+f2', 62], ['+m5', 36], ['+f4', 54]];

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

async function main() {
    const chunks = [];
    for await (const chunk of process.stdin) chunks.push(chunk);
    let input;
    try { input = JSON.parse(Buffer.concat(chunks).toString('utf8')); } catch { fail('The request is not valid JSON'); }
    const {mode, film, kit, width, height, fps, only, voice, backend, scene, speakers} = checkRequest(input);
    SPEAKERS = speakers;
    progress(0, 0, 'preparing');
    if (backend === 'explainer') return drawExplainer({mode, film, kit, fps, only, voice, scene});
    const stages = film.shots.map((_, i) => stage(film, i));
    const html = await bundle(kit);

    if (mode === 'stills') {
        const timeline = layout(film.shots), files = [];
        timeline.words = timeline.shots.flatMap(s => s.words);
        const k = Math.min(1, 540 / width), out = [Math.round(width * k / 2) * 2, Math.round(height * k / 2) * 2], data = {timeline, stages, fps, out, size: out};
        progress(0, only.length, 'frames');
        await pool(html, data, only, 2, async (page, i) => {
            const s = timeline.shots[i], file = `shot-${i}.jpg`;
            const {jpeg} = await page.draw(s.start + (s.end - s.start) * .64, {quality: .9});
            writeFileSync(file, jpeg);
            files.push({shot: i, file, sha256: sha(file)});
            progress(files.length, only.length, 'frames');
        }).catch(e => fail(e.message));
        return {ok: true, files: files.sort((a, b) => a.shot - b.shot)};
    }

    const takes = await speech(film, voice, SPEAKERS);
    const timeline = frames(layout(film.shots, takes.map(t => t.length / 2 / RATE)), fps), total = timeline.total;
    timeline.words = timeline.shots.flatMap(s => s.words);
    if (timeline.duration > MAX_SECONDS) fail(`The film is ${Math.round(timeline.duration)} seconds long; the limit is ${MAX_SECONDS}. Shorten the lines`);
    const track = Buffer.alloc(Math.ceil(total / fps * RATE) * 2);
    takes.forEach((t, i) => t.copy(track, Math.round(timeline.shots[i].voice * RATE) * 2));
    writeFileSync('speech.raw', track);
    master(ff, 'speech.raw', 'mastered.raw');

    // The 3D picture is drawn smaller and scaled up; long films use a smaller one so they finish in time.
    const k = timeline.duration > 100 ? .5 : 2 / 3, even = v => Math.round(v / 2) * 2;
    const data = {timeline, stages, fps, out: [width, height], size: [even(width * k), even(height * k)]};
    const jobs = timeline.shots.flatMap(s => { const list = [], n = Math.max(1, Math.round((s.to - s.from) / 100)); for (let i = 0; i < n; i++) list.push([s.from + Math.round((s.to - s.from) * i / n), s.from + Math.round((s.to - s.from) * (i + 1) / n)]); return list; })
        .filter(([a, b]) => b > a).map(([from, to], id) => ({from, to, file: `part-${String(id).padStart(3, '0')}.mp4`}));
    let done = 0;
    progress(0, total, 'frames');
    const first = timeline.shots[0];
    await pool(html, data, jobs, 3, async (page, job) => {
        if (job.from === 0) writeFileSync('cover.jpg', (await page.draw(Math.round((first.from + (first.to - first.from) * .6)) / fps, {quality: .92, captions: false})).jpeg);
        const encoder = spawn('ffmpeg', ['-nostdin', '-v', 'error', '-y', '-f', 'image2pipe', '-framerate', String(fps), '-vcodec', 'mjpeg', '-i', 'pipe:0', '-vf', 'scale=in_range=full:out_range=tv:out_color_matrix=bt709', '-threads', '2', '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '18',
            '-pix_fmt', 'yuv420p', '-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709', '-color_range', 'tv', '-bf', '0', '-video_track_timescale', '90000', job.file].map(x => x === 'pipe:0' ? '-' : x).filter(x => x !== '-nostdin'), {stdio: ['pipe', 'ignore', 'inherit']});
        const closed = once(encoder, 'close');
        encoder.stdin.on('error', () => {});
        try {
            for (let n = job.from; n < job.to; n++) {
                const {jpeg} = await page.draw(n / fps, {quality: .93});
                if (!encoder.stdin.write(jpeg)) await Promise.race([once(encoder.stdin, 'drain'), closed]);
                progress(++done, total, 'frames');
            }
        } finally { encoder.stdin.end(); }
        if ((await closed)[0] !== 0) fail('Video encoding failed');
    });

    progress(total, total, 'finishing');
    writeFileSync('parts.txt', jobs.map(j => `file '${j.file}'\n`).join(''));
    ff('-f', 'concat', '-safe', '1', '-i', 'parts.txt', '-f', 's16le', '-ar', String(RATE), '-ac', '1', '-i', 'mastered.raw', '-map', '0:v', '-map', '1:a', '-c:v', 'copy', ...ENCODE, '-movflags', '+faststart', 'film.mp4');
    const {streams} = JSON.parse(execFileSync('ffprobe', ['-v', 'error', '-count_packets', '-show_streams', '-of', 'json', 'film.mp4']));
    const v = streams.find(s => s.codec_type === 'video'), a = streams.find(s => s.codec_type === 'audio');
    if (v?.width !== width || v.height !== height || +v.nb_read_packets !== total || !a || Math.abs(+a.duration - total / fps) > .1) fail('The finished video did not pass its check');
    const {lufs, true_peak} = checkMix(measure('-i', 'film.mp4'));
    for (const file of ['speech.raw', 'mastered.raw', 'parts.txt', ...jobs.map(j => j.file)]) rmSync(file, {force: true});
    return {ok: true, video: 'film.mp4', cover: 'cover.jpg', sha256: sha('film.mp4'), cover_sha256: sha('cover.jpg'), duration_ms: Math.round(total / fps * 1000), frames: total,
        loudness: {lufs, true_peak}, shots: timeline.shots.map(s => ({shot: s.shot, start_ms: Math.round(s.from / fps * 1000), end_ms: Math.round(s.to / fps * 1000)}))};
}

/** The same stills and video, drawn by a scene written for the explainer-video engine. */
async function drawExplainer({mode, film, kit, fps, only, voice, scene}) {
    const html = await explainer.page(kit, scene);
    if (mode === 'stills') {
        const timeline = layout(film.shots), files = [];
        const data = explainer.filmData(film, timeline, fps);
        progress(0, only.length, 'frames');
        await pool(html, data, only, 2, async (page, i) => {
            const s = timeline.shots[i], file = `shot-${i}.jpg`;
            writeFileSync(file, (await page.draw(s.start + (s.end - s.start) * .64, {quality: .88})).jpeg);
            files.push({shot: i, file, sha256: sha(file)});
            progress(files.length, only.length, 'frames');
        }, explainer.open).catch(e => fail(e.message));
        if (files.every(f => explainer.blank(f.file))) fail('The scene draws nothing: every still is one flat colour');
        return {ok: true, files: files.sort((a, b) => a.shot - b.shot)};
    }

    const takes = await speech(film, voice, SPEAKERS);
    const timeline = frames(layout(film.shots, takes.map(t => t.length / 2 / RATE)), fps), total = timeline.total;
    if (timeline.duration > MAX_SECONDS) fail(`The film is ${Math.round(timeline.duration)} seconds long; the limit is ${MAX_SECONDS}. Shorten the lines`);
    const track = Buffer.alloc(Math.ceil(total / fps * RATE) * 2);
    takes.forEach((t, i) => t.copy(track, Math.round(timeline.shots[i].voice * RATE) * 2));
    writeFileSync('speech.raw', track);
    master(ff, 'speech.raw', 'mastered.raw');
    const data = explainer.filmData(film, timeline, fps);
    const jobs = timeline.shots.flatMap(s => { const list = [], n = Math.max(1, Math.round((s.to - s.from) / 100)); for (let i = 0; i < n; i++) list.push([s.from + Math.round((s.to - s.from) * i / n), s.from + Math.round((s.to - s.from) * (i + 1) / n)]); return list; })
        .filter(([a, b]) => b > a).map(([from, to], id) => ({from, to, file: `part-${String(id).padStart(3, '0')}.mp4`}));
    let done = 0;
    progress(0, total, 'frames');
    const first = timeline.shots[0];
    await pool(html, data, jobs, 3, async (page, job) => {
        if (job.from === 0) writeFileSync('cover.jpg', (await page.draw(Math.round(first.from + (first.to - first.from) * .6) / fps, {quality: .92})).jpeg);
        const encoder = spawn('ffmpeg', ['-v', 'error', '-y', '-f', 'image2pipe', '-framerate', String(fps), '-vcodec', 'mjpeg', '-i', '-', '-vf', 'scale=in_range=full:out_range=tv:out_color_matrix=bt709', '-threads', '2', '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '18',
            '-pix_fmt', 'yuv420p', '-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709', '-color_range', 'tv', '-bf', '0', '-video_track_timescale', '90000', job.file], {stdio: ['pipe', 'ignore', 'inherit']});
        const closed = once(encoder, 'close');
        encoder.stdin.on('error', () => {});
        try {
            for (let n = job.from; n < job.to; n++) {
                const {jpeg} = await page.draw(n / fps, {quality: .93});
                if (!encoder.stdin.write(jpeg)) await Promise.race([once(encoder.stdin, 'drain'), closed]);
                progress(++done, total, 'frames');
            }
        } finally { encoder.stdin.end(); }
        if ((await closed)[0] !== 0) fail('Video encoding failed');
    }, explainer.open);

    progress(total, total, 'finishing');
    writeFileSync('parts.txt', jobs.map(j => `file '${j.file}'\n`).join(''));
    ff('-f', 'concat', '-safe', '1', '-i', 'parts.txt', '-f', 's16le', '-ar', String(RATE), '-ac', '1', '-i', 'mastered.raw', '-map', '0:v', '-map', '1:a', '-c:v', 'copy', ...ENCODE, '-movflags', '+faststart', 'film.mp4');
    const {streams} = JSON.parse(execFileSync('ffprobe', ['-v', 'error', '-count_packets', '-show_streams', '-of', 'json', 'film.mp4']));
    const v = streams.find(s => s.codec_type === 'video'), a = streams.find(s => s.codec_type === 'audio');
    if (v?.width !== 1080 || v.height !== 1920 || +v.nb_read_packets !== total || !a || Math.abs(+a.duration - total / fps) > .1) fail('The finished video did not pass its check');
    const {lufs, true_peak} = checkMix(measure('-i', 'film.mp4'));
    for (const file of ['speech.raw', 'mastered.raw', 'parts.txt', ...jobs.map(j => j.file)]) rmSync(file, {force: true});
    return {ok: true, video: 'film.mp4', cover: 'cover.jpg', sha256: sha('film.mp4'), cover_sha256: sha('cover.jpg'), duration_ms: Math.round(total / fps * 1000), frames: total,
        loudness: {lufs, true_peak}, shots: timeline.shots.map(s => ({shot: s.shot, start_ms: Math.round(s.from / fps * 1000), end_ms: Math.round(s.to / fps * 1000)}))};
}

main().then(result => { process.stdout.write(JSON.stringify(result) + '\n', () => process.exit(0)); },
    e => { process.stderr.write('Error: ' + String(e?.message ?? e).split('\n')[0].slice(0, 280) + '\n', () => process.exit(1)); });
