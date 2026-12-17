// node tools/run-ts.mjs tools/cam_check.ts -> every frame where the camera (or a point 6 cm round it) is inside the set: under
// the ground or the sea, inside a tower, a house or the dory's hull. The picture audit tests only the cast, so a lens passing
// through a wall would never be caught there.
import { camAt, FPS, DURATION, CUTS, groundY, swell, boatAt, TOWER_A, TOWER_B, PLAIN_Y, TOWER, V3 } from '../src/cues';
import { doryHalfW } from '../src/lighthouse';
import { towerR } from '../src/lighthouse';

const inside = ([x, y, z]: V3, t: number): string | null => {
  if (y < groundY(x, z) + 0.15) return 'ground';
  if (y < swell(x, z, t) + 0.15) return 'sea';
  for (const [k, T0] of [['tower A', TOWER_A], ['tower B', TOWER_B]] as const) {
    const d = Math.hypot(x - T0[0], z - T0[2]), h = y - PLAIN_Y;
    if (h < TOWER.base && d < 6.4) return k + ' pedestal';
    if (h >= TOWER.base && h < TOWER.base + TOWER.h && d < towerR(h - TOWER.base) + 0.1) return k;
    if (h >= TOWER.base + TOWER.h && h < TOWER.base + TOWER.h + 8 && d < 4.0) return k + ' lantern';
  }
  // the dory, in its own frame
  const b = boatAt(t), dx = x - b.p[0], dz = z - b.p[2], c = Math.cos(b.yaw), s = Math.sin(b.yaw);
  const lx = c * dx - s * dz, lz = s * dx + c * dz, ly = y - b.p[1];
  if (Math.abs(lz) < 2.7 && ly < 1.0 && ly > -0.3 && Math.abs(lx) < doryHalfW(lz, Math.max(0, ly)) + 0.05) return 'dory';
  return null;
};
const R = 0.06, n = Math.round(DURATION * FPS), cuts = CUTS(), bad: { f: number; what: string; shot: number }[] = [];
for (let f = 0; f < n; f++) {
  const t = (f + 0.5) / FPS, { p } = camAt(t);
  for (const [dx, dy, dz] of [[0, 0, 0], [R, 0, 0], [-R, 0, 0], [0, R, 0], [0, -R, 0], [0, 0, R], [0, 0, -R]]) {
    const w = inside([p[0] + dx, p[1] + dy, p[2] + dz], t);
    if (w) { let shot = 1; for (let i = 0; i < cuts.length; i++) if (t >= cuts[i]) shot = i + 1; bad.push({ f, what: w, shot }); break; }
  }
}
for (const b of bad.slice(0, 20)) console.log(`S${b.shot} frame ${b.f}: ${b.what}`);
console.log(`${n} frames, ${bad.length} with the camera inside the set.${bad.length ? '' : ' CLEAN.'}`);
if (bad.length) process.exitCode = 1;
