// The twelve places. Each has a ground, a middle and a far layer, dressed around the people and props so
// nothing stands on them or hides them. The play area (|x| < 2, z > -2) stays clear.
import React from 'react';
import {Clump, OliveTree, Bush, RockPile, Chicken, RopeCoil, LobsterPot} from 'kit/envkit';
import {Ridges, Gulls} from 'kit/lookworld';
import {makeGrass, makeFlowers, groundTex} from 'kit/nature';
import {flatten, keep, block, box, cone, contact, glow, group, house, lathe, line, mat, mesh, orb, picture, place, plane, plain, ring, shade, skin, slab, THREE, tube, windowUnit, words, grain, stains, tile} from './parts.js';
import {make, pine, lump, flames, leaf} from './props.js';
import {hash, random} from './tools.js';

const PI = Math.PI, FLAT = [-PI / 2, 0, 0];
const earth = (name, c, cols, rep = 14) => mat('earth' + name, () => { const t = groundTex(c, cols, hash(name) % 99, rep); return {map: t, bumpMap: t, bumpScale: 2, roughness: .96}; });
const ground = (m, w = 260, d = 260, y = 0, z = -60) => plane(w, d, m, 0, y, z, FLAT);

/** Puts dressing on the ground unless it would touch or hide somebody or something. */
function dresser(stage, plan) {
    const g = new THREE.Group(), solids = [...stage.props.map(p => [p.x, p.z, p.half]), ...stage.actors.map(a => [a.x, a.z, .55])];
    const pr = plan.practical; if (pr) solids.push([pr.x, pr.z, pr.kind === 'window' ? 1.9 : .5]);
    const cam = stage.camera.base, used = [];
    const free = (x, z, r, strict = false) => {
        if (z - r * .6 > plan.front - 1.25) return false;
        for (const [a, b, c] of solids) {
            if (Math.hypot(x - a, z - b) < r + c + .12) return false;
            if (z > b && cam[2] > z + .5) { const k = (cam[2] - b) / (cam[2] - z), seen = cam[0] + (x - cam[0]) * k; if (Math.abs(seen - a) < c * .9 + r * k * .9) return false; }
        }
        return !strict || used.every(([a, b, c]) => Math.hypot(x - a, z - b) > (r + c) * .9);
    };
    const put = (o, x, z, r, turn = 0, scale = 1, shadow = true) => {
        if (!free(x, z, r, true)) return false;
        used.push([x, z, r]); g.add(place(typeof o === 'function' ? o() : o, x, 0, z, turn, scale)); if (shadow) g.add(contact(x, z, r * 2.6, r * 2.1, .5)); return true;
    };
    return {g, free, put, solids};
}
const grass = (seed, n, area, opts = {}) => makeGrass({n, seed, place: area, h: [.09, .3], w: [.018, .04], hue: [.22, .29], sat: [.5, .78], lig: [.26, .42], bend: .5, shadow: false, tuft: [9, .22], ...opts});
const area = (x0, x1, z0, z1, keep = () => true) => r => { const x = x0 + r() * (x1 - x0), z = z1 - (z1 - z0) * r() ** 1.6; return keep(x, z) ? [x, z] : null; };
const fence = (n, c = '#E8DCC4') => { const m = skin.wood(c, .2, 1), g = group(); for (let i = 0; i <= n; i++) g.add(box(.11, 1.05, .11, m, i * 1.4, .52), cone(.085, .12, m, i * 1.4, 1.1, 0, 4)); for (const y of [.42, .8]) g.add(box(n * 1.4, .09, .05, m, n * .7, y, .05)); return g; };
const path = (c, w = 2.6) => {
    const m = mat('path' + c, () => ({map: picture('path' + c, 512, 1024, (g, r) => { for (let i = 0; i < 520; i++) { const y = r() * 1024, k = (r() + r() + r()) / 3; g.globalAlpha = .5; g.fillStyle = shade(c, .86 + r() * .26); g.beginPath(); g.ellipse(80 + k * 352, y, 30 + r() * 40, 16 + r() * 30, 0, 0, 7); g.fill(); } g.globalAlpha = 1; grain(g, r, 512, 1024, 700, ['#6E5A44', '#F0DDB4', '#8C7758'], [2, 7], .5); g.globalCompositeOperation = 'destination-in'; const f = g.createLinearGradient(0, 0, 512, 0); [[0, 0], [.2, .9], [.5, 1], [.8, .9], [1, 0]].forEach(([a, b]) => f.addColorStop(a, `rgba(0,0,0,${b})`)); g.fillStyle = f; g.fillRect(0, 0, 512, 1024); }), transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -1}));
    const p = plane(w, 46, m, 0, .008, -14, FLAT); p.renderOrder = 1; return p;
};
const shade3 = (time, list) => list.map(c => time === 'night' ? '#' + new THREE.Color(c).lerp(new THREE.Color('#22346E'), .72).getHexString() : time === 'golden' ? '#' + new THREE.Color(c).lerp(new THREE.Color('#D88A70'), .42).getHexString() : time === 'overcast' ? '#' + new THREE.Color(c).lerp(new THREE.Color('#A8B4C4'), .4).getHexString() : c);
const hills = (time, cols, seed, k = 1) => { const c = shade3(time, cols); return <Ridges c={[0, -1, 0]} seed={seed} rows={c.map((col, i) => ({z: -95 + i * 17, w: 220, h: (19 - i * 4.6) * k, col}))} />; };
/** Trees set by a list of [x, z, size]; each is skipped when it would cover the action. */
const grove = (d, list, draw) => list.map(([x, z, s], i) => d.free(x, z, s, true) ? draw(x, z, s, i) : null);

const OUT = {
    countryside(c) {
        const {d, r, time} = c;
        d.g.add(ground(earth('meadow', '#7FA04A', ['#5E8438', '#8FB04E', '#4E7432', '#B0BC5C'])), path('#CBA878'));
        d.g.add(grass(3, 5200, area(-11, 11, -22, 3.6, (x, z) => Math.abs(x) > 1.05 + .3 * Math.sin(z)), {h: [.08, .34]}));
        for (const [col, s] of [['#F4D03C', 5], ['#F2F0FF', 6], ['#E8587A', 7]]) d.g.add(makeFlowers(70, s, area(-8, 8, -13, 2.4, x => Math.abs(x) > 1.2), col, .075));
        d.put(fence(4), -7.4, -4.6, .1, .04, 1, false); d.put(fence(4), 1.9, -4.9, .1, -.04, 1, false);
        d.put(() => house({w: 5.2, h: 3.2, d: 5, wall: '#B8473A', roof: '#5A5468', trim: '#F0E4CC', kind: 'wood', lit: c.lit}), 6.6, -17, 3, -.45); windmill(c, -6.2, -19);
        for (const [x, z] of [[-3.6, -8.5], [3.4, -9.5], [4.6, -7.6]]) d.put(() => { const h = group(tube(.62, .62, .95, skin.thatch(3, 1), 0, .62, 0, [PI / 2, 0, 0], 26), ring(.44, .03, skin.thatch(1, 1), 0, .62, .48), ring(.24, .03, skin.thatch(1, 1), 0, .62, .48)); return h; }, x, z, .7, r() - .5);
        const hen = [[-2.2, -3.4], [2.4, -3.8], [3, -4.4]].filter(([x, z]) => d.free(x, z, .3)); c.live = t => hen.slice(0, 2).map(([x, z], i) => <Chicken key={i} p={[x, 0, z]} t={t} seed={2 + i} col={['#F4EEE2', '#C87A4A'][i]} />);
        return <>{hills(time, ['#86A8C8', '#7BA488', '#6E9C58', '#84A84E'], 2)}{grove(d, [[-4.6, -11, 1.4], [5.4, -12.5, 1.5], [-8.5, -14, 1.6], [9.5, -15, 1.6], [2.6, -21, 1.4], [-2.4, -24, 1.4]], (x, z, s, i) => <OliveTree key={i} p={[x, 0, z]} s={s * 1.15} seed={i + 2} col={['#5E9A40', '#79A848', '#4E8A44'][i % 3]} />)}{grove(d, [[-3.1, -5.6, .7], [3.5, -6, .6], [-5.2, -6.4, .8], [5.6, -5.4, .7]], (x, z, s, i) => <Bush key={'b' + i} p={[x, 0, z]} s={s * .85} seed={i + 1} col="#5E9440" flowers={['#F8E05A', '#F49AB0'][i % 2]} />)}</>;
    },
    forest(c) {
        const {d, r, time} = c;
        d.g.add(ground(earth('forest', '#5C6A3A', ['#3E5A2E', '#76683E', '#4A6A34', '#8A7446'])), path('#8E7450', 2.2));
        d.g.add(grass(8, 3800, area(-9, 9, -18, 3.2, x => Math.abs(x) > .95), {h: [.1, .42], hue: [.24, .34], lig: [.18, .33]}));
        const bark = skin.wood('#6A4A38', .8, 5);
        for (let i = 0; i < 34; i++) {
            const z = -3.2 - i * .55 - r(), x = (i % 2 ? 1 : -1) * (1.5 + r() * 5.6 + (z > -6 ? .5 : 0)), q = .2 + r() * .22;
            d.put(() => { const t = group(tube(q * .75, q * 1.15, 11, bark, 0, 5.5, 0, undefined, 11)); for (let k = 0; k < 5; k++) t.add(mesh(new THREE.ConeGeometry(q * .5, q * 3.4, 6), bark, [Math.cos(k * 1.257) * q * 1.1, q * .5, Math.sin(k * 1.257) * q * 1.1], [Math.sin(k * 1.257) * -.75, 0, Math.cos(k * 1.257) * .75])); if (i % 3 === 0) t.add(line([0, 3.2, 0], [.9 * Math.sign(-x), 4.2, .2], q * .3, bark)); return t; }, x, z, q * 1.6);
        }
        for (const [x, z, k] of [[-1.9, -2.7, 1], [2.1, -3, .8], [2.5, -3.1, .55], [-2.5, -3.6, 1.1]]) d.put(() => group(...[0, 1, 2].map(i => place(group(tube(.035, .05, .2, plain('#F2E8D2'), 0, .1), mesh(new THREE.SphereGeometry(.13, 18, 9, 0, 6.3, 0, 1.5), skin.paint('#D8402F'), [0, .17, 0]), ...[0, 1, 2, 3].map(j => orb(.02, plain('#FFF8EA'), Math.cos(j * 1.6) * .07, .27, Math.sin(j * 1.6) * .07))), i * .2 - .2, 0, (i % 2) * .13, 0, 1 - i * .24))), x, z, .3, 0, k);
        d.put(() => group(tube(.28, .3, 2.2, bark, 0, .28, 0, [0, 0, PI / 2], 14), ...[-1, 1].map(s => tube(.26, .26, .02, skin.wood('#D8B07A'), s * 1.11, .28, 0, [0, 0, PI / 2], 14)), orb(.2, leaf('#5E8A3A'), .3, .5, .05, [1.6, .4, 1])), 2.9, -4.3, 1, .35);
        const tops = []; for (let i = 0; i < 24; i++) tops.push([(r() - .5) * 15, 4.7 + r() * 2.8, -3.5 - r() * 15, 1.1 + r() * .9]);
        return <>{hills(time, ['#5A7C6C', '#4A7058', '#3C6248', '#34583E'], 5, .9)}{tops.map(([x, y, z, s], i) => <Clump key={i} p={[x, y, z]} s={[s * 1.4, s * .7, s]} seed={i} col={['#4E8A3A', '#3E7A3C', '#6E9A40'][i % 3]} />)}{grove(d, [[-2.8, -4.6, .6], [3.4, -5.4, .7], [-4.2, -7, .9], [4.8, -8, .9], [1.9, -9, .8], [-1.8, -11, .8]], (x, z, s, i) => <Bush key={'b' + i} p={[x, 0, z]} s={s * .75} seed={i + 4} col={['#4A7A34', '#5E8A3E'][i % 2]} />)}</>;
    },
    coast(c) {
        const {d, time} = c, sand = earth('sand', '#E6C890', ['#D8B478', '#F2DCA8', '#C8A46C', '#EED09A'], 16);
        d.g.add(plane(160, 22, sand, 0, 0, 4.4, FLAT));
        const sea = mat('sea' + time, () => ({color: {night: '#16306E', golden: '#4A7E9C', overcast: '#5C8696'}[time] ?? '#1E90AC', roughness: .22, metalness: .15})), surf = new THREE.PlaneGeometry(220, 130, 60, 60);
        const water = keep(mesh(surf, sea, [0, -.12, -70], FLAT, false)), p = surf.attributes.position, x0 = p.array.slice(); d.g.add(water);
        const foam = [0, 1, 2].map(i => { const m = new THREE.MeshBasicMaterial({color: '#F4FBFF', transparent: true, depthWrite: false, opacity: .8, map: picture('foam', 1024, 64, (g, r) => { for (let k = 0; k < 260; k++) { g.fillStyle = `rgba(255,255,255,${.35 + r() * .6})`; g.beginPath(); g.ellipse(r() * 1024, 34 + Math.sin(k) * 9, 10 + r() * 22, 4 + r() * 9, 0, 0, 7); g.fill(); } })}); const f = keep(plane(44, .75, m, 0, .02, -6.4, FLAT)); f.renderOrder = 2; d.g.add(f); return f; });
        c.tick.push(t => { for (let i = 0; i < p.count; i++) p.array[i * 3 + 2] = .09 * Math.sin(x0[i * 3] * .5 + t * 1.1) + .08 * Math.sin(x0[i * 3 + 1] * .7 - t * 1.4); p.needsUpdate = true; surf.computeVertexNormals(); foam.forEach((f, i) => { const u = (t * .16 + i / 3) % 1; f.position.z = -10 + u * 4.2; f.material.opacity = .85 * Math.sin(u * PI); f.position.x = Math.sin(i * 4) * 3; }); });
        d.g.add(place(group(tube(1, 1.35, 7, skin.daub('#F6F0E2', 6, 7), 0, 5.5), ...[0, 1, 2].map(i => tube(1.09 + .1 * (2 - i), 1.17 + .1 * (2 - i), 1.1, skin.paint('#D2443A'), 0, 3.2 + i * 2.1)), tube(1.45, 1.3, .25, plain('#3A4250'), 0, 9.1), tube(.7, .7, 1.1, glow('#FFD98A', time === 'night' ? 6 : 1.5), 0, 9.7), cone(1, .9, skin.paint('#C23A32'), 0, 10.7), mesh(lump(3.4, 3, .25), skin.stone('#8C8478', 4, 4), [0, .2, 0], [0, 0, 0])), 5.6, -1, -32));
        d.put(() => make('boat', {c: '#E0583E'}), -3.9, -4.4, 1.5, .5); d.put(() => place(make('boat', {c: '#F0E4CA'}), 0, 0, 0), -3, -22, 1.4, .3, 1.3, false);
        for (const x of [2.3, 3.5, 4.7]) d.put(() => group(tube(.09, .11, 1.7, skin.wood('#7A5A40', .3, 1.6), 0, .8), ring(.1, .022, plain('#E8D2A0'), 0, 1.2, 0, [PI / 2, 0, 0])), x, -4.2 - (x - 2) * .4, .15);
        c.live = (t, cam) => <Gulls t={t} cam={cam} list={[[-3, 5.4, -15, 1], [2.4, 6.6, -18, .8], [.6, 4.6, -22, .9]]} />;
        return <>{hills(time, ['#8FB0C8', '#8CA890'], 9, .42)}<RockPile c={[-5.6, 0, -7.5]} n={9} seed={4} spread={[4.5, 2.5]} size={[.4, 1.3]} col="#8C8680" /><RockPile c={[6, 0, -8]} n={8} seed={7} spread={[4, 2]} size={[.4, 1.1]} col="#968C80" />{d.free(2.5, -3, .4) && <LobsterPot p={[2.5, 0, -3]} r={.4} />}{d.free(-2.3, -3, .4) && <RopeCoil p={[-2.3, 0, -3]} s={1.2} />}</>;
    },
    village(c) {
        const {d, time} = c; d.g.add(ground(earth('green', '#7C9A4C', ['#5E8438', '#8FAE4E', '#4E7432']), 260, 260, -.012), plane(7.4, 64, skin.cobble(7.4, 64), 0, 0, -20, FLAT));
        for (const s of [-1, 1]) d.g.add(box(.2, .1, 60, skin.stone('#9A948E', 1, 40), s * 3.05, .04, -28));
        const walls = ['#F0D6A0', '#E8B690', '#F2E6CC', '#C8D4B8', '#E4C4A8'], roofs = ['#B2523A', '#8E4A44', '#5E6480', '#A86A3A'];
        for (let i = 0; i < 12; i++) { const s = i % 2 ? 1 : -1, z = -4.8 - Math.floor(i / 2) * 4.6; d.put(() => house({w: 3.7, h: i % 3 ? 2.7 : 4, d: 3.2, wall: walls[i % 5], roof: roofs[i % 4], kind: ['timber', 'daub', 'timber', 'brick'][i % 4], lit: c.lit, seed: i, shop: i === 1 || i === 4, text: ''}), s * 4.75, z, 1.75, -s * 1.12, 1, false); }
        d.g.add(place(group(box(3.6, 8, 3.4, skin.stone('#B4ACA4', 3.6, 8), 0, 4), box(4, .3, 3.8, skin.stone('#8E8880'), 0, 8.1), mesh(new THREE.ConeGeometry(2.9, 4.6, 4), skin.wood('#5C5A78', 4, 4), [0, 10.5, 0], [0, PI / 4, 0]), mesh(new THREE.CircleGeometry(.8, 30), mat('tower', () => ({color: '#FBF2DA', emissive: '#FFE2A0', emissiveIntensity: c.lit ? 1 : .1})), [0, 6.6, 1.72]), box(.07, .6, .04, plain('#2A1C18'), 0, 6.85, 1.76), box(.45, .07, .04, plain('#2A1C18'), .2, 6.6, 1.76), house({w: 5.5, h: 3.4, d: 5, wall: '#B4ACA4', roof: '#5C5A78', kind: 'stone', lit: c.lit}).translateX(4.4)), -.7, 0, -36));
        d.put(() => group(tube(.62, .66, .75, skin.stone('#9C948C', 3, .7), 0, .37), ring(.62, .07, skin.stone('#B4ACA4'), 0, .77, 0, [PI / 2, 0, 0]), ...[-1, 1].map(s => box(.1, 1.5, .1, skin.wood('#6A4A30', .2, 1.5), s * .58, 1.4)), ...[-1, 1].map(s => box(.95, .07, 1, skin.wood('#A0523A', 1, 1), s * .38, 2.25, 0, [0, 0, -s * .65])), tube(.05, .05, 1.2, skin.wood('#8A6040'), 0, 1.75, 0, [0, 0, PI / 2])), 1.9, -5.6, .8);
        d.put(() => make('barrel'), -2.35, -3.3, .35); d.put(() => make('crate'), 2.4, -3.4, .4, .3); d.put(() => make('basket'), -1.8, -3.8, .3);
        const flag = []; for (const [z, y] of [[-6.5, 4.1], [-12, 4.4]]) { for (let i = 0; i < 17; i++) { const u = i / 16 * 2 - 1; flag.push(slab([[-.14, 0], [.14, 0], [0, -.34]], .01, skin.cloth(['#E8503E', '#F4C23C', '#3E8CB0', '#F4EAD4'][i % 4], .3, .3), u * 3.2, y - .7 * (1 - u * u), z)); } for (let i = 0; i < 12; i++) { const q = u => [u * 3.2, y - .7 * (1 - u * u), z]; flag.push(line(q(i / 6 - 1), q((i + 1) / 6 - 1), .012, plain('#4A3A34'))); } } d.g.add(...flag);
        return <>{hills(time, ['#86A8C8', '#7BA488', '#7AA25C'], 4)}{grove(d, [[-2.9, -7.2, .5], [2.8, -8.8, .5]], (x, z, s, i) => <Bush key={i} p={[x, 0, z]} s={s} seed={i + 3} flowers="#F2708E" />)}</>;
    },
    city(c) {
        const {d, r, time, lit} = c;
        const road = mat('road', () => ({map: tile('road', () => picture('road', 512, 512, (g, q) => { g.fillStyle = '#565A6C'; g.fillRect(0, 0, 512, 512); stains(g, q, 512, 512, 24); grain(g, q, 512, 512, 2600, ['#3A3E50', '#8A8EA0', '#6E7286'], [1, 3], .5); }), 6, 20), roughness: .7})), walk = skin.stone('#B4AEB4', 4, 40);
        d.g.add(ground(road), plane(4.6, 60, walk, 0, .006, -12, FLAT)); for (const s of [-1, 1]) d.g.add(box(.22, .14, 60, skin.stone('#8E8A94', 1, 40), s * 2.35, .05, -32)); for (let i = 0; i < 12; i++) for (const s of [-1, 1]) d.g.add(plane(.16, 1.4, plain('#F4E6B4'), s * 3.6, .012, -5 - i * 3.4, FLAT));
        const tower = (w, h, dd, col, k) => { const cols = Math.max(2, Math.round(w / .95)), rows = Math.max(3, Math.round(h / 1.35)), key = `tower${col}${k}${cols}${rows}${lit}`;
            const map = picture(key, 64 * cols, 64 * rows, (g, q) => { g.fillStyle = col; g.fillRect(0, 0, 64 * cols, 64 * rows); stains(g, q, 64 * cols, 64 * rows, 10); for (let a = 0; a < cols; a++) for (let b = 0; b < rows; b++) { g.fillStyle = shade(col, .6); g.fillRect(a * 64 + 11, b * 64 + 9, 42, 48); g.fillStyle = lit ? '#10162E' : ['#5E86AE', '#7AA2C4', '#46688E'][(a * 3 + b + k) % 3]; g.fillRect(a * 64 + 15, b * 64 + 13, 34, 40); g.fillStyle = lit ? 'rgba(0,0,0,0)' : 'rgba(255,255,255,.28)'; g.fillRect(a * 64 + 18, b * 64 + 15, 9, 34); g.fillStyle = shade(col, 1.2); g.fillRect(a * 64 + 9, b * 64 + 56, 46, 5); } });
            const on = lit && picture(key + 'on', 64 * cols, 64 * rows, (g, q) => { g.fillStyle = '#000'; g.fillRect(0, 0, 64 * cols, 64 * rows); for (let a = 0; a < cols; a++) for (let b = 0; b < rows; b++) if (q() < .58) { g.fillStyle = ['#FFC86A', '#FFE2A8', '#8AC4FF'][Math.floor(q() * 2.4)]; g.fillRect(a * 64 + 15, b * 64 + 13, 34, 40); } });
            const m = mat(key, () => ({map, roughness: .75, ...(on ? {emissive: '#fff', emissiveMap: on, emissiveIntensity: 1.5} : {})})), top = skin.stone(shade(col, .8), w, 1);
            return group(mesh(new THREE.BoxGeometry(w, h, dd), [m, m, top, top, m, m], [0, h / 2, 0]), box(w + .3, .35, dd + .3, top, 0, h), box(w * .3, 1, dd * .3, top, w * .15, h + .6), tube(.04, .04, 2.4, plain('#4A4E5C'), -w * .25, h + 1.2)); };
        const cols = ['#C87A5C', '#8C9AB8', '#D8B88A', '#7A7CA0', '#B86A68', '#6E94A0'];
        for (let i = 0; i < 12; i++) { const s = i % 2 ? 1 : -1; d.put(() => group(tower(4, 8 + r() * 10, 4, cols[i % 6], i), i < 4 && place(group(box(3.7, .62, .12, words(['', 'CAFE', 'BOOKS', ''][i], 3.7, .62, {bg: ['#2C5A68', '#A83C3C', '#2E4A7C', '#3E6A4A'][i], ink: '#FFEFC8', power: lit ? 1.4 : 0, decor: 'arrow'}), 0, 2.75, 0), plane(3.2, 1.75, lit ? glow('#FFC878', 1.3) : mat('shopglass', () => ({color: '#3E5E7C', roughness: .12, metalness: .3})), 0, 1.35, -.02), ...[-1.65, 0, 1.65].map(x => box(.12, 2.2, .12, plain('#3A3444'), x, 1.15, 0)), ...Array.from({length: 9}, (_, k) => box(.42, .05, .95, skin.cloth(k % 2 ? '#F6ECD6' : ['#3E8A8C', '#C8423A', '#3E5CA0', '#4E8A4E'][i], .4, .9), (k - 4) * .42, 2.32, .45, [.4, 0, 0]))), 0, 0, 2.06)), s * 5.5, -5.6 - Math.floor(i / 2) * 5.4, 2.1, -s * 1.1, 1, false); }
        for (let i = 0; i < 11; i++) d.g.add(place(tower(5 + r() * 4, 16 + r() * 22, 5, cols[(i * 2 + 1) % 6], i + 20), (i - 5) * 7 + r() * 2, 0, -52 - r() * 16));
        d.put(() => make('car', {c: '#E8B63C'}), 3.8, -6.6, 1, PI / 2 - .15); d.put(() => make('car', {c: '#3E7CB0'}), -3.9, -12, 1, -PI / 2 + .1); for (const [x, z] of [[-2, -5.2], [2, -9.4], [-2, -14]]) d.put(() => make('lamp', {c: '#2E3848'}), x, z, .22, 0, 1.35);
        d.put(() => group(tube(.17, .2, .62, skin.paint('#D8402F'), 0, .33), orb(.18, skin.paint('#D8402F'), 0, .64, 0, [1, .7, 1]), tube(.06, .06, .5, skin.metal('#D8C8A0'), 0, .44, 0, [0, 0, PI / 2]), tube(.23, .23, .06, skin.paint('#B83428'), 0, .04)), 1.95, -3.2, .25);
        return hills(time, ['#8AA0C0'], 3, .7);
    },
    desert(c) {
        const {d, r, time} = c, sand = earth('dune', '#E0A868', ['#D08E50', '#F0C488', '#C07E48', '#E8B678'], 18); d.g.add(ground(sand));
        for (let i = 0; i < 9; i++) { const s = 5 + r() * 8; d.g.add(mesh(new THREE.SphereGeometry(1, 30, 12), sand, [(i % 2 ? 1 : -1) * (5 + r() * 16), -1.1, -13 - i * 4], [0, r() * 2, 0]).translateY(0)); d.g.children.at(-1).scale.set(s * 1.7, 2 + r() * 2.6, s); }
        const mesa = (w, h, col) => { const g = group(); for (let i = 0; i < 5; i++) { const m = mesh(new THREE.CylinderGeometry(w * (.8 - i * .025), w * (.86 - i * .02 + (i === 0 ? .35 : 0)), h / 5, 15), skin.stone(shade(col, i % 2 ? .86 : 1.08), 8, 2), [0, h * (.1 + i * .2), 0]); const p = m.geometry.attributes.position; for (let k = 0; k < p.count; k++) { const j = 1 + .12 * Math.sin(Math.atan2(p.getZ(k), p.getX(k)) * 5 + i); p.setX(k, p.getX(k) * j); p.setZ(k, p.getZ(k) * j); } m.geometry.computeVertexNormals(); g.add(m); } return g; };
        d.g.add(place(mesa(7, 12, '#C86A48'), -13, -1, -48), place(mesa(5, 15, '#D07850'), 11, -1, -56), place(mesa(9, 9, '#B85E44'), 25, -1, -60), place(mesa(2, 10, '#C86A48'), 2.5, -1, -62));
        const cactus = k => { const m = mat('cactus', () => ({map: tile('cactus', () => picture('cactus', 128, 128, g => { for (let i = 0; i < 8; i++) { g.fillStyle = i % 2 ? '#3E7A4A' : '#5C9C5A'; g.fillRect(i * 16, 0, 16, 128); g.fillStyle = '#F4EBC4'; for (let y = 6; y < 128; y += 18) g.fillRect(i * 16 + 7, y, 2, 6); } }), 2, 2), roughness: .7})), t = (R, h, x, y) => mesh(new THREE.CapsuleGeometry(R, h, 6, 16), m, [x, y, 0]); return group(t(.21, 1.9, 0, 1.1), t(.13, .6, .52, 1.6), t(.13, .5, -.5, 1.3), line([.1, 1.2, 0], [.52, 1.25, 0], .12, m), line([-.1, 1, 0], [-.5, 1.02, 0], .12, m), orb(.07, skin.paint('#F0608A'), 0, 2.28), orb(.055, skin.paint('#F0608A'), .52, 2.06)); };
        for (const [x, z, s] of [[-2.6, -4.8, 1], [3.2, -6.5, 1.25], [-5.5, -9, 1.4], [6, -11, 1.3], [1.9, -12.5, 1.1], [-2.2, -16, 1.4]]) d.put(() => cactus(), x, z, .7 * s, r() - .5, s);
        d.put(() => group(orb(.2, plain('#F2E8D2'), 0, .16, 0, [1, .75, 1.3]), ...[-1, 1].map(s => mesh(new THREE.TorusGeometry(.24, .032, 8, 14, 2), plain('#F2E8D2'), [s * .3, .25, -.05], [0, 0, s > 0 ? -.4 : 1.6])), ...[-1, 1].map(s => orb(.04, plain('#3A2A2A'), s * .08, .2, .22))), 2.1, -3.1, .4, -.3);
        d.g.add(grass(5, 500, area(-8, 8, -14, 2, (x, z) => d.free(x, z, .2) || Math.abs(x) > 2.2), {dry: 1, h: [.1, .34]}));
        return <><RockPile c={[-3.4, 0, -6.5]} n={6} seed={3} spread={[4, 3]} size={[.14, .5]} col="#B4694A" keep={(x, z) => d.free(x, z, .5)} /><RockPile c={[4.4, 0, -8]} n={7} seed={8} spread={[4, 4]} size={[.15, .6]} col="#C07850" keep={(x, z) => d.free(x, z, .5)} /></>;
    },
    mountain(c) {
        const {d, r, time} = c; d.g.add(ground(earth('alp', '#86946A', ['#6E8054', '#A09C84', '#5C7048', '#B4AE98'], 15)), path('#A8A094', 2.3), grass(6, 2600, area(-9, 9, -18, 3, x => Math.abs(x) > 1), {h: [.07, .22]}), makeFlowers(60, 4, area(-7, 7, -10, 2, x => Math.abs(x) > 1.2), '#7A8CF0', .07));
        const peak = (w, h, s) => { const g = new THREE.ConeGeometry(w, h, 34, 16), p = g.attributes.position, cols = new Float32Array(p.count * 3), v = new THREE.Vector3(), q = new THREE.Color(); const snow = new THREE.Color(shade3(time, ['#F4F8FF'])[0]), rock = shade3(time, ['#77809C', '#646C8C', '#8C8CA0']).map(x => new THREE.Color(x));
            for (let i = 0; i < p.count; i++) { v.fromBufferAttribute(p, i); const a = Math.atan2(v.z, v.x), y = v.y / h + .5, n = 1 + .2 * Math.sin(a * 5 + s) + .12 * Math.sin(a * 11 + y * 9 + s) + .07 * Math.sin(a * 23 + y * 21); p.setXYZ(i, v.x * n, v.y + h * .03 * Math.sin(a * 7 + s * 2 + y * 12) * (1 - y), v.z * n); q.copy(y > .55 + .1 * Math.sin(a * 6 + s) + .06 * Math.sin(a * 15) ? snow : rock[Math.floor(Math.abs(Math.sin(a * 4 + y * 13 + s)) * 2.99)]); q.toArray(cols, i * 3); } g.setAttribute('color', new THREE.BufferAttribute(cols, 3)); g.computeVertexNormals(); return mesh(g, mat('peak', () => ({vertexColors: true, roughness: .95, flatShading: true})), [0, h / 2 - 1, 0]); };
        d.g.add(place(peak(15, 26, 1), -11, 0, -55), place(peak(19, 34, 4), 9, 0, -70), place(peak(13, 20, 7), 24, 0, -56), place(peak(15, 22, 9), -28, 0, -60));
        for (const [x, z, h] of [[-3.3, -5.6, 4.2], [3.7, -6.4, 5], [-5.4, -7.6, 5.6], [5.8, -8.8, 5.2], [-4, -11, 5.8], [2.8, -12, 5], [7.4, -13, 6], [-7.6, -13, 6], [-2.2, -17, 5.4], [4.6, -18, 6]]) d.put(() => pine(h, x, r() > .5 ? '#2E6650' : '#3A7250'), x, z, h * .21);
        d.put(() => house({w: 3.8, h: 2.1, d: 3.2, wall: '#9A6640', roof: '#6A4A42', kind: 'wood', lit: c.lit, seed: 2}), 4.8, -22, 2, -.4); d.put(() => fence(3, '#8A6444'), 1.8, -4.1, .1, -.1, 1, false);
        return <>{hills(time, ['#8CA0C0', '#7C9C88', '#6E9460'], 6, .55)}<RockPile c={[-3.2, 0, -4.4]} n={7} seed={2} spread={[3.6, 2.2]} size={[.2, .75]} col="#8C8C98" keep={(x, z) => d.free(x, z, .6)} /><RockPile c={[4, 0, -7]} n={6} seed={6} spread={[4, 3]} size={[.2, .8]} col="#9A98A0" keep={(x, z) => d.free(x, z, .7)} /></>;
    },
    castle(c) {
        const {d, time} = c, col = '#B0A69C'; d.g.add(ground(earth('court', '#8C8468', ['#6E7050', '#A09678', '#7C7458'])), plane(9, 22, skin.cobble(9, 22), 0, .006, -2.5, FLAT));
        const s = (w, h) => skin.stone(col, w, h), merlon = (n, w) => Array.from({length: n}, (_, i) => box(w * .58, .62, .7, s(1, 1), (i - (n - 1) / 2) * w, 0, 0));
        for (const k of [-1, 1]) { d.g.add(box(4.9, 5.2, 1.2, s(4.9, 5.2), k * 4.1, 2.6, -11), place(group(merlon(6, .85)), k * 4.1, 5.5, -10.7), place(group(tube(1.5, 1.7, 8, s(9, 8), 0, 4, 0, undefined, 26), tube(1.8, 1.55, .7, s(9, 1), 0, 8.1, 0, undefined, 26), ...Array.from({length: 10}, (_, i) => box(.5, .55, .35, s(1, 1), Math.cos(i * .628) * 1.62, 8.7, Math.sin(i * .628) * 1.62, [0, -i * .628 + PI / 2, 0])), mesh(new THREE.ConeGeometry(1.75, 3.2, 26), skin.wood('#4A5E8C', 6, 3), [0, 10.3, 0]), box(.28, .95, .12, c.lit ? glow('#FFB44E', 2) : plain('#2A2434'), 0, 5.6, 1.56), tube(.03, .03, 1.4, plain('#4A3A34'), 0, 12.4), slab([[0, 0], [.95, .24], [0, .5]], .02, skin.cloth('#D83C3C', 1, 1), 0, 12.5)), k * 2.55, 0, -10.9));
            const b = plane(.95, 2.5, mat('banner' + k, () => ({side: THREE.DoubleSide, map: picture('banner' + k, 256, 660, (g, r) => { g.fillStyle = k > 0 ? '#B83038' : '#2E4E94'; g.beginPath(); g.moveTo(0, 0); g.lineTo(256, 0); g.lineTo(256, 560); g.lineTo(128, 656); g.lineTo(0, 560); g.fill(); g.strokeStyle = '#F0C24A'; g.lineWidth = 16; g.stroke(); g.fillStyle = '#F0C24A'; g.beginPath(); for (let i = 0; i < 10; i++) { const R = i % 2 ? 32 : 78, a = i * .628 - 1.571; g.lineTo(128 + Math.cos(a) * R, 270 + Math.sin(a) * R); } g.fill(); grain(g, r, 256, 560, 200, ['#000'], [1, 3], .1); }), transparent: true, alphaTest: .4, roughness: 1})), k * 4.6, 3.5, -10.32); d.g.add(b);
            d.put(() => group(box(.16, 1.5, .16, skin.wood('#5A3E2C', .2, 1.5), 0, .75), tube(.17, .1, .26, plain('#2E2A34'), 0, 1.6), place(flames(.55), 0, 1.62, 0), orb(.07, glow('#FF9A3C', 6), 0, 1.76)), k * 2.3, -5.6, .2); }
        d.g.add(box(3.6, 1.9, 1.15, s(3.6, 1.9), 0, 4.4, -11), place(group(merlon(4, .85)), 0, 5.6, -10.7), box(2.1, 3.5, .1, plain('#2A2030'), 0, 1.75, -11.3)); for (let i = 0; i < 6; i++) d.g.add(box(.08, 3.4, .08, plain('#4E4A58'), (i - 2.5) * .36, 1.75, -10.9)); for (let i = 0; i < 5; i++) d.g.add(box(2.1, .08, .08, plain('#4E4A58'), 0, .5 + i * .68, -10.88)); d.g.add(mesh(new THREE.TorusGeometry(1.12, .2, 8, 20, PI), s(1, 1), [0, 3.35, -10.5]));
        d.g.add(place(group(box(6.5, 9, 4, s(6.5, 9), 0, 4.5), place(group(merlon(7, .95)), 0, 9.3, 1.8), mesh(new THREE.ConeGeometry(2.4, 4, 4), skin.wood('#4A5E8C', 5, 4), [0, 11.4, -.6], [0, PI / 4, 0]), ...[-1.8, 0, 1.8].map(x => box(.5, 1.2, .1, c.lit ? glow('#FFB44E', 1.8) : plain('#2A2434'), x, 6.8, 2.02))), 0, 0, -22));
        d.put(() => make('barrel'), -2.2, -4.2, .35); d.put(() => make('barrel'), -2.75, -3.9, .35); d.put(() => make('crate'), 2.6, -4, .4, .4); d.put(() => group(tube(.6, .6, .9, skin.thatch(3, 1), 0, .6, 0, [PI / 2, 0, 0], 24)), 3.6, -5.4, .7, .4);
        return <>{hills(time, ['#8AA4C4', '#7C9C88', '#6E9258'], 7, .9)}</>;
    },
};
function windmill(c, x, z) {
    const sails = new THREE.Group(); for (let i = 0; i < 4; i++) sails.add(place(group(box(.1, 2.6, .06, skin.wood('#7A5A40', .1, 2), 0, 1.4), plane(.62, 2, mat('sail', () => ({map: picture('sail', 64, 256, g => { g.fillStyle = '#F6EDD8'; g.fillRect(0, 0, 64, 256); g.strokeStyle = '#8A6A4A'; g.lineWidth = 5; for (let y = 0; y < 256; y += 32) g.strokeRect(0, y, 64, 32); }), side: THREE.DoubleSide})), .34, 1.6, .02)), 0, 0, 0)), sails.children[i].rotation.z = i * PI / 2;
    if (c.d.put(() => group(mesh(new THREE.CylinderGeometry(1.05, 1.6, 5, 8), skin.daub('#F2E6CE', 6, 5), [0, 2.5, 0]), mesh(new THREE.SphereGeometry(1.15, 18, 9, 0, 6.3, 0, 1.6), skin.wood('#8E4A3C', 3, 1), [0, 4.95, 0]), place(keep(sails), 0, 5, 1.35), box(.7, 1.4, .1, skin.wood('#5E4030', .7, 1.4), 0, .7, 1.5)), x, z, 1.7)) c.tick.push(t => { sails.rotation.z = -t * .5; });
}

// ------------------------------------------------------------------ rooms: a back wall at z -4.7, sides at x 3.5, ceiling 3.5
const BACK = -4.7, SIDE = 3.5, TOP = 3.5;
function shell(c, {wall, floor, ceiling = '#E8DCC8', skirting = '#F2E6D0', rail}) {
    const g = c.d.g, trim = skin.wood(skirting, 2, .3);
    g.add(plane(2 * SIDE, 14, floor, 0, 0, BACK + 7, FLAT), plane(2 * SIDE, TOP, wall(2 * SIDE, TOP), 0, TOP / 2, BACK));
    for (const s of [-1, 1]) g.add(plane(13, TOP, wall(13, TOP), s * SIDE, TOP / 2, BACK + 6.5, [0, -s * PI / 2, 0]), box(.06, .2, 13, trim, s * (SIDE - .03), .1, BACK + 6.5), box(.12, .12, 13, trim, s * (SIDE - .06), TOP - .06, BACK + 6.5));
    const top = plane(2 * SIDE, 14, skin.daub(ceiling, 7, 14), 0, TOP, BACK + 7, [PI / 2, 0, 0]); g.add(top, box(2 * SIDE, .2, .06, trim, 0, .1, BACK + .03), box(2 * SIDE, .12, .12, trim, 0, TOP - .06, BACK + .06));
    if (rail) g.add(box(2 * SIDE, .07, .05, trim, 0, 1.02, BACK + .03), ...Array.from({length: 11}, (_, i) => box(.05, .8, .03, trim, (i - 5) * .62, .6, BACK + .02)), plane(2 * SIDE, .9, skin.wood(rail, 6, 1), 0, .56, BACK + .012));
    // The window sits beside the middle, clear of the lead's head.
    const w = c.win = {x: c.side * 1.35, y: 1.98, w: 1.45, h: 1.65}; g.add(place(windowUnit(w.w, w.h, c.time, {curtain: c.curtain, frame: skirting}), w.x, w.y, BACK + .03));
    if (c.plan.practical?.wall) c.plan.practical.x = w.x;
}
const books = (w, r) => { const g = group(); let x = -w / 2; while (x < w / 2 - .05) { const q = .035 + r() * .035, h = .2 + r() * .12; g.add(box(q, h, .2, skin.paint(['#A83C3C', '#2E5E7C', '#D8A23A', '#3E6E4A', '#6A4478', '#E8DCC0'][Math.floor(r() * 6)]), x + q / 2, h / 2, 0, [0, 0, r() > .9 ? .16 : 0])); x += q + .004; } return g; };
const shelf = (w, h, c, fill) => { const m = skin.wood(c, w, h), g = group(box(w, .05, .36, m, 0, h), box(w, .08, .36, m, 0, .04), box(w, h, .03, skin.wood(shade(c, .6), w, h), 0, h / 2, -.16), ...[-1, 1].map(s => box(.05, h, .36, m, s * w / 2, h / 2))), n = Math.round(h / .44); for (let i = 0; i < n; i++) { const y = .08 + i * (h - .08) / n; if (i) g.add(box(w, .035, .34, m, 0, y)); g.add(place(fill(i), 0, y + .02, 0)); } return g; };
const plant = (s = 1) => { const g = group(lathe([[.001, 0], [.14, 0], [.2, .3], [.22, .32], [.19, .34], [.001, .32]], skin.paint('#C86A48'))); for (let i = 0; i < 11; i++) { const a = i * 2.4, m = mesh(new THREE.SphereGeometry(.1, 10, 6), leaf(i % 2 ? '#3E8A4E' : '#5EA45A'), [Math.cos(a) * (.1 + i * .012), .55 + (i % 5) * .1, Math.sin(a) * (.1 + i * .012)], [Math.sin(a) * .8, a, -Math.cos(a) * .8]); m.scale.set(.75, 2.6, .25); g.add(m); } g.scale.setScalar(s); return group(g); };
const wallItem = (c, o, x, y, r = .4) => { if (Math.abs(x - c.win.x) > r + c.win.w / 2 + .3) c.d.g.add(place(o, x, y, BACK + .05)); };
/** Furniture: pushed against the back wall, where it fits. */
const against = (c, list) => list.forEach(([o, x, r, z = .3]) => Math.abs(x) + r < SIDE + .05 && (c.hearth === undefined || Math.abs(x - c.hearth) > r + .75) && c.d.put(o, x, BACK + z, r, 0, 1));

const IN = {
    room(c) {
        const s = c.side, {r} = c; c.curtain = '#B8443E';
        shell(c, {floor: skin.wood('#A8703F', 7, 14), rail: '#D8C49C', wall: (w, h) => mat('paper' + w, () => ({map: tile('paper', () => picture('paper', 256, 256, (g, q) => { g.fillStyle = '#3F7F86'; g.fillRect(0, 0, 256, 256); for (let i = 0; i < 4; i++) { g.fillStyle = '#4A8E92'; g.fillRect(i * 64, 0, 32, 256); } g.fillStyle = '#E8C47C'; for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) { const x = i * 64 + 16, y = j * 64 + (i % 2) * 32 + 12; for (let k = 0; k < 4; k++) { g.beginPath(); g.ellipse(x + Math.cos(k * 1.57) * 6, y + Math.sin(k * 1.57) * 6, 4.5, 4.5, 0, 0, 7); g.fill(); } } stains(g, q, 256, 256, 4); }), w / 1.6, h / 1.6), roughness: .95}))});
        c.d.g.add(place(group(mesh(new THREE.CircleGeometry(1.75, 48), mat('rug', () => ({map: picture('rug', 512, 512, (g, q) => { [['#8E2F3A', 256], ['#E8C88A', 226], ['#2E4A6E', 206], ['#C8503E', 150], ['#E8C88A', 92], ['#8E2F3A', 78]].forEach(([k, R]) => { g.fillStyle = k; g.beginPath(); g.arc(256, 256, R, 0, 7); g.fill(); }); g.fillStyle = '#E8C88A'; for (let i = 0; i < 18; i++) { g.save(); g.translate(256, 256); g.rotate(i * .349); g.beginPath(); g.ellipse(0, -178, 9, 18, 0, 0, 7); g.fill(); g.restore(); } grain(g, q, 512, 512, 2500, ['#000', '#fff'], [1, 2], .12); }), roughness: 1})), [0, .012, 0], FLAT)), 0, 0, c.plan.front - .3));
        const gold = skin.metal('#C8983E', .3), art = (k, w, h) => group(block(w + .16, h + .16, .05, gold), plane(w, h, mat('art' + k, () => ({map: picture('art' + k, 256, 256, (g, q) => { const f = g.createLinearGradient(0, 0, 0, 256); f.addColorStop(0, ['#F2B27A', '#8CB8D8', '#E8D2A0'][k]); f.addColorStop(1, '#F6E6C4'); g.fillStyle = f; g.fillRect(0, 0, 256, 256); for (let i = 0; i < 4; i++) { g.fillStyle = [['#6A6AA0', '#B86A5A'], ['#3E7A8C', '#2E5E6E'], ['#7A9A5A', '#4E7A4A']][k][i % 2]; g.beginPath(); g.moveTo(0, 256); for (let x = 0; x <= 256; x += 16) g.lineTo(x, 120 + i * 32 + Math.sin(x / 32 + i * 2) * 18); g.lineTo(256, 256); g.fill(); } g.fillStyle = '#FFF2C8'; g.beginPath(); g.arc(178, 62, 22, 0, 7); g.fill(); }), roughness: .6})), 0, 0, .03));
        wallItem(c, art(0, .85, .62), -s * 1.2, 2.2, .5); wallItem(c, art(1, .42, .55), -s * 2.3, 2.5, .25); wallItem(c, art(2, .42, .42), -s * .25, 2.3, .25);
        const cloth = skin.cloth('#D8903A', 1.5, .5), sofa = () => group(block(1.7, .3, .75, cloth, 0, .33, .1, undefined, .1), block(1.7, .62, .24, cloth, 0, .72, -.2, undefined, .1), ...[-1, 1].map(k => block(.24, .5, .8, cloth, k * .86, .45, .1, undefined, .1)), ...[-1, 1].map(k => block(.42, .38, .15, skin.cloth(k > 0 ? '#3E7F86' : '#B8443E', .4, .4), k * .48, .68, .02, [-.2, k * .15, k * .12], .07)), ...[-1, 1].flatMap(a => [-.15, .35].map(b => tube(.03, .025, .16, skin.wood('#5A3A28'), a * .75, .08, b))));
        against(c, [[() => shelf(1.15, 2.15, '#7A4A30', () => books(1.05, r)), -s * 2.65, .6, .24], [sofa, s * 1.35, .95, .5], [() => group(make('table', {c: '#7A4A30'})), -s * 1.15, .62, .4], [() => plant(1.15), s * 2.85, .3, .4]]);
    },
    office(c) {
        const s = c.side; c.curtain = undefined;
        const carpet = mat('officeFloor', () => ({map: tile('lino', () => picture('lino', 256, 256, (g, q) => { for (let i = 0; i < 4; i++) { g.fillStyle = (i + (i >> 1)) % 2 ? '#8A92AC' : '#A4AABE'; g.fillRect((i % 2) * 128, (i >> 1) * 128, 128, 128); } grain(g, q, 256, 256, 600, ['#5E6680', '#D8DCE8'], [1, 2], .4); }), 5, 10), roughness: .28}));
        c.floors.push(carpet.name); shell(c, {floor: carpet, ceiling: '#E4E2E8', skirting: '#5C6480', wall: (w, h) => skin.daub('#E2B86E', w, h)});
        const blind = plain('#F4EEDE', .6); for (let i = 0; i < 9; i++) c.d.g.add(box(c.win.w, .045, .07, blind, c.win.x, c.win.y + c.win.h / 2 - .04 - i * .075, BACK + .17, [.5, 0, 0]));
        wallItem(c, group(block(1.5, .95, .05, skin.metal('#C4C8D0')), plane(1.4, .85, words('', 1.4, .85, {bg: '#FBFBF6', ink: '#C8443E', border: '#FBFBF6', decor: 'chart'}), 0, 0, .03), box(.5, .04, .08, skin.metal('#C4C8D0'), 0, -.47, .05)), -s * 1.35, 1.95, .75);
        const desk = () => group(block(1.5, .06, .68, skin.wood('#9A6A44', 1.5, .7), 0, .74), box(.42, .66, .6, skin.metal('#6A7290'), -.5, .36), ...[0, 1, 2].map(i => box(.36, .18, .02, skin.metal('#828AA8'), -.5, .16 + i * .21, .31)), ...[-.25, .25].map(z => box(.05, .72, .05, skin.metal('#6A7290'), .68, .36, z)), block(.62, .4, .05, skin.paint('#262A36'), .12, 1.08, -.12), plane(.55, .33, words('', .55, .33, {bg: '#123A5C', ink: '#8AE0FF', border: '#123A5C', power: 1.2, decor: 'chart'}), .12, 1.08, -.09), box(.06, .16, .05, plain('#262A36'), .12, .84, -.12), box(.42, .02, .14, plain('#E8E6E0'), .12, .785, .12), box(.24, .07, .3, plain('#FBF6E8'), -.48, .81, .02), tube(.04, .035, .09, skin.paint('#D8503C'), .52, .82, .1));
        const cabinet = () => group(...[0, .6].flatMap(x => [block(.56, 1.32, .5, skin.metal('#5E7C8C'), x - .3, .67), ...[0, 1, 2, 3].flatMap(i => [box(.48, .27, .02, skin.metal('#7496A6'), x - .3, .2 + i * .31, .25), box(.16, .025, .03, skin.metal('#D8DCE2', .2), x - .3, .24 + i * .31, .275)])]), place(plant(.6), .3, 1.33, 0), box(.36, .24, .28, skin.paint('#C99A62'), -.3, 1.45, 0));
        against(c, [[desk, s * 1.3, .8, .55], [cabinet, -s * 2.55, .62, .32], [() => plant(1.4), s * 2.85, .32, .4], [() => make('chair', {c: '#3E5C8C'}), -s * .9, .3, .45]]);
        for (const z of [-3.2, -.4, 2.4]) c.d.g.add(block(1.3, .05, .42, plain('#D8DCE4'), 0, TOP - .04, z), plane(1.2, .34, glow('#FFF6E4', 2), 0, TOP - .075, z, [PI / 2, 0, 0]));
    },
    workshop(c) {
        const s = c.side, {r} = c; c.curtain = undefined; shell(c, {floor: skin.wood('#8A6444', 7, 14), ceiling: '#6E5444', skirting: '#6A4832', wall: (w, h) => skin.brick('#F4E2D6', w, h)});
        for (const z of [-3.6, -1.2, 1.2, 3.6]) c.d.g.add(box(2 * SIDE, .24, .2, skin.wood('#5E4030', 7, .3), 0, TOP - .13, z));
        const steel = skin.metal('#B4BAC4', .3), handle = skin.wood('#D8903A', .1, .4), tool = i => [() => group(box(.04, .42, .03, handle), box(.2, .08, .06, steel, 0, .22)), () => group(box(.14, .13, .03, handle, 0, -.2), slab([[-.06, -.14], [.06, -.14], [.03, .34], [-.03, .34]], .01, steel)), () => group(tube(.018, .018, .34, steel), ring(.05, .018, steel, 0, .2), ring(.045, .018, steel, 0, -.2)), () => group(tube(.03, .025, .16, skin.paint('#D8402F'), 0, -.12), tube(.011, .011, .26, steel, 0, .08))][i % 4]();
        wallItem(c, group(box(1.7, 1.05, .04, skin.wood('#C8A070', 1.7, 1)), ...Array.from({length: 8}, (_, i) => place(tool(i), -.66 + (i % 4) * .44, i < 4 ? .23 : -.26, .05))), -s * 1.35, 2.15, .85);
        const gear = (R, n, c2) => { const m = skin.metal(c2, .4), g = group(ring(R * .78, R * .13, m), tube(R * .18, R * .18, .1, m, 0, 0, 0, [PI / 2, 0, 0])); for (let i = 0; i < n; i++) g.add(box(R * .2, R * .22, .07, m, Math.sin(i / n * 6.283) * R, Math.cos(i / n * 6.283) * R, 0, [0, 0, -i / n * 6.283])); for (let i = 0; i < 3; i++) g.add(box(R * .13, R * 1.5, .05, m, 0, 0, 0, [0, 0, i * PI / 3])); return g; };
        const a = gear(.42, 14, '#D89A4A'), b = gear(.27, 9, '#8E98A8'), gx = -s * 2.75; c.d.g.add(keep(place(a, gx, 2.75, BACK + .1)), keep(place(b, gx + s * .66, 2.5, BACK + .1))); c.tick.push(t => { a.rotation.z = t * .5; b.rotation.z = -t * .5 * 14 / 9; });
        const bench = () => group(block(1.75, .1, .68, skin.wood('#B8824E', 1.75, .7), 0, .84), ...[-.75, .75].flatMap(x => [-.25, .25].map(z => box(.11, .8, .11, skin.wood('#7A5438', .2, .8), x, .4, z))), box(1.55, .05, .55, skin.wood('#7A5438', 1.5, .5), 0, .22), block(.22, .2, .2, skin.metal('#4E6A8C'), .6, .99, .12), tube(.014, .014, .34, steel, .6, .97, .28, [0, 0, PI / 2]), box(.5, .06, .12, skin.wood('#E8C48A', .5, .1), -.25, .92, .08, [0, .4, 0]), tube(.07, .07, .16, skin.paint('#3E8A6A'), -.62, .97, -.1), tube(.06, .06, .12, skin.paint('#D8503C'), -.45, .95, -.16), box(.36, .22, .3, skin.metal('#C8442E'), -.35, .36));
        against(c, [[bench, s * 1.25, .92, .42], [() => shelf(1, 1.5, '#8A5E3C', i => group(...Array.from({length: 5}, (_, k) => tube(.065, .065, .16 + r() * .1, skin.paint(['#D8503C', '#3E7C9C', '#E8B23A', '#5E8A4A'][(i + k) % 4]), -.38 + k * .19, .11)))), -s * 2.1, .55, .25], [() => make('barrel'), -s * 1.05, .34, .45], [() => group(...Array.from({length: 7}, (_, i) => box(.1, 2 + r() * .4, .05, skin.wood(['#D8A868', '#B8824E'][i % 2], .1, 2), i * .09 - .3, 1.05, (i % 3) * .06, [-.12, 0, 0]))), s * 2.75, .35, .35]]);
    },
    lab(c) {
        const s = c.side; c.curtain = undefined;
        const tiles = mat('labFloor', () => ({map: tile('check', () => picture('check', 256, 256, (g, q) => { for (let i = 0; i < 4; i++) { g.fillStyle = [0, 3].includes(i) ? '#E4ECF0' : '#4E7C94'; g.fillRect((i % 2) * 128, (i >> 1) * 128, 128, 128); } stains(g, q, 256, 256, 6); g.strokeStyle = 'rgba(30,40,70,.35)'; g.lineWidth = 4; g.strokeRect(0, 0, 128, 128); g.strokeRect(128, 128, 128, 128); }), 5, 10), roughness: .22}));
        c.floors.push(tiles.name); shell(c, {floor: tiles, ceiling: '#C8D4DC', skirting: '#3E6478', wall: (w, h) => mat('labWall' + w, () => ({map: tile('labwall', () => picture('labwall', 256, 256, (g, q) => { for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) { g.fillStyle = ['#7CC0B8', '#86C8BE', '#74B8B2'][(i * 3 + j) % 3]; g.fillRect(i * 64 + 2, j * 64 + 2, 60, 60); g.fillStyle = 'rgba(255,255,255,.25)'; g.fillRect(i * 64 + 6, j * 64 + 6, 24, 4); } stains(g, q, 256, 256, 3); }), w / 1.2, h / 1.2), roughness: .35}))});
        const steel = skin.metal('#AEB8C4', .3), flask = (k, h = .3) => group(lathe([[.001, 0], [.12, 0], [.125, .03], [.04, h * .7], [.04, h], [.055, h + .01], [.035, h], [.001, h * .98]], mat('flask', () => ({color: '#E4F4FA', roughness: .05, transparent: true, opacity: .4, side: THREE.DoubleSide}))), lathe([[.001, .01], [.112, .015], [.085, h * .34], [.001, h * .34]], mat('juice' + k, () => ({color: k, emissive: k, emissiveIntensity: .9, roughness: .2}))));
        wallItem(c, group(block(1.75, 1.05, .05, skin.wood('#8A5E3C', 1.7, 1)), plane(1.62, .92, mat('chalk', () => ({map: picture('chalk', 512, 290, (g, q) => { g.fillStyle = '#2C5448'; g.fillRect(0, 0, 512, 290); stains(g, q, 512, 290, 12, 'rgba(0,0,0,.1)', 'rgba(255,255,255,.08)'); g.strokeStyle = '#EAF4E8'; g.lineWidth = 4; g.lineCap = 'round'; g.beginPath(); g.arc(110, 140, 56, 0, 7); g.moveTo(110, 140); g.lineTo(150, 100); g.moveTo(190, 140); g.lineTo(262, 140); g.lineTo(244, 126); g.moveTo(262, 140); g.lineTo(244, 154); g.stroke(); g.strokeRect(290, 90, 90, 100); g.beginPath(); for (let x = 0; x < 92; x++) g.lineTo(400 + x, 140 + Math.sin(x / 8) * 26); g.stroke(); for (let i = 0; i < 3; i++) { g.beginPath(); g.moveTo(60, 232 + i * 16); g.lineTo(200 + i * 70, 230 + i * 16); g.stroke(); } }), roughness: .9})), 0, 0, .03)), -s * 1.35, 2.2, .9);
        const bench = () => group(block(1.75, .06, .66, plain('#E8EEF2', .3), 0, .9), box(1.65, .86, .56, skin.metal('#4C7890'), 0, .44), ...[-.55, 0, .55].flatMap(x => [box(.5, .72, .02, skin.metal('#6C9CB4'), x, .46, .29), box(.14, .025, .03, steel, x, .74, .31)]), place(flask('#4CE08A', .34), -.6, .93, .05), place(flask('#FF6A9A', .26), -.3, .93, .12), place(flask('#5AB8FF', .4), .05, .93, -.05), ...[0, 1, 2, 3].map(i => tube(.022, .022, .2, mat('tubeT' + i, () => ({color: ['#FFC84A', '#4CE08A', '#FF6A9A', '#5AB8FF'][i], emissive: ['#FFC84A', '#4CE08A', '#FF6A9A', '#5AB8FF'][i], emissiveIntensity: .6})), .4 + i * .075, 1.06, .05)), box(.36, .03, .1, skin.wood('#B8824E'), .51, 1.03, .05));
        const lights = []; const machine = () => { const g = group(block(1, 1.9, .55, skin.paint('#D86A48'), 0, .97, 0, undefined, .06), block(.8, .5, .03, plain('#2A3040'), 0, 1.5, .28), plane(.5, .34, words('', .5, .34, {bg: '#0E3A34', ink: '#6CFFB4', border: '#0E3A34', power: 1.6, decor: 'chart'}), -.1, 1.5, .3), ...[0, 1].map(i => group(mesh(new THREE.CircleGeometry(.12, 26), plain('#F8F2E0'), [0, 0, .285]), ring(.12, .015, steel, 0, 0, .285), box(.014, .1, .01, plain('#C8342E'), .02, .02, .292, [0, 0, -.6]))).map((o, i) => place(o, i * .36 - .18, 1.05, 0)), tube(.09, .09, 1.5, steel, .3, 2.6), ...[0, 1, 2].map(i => box(.5, .02, .02, plain('#A84A30'), 0, .3 + i * .09, .28))); for (let i = 0; i < 4; i++) { const m = new THREE.MeshStandardMaterial({color: '#000', emissive: ['#FF4A3A', '#FFC83A', '#4CFF8A', '#5AB8FF'][i]}); lights.push(m); g.add(orb(.035, m, -.27 + i * .18, .78, .29)); } return g; };
        against(c, [[bench, s * 1.2, .92, .4], [machine, -s * 2.6, .55, .35], [() => group(...[0, 1].map(i => group(tube(.2, .2, 1.15, skin.paint(['#E8B23A', '#4E8CB4'][i]), i * .46 - .23, .6, 0, undefined, 22), orb(.2, skin.paint(['#E8B23A', '#4E8CB4'][i]), i * .46 - .23, 1.17, 0, [1, .6, 1]), tube(.05, .05, .14, steel, i * .46 - .23, 1.35)))), s * 2.75, .45, .4], [() => make('crate', {c: '#8AA0AE'}), -s * 1.2, .4, .5]]);
        c.tick.push(t => lights.forEach((m, i) => { m.emissiveIntensity = Math.sin(t * (3 + i) + i * 2) > 0 ? 5 : .5; }));
        for (const y of [3.05, 3.25]) c.d.g.add(tube(.06, .06, 2 * SIDE, skin.metal(y > 3.1 ? '#C8784A' : '#8CA0AC', .3), 0, y, BACK + .16, [0, 0, PI / 2]));
    },
};

function hearth(x) {
    const m = skin.brick('#C87A62', 1.6, 1.4), f = flames(1);
    return place(group(box(.32, 1.25, .5, m, -.62, .62), box(.32, 1.25, .5, m, .62, .62), box(1.56, .28, .5, m, 0, 1.32), box(1.2, TOP - 1.5, .36, m, 0, (TOP + 1.5) / 2, -.06), block(1.8, .1, .62, skin.wood('#6A4530', 1.8, .4), 0, 1.5, .03), box(.95, 1.2, .05, plain('#2A1A1E'), 0, .6, -.2), box(1.8, .07, .9, skin.stone('#8A8286', 1.8, .9), 0, .035, .2), ...[-.2, .05, .25].map((k, i) => tube(.06, .06, .6, skin.wood('#4A3020'), k, .14 + (i % 2) * .08, .02, [0, .3 * i, PI / 2])), orb(.16, glow('#FF6A1E', 4), 0, .14, .02, [1.8, .5, 1]), place(f, 0, .1, .04), tube(.06, .05, .2, skin.paint('#3E7C9C'), -.6, 1.65)), x, 0, BACK + .28);
}
/** The light's own body when the shot's props do not already include one. */
function source(c) {
    const p = c.plan.practical; if (!p || p.own) return;
    const g = c.d.g;
    if (p.kind === 'hearth') { const h = hearth(p.x); g.add(h); h.traverse(o => o.userData.live && c.tick.push(o.userData.live)); }
    else if (p.kind === 'fire') { const f = make('fire'); g.add(place(f, p.x, 0, p.z), contact(p.x, p.z, 1.2, .9)); c.tick.push(f.userData.live); }
    else if (p.kind === 'lamp' && c.stage.inside) g.add(line([p.x, p.y + .2, p.z], [p.x, TOP, p.z], .012, plain('#2A2430')), place(group(lathe([[.05, .24], [.09, .2], [.3, 0], [.29, 0], [.08, .18], [.04, .2]], mat('shade', () => ({color: '#2E6E6A', roughness: .4, metalness: .3, side: THREE.DoubleSide})))), p.x, p.y - .02, p.z), orb(.085, glow('#FFC878', 12), p.x, p.y, p.z));
    else if (p.kind === 'lamp') g.add(place(make('lamp', {c: '#2A3444'}), p.x, 0, p.z, 0, p.y / 2.14), contact(p.x, p.z, .7, .5));
    else if (p.kind === 'screen') g.add(place(make('screen'), p.x, Math.max(0, p.y - 1.22), p.z, -p.side * .4), contact(p.x, p.z, 1.4, .8));
    else if (p.kind === 'window') g.add(place(house({w: 3.6, h: 2.7, d: 2.6, wall: '#D8B890', kind: 'daub', lit: true, seed: 3}), p.x, 0, p.z - 1.4, -p.side * .25));
    else if (p.kind === 'sign') {
        const star = new THREE.Shape(); for (let i = 0; i < 10; i++) { const R = i % 2 ? .13 : .3, a = i * .628 + 1.571; star[i ? 'lineTo' : 'moveTo'](Math.cos(a) * R, Math.sin(a) * R); } const pts = [...star.getPoints(), star.getPoints()[0]];
        g.add(place(group(block(1.05, .95, .08, plain('#2A2440'), 0, 0), ...pts.slice(1).map((q, i) => line([pts[i].x, pts[i].y, .07], [q.x, q.y, .07], .018, glow('#FF5A8A', 9))), ...[[-.45, -.4, .45, -.4], [-.45, .4, .45, .4], [-.45, -.4, -.45, .4], [.45, -.4, .45, .4]].map(([a, b, e, f]) => line([a, b, .06], [e, f, .06], .014, glow('#4CD8FF', 6))), tube(.05, .06, p.y, plain('#3A3448'), 0, -p.y / 2 - .4, -.06)), p.x, p.y, p.z, -p.side * .25), contact(p.x, p.z, .7, .5));
    }
}

export function buildSet(stage, plan) {
    const {shot, inside} = stage, time = plan.time, lit = time === 'night' || time === 'golden', r = random(hash(shot.set) + 7);
    const lead = stage.actors.find(a => a.id === shot.camera?.focus) ?? stage.hero ?? stage.actors[0];
    const c = {stage, plan, time, lit, r, d: dresser(stage, plan), tick: [], floors: [], side: lead && lead.x > .1 ? -1 : 1};
    if (plan.practical?.kind === 'hearth') { c.side = -plan.practical.side; c.hearth = plan.practical.x; }
    const draw = inside ? IN[shot.set] : OUT[shot.set];
    const fixed = c.d.g, nodes = draw(c) ?? null; source(c); flatten(fixed);
    return {
        object: fixed, nodes, live: c.live, floors: c.floors, win: c.win, tick: t => c.tick.forEach(f => f(t)),
        dispose: () => fixed.traverse(o => { if (o.geometry) o.geometry.dispose(); if (o.isInstancedMesh) o.dispose(); }),
    };
}
