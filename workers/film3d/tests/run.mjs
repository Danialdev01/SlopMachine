/** Calls the worker the way Laravel does: supervisor, private folder, empty environment, JSON on stdin. */
import {spawn} from 'node:child_process';
import {chmodSync, mkdtempSync, rmSync, writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join, resolve} from 'node:path';

export const KIT = process.env.FILM3D_KIT ?? resolve(import.meta.dirname, '../../../docs/external/master-animated-shorts/references/source/src');
export async function run(request, {files = {}, raw} = {}) {
    const dir = mkdtempSync(join(process.env.FILM3D_TMP ?? tmpdir(), 'film3d-'));
    chmodSync(dir, 0o700);
    for (const [name, bytes] of Object.entries(files)) writeFileSync(join(dir, name), bytes);
    const child = spawn('/usr/bin/python3', ['-I', resolve(import.meta.dirname, '../src/limits.py')], {cwd: dir, env: {}});
    let out = '', err = '';
    child.stdout.on('data', d => { out += d; }); child.stderr.on('data', d => { err += d; }); child.stdin.on('error', () => {});
    child.stdin.end(raw ?? JSON.stringify({kit: KIT, width: 1080, height: 1920, fps: 30, ...request}));
    const code = await new Promise(done => child.on('close', done));
    return {code, err, dir, out: code === 0 ? JSON.parse(out.trim().split('\n').at(-1)) : null, clean: () => rmSync(dir, {recursive: true, force: true})};
}
