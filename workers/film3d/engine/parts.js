// Surfaces and building pieces shared by props and sets. Textures come from the licensed kit at run time
// or are painted here; shapes are ours.
import * as THREE from 'three';
import {RoundedBoxGeometry} from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import {mergeGeometries} from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import {cobbleTex, thatchTex, daubTex, stoneTex, timberTex, plankTex, doorTex} from 'kit/props';
import {brickTex} from 'kit/draw';
import {mat, picture, plain, glow, mesh, box, tube, orb, plane, group, place, grain, stains, letter, colour, shade} from './tools.js';

const repeated = new Map();
export function tile(key, make, x, y) {
    const id = `${key}|${x}|${y}`;
    if (!repeated.has(id)) {
        const t = make().clone();
        t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(x, y); t.needsUpdate = true;
        repeated.set(id, t);
    }
    return repeated.get(id);
}
const cover = (key, make, x, y, o = {}) => mat(`${key}|${x}|${y}|${JSON.stringify(o)}`, () => {
    const map = tile(key, make, x, y);
    return {map, bumpMap: map, bumpScale: 1.4, roughness: .9, ...o};
});
const r2 = v => Math.max(.25, Math.round(v * 4) / 4);
/** A named surface sized in metres, so its pattern keeps one scale on every wall. */
export const skin = {
    wood: (c, w = 1, h = 1, o) => cover('wood' + c, () => plankTex(c), r2(w / 1.4), r2(h / 1.4), {roughness: .72, ...o}),
    stone: (c, w = 1, h = 1) => cover('stone' + c, () => stoneTex(c, false, [1, 1]), r2(w / 2.2), r2(h / 2.2)),
    cobble: (w, h) => cover('cobble', () => cobbleTex(), r2(w / 1.3), r2(h / 1.3), {roughness: .75}),
    thatch: (w, h) => cover('thatch', () => thatchTex(), r2(w / 2), r2(h / 2)),
    daub: (c, w = 1, h = 1) => cover('daub' + c, () => daubTex(c), r2(w / 3), r2(h / 3)),
    timber: (c, w = 1, h = 1) => cover('timber' + c, () => timberTex(c), r2(w / 2.6), r2(h / 2.6)),
    brick: (c, w = 1, h = 1) => cover('brick' + c, () => brickTex(), r2(w / 1.6), r2(h / .8), {color: c}),
    cloth: (c, w = 1, h = 1) => cover('cloth' + c, () => picture('cloth' + c, 128, 128, (g, r) => {
        g.fillStyle = c; g.fillRect(0, 0, 128, 128);
        for (let i = 0; i < 128; i += 4) { g.fillStyle = `rgba(0,0,0,${.05 + r() * .06})`; g.fillRect(i, 0, 2, 128); g.fillStyle = `rgba(255,255,255,${.04 + r() * .05})`; g.fillRect(0, i, 128, 2); }
    }), r2(w * 2), r2(h * 2), {roughness: 1, side: THREE.DoubleSide}),
    metal: (c, rough = .38) => cover('metal' + c, () => picture('metal' + c, 256, 256, (g, r) => {
        g.fillStyle = c; g.fillRect(0, 0, 256, 256);
        for (let i = 0; i < 240; i++) { g.fillStyle = r() > .5 ? 'rgba(255,255,255,.05)' : 'rgba(0,0,0,.06)'; g.fillRect(0, r() * 256, 256, 1 + r() * 2); }
        stains(g, r, 256, 256, 6, 'rgba(60,30,20,.2)');
    }), 1, 1, {roughness: rough, metalness: .55, bumpScale: .3, envMapIntensity: .8, userData: {metal: true}}),
    paint: c => cover('paint' + c, () => picture('paint' + c, 256, 256, (g, r) => {
        g.fillStyle = c; g.fillRect(0, 0, 256, 256); stains(g, r, 256, 256, 14, 'rgba(30,20,50,.12)', 'rgba(255,250,235,.12)'); grain(g, r, 256, 256, 160, ['#000', '#fff'], [1, 2], .1);
    }), 1, 1, {roughness: .6, bumpScale: .2}),
    glass: c => mat('glass' + c, () => ({color: c, roughness: .08, metalness: .1, transparent: true, opacity: .55, emissive: c, emissiveIntensity: .12})),
    glow: (c, p = 3.2) => glow(c, p),
};
export const material = (kind, c, w, h) => kind === 'wood' ? skin.wood(c, w, h) : kind === 'metal' ? skin.metal(c) : kind === 'glass' ? skin.glass(c)
    : kind === 'stone' ? skin.stone(c, w, h) : kind === 'cloth' ? skin.cloth(c, w, h) : kind === 'glow' ? skin.glow(c, 2.4) : skin.paint(c);

export const block = (w, h, d, m, x = 0, y = 0, z = 0, turn, round = .03) => mesh(new RoundedBoxGeometry(w, h, d, 2, Math.min(round, w / 3, h / 3, d / 3)), m, [x, y, z], turn);
export const ring = (r, t, m, x = 0, y = 0, z = 0, turn) => mesh(new THREE.TorusGeometry(r, t, 10, 32), m, [x, y, z], turn);
export const cone = (r, h, m, x = 0, y = 0, z = 0, sides = 18) => mesh(new THREE.ConeGeometry(r, h, sides), m, [x, y, z]);
/** A solid cut from an outline, `d` metres thick, centred on z. */
export function slab(points, d, m, x = 0, y = 0, z = 0, turn) {
    const s = new THREE.Shape(points.map(p => new THREE.Vector2(...p)));
    const g = new THREE.ExtrudeGeometry(s, {depth: d, bevelEnabled: false});
    g.translate(0, 0, -d / 2);
    return mesh(g, m, [x, y, z], turn);
}
export const lathe = (points, m, x = 0, y = 0, z = 0, sides = 22) => mesh(new THREE.LatheGeometry(points.map(p => new THREE.Vector2(...p)), sides), m, [x, y, z]);
export const line = (a, b, r, m) => {
    const p = new THREE.Vector3(...a), q = new THREE.Vector3(...b), c = mesh(new THREE.CylinderGeometry(r, r, p.distanceTo(q), 8), m);
    c.position.copy(p).add(q).multiplyScalar(.5);
    c.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), q.sub(p).normalize());
    return c;
};

/** Words on a board. Drawn on a canvas; the words are never parsed. */
export function words(text, w, h, {bg = '#F4E7C8', ink = '#2A1C18', border = ink, power = 0, decor} = {}) {
    const W = 512, H = Math.max(64, Math.round(512 * h / w));
    const t = picture(`words|${text}|${w}|${h}|${bg}|${ink}|${border}|${decor ?? ''}`, W, H, (g, r) => {
        g.fillStyle = bg; g.fillRect(0, 0, W, H);
        if (!power) { stains(g, r, W, H, 8); grain(g, r, W, H, 200, ['#000', '#fff'], [1, 2], .08); }
        g.strokeStyle = border; g.lineWidth = 12; g.strokeRect(16, 16, W - 32, H - 32);
        if (String(text).trim()) letter(g, text, W / 2, H / 2, W - 80, H - 72, ink, {max: H * .6});
        else decorate(g, decor, W, H, ink);
    });
    return power ? mat(`lit|${t.uuid}|${power}`, () => ({color: '#000', emissive: '#fff', emissiveMap: t, emissiveIntensity: power, roughness: .4}))
        : mat(`board|${t.uuid}`, () => ({map: t, roughness: .8}));
}
function decorate(g, kind, w, h, ink) {
    g.strokeStyle = g.fillStyle = ink; g.lineWidth = 10; g.lineCap = g.lineJoin = 'round';
    if (kind === 'arrow') { g.beginPath(); g.moveTo(w * .22, h / 2); g.lineTo(w * .74, h / 2); g.moveTo(w * .6, h * .28); g.lineTo(w * .77, h / 2); g.lineTo(w * .6, h * .72); g.stroke(); }
    else if (kind === 'chart') {
        for (let i = 0; i < 5; i++) { g.globalAlpha = .55 + i * .1; g.fillRect(w * (.16 + i * .145), h * (.82 - .11 * (i + 1) - (i === 2 ? -.06 : 0)), w * .09, h * (.11 * (i + 1) - (i === 2 ? .06 : 0))); }
        g.globalAlpha = 1; g.beginPath(); [.62, .52, .56, .34, .2].forEach((y, i) => g[i ? 'lineTo' : 'moveTo'](w * (.2 + i * .145), h * y)); g.stroke();
    } else if (kind === 'feed') {
        g.globalAlpha = .85; g.beginPath(); g.arc(w * .24, h * .16, w * .08, 0, 7); g.fill(); g.fillRect(w * .38, h * .13, w * .44, h * .025); g.fillRect(w * .38, h * .18, w * .3, h * .02);
        g.globalAlpha = .4; g.fillRect(w * .13, h * .28, w * .74, h * .34); g.globalAlpha = .85; for (let i = 0; i < 4; i++) g.fillRect(w * .13, h * (.68 + i * .055), w * (.74 - i * .12), h * .022); g.globalAlpha = 1;
    }
}

const PANE = {day: ['#6FA6D8', '#CFE4F2', 1.1], golden: ['#E88A4A', '#FFD58A', 1.6], night: ['#101C4A', '#33508E', .7], overcast: ['#8A98AC', '#C4CCD6', .9]};
/** What is seen through a window: sky, hills and roofs. */
export function view(time) {
    const [top, low, power] = PANE[time] ?? PANE.day;
    const t = picture('view' + time, 512, 640, (g, r) => {
        const sky = g.createLinearGradient(0, 0, 0, 420); sky.addColorStop(0, top); sky.addColorStop(1, low); g.fillStyle = sky; g.fillRect(0, 0, 512, 640);
        if (time === 'night') { for (let i = 0; i < 90; i++) { g.fillStyle = `rgba(255,255,240,${r()})`; g.fillRect(r() * 512, r() * 330, 2.5, 2.5); } g.fillStyle = '#FFF4D2'; g.beginPath(); g.arc(360, 130, 38, 0, 7); g.fill(); }
        else for (let i = 0; i < 22; i++) { g.fillStyle = `rgba(255,255,255,${.1 + r() * .22})`; g.beginPath(); g.ellipse(r() * 512, 60 + r() * 220, 40 + r() * 60, 12 + r() * 18, 0, 0, 7); g.fill(); }
        const dark = time === 'night';
        [['#7C93B4', '#1A2A5C', 400], ['#6C9A74', '#16234A', 460], ['#4C8050', '#101A38', 530]].forEach(([a, b, y], k) => {
            g.fillStyle = dark ? b : a; g.beginPath(); g.moveTo(0, 640); for (let x = 0; x <= 512; x += 16) g.lineTo(x, y + Math.sin(x / (50 + k * 17) + k * 2) * 24); g.lineTo(512, 640); g.fill();
        });
        for (let i = 0; i < 6; i++) { const x = 20 + i * 84 + r() * 20, y = 520 + r() * 30; g.fillStyle = dark ? '#1C2448' : ['#E8D2A8', '#D89A7C', '#EEE2C4'][i % 3]; g.fillRect(x, y, 52, 60); g.fillStyle = dark ? '#0E1530' : '#A8503A'; g.beginPath(); g.moveTo(x - 8, y); g.lineTo(x + 26, y - 32); g.lineTo(x + 60, y); g.fill(); g.fillStyle = dark ? '#FFD27A' : '#5A5264'; g.fillRect(x + 19, y + 18, 13, 17); }
    });
    return mat('view' + time, () => ({color: '#000', emissive: '#fff', emissiveMap: t, emissiveIntensity: power, roughness: .3}));
}
/** A framed window with sill, bars and curtains, centred at its middle, facing +z. */
export function windowUnit(w, h, time, {frame = '#F0E6D2', curtain} = {}) {
    const f = skin.wood(frame, w, .3), parts = [plane(w, h, view(time), 0, 0, .015)];
    for (const s of [-1, 1]) parts.push(block(.1, h + .2, .12, f, s * (w / 2 + .03), 0, .06), block(w + .2, .1, .12, f, 0, s * (h / 2 + .03), .06));
    parts.push(box(.045, h, .06, f, 0, 0, .05), box(w, .045, .06, f, 0, h * .12, .05), block(w + .4, .07, .26, f, 0, -h / 2 - .1, .13));
    if (curtain) {
        const c = skin.cloth(curtain, .5, 2);
        parts.push(tube(.022, .022, w + .9, skin.metal('#8A6A3A'), 0, h / 2 + .24, .2, [0, 0, Math.PI / 2]));
        for (const s of [-1, 1]) for (let i = 0; i < 4; i++) parts.push(tube(.055, .075, h + .75, c, s * (w / 2 + .03 + i * .095), -.12, .2 + (i % 2) * .035));
    }
    return group(parts);
}

/** A gabled house, its front facing +z, standing on the ground. */
export function house({w = 3.6, h = 2.6, d = 3, wall = '#EAD6AE', roof = '#A84E36', trim = '#5A3C28', kind = 'timber', lit = false, text = '', seed = 1, shop = false} = {}) {
    const walls = kind === 'brick' ? skin.brick(wall, w, h) : kind === 'stone' ? skin.stone(wall, w, h) : kind === 'timber' ? skin.timber(wall, w, h) : kind === 'wood' ? skin.wood(wall, w, h) : skin.daub(wall, w, h);
    const beam = skin.wood(trim, 1, .3), tiles = kind === 'thatch' ? skin.thatch(d, 2) : skin.wood(roof, d * 3, 5), rise = w * .42, over = .28;
    const pane = lit ? glow('#FFB84E', 1.9) : mat('paneDay', () => ({color: '#3C5A7C', roughness: .15, metalness: .3}));
    const parts = [box(w + .12, .35, d + .12, skin.stone('#8E8A86', w, .5), 0, .17), box(w, h, d, walls, 0, h / 2),
        slab([[-w / 2, 0], [w / 2, 0], [0, rise]], d - .02, kind === 'brick' ? walls : skin.daub(wall, 2, 2), 0, h)];
    const run = Math.hypot(w / 2 + over, rise * (1 + over * 2 / w)), angle = Math.atan2(rise, w / 2);
    for (const s of [-1, 1]) parts.push(box(run, .13, d + .5, tiles, s * (w / 4 + over / 2), h + rise / 2 - over * rise / w + .05, 0, [0, 0, -s * angle]),
        box(run, .16, .08, beam, s * (w / 4 + over / 2), h + rise / 2 - over * rise / w + .04, d / 2 + .25, [0, 0, -s * angle]), box(.14, h, .1, beam, s * (w / 2 - .05), h / 2, d / 2 + .02));
    parts.push(block(.5, 1.2, .5, skin.brick('#B8705A', .5, 1.2), w * .24, h + rise * .95, -d * .15), box(.62, .12, .62, skin.stone('#7A7470'), w * .24, h + rise * .95 + .62, -d * .15));
    const win = (x, y, ww, hh, side) => {
        const g = group(plane(ww, hh, pane, 0, 0, .03), box(ww + .16, .08, .1, beam, 0, hh / 2, .04), box(ww + .24, .08, .18, beam, 0, -hh / 2, .07), box(.07, hh, .08, beam, -ww / 2, 0, .04), box(.07, hh, .08, beam, ww / 2, 0, .04), box(.035, hh, .05, beam, 0, 0, .04), box(ww, .035, .05, beam, 0, 0, .04));
        for (const s of [-1, 1]) g.add(box(.26, hh + .06, .05, skin.wood(['#3E6E64', '#8E3E34', '#3C5488'][seed % 3], .3, hh), s * (ww / 2 + .18), 0, .03));
        for (let i = 0; i < 5; i++) g.add(orb(.075, skin.paint(['#E8506A', '#F2B63C', '#4E8E3E'][(i + seed) % 3]), (i - 2) * ww / 5, -hh / 2 + .12, .16));
        g.position.set(...side); g.position.y = y; return g;
    };
    if (shop) {
        parts.push(plane(w * .5, h * .42, pane, w * .18, h * .4, d / 2 + .03), box(w * .55, .1, .2, beam, w * .18, h * .18, d / 2 + .08), box(w * .92, .5, .1, words(text, w * .92, .5, {bg: '#23405A', ink: '#FFE9B0'}), 0, h * .86, d / 2 + .08));
        for (let i = 0; i < 8; i++) parts.push(box(w * .115, .05, .85, skin.cloth(i % 2 ? '#F4EAD4' : '#C8423A', .4, .8), (i - 3.5) * w * .115, h * .69, d / 2 + .42, [.42, 0, 0]));
    } else parts.push(win(w * .24, Math.min(h * .55, 1.6), .62, .8, [w * .24, 0, d / 2]));
    if (h > 3.4) parts.push(win(-w * .24, h * .78, .55, .7, [-w * .24, 0, d / 2]), win(w * .24, h * .78, .55, .7, [w * .24, 0, d / 2]));
    parts.push(win(0, h + rise * .36, .4, .45, [0, 0, d / 2]), group(box(.85, 1.85, .1, beam, 0, .93, 0), box(.7, 1.74, .12, mat('houseDoor' + seed % 3, () => ({map: doorTex(['#6A4228', '#34566A', '#7A3434'][seed % 3]), roughness: .8})), 0, .88, .02), orb(.035, skin.metal('#D8A848'), .24, .9, .1), box(1, .14, .5, skin.stone('#8A8580'), 0, .07, .24)));
    parts.at(-1).position.set(-w * .24, 0, d / 2 + .02);
    if (text && !shop) parts.push(box(1.1, .42, .06, words(text, 1.1, .42), -w * .22, 2.25, d / 2 + .1));
    return group(parts);
}

/** Round, dark and soft: where a thing meets the ground. */
export function contact(x, z, w, d, power = .6) {
    const t = picture('contact', 128, 128, g => { const f = g.createRadialGradient(64, 64, 4, 64, 64, 64); f.addColorStop(0, 'rgba(255,255,255,1)'); f.addColorStop(.5, 'rgba(255,255,255,.6)'); f.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = f; g.fillRect(0, 0, 128, 128); });
    const key = 'contact' + power;
    const m = contact[key] ??= new THREE.MeshBasicMaterial({map: t, color: '#1A0E38', transparent: true, opacity: power, depthWrite: false});
    const p = plane(w, d, m, x, .014, z, [-Math.PI / 2, 0, 0]);
    p.receiveShadow = false; p.renderOrder = 2;
    return p;
}
/** Marks a part that moves, so `flatten` leaves it alone. */
export const keep = o => { o.userData.keep = true; return o; };
/**
 * Software WebGL pays for every draw call, so still parts that share a surface are joined into one mesh.
 * Moving parts, see-through surfaces and instanced crowds stay as they are.
 */
export function flatten(root) {
    root.updateMatrixWorld(true);
    const buckets = new Map(), drop = [];
    root.traverse(o => {
        if (o.userData.keep) return;
        for (let p = o.parent; p && p !== root; p = p.parent) if (p.userData.keep) return;
        if (!o.isMesh || o.isInstancedMesh || Array.isArray(o.material) || o.material.transparent || o.renderOrder) return;
        const key = o.material.uuid + (o.castShadow ? 'c' : '') + (o.receiveShadow ? 'r' : '');
        let g = o.geometry.index ? o.geometry.toNonIndexed() : o.geometry.clone();
        for (const name of Object.keys(g.attributes)) if (!['position', 'normal', 'uv'].includes(name)) g.deleteAttribute(name);
        if (!g.attributes.normal) g.computeVertexNormals();
        if (!g.attributes.uv) g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(g.attributes.position.count * 2), 2));
        g.applyMatrix4(o.matrixWorld);
        if (!buckets.has(key)) buckets.set(key, {material: o.material, cast: o.castShadow, receive: o.receiveShadow, list: []});
        buckets.get(key).list.push(g); drop.push(o);
    });
    for (const o of drop) { o.removeFromParent(); o.geometry.dispose(); }
    const inverse = root.matrixWorld.clone().invert();
    for (const b of buckets.values()) {
        const g = mergeGeometries(b.list, false); b.list.forEach(x => x.dispose());
        g.applyMatrix4(inverse);
        const m = new THREE.Mesh(g, b.material); m.castShadow = b.cast; m.receiveShadow = b.receive; root.add(m);
    }
    return root;
}
export {THREE, mat, picture, plain, glow, mesh, box, tube, orb, plane, group, place, grain, stains, letter, colour, shade};
