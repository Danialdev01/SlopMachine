/** A last check of the request. Laravel has validated the plan; this keeps a wrong call from drawing nonsense. */
import {readFileSync} from 'node:fs';

export const MAX_SECONDS = 180;
/** video-part draws one share of a video's frames and video-join joins the shares, on several machines. */
export const MODES = ['stills', 'video', 'video-part', 'video-join'];
export const words = JSON.parse(readFileSync(new URL('../../../contracts/film/vocabulary.v1.json', import.meta.url), 'utf8'));
const need = (ok, message) => { if (!ok) throw Error(message); };
const list = v => Array.isArray(v) ? v : [];

export function checkRequest(input) {
    need(input && typeof input === 'object', 'The request is not an object');
    const {mode, film, kit, width = 1080, height = 1920, fps = 30} = input;
    need(MODES.includes(mode), 'mode must be stills or video');
    const orbital = input.backend === 'orbital';
    need(orbital ? film?.schema === 'orbital.v1' : film?.schema === undefined || film.schema === 'film.v1', orbital ? 'The plan is not orbital.v1' : 'The plan is not film.v1');
    need(Array.isArray(film?.shots) && film.shots.length >= 1 && film.shots.length <= (orbital ? 4 : 40), 'The plan needs 1 to 40 shots');
    need(typeof kit === 'string' && kit.startsWith('/'), 'kit must be an absolute path');
    need(Number.isInteger(width) && Number.isInteger(height) && width >= 180 && width <= 1080 && height >= 320 && height <= 1920 && width % 2 === 0 && height % 2 === 0, 'The picture size is not supported');
    need(Math.abs(width / height - 9 / 16) < .01, 'The picture must be 9:16');
    need(Number.isInteger(fps) && fps >= 5 && fps <= 30, 'fps must be 5 to 30');
    const known = (name, value, where) => need(words[name].includes(value), `${where}: "${String(value).slice(0, 30)}" is not a known ${name}`);
    for (const o of list(film.objects)) {
        need(Array.isArray(o.parts) && o.parts.length >= 1 && o.parts.length <= 24 && o.parts.every(p => list(p.size).length === 3 && list(p.at).length === 3), `Object ${String(o.id).slice(0, 20)} has no usable parts`);
        for (const p of o.parts) { known('shape', p.shape, `Object ${o.id}`); known('material', p.material, `Object ${o.id}`); }
    }
    const objects = new Set(list(film.objects).map(o => o.id)), cast = new Set(list(film.cast).map(c => c.id));
    for (const c of list(film.cast)) for (const k of ['outfit', 'hat', 'head', 'build', 'facial_hair', 'hair']) known(k, c[k], `Cast ${c.id}`);
    film.shots.forEach((s, i) => {
        const at = `Shot ${i + 1}`;
        need(typeof s.line === 'string' && /\S/u.test(s.line), `${at} has no line`);
        if (orbital) return; // Orbital's pictures are fixed: a shot is only its spoken line.
        for (const k of ['set', 'time', 'light', 'effect']) known(k, s[k], at);
        known('framing', s.camera?.framing, at); known('move', s.camera?.move, at);
        for (const a of list(s.actors)) { need(cast.has(a.id), `${at}: unknown actor`); for (const k of ['mood', 'action', 'held']) known(k, a[k], at); }
        for (const p of list(s.props)) { if (!objects.has(p.kind)) known('prop', p.kind, at); known('motion', p.motion || 'none', at); }
    });
    // Orbital stills are moments of the film: `times` in seconds, and `only` picks from them.
    const times = orbital ? list(input.times) : [];
    need(!orbital || mode !== 'stills' || (times.length >= 1 && times.length <= 8 && times.every(t => typeof t === 'number' && t >= 0 && t < 12.7)), 'Orbital stills need times in the film');
    const count = orbital && mode === 'stills' ? times.length : film.shots.length;
    const only = input.only === undefined || input.only === null ? Array.from({length: count}, (_, i) => i) : [...new Set(list(input.only))];
    need(only.length && only.every(i => Number.isInteger(i) && i >= 0 && i < count), 'only names a shot that does not exist');
    let voice = null;
    if (mode !== 'stills' && list(input.voice).length) {
        voice = new Map(input.voice.map(v => [v.shot, v.file]));
        need(film.shots.every((_, i) => voice.has(i)), 'A recorded line is missing for a shot');
        need([...voice.values()].every(f => /^line-\d{1,3}\.mp3$/.test(f)), 'A recorded line has a wrong file name');
    }
    const backend = input.backend ?? '3d';
    need(['3d', 'explainer', 'orbital'].includes(backend), 'backend must be 3d, explainer or orbital');
    const samples = input.samples ?? 8;
    need(!orbital || (Number.isInteger(samples) && samples >= 1 && samples <= 16), 'samples must be 1 to 16');
    need(!orbital || film.shots.length === 4, 'An Orbital plan has four beats');
    need(backend !== 'explainer' || (typeof input.scene === 'string' && input.scene.length <= 200_000), 'The explainer backend needs a scene of at most 200 KB');
    // Who speaks each shot, for the studio voice: 0 is the narrator, 1-4 the cast in order.
    const speakers = Array.isArray(input.speakers) ? input.speakers : [];
    need(speakers.every(n => Number.isInteger(n) && n >= 0 && n <= 4), 'speakers must be numbers from 0 to 4');
    // A split video: every part and the join need the part count, so all of them cut the same frame ranges.
    const part = mode === 'video-part' || mode === 'video-join' ? input.part : null;
    need(!part || (Number.isInteger(part.count) && part.count >= 1 && part.count <= 8 && Number.isInteger(part.index) && part.index >= 0 && part.index < part.count), 'part needs an index below its count of 1 to 8');
    need(!['video-part', 'video-join'].includes(mode) || part, `${mode} needs a part`);
    const browsers = input.browsers ?? 2;
    need(Number.isInteger(browsers) && browsers >= 1 && browsers <= 8, 'browsers must be 1 to 8');
    // The design sheet of the explainer backend: one item per shot, drawn by the scene in its sheet mode.
    const sheet = input.sheet === true;
    const items = sheet ? list(input.items) : [];
    need(!sheet || (backend === 'explainer' && items.length === film.shots.length && items.every(i => ['cast', 'set', 'object'].includes(i?.kind) && typeof i.id === 'string' && typeof i.name === 'string')), 'A design sheet needs one item per shot');
    // Design pictures of the 3D backend are drawn without the spoken captions over them.
    const captions = input.captions !== false;
    return {mode, film, kit, width, height, fps, only, voice, backend, scene: backend === 'explainer' ? input.scene : null, speakers, part, browsers, small: input.small === true, sheet, items, captions,
        words: orbital ? input.words : null, samples, times};
}
