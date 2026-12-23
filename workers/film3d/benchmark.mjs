// Offline, trusted bakery fixture only. Run node benchmark.mjs [stills|video].
import {execFileSync} from 'node:child_process';
import {mkdtempSync, readFileSync, rmSync} from 'node:fs';
import {join} from 'node:path';
import {KIT} from './tests/run.mjs';

const mode = process.argv[2] ?? 'stills';
if (!['stills', 'video'].includes(mode)) throw Error('Choose stills or video');
const film = JSON.parse(readFileSync(new URL('./tests/fixtures/short.en.json', import.meta.url)));
const cwd = mkdtempSync(join(process.cwd(), '.benchmark-'));
try {
    const start = performance.now();
    const result = JSON.parse(execFileSync(process.execPath, [join(import.meta.dirname, 'src/render.mjs')], {
        cwd, env: {...process.env, HOME: cwd, TMPDIR: '.'},
        input: JSON.stringify({mode, film, only: mode === 'stills' ? [0] : undefined, kit: KIT, browsers: 1, width: 1080, height: 1920, fps: 30}),
        timeout: 7200000, stdio: ['pipe', 'pipe', 'inherit'],
    }));
    const elapsedMs = performance.now() - start;
    const video = mode === 'video';
    const files = video ? [result.video] : result.files.map(f => f.file);
    for (const file of files) {
        const probe = execFileSync('ffprobe', ['-v', 'error', '-select_streams', 'v:0', '-show_entries',
            'stream=width,height,r_frame_rate', '-of', 'csv=p=0', file], {cwd, encoding: 'utf8'}).trim();
        if (video ? probe !== '1080,1920,30/1' : !probe.startsWith('540,960,')) throw Error(probe);
        execFileSync('ffmpeg', ['-v', 'error', '-xerror', '-i', file, '-f', 'null', '-'], {cwd});
    }
    const frames = result.frames ?? files.length;
    console.log(JSON.stringify({mode, frames, elapsedMs, fps: frames * 1000 / elapsedMs, ...result.performance}));
} finally { rmSync(cwd, {recursive: true, force: true}); }
