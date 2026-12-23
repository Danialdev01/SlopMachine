import React from 'react';
import * as THREE from 'three';
import {createRoot, flushSync, advance, extend} from '@react-three/fiber';

extend(THREE);
import {charTexture, setLook, CW, CH} from 'kit/draw';
import {Scene} from './scene.jsx';
import {setFilm, costume} from './acting.js';

let root, canvas, sheet, ink, data;

/** Called once by the worker. The film is data; nothing in it is run. */
window.setup = async input => {
    data = input;
    setFilm(input);
    await Promise.all(['800 40px "Open Sans"', '700 40px "Open Sans"', '900 40px Inter'].map(f => document.fonts.load(f, 'Aé')));
    canvas = document.createElement('canvas');
    sheet = document.createElement('canvas');
    sheet.width = input.out[0]; sheet.height = input.out[1];
    ink = sheet.getContext('2d', {willReadFrequently: true});
    document.body.append(canvas);
    root = createRoot(canvas);
    await root.configure({
        frameloop: 'never', dpr: 1, shadows: true, size: {width: input.size[0], height: input.size[1], top: 0, left: 0},
        // The kit's light pass draws into a 4x multisampled target, so edges are smoothed there. Without that
        // pass (film.skip "post") the canvas itself is multisampled.
        gl: p => new THREE.WebGLRenderer({...p, antialias: (input.skip ?? []).includes('post'), preserveDrawingBuffer: true, powerPreference: 'high-performance'}),
        camera: {fov: 40, position: [0, 2, 6]},
    });
    return canvas.getContext('webgl2')?.getParameter(0x1F01) ?? 'no webgl2';
};

function caption(t) {
    const {words} = data.timeline, k = data.out[1] / 1920;
    let i = -1;
    while (i + 1 < words.length && words[i + 1].s <= t + .02) i++;
    if (i < 0 || !words[i].w || t > Math.min(words[i].e + .35, words[i + 1]?.s ?? Infinity)) return '';
    const grow = .86 + .14 * Math.min(1, (t - words[i].s + .02) / .07);
    ink.save();
    ink.translate(data.out[0] / 2, 1190 * k);
    ink.font = '900 72px Inter';
    const fit = Math.min(1, 940 / ink.measureText(words[i].w).width);
    ink.scale(k * grow * fit, k * grow * fit);
    ink.textAlign = 'center'; ink.textBaseline = 'middle'; ink.lineJoin = 'round';
    ink.shadowColor = 'rgba(0,0,0,.45)'; ink.shadowBlur = 14 * k; ink.shadowOffsetY = 4 * k;
    ink.lineWidth = 15; ink.strokeStyle = '#000'; ink.strokeText(words[i].w, 0, 0);
    ink.shadowColor = 'transparent'; ink.fillStyle = '#fff'; ink.fillText(words[i].w, 0, 0);
    ink.restore();
    return words[i].w;
}

let last = -1;
const clock = {react: 0, gl: 0, copy: 0};
window.clock = clock;
/** Draw one moment and return it as a JPEG. Any frame can be drawn on its own, in any order. */
window.draw = async (t, {quality = .93, captions = true, cover = false} = {}) => {
    const frame = Math.round(t * data.fps);
    const commit = async () => {
        const q = performance.now();
        flushSync(() => root.render(<Scene t={t} frame={frame} film={data} />));
        clock.react += performance.now() - q;
        await new Promise(done => setTimeout(done, 0));
    };
    // Setup traverses mounted meshes on the second commit to bind metal environment maps.
    // Only then advance the frame. Three builds shadows during that same render.
    await commit();
    const shot = data.timeline.shots.findIndex(s => t < s.end - 1e-6);
    if (shot !== last) { await commit(); last = shot; }
    const q = performance.now();
    advance(frame / data.fps * 1000, true);
    clock.gl += performance.now() - q;
    ink.imageSmoothingQuality = 'high';
    ink.drawImage(canvas, 0, 0, sheet.width, sheet.height);
    // Save the clean poster before applying the caption to this same frame.
    const poster = cover ? sheet.toDataURL('image/jpeg', .92).slice(23) : undefined;
    const text = captions ? caption(t) : '';
    return {jpeg: sheet.toDataURL('image/jpeg', quality).slice(23), text, poster};
};

/** Costume sheet, for the tests. */
window.costumes = list => {
    setLook('locked', false);
    const c = document.createElement('canvas'), n = 7, w = CW * .6, h = CH * .6;
    c.width = w * n; c.height = h * Math.ceil(list.length / n);
    const g = c.getContext('2d');
    g.fillStyle = '#8fa6c4'; g.fillRect(0, 0, c.width, c.height);
    list.forEach((one, i) => { g.drawImage(charTexture({...costume(one), ...one.extra}).image, i % n * w, Math.floor(i / n) * h, w, h); g.fillStyle = '#000'; g.font = '16px sans-serif'; g.fillText(one.label, i % n * w + 8, Math.floor(i / n) * h + 18); });
    return c.toDataURL('image/jpeg', .9).slice(23);
};
