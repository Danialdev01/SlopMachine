// npx tsx tools/cam_check.ts  -> every frame where the camera (or a point 6 cm around it) is inside the set: earth, the fire
// step, the duckboards or a dressed piece (sandbags, posts, revetment, chests ...). The picture audit only tests the cast, so
// a lens craning through a wall was never caught.
import { camAt, FPS, DURATION, SHELL_T, CUTS } from '../src/cues';
import { obstruction } from '../src/trenchCollision';

const R = 0.06, bad: { f: number; at: number[]; shot: number }[] = [];
const n = Math.round(DURATION * FPS);
const cuts = CUTS();
for (let f = 0; f < n; f++) {
  const t = (f + 0.5) / FPS, { p } = camAt(t), broken = t >= SHELL_T;
  if (p[1] > 4) continue;   // aerials: nothing up there
  const probes = [[0, 0, 0], [R, 0, 0], [-R, 0, 0], [0, R, 0], [0, -R, 0], [0, 0, R], [0, 0, -R]];
  if (probes.some(([dx, dy, dz]) => obstruction(p[0] + dx, p[1] + dy, p[2] + dz, broken))) {
    let shot = 1; for (let i = 0; i < cuts.length; i++) if (t >= cuts[i]) shot = i + 1;
    bad.push({ f, at: p.map((v) => +v.toFixed(2)), shot });
  }
}
const byShot = new Map<number, number[]>();
for (const b of bad) byShot.set(b.shot, [...(byShot.get(b.shot) ?? []), b.f]);
for (const [s, fs] of byShot) console.log(`S${String(s).padStart(2, '0')} ${fs.length} frames ${fs[0]}..${fs[fs.length - 1]}  e.g. ${JSON.stringify(bad.find((b) => b.f === fs[0])!.at)}`);
console.log(`${n} frames, ${bad.length} with the camera inside the set.${bad.length ? '' : ' CLEAN.'}`);
