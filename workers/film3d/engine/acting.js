// Who stands where, with which face and pose, at any moment. People hold still between accents: one slow
// wind-up, one fast move, then a hold. The accent lands on a spoken word about a third into the shot.
import {clamp} from './shims/cues.js';
import {hash} from './tools.js';

let film = null;
export const setFilm = value => { film = value; };

const ease = x => { const u = clamp(x); return u * u * (3 - 2 * u); };
const strike = (t, at, wind = .32, hit = .15) => t < at - wind ? 0 : t < at ? -.16 * ease((t - at + wind) / wind) : -.16 + 1.16 * (1 - (1 - clamp((t - at) / hit)) ** 3);

const FACE = {
    deadpan: {eyes: 'half', mouth: 'line', brow: .05, headRot: .06},
    intent: {eyes: 'half', mouth: 'line', brow: .5, headRot: .03, headDY: 2},
    puzzled: {eyes: 'dot', mouth: 'squiggle', brow: -.4, headRot: .18},
    grin: {eyes: 'arc', mouth: 'grin', brow: -.3, headRot: -.1, headDY: -3},
    smug: {eyes: 'half', mouth: 'smirk', brow: .22, headRot: -.13},
    bored: {eyes: 'line', mouth: 'line', brow: -.05, headRot: .14, headDY: 3},
    shocked: {eyes: 'ring', mouth: 'o', brow: -.6, headDY: -5},
    angry: {eyes: 'half', mouth: 'teeth', brow: .85, headDY: 3},
    worried: {eyes: 'dot', mouth: 'squiggle', brow: -.65, headRot: .07, sweat: true},
    laughing: {eyes: 'arc', mouth: 'laughHold', brow: -.35, headRot: -.16, headDY: -4},
    sad: {eyes: 'half', mouth: 'squiggle', brow: -.75, headRot: .12, headDY: 7},
    tired: {eyes: 'line', mouth: 'o', brow: -.3, headRot: .17, headDY: 6},
};
const HELD = {book: 'books', placard: 'sign', paper: 'scroll'};
const OUTFIT = {suit: 'suit', apron: 'apron', overalls: 'overalls', uniform: 'uniform', worker: 'worker', tunic: 'tunic', lady: 'lady', doctor: 'doctor', sport: 'sport', gent: 'gent'};

/** The costume for one cast member. Colours come from the plan, everything else is a known word. */
export function costume(c) {
    const ok = (v, d) => /^#[0-9a-f]{6}$/i.test(v ?? '') ? v : d;
    const spec = {
        coat: ok(c.coat, '#3C5A82'), trousers: ok(c.trousers, '#2E3440'), accent: ok(c.accent, '#D8A23A'),
        eyes: 'half', mouth: 'line', brow: 0, armL: .3, armR: .3, legL: .05, legR: -.05, bendL: 20, bendR: 20,
        headShape: c.head ?? 'bean', bodyShape: c.build ?? 'bean', headTilt: (hash(c.id) % 9 - 4) / 90,
    };
    if (OUTFIT[c.outfit]) spec.outfit = OUTFIT[c.outfit];
    if (c.outfit === 'robe') spec.robe = true;
    if (c.outfit === 'suit' || c.outfit === 'gent') spec.tie = spec.accent;
    if (c.hat && c.hat !== 'none') { spec.hat = c.hat; spec.hatCol = ok(c.hat_color, '#26304A'); }
    if (c.facial_hair === 'mustache') Object.assign(spec, {mustache: true, beard: ok(c.hair_color, '#6A4128'), beardStyle: 'stache'});
    if (c.facial_hair === 'beard') Object.assign(spec, {beard: ok(c.hair_color, '#6A4128'), beardStyle: 'full'});
    if (c.hair && c.hair !== 'none') { spec.hairStyle = c.hair; spec.hairCol = ok(c.hair_color, '#6A4128'); }
    if (c.glasses) spec.glasses = true;
    return spec;
}

/** Body pose for an action. k: 0 at rest, 1 at the accent. r: the arm on the side the person faces. */
function pose(action, k, t, right) {
    const arm = (a, b) => right ? {armR: a[0], bendR: a[1], armL: b[0], bendL: b[1]} : {armL: a[0], bendL: a[1], armR: b[0], bendR: b[1]};
    const mix = (a, b) => a + (b - a) * k, s = right ? 1 : -1, rest = [.3, 20];
    switch (action) {
        case 'point': return {...arm([mix(.35, 1.62), mix(20, 6)], rest), lean: .07 * s * k};
        case 'wave': return arm([mix(.4, 2.65) + (k > .9 ? .16 * Math.sin(t * 11) : 0), mix(20, 26)], rest);
        case 'shrug': return {...arm([mix(.3, .95), mix(20, 62)], [mix(.3, .95), mix(20, 62)]), headRot: .16 * k, bodyY: -4 * k};
        case 'scratch_head': return arm([mix(.3, 2.75), mix(20, 92)], rest);
        case 'hold_up': return {...arm([mix(.5, 2.3), mix(25, 16)], rest), headDY: -4 * k};
        case 'lean_in': return {...arm([mix(.3, .7), 35], [.35, 30]), lean: .2 * s * k, headDX: 12 * s * k, headDY: 4 * k};
        case 'recoil': return {...arm([mix(.3, 1.45), mix(20, 52)], [mix(.3, 1.15), mix(20, 48)]), lean: -.2 * s * k, headDX: -9 * s * k};
        case 'cheer': return {...arm([mix(.3, 2.65), mix(20, 14)], [mix(.3, 2.65), mix(20, 14)]), bodyY: -5 * k};
        case 'slump': return {...arm([.1, 8], [.1, 8]), bodyY: 12 * k, headDY: 10 * k, lean: .05 * s, legBend: 10 * k};
        case 'walk': { const c = Math.sin(t * 7.2); return {armR: .12 + .42 * c, armL: .12 - .42 * c, bendR: 24, bendL: 24, legL: .32 * c, legR: -.32 * c, lean: .07 * s, bodyY: 2.5 * Math.abs(c)}; }
        case 'work': { const c = t % .9 / .9, hit = c < .6 ? ease(c / .6) : 1 - ease((c - .6) / .16); return {...arm([.75 + .85 * hit, 42 - 20 * hit], [.7, 46]), lean: .1 * s, headDY: 4}; }
        default: return arm(rest, rest);
    }
}

export const shotAt = t => {
    const list = film.timeline.shots;
    for (let i = list.length - 1; i > 0; i--) if (t >= list[i].start - 1e-6) return i;
    return 0;
};

export function castAt(t) {
    const index = shotAt(t), stage = film.stages[index], time = film.timeline.shots[index];
    const local = t - time.start, length = time.end - time.start;
    // The accent lands on the word nearest a third of the way in.
    const want = time.start + length * .34;
    const word = time.words.reduce((a, b) => Math.abs(b.s - want) < Math.abs(a - want) ? b.s : a, time.start + .45);
    const beat = Math.max(.42, word - time.start);
    return stage.actors.map((a, order) => {
        const c = stage.cast[a.id], right = a.facing !== 'left', s = right ? 1 : -1;
        const k = strike(local, beat + order * .22);
        const spec = {...costume(c), look: .5 * s};
        const start = local < beat + order * .22 - .05 && ['shocked', 'laughing', 'angry', 'grin'].includes(a.mood) && stage.index > 0;
        Object.assign(spec, start ? {...FACE.intent} : FACE[a.mood] ?? FACE.deadpan);
        const p = pose(a.action, k, t, right);
        for (const [key, v] of Object.entries(p)) spec[key] = ['headRot', 'headDY', 'headDX'].includes(key) ? (spec[key] ?? 0) + v : v;
        spec.headRot = (spec.headRot ?? 0) * (right ? 1 : -1);
        if (a.held && a.held !== 'none') {
            // Some of the kit's hand props carry its own example words; these use a blank one instead.
            spec[right ? 'propR' : 'propL'] = HELD[a.held] ?? a.held;
            const arm = right ? 'armR' : 'armL', bend = right ? 'bendR' : 'bendL';
            if (['stand', 'lean_in', 'slump', 'shrug', 'recoil'].includes(a.action)) { spec[arm] = Math.max(spec[arm], a.held === 'umbrella' || a.held === 'placard' ? 1.2 : .8); spec[bend] = 34; }
            spec.signTxt = ''; spec.paperTxt = ' '; spec.paperHead = ' ';
        }
        // Breathing only: about one pixel every three seconds.
        spec.headDY = (spec.headDY ?? 0) + Math.sin(t * 2.1 + order) * .9;
        const step = a.action === 'walk' ? s * (local - length / 2) * .34 : 0;
        return {id: `${a.id}-${index}`, spec, pos: [a.x + step, 0, a.z], facing: s, s: .86};
    });
}
