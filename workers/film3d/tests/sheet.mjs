/** npm run sheet -- <en|coverage|plan.json> <output.jpg> [shot,shot…]: draws stills and tiles them on one page. */
import {execFileSync} from 'node:child_process';
import {readFileSync, symlinkSync} from 'node:fs';
import {resolve} from 'node:path';
import {coverage} from './coverage.mjs';
import {run} from './run.mjs';

const [name = 'en', target = '/tmp/film3d-sheet.jpg', list, columns = '6'] = process.argv.slice(2);
const film = name === 'coverage' ? coverage() : JSON.parse(readFileSync(name === 'en' ? new URL('./fixtures/short.en.json', import.meta.url) : name, 'utf8'));
const began = Date.now(), {code, err, out, dir, clean} = await run({mode: 'stills', film, ...list && list !== 'all' ? {only: list.split(',').map(Number)} : {}});
if (code) { console.error(err); process.exit(1); }
out.files.forEach((f, i) => symlinkSync(resolve(dir, f.file), resolve(dir, `tile-${String(i).padStart(2, '0')}.jpg`)));
execFileSync('ffmpeg', ['-v', 'error', '-y', '-i', resolve(dir, 'tile-%02d.jpg'), '-vf', `scale=${Math.min(360, Math.floor(1900 / Math.min(+columns, out.files.length)))}:-2,tile=${Math.min(+columns, out.files.length)}x${Math.ceil(out.files.length / columns)}:padding=4`, '-frames:v', '1', target]);
console.log(target, `${out.files.length} stills in ${((Date.now() - began) / 1000).toFixed(1)} s`);
clean();
