// Lab stills: grass, sky, trees, and a wide that combines them. Pick with inputProps.shot.
import React, { useMemo } from 'react';
import * as THREE from 'three';
import { ThreeCanvas } from '@remotion/three';
import { useThree } from '@react-three/fiber';
import { AbsoluteFill, useVideoConfig } from 'remotion';
import { V3, rng, fbm2, S, skyMaterial, SkyP, makeGrass, makeFlowers, makeTerrain, buildTree, TreeP, leafMaterial, barkMaterial, canopyCards, BuiltTree, coreMaterial, groundTex, FOLIAGE, Foliage } from './nature';

export type Shot = 'grass' | 'sky' | 'oak' | 'olive' | 'wide' | 'oak_golden' | 'oak_overcast' | 'oak_autumn';

// ---------------------------------------------------------------------------------------------------------------------
// the land: flat meadow near the camera, rolling fields, hills, then mountains in the haze
const land = (corsica: boolean) => (x: number, z: number) => {
  const d = Math.hypot(x, z + 20);
  const roll = (fbm2(x * 0.012, z * 0.012) - 0.5) * 7 * S(45, 200, d);
  const hills = Math.pow(fbm2(x * 0.0035 + 3, z * 0.0035), 1.6) * (corsica ? 120 : 70) * S(180, 560, d);
  const rid = 1 - Math.abs(fbm2(x * 0.0017 + 11, z * 0.0017 + 5, 3) * 2 - 1);
  const mtn = (Math.pow(fbm2(x * 0.0014 + 11, z * 0.0014 + 5, 3), 1.5) * 0.8 + Math.pow(rid, 4) * 0.25) * (corsica ? 1000 : 720) * S(900, 1600, -z);
  return roll + hills + mtn - 0.02;
};
const landCol = (corsica: boolean, H: (x: number, z: number) => number) => (x: number, z: number, y: number) => {
  const c = new THREE.Color();
  const cx = Math.floor((x + 13) / 46), cz = Math.floor((z + 7) / 34);
  const cell = Math.abs(Math.sin(cx * 91.7 + cz * 47.3) * 9871.13) % 1;
  const d = Math.hypot(x, z + 20);
  const patch = S(120, 260, d) * (1 - S(500, 900, -z));
  // meadow greens near; patchwork of fields on the hills; scrub then rock on the mountains
  const g = corsica ? new THREE.Color().setHSL(0.21, 0.5, 0.42) : new THREE.Color().setHSL(0.25, 0.62, 0.46);
  const fieldCols = corsica ? [[0.17, 0.5, 0.48], [0.22, 0.45, 0.33], [0.13, 0.5, 0.55], [0.26, 0.4, 0.28]] : [[0.22, 0.65, 0.45], [0.18, 0.62, 0.52], [0.26, 0.55, 0.36], [0.14, 0.6, 0.58], [0.3, 0.45, 0.3]];
  const fc = fieldCols[Math.floor(cell * fieldCols.length)];
  const f = new THREE.Color().setHSL(fc[0], fc[1], fc[2]);
  c.copy(g).lerp(f, patch * 0.85);
  const n = d < 250 ? fbm2(x * 0.05, z * 0.05) : fbm2(x * 0.006, z * 0.006, 2);
  c.multiplyScalar(0.85 + 0.3 * n);
  // woods: dark green blotches on the hills
  const wood = S(0.5, 0.62, fbm2(x * 0.007 + 5, z * 0.007 - 2)) * S(90, 220, d);
  c.lerp(new THREE.Color().setHSL(0.3, 0.55, 0.18), wood * 0.85);
  const rock = S(corsica ? 190 : 165, corsica ? 360 : 310, y + (fbm2(x * 0.004, z * 0.004, 2) - 0.5) * 160);
  c.lerp(new THREE.Color().setHSL(corsica ? 0.08 : 0.6, corsica ? 0.1 : 0.06, corsica ? 0.5 : 0.5), rock * 0.9);
  const scrub = S(60, 160, y) * (1 - rock);
  c.lerp(new THREE.Color().setHSL(0.27, 0.55, 0.24), scrub * 0.5);
  void H;
  return c.convertSRGBToLinear();
};

// ---------------------------------------------------------------------------------------------------------------------
type Cfg = {
  cam: V3; look: V3; fov: number; sun: V3; sky: SkyP; fog: [string, number];
  sunI: number; sunCol: string; hemi: [string, string, number]; shadowC: V3; shadowR: number; corsica?: boolean; exp: number; fol?: string;
};
const CFG: Record<Shot, Cfg> = {
  grass: {
    cam: [0, 1.05, 2.2], look: [0, 0.25, -10], fov: 62, sun: [0.55, 0.75, 0.55],
    sky: { zen: '#5F93D8', hor: '#DCE3EA', sun: [0.55, 0.75, 0.55], cover: 0.5, off: [3.1, 1.7], base: 1.5, thick: 1.0 },
    fog: ['#DCE3EA', 0.00062], sunI: 3.1, sunCol: '#FFF1DC', hemi: ['#B9CDF0', '#4C6A26', 1.15], shadowC: [0, 0, -3], shadowR: 9, exp: 1.0,
  },
  sky: {
    cam: [0, 1.5, 0], look: [0, 9.5, -20], fov: 62, sun: [-0.5, 0.62, 0.45],
    sky: { zen: '#3F82D6', hor: '#D6E2EE', sun: [-0.5, 0.62, 0.45], cover: 0.52, off: [7.3, 2.2], base: 1.4, thick: 1.1 },
    fog: ['#D6E2EE', 0.00062], sunI: 3.1, sunCol: '#FFF1DC', hemi: ['#B9CDF0', '#4C6A26', 1.15], shadowC: [0, 0, -10], shadowR: 14, exp: 1.0,
  },
  oak: {
    cam: [3.0, 1.35, 5.0], look: [0, 5.6, -11], fov: 60, sun: [0.6, 0.72, 0.42],
    sky: { zen: '#6A9AD6', hor: '#E0E2E2', sun: [0.6, 0.72, 0.42], cover: 0.5, off: [2.6, 4.1], base: 1.5, thick: 0.9 },
    fog: ['#E0E2E2', 0.00062], sunI: 3.2, sunCol: '#FFF1DC', hemi: ['#B9CDF0', '#4C6A26', 1.1], shadowC: [0, 3, -10], shadowR: 13, exp: 1.0,
  },
  // the same oak in other environments: the greenery follows the light and the season
  oak_golden: {
    cam: [3.0, 1.35, 5.0], look: [0, 5.6, -11], fov: 60, sun: [-0.85, 0.3, -0.42], fol: 'golden',
    sky: { zen: '#557CC4', hor: '#F2CC98', sun: [-0.85, 0.3, -0.42], sunCol: '#FFD49A', belly: '#B49AA0', cover: 0.5, off: [2.6, 4.1], base: 1.5, thick: 0.9 },
    fog: ['#F2CC98', 0.0007], sunI: 3.3, sunCol: '#FFC27A', hemi: ['#A8B6DC', '#4E5A24', 0.9], shadowC: [0, 3, -9], shadowR: 15, exp: 1.0,
  },
  oak_overcast: {
    cam: [3.0, 1.35, 5.0], look: [0, 5.6, -11], fov: 60, sun: [0.3, 0.85, 0.4], fol: 'overcast',
    sky: { zen: '#8C9AAC', hor: '#D2D7DC', sun: [0.3, 0.85, 0.4], sunCol: '#E8EAEC', belly: '#8A92A0', cover: 0.86, off: [2.6, 4.1], base: 1.4, thick: 1.0, dens: 0.9 },
    fog: ['#D2D7DC', 0.0011], sunI: 1.15, sunCol: '#F2F2EE', hemi: ['#D2D8E0', '#56683C', 2.1], shadowC: [0, 3, -10], shadowR: 13, exp: 1.08,
  },
  oak_autumn: {
    cam: [3.0, 1.35, 5.0], look: [0, 5.6, -11], fov: 60, sun: [0.6, 0.6, 0.42], fol: 'autumn',
    sky: { zen: '#5E92D6', hor: '#E4E0D8', sun: [0.6, 0.6, 0.42], cover: 0.45, off: [5.6, 1.1], base: 1.5, thick: 0.9 },
    fog: ['#E4E0D8', 0.0007], sunI: 3.1, sunCol: '#FFE8C8', hemi: ['#B9CDF0', '#5C6A2A', 1.1], shadowC: [0, 3, -10], shadowR: 13, exp: 1.0,
  },
  olive: {
    cam: [1.6, 1.25, 1.6], look: [0, 2.0, -7], fov: 60, sun: [0.55, 0.7, 0.5], corsica: true,
    sky: { zen: '#5A92D8', hor: '#E6E2DA', sun: [0.55, 0.7, 0.5], sunCol: '#FFF0DC', cover: 0.38, off: [4.4, 0.6], base: 1.5, thick: 1.0 },
    fog: ['#E6E2DA', 0.00062], sunI: 3.3, sunCol: '#FFEBD0', hemi: ['#BFD0EE', '#6A6A3A', 1.1], shadowC: [0, 1, -7], shadowR: 9, exp: 1.0,
  },
  wide: {
    cam: [0, 1.75, 8], look: [-1.5, 3.2, -40], fov: 56, sun: [0.5, 0.7, 0.5],
    sky: { zen: '#4D8AD8', hor: '#DCE2E8', sun: [0.5, 0.7, 0.5], cover: 0.5, off: [9.1, 3.3], base: 1.5, thick: 1.1 },
    fog: ['#DCE2E8', 0.00062], sunI: 3.2, sunCol: '#FFF1DC', hemi: ['#B9CDF0', '#4C6A26', 1.15], shadowC: [-4, 2, -20], shadowR: 20, exp: 1.0,
  },
};

// ---------------------------------------------------------------------------------------------------------------------
const OAK: TreeP = {
  seed: 11, trunkH: 4.4, trunkR: 0.52, limbs: 6, minY: 0.92, depth: 3, lenK: 0.72, spread: [0.72, 0.6, 0.55], up: 0.16, wobble: 0.22, trunkWobble: 0.04,
  leafR: [1.0, 1.5], cardsPerM2: 11, card: 0.42, flare: 0.8, midClusters: true, fill: 26, coreK: 0.8, cardOut: 0.55,
  leafCol: [[0.22, 0.7, 0.46], [0.2, 0.72, 0.52], [0.24, 0.66, 0.4], [0.19, 0.75, 0.56], [0.26, 0.6, 0.36]],
};
const OLIVE: TreeP = {
  seed: 5, trunkH: 2.3, trunkR: 0.32, limbs: 4, minY: 0.95, depth: 3, lenK: 0.72, spread: [0.7, 0.65, 0.6], up: 0.1, wobble: 0.4, twist: 0.3, trunkWobble: 0.22,
  leafR: [0.55, 0.85], cardsPerM2: 14, card: 0.36, flare: 1.0, squash: 0.8, midClusters: true, fill: 8, coreK: 0.6, cardOut: 0.6,
  leafCol: [[0.2, 0.22, 0.46], [0.18, 0.26, 0.38], [0.22, 0.18, 0.55], [0.19, 0.3, 0.32]],
};
const farTree = (seed: number, s: number): TreeP => ({ ...OAK, seed, trunkH: 3.0 * s, trunkR: 0.3 * s, limbs: 4, depth: 2, lenK: 0.75, leafR: [1.3 * s, 1.9 * s], cardsPerM2: 3, card: 0.8 * s, midClusters: false, fill: 8, coreK: 0.85 });

const buildCypress = (seed: number, h: number): BuiltTree => {
  const r = rng(seed);
  const clusters: { c: THREE.Vector3; r: number }[] = [];
  for (let i = 0; i < 14; i++) {
    const u = i / 13, w = Math.max(0.12, Math.sin(Math.PI * Math.pow(u, 0.75)) * 0.8 * (1 - u * 0.35)) * h / 7;
    clusters.push({ c: new THREE.Vector3((r() - 0.5) * 0.15, 0.6 + u * h * 0.9, (r() - 0.5) * 0.15), r: w * 1.05 });
  }
  const { leaves, cores, maxY } = canopyCards(clusters, { cardsPerM2: 16, card: 0.3, leafCol: FOLIAGE.cypress.leaf, shade: FOLIAGE.cypress.shade, squash: 1.4, coreK: 0.85, cardOut: 0.35 }, r);
  const wood = new THREE.CylinderGeometry(0.06, 0.14, h * 0.5, 7); wood.translate(0, h * 0.25, 0);
  return { wood, leaves, cores, height: maxY };
};

type Look = { leaf: THREE.Material; core: THREE.Material };
const foliageLook = (kind: 'oak' | 'olive' | 'round', f: Foliage, sun: V3, seed: number, leafL: number): Look => ({ leaf: leafMaterial(kind, f, sun), core: coreMaterial(f, sun, seed, leafL) });
// sun direction in a tree's own space (cards are tinted at build time, before the tree is turned by ry)
const sunIn = (sun: V3, ry: number): V3 => { const v = new THREE.Vector3(...sun).normalize().applyAxisAngle(new THREE.Vector3(0, 1, 0), -ry); return [v.x, v.y, v.z]; };
const TreeMesh: React.FC<{ t: BuiltTree; p: V3; s?: number; ry?: number; kind: 'oak' | 'olive' | 'round' | 'cypress'; bark: THREE.Material; lk: Look }> = ({ t, p, s = 1, ry = 0, bark, lk }) => (
  <group position={p} scale={s} rotation={[0, ry, 0]}>
    <mesh geometry={t.cores} material={lk.core} castShadow receiveShadow />
    <mesh geometry={t.wood} material={bark} castShadow receiveShadow />
    <mesh geometry={t.leaves} material={lk.leaf} castShadow receiveShadow />
  </group>
);

// ---------------------------------------------------------------------------------------------------------------------
const Setup: React.FC<{ c: Cfg }> = ({ c }) => {
  const { gl, camera } = useThree();
  gl.toneMapping = THREE.ACESFilmicToneMapping; gl.toneMappingExposure = c.exp;
  gl.shadowMap.enabled = true; gl.shadowMap.type = THREE.PCFSoftShadowMap;
  const cam = camera as THREE.PerspectiveCamera;
  cam.position.set(...c.cam); cam.up.set(0, 1, 0); cam.lookAt(...c.look);
  cam.near = 0.03; cam.far = 4000; cam.fov = c.fov; cam.updateProjectionMatrix();
  return null;
};

const sector = (cam: V3, look: V3, half: number, r0: number, r1: number, pw = 2) => {
  const yaw = Math.atan2(look[0] - cam[0], look[2] - cam[2]);
  return (r: () => number): [number, number] => {
    const d = r0 + (r1 - r0) * Math.pow(r(), pw);
    const a = yaw + (r() - 0.5) * 2 * half;
    return [cam[0] + Math.sin(a) * d, cam[2] + Math.cos(a) * d];
  };
};

const World: React.FC<{ shot: Shot }> = ({ shot }) => {
  const c = CFG[shot];
  const isOak = shot.startsWith('oak');
  const cors = !!c.corsica;
  const H = useMemo(() => land(cors), [cors]);
  const built = useMemo(() => {
    const terrain = makeTerrain(4200, 420, H, landCol(cors, H));
    const sky = skyMaterial(c.sky);
    const ground = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, map: groundTex('#E4ECD8', ['#B8C8A0', '#F8FFE8', '#C8D8B0', '#A8B890', '#FFFFF0'], 5, 700) });
    // the lawn texture is for the near meadow only: fade it to its average colour with distance (no moire on the hills)
    ground.onBeforeCompile = (sh) => {
      sh.fragmentShader = sh.fragmentShader.replace('#include <map_fragment>', `vec4 sampledDiffuseColor = texture2D(map, vMapUv);
        sampledDiffuseColor = mix(sampledDiffuseColor, vec4(0.74, 0.8, 0.64, 1.0), smoothstep(60.0, 220.0, length(vViewPosition)));
        diffuseColor *= sampledDiffuseColor;`);
    };
    const bark = barkMaterial('#5A5048', '#2A221E', '#8A8076', 3);
    const oliveBark = barkMaterial('#7A7064', '#3A322A', '#A89E90', 9);
    const fol = FOLIAGE[c.fol ?? (cors ? 'mediterranean' : 'summer')];
    const farFol = cors ? FOLIAGE.summer : fol;
    const leafOak = foliageLook('oak', fol, c.sun, 3, 9), leafOl = foliageLook('olive', FOLIAGE.mediterranean, c.sun, 7, 7);
    const leafRound = foliageLook('round', farFol, c.sun, 3, 9), leafCy = foliageLook('round', FOLIAGE.cypress, c.sun, 9, 6);
    const grass: THREE.Object3D[] = [];
    const camv = c.cam, look = c.look;
    const near = (n: number, r0: number, r1: number, seed: number, h: [number, number], half = 0.75, pw = 1.6, extra: Partial<Parameters<typeof makeGrass>[0]> = {}) =>
      grass.push(makeGrass({ n, seed, place: sector(camv, look, half, r0, r1, pw), yAt: H, h, w: [0.012, 0.022], ...(cors ? { hue: [0.2, 0.27], sat: [0.55, 0.8], lig: [0.3, 0.46], dry: 0.07 } : {}), ...extra }));
    const patchy = (pl: (r: () => number) => [number, number], k: number, th: number) => (r: () => number): [number, number] | null => {
      const p = pl(r); const m = fbm2(p[0] * k + 7.1, p[1] * k - 3.3, 3); return m > th ? p : null;
    };
    // Reference meadow: a painted lawn with tufts of tall bright blades on it, patchy, plus a scatter of short blades
    const meadow = (r1: number, mid: number, seedB = 1, k = 1) => {
      near(Math.round(55000 * k), 0.55, r1, seedB, [0.16, 0.5], 0.8, 1.25, { tuft: [26, 0.07], w: [0.016, 0.028], place: patchy(sector(camv, look, 0.8, 0.55, r1, 1.25), 1.4, 0.5) });
      near(Math.round(18000 * k), 0.55, r1 * 1.6, seedB + 10, [0.04, 0.1], 0.8, 1.3, { w: [0.014, 0.024] });
      near(Math.round(70000 * k), r1, mid, seedB + 20, [0.12, 0.3], 0.7, 1.5, { tuft: [18, 0.1], w: [0.03, 0.05], shadow: false, place: patchy(sector(camv, look, 0.7, r1, mid, 1.5), 0.5, 0.48) });
    };
    const trees: React.ReactNode[] = [];
    const farT = (sd: number, k: number) => buildTree({ ...farTree(sd, k), leafCol: farFol.leaf, shade: farFol.shade });
    const farA = farT(21, 1), farB = farT(33, 1.2), farC = farT(47, 0.9);
    const fars = [farA, farB, farC];
    const scatter = (n: number, seed: number, zr: [number, number], xr: [number, number], s: [number, number], avoid?: (x: number, z: number) => boolean) => {
      const r = rng(seed);
      for (let i = 0; i < n; i++) {
        const x = xr[0] + r() * (xr[1] - xr[0]), z = zr[0] + r() * (zr[1] - zr[0]);
        if (avoid && avoid(x, z)) continue;
        const sc = s[0] + r() * (s[1] - s[0]);
        trees.push(<TreeMesh key={'f' + seed + i} t={fars[i % 3]} p={[x, H(x, z) - 0.1, z]} s={sc} ry={r() * 6} kind="round" bark={bark} lk={leafRound} />);
      }
    };
    // a hedgerow / tree line: trees in a band, clumped
    const line = (seed: number, x0: number, x1: number, z: number, n: number, s: [number, number]) => {
      const r = rng(seed);
      for (let i = 0; i < n; i++) {
        const x = x0 + (x1 - x0) * (i / n) + (r() - 0.5) * 6, zz = z + (r() - 0.5) * 8;
        trees.push(<TreeMesh key={'l' + seed + i} t={fars[(i + seed) % 3]} p={[x, H(x, zz) - 0.1, zz]} s={s[0] + r() * (s[1] - s[0])} ry={r() * 6} kind="round" bark={bark} lk={leafRound} />);
      }
    };
    let flowers: THREE.Object3D | null = null;
    if (shot === 'grass') {
      meadow(7, 45, 1, 1.2);
      flowers = makeFlowers(260, 4, sector(camv, look, 0.7, 0.3, 9, 1.3), '#F2D23A', 0.03, H, [0.1, 0.32]);
      line(5, -160, 160, -190, 34, [1.3, 2.2]);
      scatter(10, 6, [-120, -60], [-80, 80], [1.0, 1.6]);
    }
    if (shot === 'sky') {
      meadow(10, 60, 1, 1);
      line(7, -260, 260, -230, 46, [1.4, 2.4]);
      scatter(12, 8, [-150, -70], [-120, 120], [1.0, 1.6]);
    }
    if (isOak) {
      const oak = buildTree({ ...OAK, leafCol: fol.leaf, shade: fol.shade, sun: sunIn(c.sun, 0.6) });
      trees.push(<TreeMesh key="oak" t={oak} p={[0, 0, -11]} ry={0.6} kind="oak" bark={bark} lk={leafOak} />);
      meadow(9, 60, 1, 1.1);
      // grass ring round the trunk
      grass.push(makeGrass({ n: 30000, seed: 9, place: (r) => { const a = r() * 6.28, d = 0.5 + Math.pow(r(), 0.8) * 6; return [Math.cos(a) * d, -11 + Math.sin(a) * d]; }, yAt: H, h: [0.16, 0.45], w: [0.016, 0.028], tuft: [20, 0.07] }));
      flowers = makeFlowers(180, 4, sector(camv, look, 0.7, 0.4, 10, 1.3), '#F2D23A', 0.03, H, [0.1, 0.3]);
      line(5, -200, 200, -170, 40, [1.3, 2.2]);
    }
    if (shot === 'olive') {
      const med = FOLIAGE.mediterranean;
      const ol = buildTree({ ...OLIVE, leafCol: med.leaf, shade: med.shade, sun: sunIn(c.sun, 2.2) });
      trees.push(<TreeMesh key="olive" t={ol} p={[0, 0, -7]} ry={2.2} kind="olive" bark={oliveBark} lk={leafOl} />);
      const ol2 = buildTree({ ...OLIVE, seed: 17, leafCol: med.leaf, shade: med.shade, sun: sunIn(c.sun, 1) });
      trees.push(<TreeMesh key="olive2" t={ol2} p={[-9, 0, -22]} s={0.95} ry={1} kind="olive" bark={oliveBark} lk={leafOl} />);
      trees.push(<TreeMesh key="olive3" t={ol} p={[11, 0, -30]} s={0.9} ry={4} kind="olive" bark={oliveBark} lk={leafOl} />);
      trees.push(<TreeMesh key="olive4" t={ol2} p={[3, 0, -44]} s={1.0} ry={3} kind="olive" bark={oliveBark} lk={leafOl} />);
      const cy = buildCypress(3, 9), cy2 = buildCypress(8, 11);
      [[-14, -40, cy], [-17, -46, cy2], [20, -60, cy2], [-30, -90, cy], [36, -110, cy2]].forEach(([x, z, t], i) =>
        trees.push(<TreeMesh key={'cy' + i} t={t as BuiltTree} p={[x as number, 0, z as number]} kind="cypress" bark={oliveBark} lk={leafCy} />));
      meadow(8, 55, 1, 1.1);
      grass.push(makeGrass({ n: 20000, seed: 9, place: (r) => { const a = r() * 6.28, d = 0.4 + Math.pow(r(), 0.8) * 4; return [Math.cos(a) * d, -7 + Math.sin(a) * d]; }, yAt: H, h: [0.15, 0.4], w: [0.016, 0.028], tuft: [20, 0.07], hue: [0.2, 0.27], sat: [0.55, 0.8], lig: [0.3, 0.46], dry: 0.07 }));
      flowers = makeFlowers(120, 4, sector(camv, look, 0.7, 0.4, 8, 1.3), '#F4F0E0', 0.04, H, [0.08, 0.25]);
      scatter(26, 6, [-160, -60], [-120, 120], [0.7, 1.0]);
    }
    if (shot === 'wide') {
      const oak = buildTree({ ...OAK, leafCol: fol.leaf, shade: fol.shade, sun: sunIn(c.sun, 1.4) });
      trees.push(<TreeMesh key="oak" t={oak} p={[-6, 0, -24]} ry={1.4} kind="oak" bark={bark} lk={leafOak} />);
      meadow(12, 80, 1, 1.2);
      grass.push(makeGrass({ n: 30000, seed: 9, place: (r) => { const a = r() * 6.28, d = 0.5 + Math.pow(r(), 0.8) * 7; return [-6 + Math.cos(a) * d, -24 + Math.sin(a) * d]; }, yAt: H, h: [0.16, 0.45], w: [0.016, 0.028], tuft: [20, 0.07] }));
      flowers = makeFlowers(200, 4, sector(camv, look, 0.6, 0.4, 12, 1.3), '#F2D23A', 0.03, H, [0.1, 0.3]);
      line(5, -220, 220, -150, 44, [1.3, 2.3]);
      scatter(16, 6, [-130, -55], [-90, 90], [1.0, 1.7], (x, z) => Math.hypot(x + 6, z + 24) < 14);
      scatter(30, 16, [-420, -200], [-300, 300], [1.4, 2.4]);
    }
    return { terrain, sky, ground, grass, trees, flowers };
  }, [shot]);
  const sd = new THREE.Vector3(...c.sun).normalize();
  const tgt = useMemo(() => new THREE.Object3D(), []);
  tgt.position.set(...c.shadowC);
  const R = c.shadowR;
  return (
    <>
      <Setup c={c} />
      <fogExp2 attach="fog" args={[c.fog[0], c.fog[1]]} />
      <mesh material={built.sky} position={c.cam} renderOrder={-10} frustumCulled={false}><sphereGeometry args={[3000, 64, 32]} /></mesh>
      <hemisphereLight args={[c.hemi[0], c.hemi[1], c.hemi[2]]} />
      <primitive object={tgt} />
      <directionalLight target={tgt} position={[c.shadowC[0] + sd.x * 60, c.shadowC[1] + sd.y * 60, c.shadowC[2] + sd.z * 60]} intensity={c.sunI} color={c.sunCol} castShadow
        shadow-mapSize-width={4096} shadow-mapSize-height={4096} shadow-camera-left={-R} shadow-camera-right={R} shadow-camera-top={R} shadow-camera-bottom={-R}
        shadow-camera-near={1} shadow-camera-far={160} shadow-bias={-0.0003} shadow-normalBias={0.02} shadow-radius={2} />
      <mesh geometry={built.terrain} material={built.ground} receiveShadow />
      {built.grass.map((g, i) => <primitive key={i} object={g} />)}
      {built.flowers && <primitive object={built.flowers} />}
      {built.trees}
    </>
  );
};

export const Lab: React.FC<{ shot: Shot }> = ({ shot }) => {
  const { width, height } = useVideoConfig();
  return (
    <AbsoluteFill style={{ background: '#000' }}>
      <ThreeCanvas width={width} height={height} gl={{ antialias: true, preserveDrawingBuffer: true }} camera={{ fov: 60, position: [0, 1, 5] }}>
        <World shot={shot} />
      </ThreeCanvas>
    </AbsoluteFill>
  );
};
