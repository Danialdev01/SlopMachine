/**
 * Turns the plan's loose coordinates into a stage that works in a tall frame: people stand apart and
 * fit, props keep clear of people and of the lens, and the camera always finds its subject.
 * Pure data in, pure data out.
 */
export const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
const num = (v, fallback = 0) => Number.isFinite(+v) ? +v : fallback;

export const PERSON = {height: 1.72, half: .5};
/** Half width and height of each prop at scale 1, in metres. `far`: built for the background. */
export const SIZE = {
    barrel: [.32, .85], crate: [.35, .65], basket: [.28, .4], rock: [.55, .6], tree: [1.3, 4.6], bush: [.75, 1], lamp: [.25, 2.5],
    table: [.8, .8], chair: [.35, 1.05], sign: [.65, 1.7], door: [.6, 2.2], house: [2.2, 4.4], fire: [.42, .9], coin: [.32, .65],
    bottle: [.16, .6], phone: [.34, 1.1], screen: [.85, 1.75], clock: [.42, 1.9], ladder: [.35, 2.6], pole: [.1, 3], wheel: [.6, 1.2],
    boat: [1.3, 1.3], car: [1.6, 1.4], box: [.3, .55], ball: [.3, .6],
};
export const FAR = new Set(['tree', 'house', 'boat', 'car', 'pole', 'lamp']);
export const INDOOR = new Set(['room', 'office', 'workshop', 'lab']);

/** Bounds of a custom object, then a scale that keeps it between 0.35 and 5 metres tall or wide. */
export function objectBounds(object) {
    let w = .05, d = .05, top = .05, low = 0;
    for (const p of object.parts) {
        const s = p.size.map(v => clamp(Math.abs(num(v, .3)), .01, 12)), a = p.at.map(v => clamp(num(v), -12, 12));
        const turned = p.turn?.some(v => Math.abs(num(v)) > 1);
        const r = turned ? Math.hypot(...s) / 2 : 0;
        w = Math.max(w, Math.abs(a[0]) + (turned ? r : s[0] / 2));
        d = Math.max(d, Math.abs(a[2]) + (turned ? r : s[2] / 2));
        top = Math.max(top, a[1] + (turned ? r : s[1] / 2));
        low = Math.min(low, a[1] - (turned ? r : s[1] / 2));
    }
    const height = top - low, big = Math.max(height, w * 2);
    const fit = big > 5 ? 5 / big : big < .35 ? .35 / big : 1;
    return {half: Math.max(w, d * .6) * fit, height: height * fit, fit, lift: -low * fit};
}

export function stage(film, index) {
    const shot = film.shots[index];
    const inside = INDOOR.has(shot.set);
    const objects = Object.fromEntries((film.objects ?? []).map(o => [o.id, {...o, bounds: objectBounds(o)}]));
    const cast = Object.fromEntries((film.cast ?? []).map(c => [c.id, c]));

    // People. Left to right order is kept; the group is squeezed to fit a narrow frame.
    const seen = new Set();
    const actors = (shot.actors ?? []).filter(a => cast[a.id] && !seen.has(a.id) && seen.add(a.id)).slice(0, 4)
        .map(a => ({...a, x: clamp(num(a.at?.[0]), -6, 6), z: clamp(num(a.at?.[1]), inside ? -2.6 : -5, 1)}));
    if (actors.length) {
        const mid = (Math.min(...actors.map(a => a.x)) + Math.max(...actors.map(a => a.x))) / 2;
        const span = Math.max(...actors.map(a => a.x)) - Math.min(...actors.map(a => a.x));
        const room = [0, 0, 1.5, 2.5, 3.2][actors.length];
        const k = span > room ? room / span : 1;
        const sorted = [...actors].sort((a, b) => a.x - b.x || a.z - b.z);
        sorted.forEach(a => { a.x = (a.x - mid) * k; });
        const front = Math.max(...actors.map(a => a.z));
        actors.forEach(a => { a.z = Math.max(a.z, front - 1.6); });
        for (let i = 1; i < sorted.length; i++) sorted[i].x = Math.max(sorted[i].x, sorted[i - 1].x + 1.0);
        // Backfill from the right edge so resolving ties cannot expand the group past its budget.
        sorted.at(-1).x = Math.min(sorted.at(-1).x, sorted[0].x + room);
        for (let i = sorted.length - 2; i >= 0; i--) sorted[i].x = Math.min(sorted[i].x, sorted[i + 1].x - 1);
        const shift = (sorted[0].x + sorted.at(-1).x) / 2;
        sorted.forEach(a => { a.x -= shift; });
    }
    const front = actors.length ? Math.max(...actors.map(a => a.z)) : 0;

    // Props. The focus prop may stand near the middle; the others are moved clear of people and the lens.
    const focus = shot.camera?.focus ?? 'scene';
    const props = (shot.props ?? []).slice(0, 8).flatMap((p, i) => {
        const custom = objects[p.kind];
        if (!custom && !SIZE[p.kind]) return [];
        let scale = clamp(num(p.scale, 1) || 1, .25, 4);
        const [half, height] = custom ? [custom.bounds.half, custom.bounds.height] : SIZE[p.kind];
        if (height * scale > 9) scale = 9 / height;
        if (inside && height * scale > 2.9) scale = 2.9 / height;
        return [{...p, i, custom: !!custom, scale, half: half * scale, height: height * scale,
            x: clamp(num(p.at?.[0]), -6, 6), z: clamp(num(p.at?.[1]), inside ? -3.6 : -10, 2)}];
    });
    const hero = props.find(p => p.kind === focus) ?? null;
    // Each prop goes where it was asked, or to the nearest free spot: never inside a person, never hiding
    // one, never inside another prop. The subject prop is placed first and may stand near the middle.
    const back = actors.length ? Math.min(...actors.map(a => a.z)) : front;
    const touches = (p, x, z) => actors.some(a => (Math.abs(z - a.z) < Math.min(.9, p.half + .35) && Math.abs(x - a.x) < p.half + PERSON.half + .05)
        || (z < a.z && p.height < 1.9 && Math.abs(x - a.x) < p.half * .5 + .45));
    const placed = [], clashes = (p, x, z) => placed.some(q => Math.abs(z - q.z) < Math.max(p.half, q.half) * .8 + .05 && Math.abs(x - q.x) < (p.half + q.half) * .92 + .03);
    for (const p of [...props].sort((a, b) => (b === hero) - (a === hero) || b.half - a.half)) {
        const small = p.height < .95;
        if (p !== hero) {
            if (p.z > front - .1) p.z = small && Math.abs(p.x) > .9 ? Math.min(p.z, front + .5) : front - .35 - p.half * .5;
            if (p.half > 1.2 || FAR.has(p.kind) && p.height > 2.2) p.z = Math.min(p.z, back - 1.4 - p.half);
        } else if (actors.length) p.z = small ? Math.min(p.z, front + .45) : Math.min(p.z, front - .25);
        if (inside) p.z = clamp(p.z, -3.5 + Math.min(1, p.half), 1);
        const near = actors.length ? actors.reduce((a, b) => Math.abs(b.x - p.x) < Math.abs(a.x - p.x) ? b : a) : null;
        const away = near ? (p.x === near.x ? (near.facing === 'left' ? -1 : 1) : Math.sign(p.x - near.x)) : 1, step = Math.max(.3, p.half * .6);
        let spot = null;
        for (const dz of inside ? [0, -.6, -1.2] : [0, -.8, -1.8, -3]) {
            for (let k = 0; k <= 12 && !spot; k++) {
                const x = p.x + (k % 2 ? away : -away) * Math.ceil(k / 2) * step;
                const z = Math.max(inside ? -3.6 : -10, p.z + dz);
                if (Math.abs(x) <= (inside ? 3.1 - p.half : 6.5) && !touches(p, x, z) && !clashes(p, x, z)) spot = [x, z];
            }
            if (spot) break;
        }
        // Nowhere free nearby: behind everybody.
        spot ??= [p.x, Math.max(inside ? -3.6 : -10, back - 1.2 - p.half - (placed.length % 3) * .5)];
        [p.x, p.z] = spot;
        placed.push(p);
    }
    return {shot, index, inside, actors, props, hero, objects, cast, camera: frame(shot, actors, props, hero, inside)};
}

/** The box the camera must hold, then a distance, height and path that holds it at 9:16. */
export function frame(shot, actors, props, hero, inside) {
    const {framing = 'medium', move = 'drift', focus = 'scene'} = shot.camera ?? {};
    const lead = actors.find(a => a.id === focus) ?? (hero || focus === 'scene' ? null : actors[0]);
    const person = a => ({x0: a.x - PERSON.half, x1: a.x + PERSON.half, y0: 0, y1: PERSON.height + .18, z: a.z});
    const thing = p => ({x0: p.x - p.half, x1: p.x + p.half, y0: 0, y1: p.height, z: p.z});
    const join = list => list.reduce((a, b) => ({x0: Math.min(a.x0, b.x0), x1: Math.max(a.x1, b.x1), y0: Math.min(a.y0, b.y0), y1: Math.max(a.y1, b.y1), z: Math.max(a.z, b.z)}));
    const everyone = actors.map(person);
    let boxes;
    const near = hero && props.filter(p => p === hero);
    if (framing === 'wide' || framing === 'high' || (!lead && !hero)) {
        boxes = [...everyone, ...(near ?? []).map(thing)];
        if (!boxes.length) boxes = props.filter(p => p.z > -5 && p.half < 2.5).slice(0, 3).map(thing);
        if (!boxes.length) boxes = [{x0: -1.1, x1: 1.1, y0: 0, y1: 2.2, z: -1}];
    } else if (lead) {
        const p = person(lead);
        boxes = [framing === 'close' ? {...p, y0: .85, x0: lead.x - .42, x1: lead.x + .42} : framing === 'medium' ? {...p, y0: .3} : p];
        // Two people talking stay together in a medium shot.
        if (framing === 'medium') for (const o of actors) if (o !== lead && Math.abs(o.x - lead.x) < 1.3) boxes.push({...person(o), y0: .3});
        // Small things beside the lead come into the picture with them.
        if (framing !== 'close') for (const p of props) if (p.height < 1.6 && Math.abs(p.x - lead.x) < 1.5 && Math.abs(p.z - lead.z) < 1.2) boxes.push({...thing(p), y0: boxes[0].y0});
    } else {
        const p = thing(hero);
        boxes = [p];
        if (framing !== 'close') boxes.push(...actors.filter(a => Math.abs(a.x - hero.x) < 1.6 + hero.half).map(person));
    }
    const box = join(boxes);
    const fov = {wide: 46, medium: 38, close: 32, low: 50, high: 42}[framing] ?? 40;
    const tan = Math.tan(fov * Math.PI / 360), aspect = 9 / 16;
    // Vertical: the top of the picture and its height, both in metres at the subject. Faces (1.05-1.7 m)
    // stay above the caption line, which sits at 58-66% of the frame height.
    let top, tall;
    if (framing === 'close' && lead) { top = 2.02; tall = 1.62; }
    else if (framing === 'close' && hero) { top = box.y1 + Math.max(.12, hero.height * .2); tall = Math.max(.9, hero.height * 1.45); }
    else {
        top = box.y1 + (framing === 'medium' ? .24 : .36);
        tall = Math.max({medium: 2.35, low: 2.7, wide: 3.3, high: 3.1}[framing] ?? 2.6, (top - box.y0) / (framing === 'medium' ? .98 : .84));
    }
    if (actors.length && framing !== 'close') tall = Math.max(tall, (top - 1.05) / .55);
    const w = Math.max(.6, box.x1 - box.x0) * 1.16;
    // Keep the lead readable even at the far end of a moving shot.
    const travel = {push_in: 1.26, pull_out: 1.3, swoop: 1.55}[move] ?? 1.1;
    const portrait = lead && framing !== 'wide' && framing !== 'high';
    const limit = portrait ? 4.5 / (2 * tan * travel) : inside ? 7.4 : 18;
    const need = tall, dist = clamp(Math.max(w / aspect, tall) / (2 * tan), 1.4, limit);
    tall = 2 * dist * tan;
    // A wide group leaves spare height: the floor gives way to sky and set, with feet low in the frame.
    if (tall > need * 1.05) top = Math.max(top, box.y0 + (actors.length || framing !== 'close' ? .84 : .7) * tall);
    if (actors.length) top = Math.min(top, 1.05 + .55 * tall);
    const look = [(box.x0 + box.x1) / 2, Math.max(.3, top - tall / 2), box.z];
    const rise = {wide: .1, medium: .05, close: .02, low: -.16, high: .42}[framing] ?? .06;
    const base = [look[0], clamp(look[1] + dist * rise, framing === 'low' ? .3 : .45, inside ? 2.75 : 12), look[2] + dist * (framing === 'high' ? .86 : 1)];
    const front = hero && !lead && actors.length ? Math.max(...actors.map(a => a.z)) : null;
    return {front, base, look, dist, fov, move, framing, box, subject: lead ? lead.id : hero ? hero.kind : 'scene'};
}

const ease = u => { const x = clamp(u); return x * x * (3 - 2 * x); };
const swoop = u => 1 - (1 - clamp(u)) ** 3;
/** Camera at progress u (0-1) of a shot lasting `seconds`. Never still, never past the subject. */
export function cameraAt(cam, u, seconds, index = 0, inside = false) {
    const side = index % 2 ? -1 : 1, e = .5 * u + .5 * ease(u), d = cam.dist;
    const [lx, ly, lz] = cam.look;
    let [x, y, z] = cam.base, lookX = lx, lookY = ly, roll = 0;
    const along = k => { x = lx + (x - lx) * k; y = ly + (y - ly) * k; z = lz + (z - lz) * k; };
    const turn = a => { const dx = x - lx, dz = z - lz; x = lx + dx * Math.cos(a) + dz * Math.sin(a); z = lz - dx * Math.sin(a) + dz * Math.cos(a); };
    switch (cam.move) {
        case 'push_in': along(1.26 - .32 * e); turn(side * (.1 - .05 * e)); break;
        case 'pull_out': along(.94 + .36 * e); turn(side * .07); break;
        case 'orbit': turn(side * (-.3 + .6 * e)); along(1.04); break;
        case 'track': { const s = side * d * .16 * (2 * e - 1); x += s; lookX += s * .45; along(1.06); break; }
        case 'crane_up': y += d * (-.1 + .34 * e); lookY += d * .03 * e; along(1.05); break;
        case 'swoop': { const s = swoop(u * seconds / .7); turn(side * .55 * (1 - s)); y += (1 - s) * d * .3; along(1.45 - .42 * s - .06 * e); roll = side * .05 * (1 - s); break; }
        default: turn(side * (-.07 + .14 * e)); along(1.07 - .09 * e);
    }
    y = Math.max(.22, inside ? Math.min(y, 2.8) : y);
    if (inside) { z = Math.min(z, 7.6); x = clamp(x, -3.1, 3.1); }
    // A sideways room constraint can put a foreground actor behind the camera when aiming at a distant prop.
    if (cam.front != null) z = Math.max(z, cam.front + .5 + Math.abs(x - lookX) * 2);
    return {p: [x, y, z], l: [lookX, lookY, lz], fov: cam.fov, roll, focus: Math.hypot(x - lookX, y - lookY, z - lz)};
}
