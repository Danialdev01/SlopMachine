// One plan of light per shot: the time of day sets the sky and the fill, and the light word picks the one
// source the viewer can see. That source glows, lights the people, draws their rim and throws shadows.
const TIME = {
    day: {sun: '#FFF0D2', sunI: 3.3, key: [.62, .72], hemi: ['#A8B4FF', '#7A6A90', 1.1], zen: '#2464CC', hor: '#CBE4F4', belly: '#C8CCDC', fog: '#BCD6E8', fogAt: [24, 130], cover: .36, exp: 1.6, bloom: .15, amb: ['#DCDCFF', .5], level: 1.3, rim: 0},
    golden: {sun: '#FFB468', sunI: 3.6, key: [1.95, .36], hemi: ['#8C86E0', '#8A5470', .95], zen: '#3F5FB4', hor: '#FFC27A', belly: '#E88E68', fog: '#E8A878', fogAt: [20, 110], cover: .4, exp: 1.5, bloom: .3, amb: ['#D8C0F0', .42], level: 1.22, rim: 1.5, disc: [.15, .17, '#FFD08A', 1]},
    night: {sun: '#8FB0FF', sunI: 1.5, key: [2.15, .7], hemi: ['#4A5CD0', '#2A1C50', .9], zen: '#0B1540', hor: '#34539A', belly: '#3A4C88', fog: '#22346E', fogAt: [18, 100], cover: .25, exp: 1.55, bloom: .34, amb: ['#C4BCF6', .22], level: .92, rim: 1.1, disc: [-.13, .27, '#F4F2E0', 0]},
    overcast: {sun: '#E4E8F4', sunI: 1.5, key: [.8, 1.0], hemi: ['#AEB8E4', '#6E6690', 1.5], zen: '#6C7FA4', hor: '#C6CEDA', belly: '#8E98AE', fog: '#AEBBCB', fogAt: [16, 90], cover: .8, exp: 1.45, bloom: .16, amb: ['#DCE0FA', .55], level: 1.2, rim: 0},
};
const ROOM = {
    day: {hemi: ['#9AA0F0', '#6E4A72', 1.05], exp: 1.5, window: ['#FFF0D4', 34]}, golden: {hemi: ['#8480E0', '#7A4460', .95], exp: 1.5, window: ['#FFB060', 44]},
    night: {hemi: ['#5C60DC', '#3E2868', .85], exp: 1.5, window: ['#7C9CFF', 18]}, overcast: {hemi: ['#9AA4E0', '#62507E', 1.1], exp: 1.5, window: ['#DDE6FF', 24]},
};
const GLOW = {lamp: ['#FFC27A', '#FFE6C4'], fire: ['#FF7A2E', '#FFC48E'], screen: ['#58B8FF', '#BFE2FF'], sign: ['#FF5A8A', '#FFC2D0'], window: ['#FFC060', '#FFE2B4']};

/** Where a ray from the camera's resting point meets depth z: the half width and centre of the picture there. */
export function frameAt(stage, z) {
    const {base, look, fov} = stage.camera, d = Math.max(.5, base[2] - z), tan = Math.tan(fov * Math.PI / 360), run = Math.max(.2, base[2] - look[2]);
    const k = d / run;
    return {half: d * tan * 9 / 16, tall: d * tan, x: base[0] + (look[0] - base[0]) * k, y: base[1] + (look[1] - base[1]) * k};
}

export function lightPlan(stage) {
    const {shot, inside, props, actors} = stage, time = TIME[shot.time] ?? TIME.day, room = ROOM[shot.time] ?? ROOM.day;
    const word = shot.light, front = actors.length ? Math.max(...actors.map(a => a.z)) : stage.hero ? stage.hero.z : 0;
    const base = inside ? {...time, hemi: room.hemi, exp: room.exp, fog: '#2A2238', fogAt: [14, 60], bloom: .26, amb: ['#C2B8FF', .3], level: 1.42, rim: 0, window: room.window} : {...time};
    base.dir = (([az, el]) => [Math.sin(az) * Math.cos(el), Math.sin(el), Math.cos(az) * Math.cos(el)])(time.key);
    if (word === 'moon' && shot.time !== 'night' && !inside) base.disc = [-.13, .27, '#F4F2E0', 0];
    if (word === 'sun' && shot.time === 'day') base.disc = [.17, .33, '#FFF6DC', 1];
    let practical = null;
    const at = kind => props.find(p => p.kind === kind);
    if (['lamp', 'fire', 'screen', 'sign', 'window'].includes(word)) {
        const own = word === 'window' ? at('house') : at(word);
        const lead = actors.find(a => a.id === shot.camera?.focus) ?? actors[0];
        const z = inside ? Math.max(-3.3, front - 1.7) : front - (word === 'window' ? 4.6 : 1.7), f = frameAt(stage, z);
        const close = shot.camera?.framing === 'close';
        // The side with more room, away from the lead.
        const crowd = s => props.filter(p => Math.sign(p.x - f.x) === s && Math.abs(p.z - z) < 1.6).reduce((a, p) => a + p.half, 0) + actors.filter(a => Math.sign(a.x - f.x) === s).length * .6 + (lead && Math.sign(lead.x - f.x) === s ? .3 : 0);
        const side = crowd(1) <= crowd(-1) ? 1 : -1;
        const x = f.x + side * Math.max(.75, f.half * (word === 'window' ? .55 : .66));
        const top = f.y + f.tall * .72;
        if (own) practical = {kind: word, own: true, x: own.x, z: own.z, side: Math.sign(own.x) || 1, y: {lamp: 2.14, fire: .6, screen: 1.22, sign: 1.3, window: 1.5}[word] * own.scale, front: .5};
        else if (word === 'window' && inside) practical = {kind: 'window', own: true, x: 0, y: 2, z: -4.3, side: 1, front: .4, wall: true};
        else if (word === 'fire' && inside) practical = {kind: 'hearth', x: side * Math.min(2.1, Math.abs(x)), y: .6, z: -4.25, side, front: .6};
        else practical = {kind: word, x, z, side, y: word === 'lamp' ? Math.max(1.5, Math.min(inside ? 2.75 : 2.5, top)) : word === 'fire' ? .55 : word === 'window' ? 1.5 : Math.max(1, Math.min(2.4, close ? top : 1.9)), front: word === 'window' ? 1.9 : .35};
        const [col, card] = GLOW[word] ?? GLOW.lamp;
        practical.col = practical.wall ? base.window[0] : col; practical.card = practical.wall ? '#FFF4E0' : card;
        // As bright as needed to reach the group, whatever its distance.
        const reach = Math.max(1.2, Math.hypot(practical.x - (lead?.x ?? 0), practical.z - front));
        practical.i = (inside || shot.time === 'night' ? 7.5 : 4) * Math.min(9, reach * reach) ** .75;
    }
    // Dusk and night keep the picture dim so the source reads; by day it only adds a glint.
    if (practical && !inside && shot.time !== 'day') { base.sunI *= .75; base.level *= 1.12; }
    return {...base, inside, word, practical, front, time: shot.time};
}
