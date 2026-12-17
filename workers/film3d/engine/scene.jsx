// One frame of one shot: camera, sky, light, place, props, people, effects, then the kit's glow and focus pass.
import React, {useEffect, useMemo} from 'react';
import {useThree} from '@react-three/fiber';
import {RoomEnvironment} from 'three/examples/jsm/environments/RoomEnvironment.js';
import {charTexture, setFrame, setLook, CW, CH, PX, OY, FEET} from 'kit/draw';
import {castLook} from 'kit/lookmotion';
import {LitCard, LightPost, setCardLights} from 'kit/lightkit';
import {setRimLights, lightSide} from 'kit/rimcard';
import {SunGlow} from 'kit/lookworld';
import {skyMaterial} from 'kit/nature';
import {starTex} from 'kit/props';
import {THREE, contact, mat} from './parts.js';
import {buildSet} from './sets.jsx';
import {buildProps} from './props.js';
import {lightPlan, frameAt} from './light.js';
import {Effect} from './effects.jsx';
import {shotAt} from './acting.js';
import {cameraAt} from '../src/stage.mjs';

const SKY = new THREE.SphereGeometry(400, 32, 20);
let room = null;
const Setup = ({view, plan}) => {
    const {gl, scene, camera} = useThree();
    room ??= new THREE.PMREMGenerator(gl).fromScene(new RoomEnvironment(), .04).texture;
    gl.shadowMap.enabled = !plan.noShadow; gl.shadowMap.type = plan.soft ? THREE.PCFShadowMap : THREE.PCFSoftShadowMap;
    // Image light is costly per pixel, so only metal gets it.
    scene.environment = null;
    if (!plan.noEnv) scene.traverse(o => { const m = o.material; if (m?.userData?.metal && m.envMap !== room) { m.envMap = room; m.needsUpdate = true; } });
    camera.position.set(...view.p); camera.up.set(0, 1, 0); camera.lookAt(...view.l); camera.rotateZ(view.roll);
    camera.near = .08; camera.far = 900; camera.fov = view.fov; camera.updateProjectionMatrix();
    return null;
};
const Shade = ({a}) => { const p = useMemo(() => contact(0, 0, .85, .46, .62), []); p.position.x = a.pos[0]; p.position.z = a.pos[2]; return <primitive object={p} />; };
// Painting a person is slow, so small filtered numbers are rounded: a held pose reuses its picture.
const ROUND = {lean: 100, headRot: 100, bodyX: 1, bodyY: 1, headDX: 1, headDY: 1, bendL: .5, bendR: .5, sq: 100, legL: 20, legR: 20, look: 8, legBend: .5};
const steady = spec => { const out = {...spec}; for (const [k, n] of Object.entries(ROUND)) if (typeof out[k] === 'number') out[k] = Math.round(out[k] * n) / n; return out; };
const Person = ({a, cam}) => {
    const spec = steady(a.spec), side = lightSide(a.pos, cam, 1.3), tex = charTexture(side ? {...spec, shadeSide: side > 0 ? -1 : 1} : spec), k = a.s / PX;
    const pitch = Math.atan2(cam[1] - .9, Math.hypot(cam[0] - a.pos[0], cam[2] - a.pos[2]));
    return <LitCard id={a.id} tex={tex} base={a.pos} w={CW * k} h={CH * k} yOff={-(CH - OY - FEET) * k} pivot={a.s} roll={a.roll ?? 0} cam={cam} texPx={[CW, CH]} tilt={Math.max(0, Math.min(.2, (pitch - .2) * .6))} />;
};
const target = new THREE.Object3D();

// The kit's sky marches through its clouds for every pixel. It is painted once per shot into a cube and
// read back from there, which looks the same and costs almost nothing per frame.
const LOOKUP = new THREE.ShaderMaterial({uniforms: {box: {value: null}}, side: THREE.BackSide, depthWrite: false, depthTest: false, fog: false, toneMapped: false,
    vertexShader: 'varying vec3 vDir; void main(){ vDir = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); gl_Position.z = gl_Position.w; }',
    fragmentShader: 'uniform samplerCube box; varying vec3 vDir; void main(){ gl_FragColor = vec4(textureCube(box, vec3(-vDir.x, vDir.y, vDir.z)).rgb, 1.0); }'});
const painted = {key: null, target: null};
function skyBox(gl, plan) {
    if (painted.key === plan) return painted.target.texture;
    painted.target?.dispose();
    const target = new THREE.WebGLCubeRenderTarget(320, {type: THREE.HalfFloatType}), scene = new THREE.Scene();
    const m = skyMaterial({zen: plan.zen, hor: plan.hor, sun: plan.disc ? [Math.sin(plan.disc[0]), Math.tan(plan.disc[1]), -1] : plan.dir, sunCol: plan.sun, cover: plan.cover, belly: plan.belly, base: 1, scale: 1});
    scene.add(new THREE.Mesh(new THREE.SphereGeometry(100, 32, 16), m));
    new THREE.CubeCamera(1, 500, target).update(gl, scene);
    m.dispose(); scene.children[0].geometry.dispose();
    Object.assign(painted, {key: plan, target});
    return target.texture;
}
const Sky = ({plan, cam}) => {
    const {gl} = useThree();
    const m = useMemo(() => { const k = LOOKUP.clone(); k.uniforms.box.value = skyBox(gl, plan); return k; }, [plan]);
    const stars = useMemo(() => new THREE.MeshBasicMaterial({map: starTex(), transparent: true, blending: THREE.AdditiveBlending, side: THREE.BackSide, depthWrite: false, depthTest: false, fog: false, toneMapped: false, opacity: .9}), []);
    const d = plan.disc, dir = d && [Math.sin(d[0]), Math.tan(d[1]), -Math.cos(d[0])], far = d && new THREE.Vector3(...dir).normalize().multiplyScalar(210);
    return <>
        <mesh geometry={SKY} material={m} position={cam} renderOrder={-10} frustumCulled={false} />
        {plan.time === 'night' && <mesh geometry={SKY} material={stars} position={cam} scale={.9} rotation={[0, 1.1, 0]} renderOrder={-9} frustumCulled={false} />}
        {d && <><SunGlow cam={cam} dir={dir} col={d[2]} s={d[3] ? 62 : 40} o={d[3] ? .6 : .3} />
            <group position={[cam[0] + far.x, cam[1] + far.y, cam[2] + far.z]} rotation={[0, -d[0], 0]}>
                <mesh renderOrder={-5}><circleGeometry args={[d[3] ? 8 : 10, 40]} /><meshBasicMaterial color={new THREE.Color(d[2]).multiplyScalar(d[3] ? 1.5 : 1.12)} fog={false} toneMapped={false} depthWrite={false} /></mesh>
                {!d[3] && [[-3, 2.4, 2], [2.8, -2, 1.6], [3.4, 3.6, 1.1], [-2, -4.4, 1.2]].map(([x, y, r], i) => <mesh key={i} position={[x, y, .5]} renderOrder={-4}><circleGeometry args={[r, 20]} /><meshBasicMaterial color="#D2D4D8" fog={false} toneMapped={false} depthWrite={false} /></mesh>)}
            </group></>}
    </>;
};

const Place = ({set}) => useMemo(() => <><primitive object={set.object} />{set.nodes}</>, [set]);

export function Scene({t, frame, film}) {
    setFrame(frame); setLook('locked', false);
    const skip = new Set(film.skip ?? []);
    const index = shotAt(t), stage = film.stages[index], time = film.timeline.shots[index], local = t - time.start, length = time.end - time.start;
    const plan = useMemo(() => ({...lightPlan(stage), noShadow: skip.has('shadow'), noEnv: skip.has('env'), soft: skip.has('soft')}), [stage]), set = useMemo(() => buildSet(stage, plan), [stage]), props = useMemo(() => buildProps(stage, plan.time === 'night' || plan.time === 'golden' || stage.shot.light === 'window'), [stage]);
    useEffect(() => () => { set.dispose(); props.traverse(o => o.geometry?.dispose()); }, [set]);
    const view = cameraAt(stage.camera, length ? local / length : 0, length, index, stage.inside), cam = view.p;
    const want = time.start + length * .34, beat = Math.max(.42, time.words.reduce((a, b) => Math.abs(b.s - want) < Math.abs(a - want) ? b.s : a, time.start + .45) - time.start);
    set.tick(t); props.userData.update(t, local, beat);
    const actors = castLook(t, cam), pr = plan.practical, flicker = pr && (pr.kind === 'fire' || pr.kind === 'hearth') ? .9 + .1 * Math.sin(t * 13) * Math.sin(t * 7.3) : 1;
    const lamp = pr && [pr.x, pr.y, pr.z + pr.front], power = pr ? pr.i * flicker : 0, focus = stage.camera.look;
    const at = [actors[0]?.pos[0] ?? focus[0], 0, actors[0]?.pos[2] ?? focus[2]];
    // Indoors one soft key falls from the lens side and throws the shadows; outdoors the sun or moon does.
    const key = plan.inside ? [at[0] + (pr ? -pr.side : 1) * 2.1, 3.35, at[2] + 3] : null;
    const cards = plan.inside ? [{pos: key, col: '#FFEBD0', i: 30, rim: 0}] : [{dir: plan.dir, col: plan.sun, i: plan.sunI, rim: plan.rim}];
    if (pr) cards.push({pos: lamp, col: pr.col, cardCol: pr.card, i: power, rim: 3.4});
    if (!plan.inside && plan.disc) cards.push({dir: [Math.sin(plan.disc[0]) * 2, plan.disc[1], -1], col: plan.disc[2], i: plan.time === 'night' ? .5 : 1, rim: 1.2});
    if (!plan.inside && plan.time !== 'day') cards.push({dir: [.35, .4, .85], col: plan.time === 'night' ? '#B8C4FF' : '#FFE8D0', i: plan.time === 'night' ? .7 : 1.2, rim: 0});
    setCardLights(cards, {amb: plan.amb[0], ambI: plan.amb[1], at, level: plan.level / plan.exp});
    setRimLights(cards.map((l, i) => ({pos: l.pos, dir: l.dir, col: l.col, s: l.pos ? l.i * .35 : l.i * .15, shadow: i === 0})));
    const reach = Math.max(4.5, Math.min(13, stage.camera.dist * .85)), from = plan.dir;
    const beam = plan.inside && plan.window, win = set.win;
    return <>
        <Setup view={view} plan={plan} />
        <color attach="background" args={[plan.fog]} /><fog attach="fog" args={[plan.fog, ...plan.fogAt]} />
        <hemisphereLight args={plan.hemi} />
        <primitive object={target} position={plan.inside ? [at[0], .7, at[2] - .4] : [focus[0], .8, focus[2] - reach * .25]} />
        {plan.inside ? <spotLight target={target} position={key} color="#FFE6C8" intensity={pr && !pr.wall ? 46 : 62} angle={1.05} penumbra={.8} decay={1.7} castShadow shadow-mapSize-width={1024} shadow-mapSize-height={1024} shadow-bias={-.0012} shadow-normalBias={.02} shadow-radius={4} shadow-camera-near={.3} shadow-camera-far={14} />
            : <directionalLight target={target} position={[focus[0] + from[0] * 60, .8 + from[1] * 60, focus[2] - reach * .25 + from[2] * 60]} intensity={plan.sunI} color={plan.sun} castShadow shadow-mapSize-width={2048} shadow-mapSize-height={2048}
                shadow-camera-left={-reach} shadow-camera-right={reach} shadow-camera-top={reach} shadow-camera-bottom={-reach} shadow-camera-near={20} shadow-camera-far={100} shadow-bias={-.0005} shadow-normalBias={.025} shadow-radius={2.5} />}
        <pointLight position={lamp ?? [0, 40, 0]} color={pr?.col ?? '#000'} intensity={power} decay={1.8} />
        <pointLight position={beam && win ? [win.x, win.y + .3, -3.9] : [0, 40, 0]} color={plan.window?.[0] ?? '#000'} intensity={beam ? plan.window[1] * (pr?.wall ? .55 : .3) : 0} decay={1.6} />
        {!plan.inside && <Sky plan={plan} cam={cam} />}
        <group key={index}>{!skip.has('set') && <Place set={set} />}{set.live?.(t, cam)}<primitive object={props} /></group>
        {!skip.has('people') && actors.map(a => <Person key={a.id} a={a} cam={cam} />)}{actors.map(a => <Shade key={'s' + a.id} a={a} />)}
        <Effect kind={stage.shot.effect} t={t} cam={cam} stage={stage} plan={plan} win={win} />
        {skip.has('post') ? null : <LightPost fd={view.focus} ap={(stage.camera.framing === 'close' ? 5 : 3.6) * film.size[1] / 1280} bloom={plan.bloom} expo={plan.exp} floors={film.mirror === false ? [] : set.floors} />}
    </>;
}
export {frameAt};
