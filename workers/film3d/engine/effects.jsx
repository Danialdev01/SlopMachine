// Rain, snow, smoke, sparks, dust and wind. Every particle's place is a function of time, so any frame can
// be drawn alone.
import React, {useMemo} from 'react';
import {Smoke} from 'kit/envkit';
import {Motes} from 'kit/lookworld';
import {THREE} from './parts.js';

const part = x => x - Math.floor(x), rr = (i, k) => part(Math.sin(i * 12.9898 + k * 78.233) * 43758.5453);
const KIND = {
    rain: {n: 420, size: [.012, .42], col: '#CFE0FF', o: .5, at: (i, t) => { const v = 7 + rr(i, 4) * 3, h = 8; return [(rr(i, 1) - .5) * 13 - part(t * v / h + rr(i, 3)) * 1.1, h * (1 - part(t * v / h + rr(i, 3))), 3.4 - rr(i, 2) * 15, 0, 0, -.14]; }},
    snow: {n: 360, size: [.05, .05], col: '#FFFFFF', o: .92, round: true, at: (i, t) => { const u = part(t * (.1 + rr(i, 4) * .07) + rr(i, 3)); return [(rr(i, 1) - .5) * 12 + .4 * Math.sin(t * .9 + i), 7 * (1 - u), 3 - rr(i, 2) * 13, 0, 0, 0, .5 + rr(i, 5)]; }},
    sparks: {n: 90, size: [.022, .12], col: '#FFB040', o: 1, hot: 6, at: (i, t, o) => { const life = .5 + rr(i, 4) * .6, q = t / life + rr(i, 3), u = part(q), k = Math.floor(q), a = rr(i, k) * 6.283, v = .5 + rr(i, k + 2) * 1.5, vy = 1.2 + rr(i, k + 5) * 2.2, s = u * life; return [o[0] + Math.cos(a) * v * s, Math.max(.03, o[1] + vy * s - 4.2 * s * s), o[2] + Math.sin(a) * v * s * .6 + .1, 0, 0, Math.atan2(-Math.cos(a) * v, vy - 8.4 * s), 1 - u * .8]; }},
    leaf: {n: 46, size: [.11, .065], col: '#E0A040', o: 1, at: (i, t) => { const v = 2.6 + rr(i, 4) * 2.4, w = 14, u = part(t * v / w + rr(i, 3)); return [-w / 2 + u * w, .25 + rr(i, 1) * 3 + .3 * Math.sin(t * 2.4 + i), 1.6 - rr(i, 2) * 7, t * 5 + i, t * 3 + i, i]; }},
    gust: {n: 16, size: [1.5, .012], col: '#FFFFFF', o: .42, at: (i, t) => { const v = 7 + rr(i, 4) * 4, w = 16, u = part(t * v / w + rr(i, 3)); return [-w / 2 + u * w, .4 + rr(i, 1) * 3.2 + .12 * Math.sin(u * 9 + i), .6 - rr(i, 2) * 6, 0, 0, .04 * Math.cos(u * 9 + i)]; }},
};
const dummy = new THREE.Object3D(), ball = new THREE.Vector3();
const Swarm = ({kind, t, at = [0, 0, 0], clip}) => {
    const k = KIND[kind], mesh = useMemo(() => {
        const m = new THREE.InstancedMesh(k.round ? new THREE.CircleGeometry(.5, 8) : new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({color: new THREE.Color(k.col).multiplyScalar(k.hot ?? 1), transparent: true, opacity: k.o, depthWrite: false, side: THREE.DoubleSide, toneMapped: false}), k.n);
        m.frustumCulled = false; m.renderOrder = 5; return m;
    }, [kind]);
    for (let i = 0; i < k.n; i++) {
        const [x, y, z, rx, ry, rz, s = 1] = k.at(i, t, at);
        if (clip) { ball.set(clip.x - clip.w / 2 + part(x / 3 + 9) * clip.w, clip.y - clip.h / 2 + part(y / 7) * clip.h, clip.z); dummy.position.copy(ball); dummy.scale.set(k.size[0] * s * .6, k.size[1] * s * .5, 1); }
        else { dummy.position.set(x, y, z); dummy.scale.set(k.size[0] * s, k.size[1] * s, 1); }
        dummy.rotation.set(rx, ry, rz); dummy.updateMatrix(); mesh.setMatrixAt(i, dummy.matrix);
    }
    mesh.instanceMatrix.needsUpdate = true;
    return <primitive object={mesh} />;
};

/** `from` is where smoke and sparks rise: the subject object, a fire, or a spot beside the people. */
export function Effect({kind, t, cam, stage, plan, win}) {
    if (!kind || kind === 'none') return null;
    const p = stage.hero ?? stage.props.find(q => ['fire', 'house', 'car', 'wheel'].includes(q.kind)), side = plan.practical ? -plan.practical.side : 1;
    const from = p ? [p.x, Math.min(p.height, 2.6) * .85, p.z] : [side * 1.1, .25, plan.front - 1.1];
    // Indoors, weather stays on the far side of the glass.
    const clip = stage.inside && win ? {x: win.x, y: win.y, w: win.w, h: win.h, z: -4.655} : undefined;
    if (kind === 'rain' || kind === 'snow') return <Swarm kind={kind} t={t} clip={clip} />;
    if (kind === 'sparks') return <Swarm kind="sparks" t={t} at={[from[0], Math.max(.3, from[1] * .8), from[2] + .25]} />;
    if (kind === 'smoke') return <Smoke p={from} t={t} cam={cam} n={11} s={.55} rise={.6} col={plan.time === 'night' ? '#6A70A0' : '#EDE6E4'} o={.5} wind={.18} />;
    if (kind === 'dust') return <><Motes t={t} c={[0, 1.4, plan.front - .6]} r={[2.4, 1.5, 2.6]} n={90} col="#FFE6B0" o={.75} s={.014} /><Smoke p={[side * .9, .02, plan.front - .7]} t={t} cam={cam} n={6} s={.42} rise={.35} col="#D8BC94" o={.35} wind={.35} /></>;
    return <><Swarm kind="leaf" t={t} /><Swarm kind="gust" t={t} /></>;
}
