import * as THREE from 'three';

export const random = seed => { let a = seed >>> 0 || 1; return () => { a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; };
export const hash = text => { let h = 2166136261; for (const c of String(text)) h = Math.imul(h ^ c.codePointAt(0), 16777619); return h >>> 0; };
export const colour = (value, fallback) => /^#[0-9a-f]{6}$/i.test(value ?? '') ? value : fallback;
export const shade = (hex, k) => '#' + new THREE.Color(hex).multiplyScalar(k).getHexString();

const textures = new Map(), materials = new Map();
/** A picture painted once per key. `paint(g, random)` draws on a 2D canvas. */
export function picture(key, w, h, paint, repeat, srgb = true) {
    const id = key + '|' + (repeat ?? '');
    if (!textures.has(id)) {
        const c = document.createElement('canvas');
        c.width = w; c.height = h;
        paint(c.getContext('2d'), random(hash(key)));
        const t = new THREE.CanvasTexture(c);
        if (srgb) t.colorSpace = THREE.SRGBColorSpace;
        t.anisotropy = 4;
        if (repeat) { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(...repeat); }
        textures.set(id, t);
    }
    return textures.get(id);
}
export function mat(key, options) {
    if (!materials.has(key)) {
        const m = new THREE.MeshStandardMaterial({roughness: .85, ...options()});
        m.name = key;
        materials.set(key, m);
    }
    return materials.get(key);
}
export const plain = (hex, rough = .85, metal = 0) => mat(`plain${hex}${rough}${metal}`, () => ({color: hex, roughness: rough, metalness: metal}));
export const glow = (hex, power = 6) => mat(`glow${hex}${power}`, () => ({color: '#000000', emissive: hex, emissiveIntensity: power}));

export function mesh(geometry, material, at = [0, 0, 0], turn, cast = true) {
    const m = new THREE.Mesh(geometry, material);
    m.position.set(...at);
    if (turn) m.rotation.set(...turn);
    m.castShadow = cast; m.receiveShadow = true;
    return m;
}
export const box = (w, h, d, material, x = 0, y = 0, z = 0, turn, cast) => mesh(new THREE.BoxGeometry(w, h, d), material, [x, y, z], turn, cast);
export const tube = (r0, r1, h, material, x = 0, y = 0, z = 0, turn, sides = 18) => mesh(new THREE.CylinderGeometry(r0, r1, h, sides), material, [x, y, z], turn);
export const orb = (r, material, x = 0, y = 0, z = 0, scale) => { const m = mesh(new THREE.SphereGeometry(r, 22, 14), material, [x, y, z]); if (scale) m.scale.set(...scale); return m; };
export const plane = (w, h, material, x = 0, y = 0, z = 0, turn) => mesh(new THREE.PlaneGeometry(w, h), material, [x, y, z], turn, false);
export const group = (...items) => { const g = new THREE.Group(), list = items.flat(2).filter(Boolean); if (list.length) g.add(...list); return g; };
export const place = (g, x, y, z, turn = 0, scale = 1) => { g.position.set(x, y, z); g.rotation.y = turn; g.scale.setScalar(scale); return g; };

/** Speckle, stains and strokes that keep a flat colour from looking like plastic. */
export function grain(g, r, w, h, n, colours, size = [1, 3], alpha = .25) {
    for (let i = 0; i < n; i++) {
        g.globalAlpha = alpha * (.3 + .7 * r());
        g.fillStyle = colours[i % colours.length];
        const s = size[0] + r() * (size[1] - size[0]);
        g.beginPath(); g.ellipse(r() * w, r() * h, s, s * (.4 + r() * .6), r() * 3, 0, 7); g.fill();
    }
    g.globalAlpha = 1;
}
export function stains(g, r, w, h, n, dark = 'rgba(40,30,60,.16)', light = 'rgba(255,250,235,.14)') {
    for (let i = 0; i < n; i++) {
        const x = r() * w, y = r() * h, q = w * (.08 + r() * .25);
        const f = g.createRadialGradient(x, y, 0, x, y, q);
        f.addColorStop(0, i % 2 ? dark : light); f.addColorStop(1, 'rgba(0,0,0,0)');
        g.fillStyle = f; g.fillRect(x - q, y - q, q * 2, q * 2);
    }
}
/** Fit words on a board in at most three lines. Text is only ever drawn, never interpreted. */
export function letter(g, text, x, y, w, h, ink, {weight = 800, max = 200} = {}) {
    const words = String(text).trim().split(/\s+/u).filter(Boolean);
    if (!words.length) return;
    let best = null;
    for (let n = 1; n <= Math.min(3, words.length); n++) {
        const rows = Array.from({length: n}, () => ''), target = words.join(' ').length / n;
        let i = 0;
        for (const word of words) { if (rows[i] && i < n - 1 && rows[i].length + word.length / 2 > target) i++; rows[i] += (rows[i] ? ' ' : '') + word; }
        g.font = `${weight} 100px "Open Sans"`;
        const size = Math.min(max, h / n / 1.12, 100 * w / Math.max(...rows.map(v => g.measureText(v).width), 1));
        if (!best || size > best.size) best = {size, rows};
    }
    g.font = `${weight} ${best.size}px "Open Sans"`;
    g.fillStyle = ink; g.textAlign = 'center'; g.textBaseline = 'middle';
    best.rows.forEach((v, i) => g.fillText(v, x, y + (i - (best.rows.length - 1) / 2) * best.size * 1.08));
}
