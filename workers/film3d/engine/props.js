// The prop words and the plan's own objects. Every builder returns a group standing on y = 0 with its
// front to +z, sized as in src/stage.mjs SIZE. `live(t)` moves the parts that always move.
import {keep, block, box, colour, cone, glow, group, house, lathe, line, mat, material, mesh, orb, picture, place, plane, plain, ring, shade, skin, slab, THREE, tube, words, contact, grain} from './parts.js';
import {flameTex} from 'kit/props';
import {leafTex} from 'kit/envkit';
import {hash, random} from './tools.js';

const legs = (w, d, h, r, m, y = 0) => [-1, 1].flatMap(a => [-1, 1].map(b => tube(r, r * .8, h, m, a * w, y + h / 2, b * d)));
const bolts = (n, r, m, y, z, size = .02) => Array.from({length: n}, (_, i) => orb(size, m, Math.cos(i / n * 6.283) * r, y + Math.sin(i / n * 6.283) * r, z));
const lump = (r, seed, amount = .2, detail = 3) => {
    const g = new THREE.IcosahedronGeometry(r, detail), p = g.attributes.position, v = new THREE.Vector3();
    for (let i = 0; i < p.count; i++) {
        v.fromBufferAttribute(p, i).normalize();
        const n = Math.sin(v.x * 3.3 + seed) * Math.sin(v.y * 2.9 + seed * 1.3) + .5 * Math.sin(v.z * 6.1 + seed * 2) * Math.sin(v.x * 5.3 + seed);
        v.multiplyScalar(r * (1 + amount * n)); p.setXYZ(i, v.x, v.y, v.z);
    }
    g.computeVertexNormals();
    return g;
};
const leaf = c => mat('leaf' + c, () => ({map: leafTex(c), bumpMap: leafTex(c), bumpScale: 3, roughness: .85}));
export function pine(h = 4, seed = 1, c = '#2F6248') {
    const g = group(tube(.09, .16, h * .3, skin.wood('#5E4030', .4, 1), 0, h * .15));
    for (let i = 0; i < 6; i++) {
        const u = i / 5, r = (1 - u * .8) * h * .24, m = cone(r, h * .28, leaf(i % 2 ? c : shade(c, 1.2)), 0, h * (.26 + u * .62), 0, 11), p = m.geometry.attributes.position;
        for (let k = 0; k < p.count; k++) if (p.getY(k) < 0) { const j = .86 + .28 * Math.abs(Math.sin(k * 2.3 + seed + i)); p.setX(k, p.getX(k) * j); p.setZ(k, p.getZ(k) * j); }
        m.geometry.computeVertexNormals(); m.rotation.y = i + seed; g.add(m);
    }
    return g;
}
export function roundTree(h = 4.4, seed = 1, c = '#4F8E3C') {
    const bark = skin.wood('#6A4A34', .5, 1.4), g = group(tube(.15, .25, h * .52, bark, 0, h * .26), tube(.06, .1, h * .28, bark, .28, h * .5, 0, [0, 0, -.7]), tube(.06, .1, h * .26, bark, -.26, h * .48, .05, [0, 0, .75])), r = random(seed * 977);
    for (let i = 0; i < 9; i++) {
        const a = i * 2.4 + seed, q = i === 0 ? 0 : .34 + r() * .48, s = h * (.135 + r() * .06);
        g.add(mesh(lump(s, seed + i, .16, 3), leaf(shade(c, .85 + r() * .4)), [Math.cos(a) * q * h * .22, h * (.66 + r() * .2), Math.sin(a) * q * h * .2]));
    }
    return g;
}
const flames = (s = 1) => {
    const cards = [0, 1, 2].map(i => { const m = new THREE.MeshBasicMaterial({transparent: true, depthWrite: false, side: THREE.DoubleSide, toneMapped: false}); const p = plane(.62 * s, .95 * s, m, (i - 1) * .12 * s, .5 * s, (i - 1) * .05, [0, i * 1.05 - 1.05, 0]); p.renderOrder = 4; return p; });
    const g = keep(group(cards));
    g.userData.live = t => cards.forEach((c, i) => { c.material.map = flameTex((Math.floor(t * 12) + i * 2) % 6); c.material.color.setScalar(2.4); c.scale.set(.9 + .12 * Math.sin(t * 9 + i * 2), .9 + .16 * Math.sin(t * 11 + i), 1); });
    return g;
};
const collect = (g, ...extra) => { const live = []; g.traverse(o => o.userData.live && o !== g && live.push(o.userData.live)); live.push(...extra.filter(Boolean)); if (live.length) g.userData.live = t => live.forEach(f => f(t)); return g; };

const MAKE = {
    barrel: ({c = '#9A6238'}) => {
        const m = skin.wood(c, 2, .9), iron = skin.metal('#3A3540'), g = group(lathe([[.001, 0], [.25, 0], [.31, .22], [.325, .42], [.31, .62], [.25, .84], [.23, .84], [.23, .79], [.001, .79]], m));
        for (const [y, r] of [[.1, .278], [.28, .318], [.56, .318], [.74, .278]]) g.add(mesh(new THREE.CylinderGeometry(r + .008, r + .008, .05, 24, 1, true), iron, [0, y, 0]));
        g.add(tube(.035, .035, .05, skin.wood('#5A3A22'), 0, .42, .32, [Math.PI / 2, 0, 0])); return g;
    },
    crate: ({c = '#B0834E'}) => {
        const m = skin.wood(c, .7, .7), e = skin.wood(shade(c, .72), .7, .2), g = group(box(.6, .56, .6, m, 0, .32));
        for (const z of [-1, 1]) { for (const s of [-1, 1]) g.add(box(.08, .64, .05, e, s * .3, .32, z * .31), box(.66, .08, .05, e, 0, .32 + s * .28, z * .31)); g.add(box(.78, .07, .035, e, 0, .32, z * .315, [0, 0, .75])); }
        for (const s of [-1, 1]) g.add(box(.05, .64, .08, e, s * .31, .32, .3), box(.05, .08, .62, e, s * .31, .6, 0), box(.05, .08, .62, e, s * .31, .04, 0)); return g;
    },
    basket: ({c = '#C2935A'}) => {
        const g = group(lathe([[.001, .02], [.18, .02], [.25, .24], [.235, .24], [.17, .05]], skin.thatch(1, .5)));
        for (const y of [.06, .13, .2, .25]) g.add(ring(.185 + y * .27, .018, skin.wood(c), 0, y, 0, [Math.PI / 2, 0, 0]));
        g.add(mesh(new THREE.TorusGeometry(.23, .016, 8, 24, Math.PI), skin.wood(c), [0, .22, 0]));
        for (let i = 0; i < 9; i++) g.add(orb(.068, skin.paint(['#D8423A', '#E8A33A', '#7FA83C'][i % 3]), Math.cos(i * 2.4) * (i ? .12 : 0), .24 + (i % 3) * .02, Math.sin(i * 2.4) * (i ? .12 : 0))); return g;
    },
    rock: ({c = '#8E8C94', seed}) => group(mesh(lump(.42, seed % 9 + 1, .24), skin.stone(c, 1, 1), [0, .24, 0]), mesh(lump(.2, seed % 7 + 3, .22), skin.stone(shade(c, .9), 1, 1), [.38, .1, .16]), mesh(lump(.13, seed % 5 + 2, .22), skin.stone(c, 1, 1), [-.4, .06, .2])),
    tree: ({c = '#4F8E3C', seed}) => roundTree(4.5, seed % 11 + 1, c),
    bush: ({c = '#4E8A42', seed}) => {
        const g = group(); for (let i = 0; i < 7; i++) g.add(mesh(lump(.26 + (i % 3) * .06, seed % 9 + i, .2), leaf(shade(c, .85 + (i % 4) * .12)), [Math.cos(i * 2.4) * (i ? .36 : 0), .32 + (i % 3) * .16, Math.sin(i * 2.4) * (i ? .28 : 0)]));
        for (let i = 0; i < 9; i++) g.add(orb(.035, skin.paint(['#F2D04A', '#F07A9A', '#FFF4E0'][i % 3]), Math.cos(i * 1.9) * .46, .42 + (i % 4) * .12, .22 + Math.sin(i * 1.9) * .2)); return g;
    },
    lamp: ({c = '#2E3A48'}) => {
        const m = skin.metal(c), g = group(lathe([[.001, 0], [.2, 0], [.2, .06], [.12, .12], [.1, .34], [.06, .42], [.04, .5], [.04, 1.9], [.07, 1.94], [.001, 1.96]], m), box(.5, .035, .035, m, 0, 1.72), orb(.1, glow('#FFC46A', 9), 0, 2.14), ring(.06, .012, m, 0, 1.2, 0, [Math.PI / 2, 0, 0]));
        for (let i = 0; i < 4; i++) g.add(line([Math.cos(i * 1.571 + .785) * .1, 1.97, Math.sin(i * 1.571 + .785) * .1], [Math.cos(i * 1.571 + .785) * .17, 2.32, Math.sin(i * 1.571 + .785) * .17], .013, m));
        g.add(cone(.25, .17, m, 0, 2.4, 0, 4), orb(.035, m, 0, 2.5)); g.children.at(-2).rotation.y = Math.PI / 4; g.userData.lamp = 2.14; return g;
    },
    table: ({c = '#96643C'}) => {
        const m = skin.wood(c, 1.5, .8), g = group(block(1.5, .07, .8, m, 0, .76), ...[-.34, .34].map(z => box(1.3, .1, .035, m, 0, .68, z)), ...[-.66, .66].map(x => box(.035, .1, .68, m, x, .68)), legs(.64, .31, .72, .04, m));
        g.add(tube(.05, .042, .1, skin.paint('#4C86A8'), .42, .845, .1), ring(.032, .009, skin.paint('#4C86A8'), .48, .85, .1), box(.3, .02, .22, plain('#F4ECD8'), -.32, .806, .05, [0, .3, 0]), box(.28, .02, .2, plain('#EADFC4'), -.3, .825, .06, [0, .1, 0])); return g;
    },
    chair: ({c = '#A8583A'}) => { const m = skin.wood(c, .5, .5); return group(block(.46, .05, .46, m, 0, .47), legs(.18, .18, .46, .024, m), ...[-.19, .19].map(x => tube(.022, .022, .58, m, x, .76, -.2, [-.08, 0, 0])), ...[.66, .82, .98].map(y => block(.42, .09, .025, m, 0, y, -.21 - (y - .7) * .08)), ...[.2, .3].map(y => box(.36, .025, .025, m, 0, y, .18))); },
    sign: ({c = '#F2E2BC', text}) => { const m = skin.wood('#6E4A2E', .3, 1.7); return group(box(.11, 1.6, .09, m, 0, .8, -.05), block(1.24, .7, .07, skin.wood('#7E5634', 1.2, .7), 0, 1.3), box(1.12, .58, .02, words(text, 1.12, .58, {bg: c, decor: 'arrow'}), 0, 1.3, .04), ...[-.5, .5].flatMap(x => [1.05, 1.55].map(y => orb(.02, skin.metal('#3A3540'), x, y, .055))), tube(.17, .24, .1, skin.stone('#8A8580'), 0, .05, -.05)); },
    door: ({c = '#8A4A34', text}) => {
        const f = skin.wood('#E8D8B4', .2, 2), m = skin.wood(c, .9, 2), g = group(box(.12, 2.2, .18, f, -.53, 1.1), box(.12, 2.2, .18, f, .53, 1.1), box(1.18, .13, .2, f, 0, 2.14), box(.94, 2.06, .07, m, 0, 1.04), box(1.3, .06, .4, skin.stone('#8A8580'), 0, .03, .08));
        for (const [y, h] of [[.5, .6], [1.62, .55]]) g.add(block(.7, h, .03, skin.wood(shade(c, .82), .7, h), 0, y, .045));
        g.add(orb(.045, skin.metal('#E0B04A', .2), .37, 1.02, .08), box(.07, .16, .02, skin.metal('#C8983A'), .37, 1.02, .045));
        for (const y of [.4, 1.75]) g.add(box(.2, .04, .02, skin.metal('#3A3540'), -.36, y, .05)); if (text) g.add(box(.72, .26, .03, words(text, .72, .26), 0, 1.2, .07)); return g;
    },
    house: ({c = '#EAD0A0', text, seed, lit}) => house({w: 3.7, h: 2.6, d: 3, wall: c, text, seed, lit, kind: ['timber', 'daub'][seed % 2]}),
    fire: () => {
        const g = group(); for (let i = 0; i < 9; i++) { const a = i / 9 * 6.283; g.add(mesh(lump(.1, i, .2, 2), skin.stone('#77737C', .5, .5), [Math.cos(a) * .34, .06, Math.sin(a) * .34])); }
        for (let i = 0; i < 5; i++) g.add(tube(.04, .05, .6, skin.wood('#4A3020', .2, .6), Math.cos(i * 1.257) * .1, .2, Math.sin(i * 1.257) * .1, [Math.cos(i * 1.257) * .9, 0, Math.sin(i * 1.257) * .9])); g.add(orb(.16, glow('#FF6A1E', 4), 0, .07, 0, [1.2, .4, 1.2]), place(flames(.95), 0, .04, 0)); return collect(g);
    },
    coin: ({c = '#E8B23A', text}) => { const m = skin.metal(c, .24), k = words(text || '$', 1, 1, {bg: c, ink: shade(c, .45), border: 'rgba(0,0,0,0)'}), g = group(tube(.3, .3, .06, m, 0, .33, 0, [Math.PI / 2, 0, 0], 36), ring(.28, .022, m, 0, .33, .03), ring(.28, .022, m, 0, .33, -.03)); for (const s of [1, -1]) g.add(mesh(new THREE.CircleGeometry(.24, 32), k, [0, .33, s * .032], [0, s > 0 ? 0 : Math.PI, 0])); return g; },
    bottle: ({c = '#3F9A78', text}) => group(lathe([[.001, 0], [.13, 0], [.14, .03], [.14, .32], [.1, .41], [.045, .46], [.045, .55], [.055, .56], [.001, .56]], mat('bottle' + c, () => ({color: c, roughness: .1, metalness: .15, emissive: c, emissiveIntensity: .22}))), tube(.04, .045, .07, skin.wood('#B88A58'), 0, .585), mesh(new THREE.CylinderGeometry(.143, .143, .17, 22, 1, true, -1.1, 2.2), words(text, .3, .17, {decor: 'arrow'}), [0, .2, 0])),
    phone: ({c = '#23262F', text}) => group(block(.52, 1.02, .07, skin.paint(c), 0, .55, 0, [-.06, 0, 0], .07), plane(.46, .92, words(text, .46, .92, {bg: '#173A66', ink: '#E9F6FF', border: '#173A66', power: 1.35, decor: 'feed'}), 0, .552, .037, [-.06, 0, 0]), box(.12, .022, .01, plain('#0A0C12'), 0, .975, .015), block(.34, .06, .3, skin.metal('#8C929C'), 0, .03, -.04), box(.06, .3, .04, skin.metal('#8C929C'), 0, .18, -.12, [.3, 0, 0])),
    screen: ({c = '#262A36', text}) => group(block(1.62, 1, .08, skin.paint(c), 0, 1.22, 0, undefined, .04), plane(1.5, .88, words(text, 1.5, .88, {bg: '#103C5C', ink: '#D8F6FF', border: '#1E6E92', power: 1.5, decor: 'chart'}), 0, 1.22, .045), tube(.04, .04, .68, skin.metal('#6C727C'), 0, .4, -.02), block(.7, .05, .42, skin.metal('#6C727C'), 0, .03), orb(.014, glow('#5CFF8A', 5), .74, .755, .045)),
    clock: ({c = '#6E3E28'}) => {
        const m = skin.wood(c, .5, 1.6), face = mat('clockface', () => ({map: picture('clockface', 256, 256, g => { g.fillStyle = '#FBF2DC'; g.fillRect(0, 0, 256, 256); g.fillStyle = '#2A1C18'; for (let i = 0; i < 12; i++) { g.save(); g.translate(128, 128); g.rotate(i * Math.PI / 6); g.fillRect(-4, -108, 8, i % 3 ? 14 : 28); g.restore(); } }), roughness: .5}));
        const ink = plain('#2A1C18'), hand = (l, w) => { const h = box(w, l, .012, ink, 0, l / 2 - .02); return group(h); }, a = hand(.14, .03), b = hand(.21, .02), p = group(tube(.008, .008, .42, skin.metal('#D8A848'), 0, -.21), tube(.06, .06, .02, skin.metal('#D8A848', .2), 0, -.44, 0, [Math.PI / 2, 0, 0]));
        a.position.set(0, 1.5, .185); b.position.set(0, 1.5, .195); p.position.set(0, 1.15, .13);
        const g = group(block(.56, .3, .36, m, 0, .15), box(.42, .95, .24, m, 0, .75), box(.28, .72, .02, plain('#2A1A16'), 0, .76, .12), block(.6, .62, .34, m, 0, 1.5), mesh(new THREE.CircleGeometry(.25, 36), face, [0, 1.5, .175]), ring(.255, .018, skin.metal('#D8A848'), 0, 1.5, .175), slab([[-.34, 0], [.34, 0], [0, .16]], .36, m, 0, 1.81), a, b, p);
        g.userData.live = t => { b.rotation.z = -t * .9; a.rotation.z = -t * .075 - 1; p.rotation.z = .2 * Math.sin(t * 3.14); }; return g;
    },
    ladder: ({c = '#B98A52'}) => { const m = skin.wood(c, .1, 2.6), g = group(...[-.24, .24].map(x => box(.055, 2.6, .04, m, x, 1.3))); for (let i = 0; i < 8; i++) g.add(tube(.02, .02, .48, m, 0, .25 + i * .3, 0, [0, 0, Math.PI / 2])); const o = group(g); g.rotation.x = -.14; return o; },
    pole: ({c = '#D8493A'}) => { const g = group(tube(.2, .25, .12, skin.stone('#8A8580'), 0, .06)); for (let i = 0; i < 8; i++) g.add(tube(.055, .055, .36, skin.paint(i % 2 ? '#F6EEDC' : c), 0, .28 + i * .36)); g.add(orb(.1, skin.metal('#E0B04A', .2), 0, 3.03)); return g; },
    wheel: ({c = '#A8703C'}) => {
        const m = skin.wood(c, .6, .6), iron = skin.metal('#454049'), w = group(ring(.5, .05, m), ring(.555, .022, iron), tube(.1, .1, .16, m, 0, 0, 0, [Math.PI / 2, 0, 0]), tube(.05, .05, .2, iron, 0, 0, 0, [Math.PI / 2, 0, 0]), bolts(8, .075, iron, 0, .085, .012));
        for (let i = 0; i < 8; i++) w.add(box(.05, .42, .045, m, Math.sin(i * .785) * .29, Math.cos(i * .785) * .29, 0, [0, 0, -i * .785])); w.position.y = .6;
        const g = group(w, ...[-1, 1].flatMap(s => [line([-.3, .02, s * .16], [0, .6, s * .12], .028, m), line([.3, .02, s * .16], [0, .6, s * .12], .028, m)]), box(.74, .04, .4, m, 0, .02)); g.userData.spin = a => { w.rotation.z = -a; }; return g;
    },
    boat: ({c = '#3C7F9C'}) => {
        const hull = new THREE.BufferGeometry(), n = 16, pos = [], idx = []; for (let i = 0; i <= n; i++) { const u = i / n * 2 - 1, b = Math.sqrt(1 - Math.min(1, Math.abs(u) ** 2.6)) * .5, y = .55 + .2 * u * u; for (const [z, h] of [[-b, y], [-b * .72, .2], [0, .05 + .18 * u ** 6], [b * .72, .2], [b, y]]) pos.push(u * 1.28, h, z); }
        for (let i = 0; i < n; i++) for (let k = 0; k < 4; k++) { const a = i * 5 + k; idx.push(a, a + 1, a + 5, a + 1, a + 6, a + 5); } hull.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); hull.setIndex(idx); hull.computeVertexNormals();
        const g = group(mesh(hull, mat('hull' + c, () => ({color: c, roughness: .55, side: THREE.DoubleSide})))), rail = skin.wood('#E2C08A', 2, .1); for (const s of [0, 4]) for (let i = 0; i < n; i++) g.add(line(pos.slice((i * 5 + s) * 3, (i * 5 + s) * 3 + 3), pos.slice(((i + 1) * 5 + s) * 3, ((i + 1) * 5 + s) * 3 + 3), .028, rail));
        for (const x of [-.5, .1, .65]) g.add(box(.2, .035, .86, rail, x, .46)); g.add(line([-.7, .62, .2], [1.1, .7, .62], .022, rail), block(.3, .02, .13, rail, 1.2, .71, .65, [0, .25, 0]), tube(.03, .04, .85, rail, -.2, .85), slab([[0, 0], [.75, .05], [0, .62]], .015, skin.cloth('#F6EBD2', .5, .5), -.17, .62)); return g;
    },
    car: ({c = '#D8503C'}) => {
        const m = mat('car' + c, () => ({color: c, roughness: .28, metalness: .2})), glass = mat('carglass', () => ({color: '#24405C', roughness: .08, metalness: .4})), chrome = skin.metal('#D8DCE2', .18);
        const body = new THREE.Shape(); body.moveTo(-1.5, .34); body.lineTo(1.5, .34); body.quadraticCurveTo(1.58, .72, 1.4, .78); body.lineTo(.86, .86); body.quadraticCurveTo(.6, 1.34, .3, 1.36); body.lineTo(-.6, 1.36); body.quadraticCurveTo(-.95, 1.32, -1.12, .9); body.lineTo(-1.46, .84); body.quadraticCurveTo(-1.58, .6, -1.5, .34);
        const shell = new THREE.ExtrudeGeometry(body, {depth: 1.24, bevelEnabled: true, bevelSize: .06, bevelThickness: .08, bevelSegments: 3}); shell.translate(0, 0, -.62); const g = group(mesh(shell, m));
        for (const s of [-1, 1]) { g.add(slab([[-.92, .92], [-.18, .92], [-.18, 1.25], [-.56, 1.25]], .02, glass, 0, 0, s * .71), slab([[-.1, .92], [.68, .92], [.34, 1.25], [-.1, 1.25]], .02, glass, 0, 0, s * .71), box(.16, .03, .03, chrome, -.3, .78, s * .72), box(2.9, .05, .03, chrome, 0, .5, s * .715));
            for (const x of [-.92, .95]) g.add(tube(.3, .3, .2, plain('#1C1A20'), x, .3, s * .62, [Math.PI / 2, 0, 0], 26), tube(.17, .17, .22, chrome, x, .3, s * .62, [Math.PI / 2, 0, 0], 20)); g.add(orb(.1, glow('#FFF0C0', 2.5), 1.5, .64, s * .45, [.5, 1, 1]), orb(.07, glow('#FF3A2A', 1.5), -1.5, .66, s * .48, [.5, 1, 1])); } g.add(block(.12, .14, 1.3, chrome, 1.56, .4), block(.12, .14, 1.3, chrome, -1.56, .4)); return g;
    },
    box: ({c = '#C99A62', text}) => { const m = skin.paint(c), g = group(box(.54, .42, .46, m, 0, .21), box(.09, .012, .47, plain('#EBD9AE'), 0, .425), box(.09, .2, .012, plain('#EBD9AE'), 0, .33, .234)); for (const s of [-1, 1]) g.add(box(.02, .16, .46, m, s * .33, .46, 0, [0, 0, -s * 1.05])); g.add(box(.2, .12, .012, words(text, .2, .12, {bg: '#FFF8E6', decor: 'arrow'}), .14, .14, .234)); return g; },
    ball: ({c = '#E2503E'}) => group(mesh(new THREE.SphereGeometry(.29, 32, 20), mat('ball' + c, () => ({roughness: .4, map: picture('ball' + c, 256, 128, g => { for (let i = 0; i < 6; i++) { g.fillStyle = i % 2 ? '#FBF1DC' : c; g.fillRect(i * 43, 0, 43, 128); } g.fillStyle = '#F2BE3C'; g.fillRect(0, 0, 256, 13); g.fillRect(0, 115, 256, 13); })})), [0, .29, 0], [.35, .4, .2])),
};

const unit = {
    box: () => new THREE.BoxGeometry(1, 1, 1), cylinder: () => new THREE.CylinderGeometry(.5, .5, 1, 28), sphere: () => new THREE.SphereGeometry(.5, 28, 18), cone: () => new THREE.ConeGeometry(.5, 1, 28), torus: () => new THREE.TorusGeometry(.4, .1, 12, 36),
};
/** An object described by the plan: up to 24 simple parts, each with a real surface. */
export function custom(object, override) {
    const g = new THREE.Group(), n = (v, d, a, b) => Math.min(b, Math.max(a, Number.isFinite(+v) ? +v : d));
    for (const p of object.parts.slice(0, 24)) {
        const size = p.size.map(v => n(Math.abs(v), .3, .01, 12)), c = colour(p.color, colour(override, '#A8A29A'));
        const rounded = p.shape === 'box' && Math.min(...size) > .05;
        const m = rounded ? block(...size, material(p.material, c, size[0], size[1]), 0, 0, 0, undefined, Math.min(...size) * .12) : mesh((unit[p.shape] ?? unit.box)(), material(p.material, c, size[0], size[1]));
        if (!rounded) m.scale.set(...size);
        m.position.set(...p.at.map(v => n(v, 0, -12, 12))); m.rotation.set(...(p.turn ?? [0, 0, 0]).map(v => n(v, 0, -3600, 3600) * Math.PI / 180));
        g.add(m);
    }
    g.scale.setScalar(object.bounds.fit); g.position.y = object.bounds.lift;
    return group(g);
}

const ease = u => { const x = Math.min(1, Math.max(0, u)); return x * x * (3 - 2 * x); };
/** Moves one prop at `local` seconds into a shot whose accent is at `beat`. */
function move(kind, g, base, local, beat, side, spin) {
    g.position.set(...base); g.rotation.set(0, g.userData.turn, 0); g.scale.setScalar(g.userData.size);
    const at = local - beat;
    if (kind === 'spin') { if (spin) spin(local * 2.2); else g.rotation.y += local * 1.5; }
    else if (kind === 'bob') g.position.y += .09 + .07 * Math.sin(local * 2.4);
    else if (kind === 'slide') g.position.x += side * .75 * (1 - ease((at + .5) / .6));
    else if (kind === 'shake') { const u = (local % 1.5) / 1.5, k = u < .4 ? Math.sin(u / .4 * Math.PI) : 0; g.rotation.z = .075 * k * Math.sin(local * 46); g.position.x += .02 * k * Math.sin(local * 39); }
    else if (kind === 'grow') g.scale.multiplyScalar(.2 + .8 * (1 - (1 - Math.min(1, Math.max(0, (at + .2) / .35))) ** 3));
    else if (kind === 'fall') { const drop = .5, u = at + drop; g.position.y += u < 0 ? 2.6 : at < 0 ? 2.6 * (1 - (u / drop) ** 2) : at < .22 ? .09 * Math.sin(at / .22 * Math.PI) : 0; if (u < drop) g.rotation.z = .25 * (1 - Math.max(0, u) / drop); }
}

export function buildProps(stage, lit) {
    const all = new THREE.Group(), moving = [];
    for (const p of stage.props) {
        const seed = hash(p.kind + p.i), c = colour(p.color, undefined);
        const g = p.custom ? custom(stage.objects[p.kind], p.color) : MAKE[p.kind]({c, text: p.text ?? '', seed, lit});
        const turn = Number.isFinite(+p.turn) ? +p.turn : 0;
        // Boards and screens always face the viewer enough to be read.
        const readable = ['sign', 'screen', 'phone', 'door', 'clock', 'coin', 'house'].includes(p.kind) ? Math.max(-32, Math.min(32, ((turn + 540) % 360) - 180)) : turn;
        g.userData.turn = readable * Math.PI / 180; g.userData.size = p.scale;
        place(g, p.x, 0, p.z, g.userData.turn, p.scale);
        all.add(g, contact(p.x, p.z, p.half * 2.5, Math.min(p.half * 1.9, 3), .62));
        g.traverse(o => o.userData.live && moving.push(o.userData.live));
        if (p.motion && p.motion !== 'none') moving.push((t, local, beat) => move(p.motion, g, [p.x, 0, p.z], local, beat, Math.sign(p.x) || 1, g.userData.spin));
    }
    all.userData.update = (t, local, beat) => moving.forEach(f => f(t, local, beat));
    return all;
}
export const make = (kind, o = {}) => MAKE[kind]({text: '', seed: 1, ...o});
export const KINDS = Object.keys(MAKE);
export {lump, flames, leaf, collect};
