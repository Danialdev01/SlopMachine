// node tools/run-ts.mjs tools/overlap_check.ts -> every frame, every actor's FILTERED pose (castLook, what the picture renders):
// feet on a real floor, and the body's outline (boots, torso, head at three widths) clear of the solid set. Run it after the
// picture audit (tools/audit.mjs), which catches arms and held props; this one catches feet with no floor under them.
import { castLook } from '../src/lookmotion';
import { camAt, DURATION, FPS, boatAt, boatPt, FLOOR_Y, GALLERY_DECK, TOWER_B, groundY } from '../src/cues';
import { doryHalfW, THWARTS } from '../src/lighthouse';

const bad = new Map<string, number[]>(), frames = Math.round(DURATION * FPS);
const issue = (label: string, f: number) => { if (!bad.has(label)) bad.set(label, []); bad.get(label)!.push(f); };
let samples = 0;
for (let f = 0; f < frames; f++) {
  const t = f / FPS, cam = camAt(t).p;
  for (const a of castLook(t, cam)) {
    samples++; const [x, y, z] = a.pos;
    const yaw = Math.atan2(cam[0] - x, cam[2] - z), ux = Math.cos(yaw), uz = -Math.sin(yaw);
    if (a.deck === 'boat') {
      const b = boatAt(t), c = Math.cos(b.yaw), s = Math.sin(b.yaw), dx = x - b.p[0], dz = z - b.p[2];
      const lx = c * dx - s * dz, lz = s * dx + c * dz;
      const floor = boatPt(t, [lx, FLOOR_Y, lz])[1];
      if (Math.abs(y - floor) > 0.012) issue(a.id + ' / feet off the floorboards', f);
      // the body against the hull sides (half-thickness 0.15 m) and the thwarts
      for (const [lo, hi, w] of [[0.02, 0.44, 0.12], [0.44, 1.16, 0.17], [1.16, 1.78, 0.19]]) for (const k of [-1, -0.5, 0, 0.5, 1]) {
        const px = lx + k * w * (c * ux - s * uz), pz = lz + k * w * (s * ux + c * uz);
        for (const hy of [lo, hi]) if (hy < 0.9 && Math.abs(px) + 0.02 > doryHalfW(pz, FLOOR_Y + hy)) issue(a.id + ' / through the hull', f);
        for (const tz of THWARTS) if (Math.abs(pz - tz) < 0.12 + 0.15 && lo < 0.44) issue(a.id + ' / thwart ' + tz, f);
      }
    } else if (a.deck === 'gallery') {
      if (Math.abs(y - GALLERY_DECK) > 0.012) issue(a.id + ' / feet off the gallery', f);
      const r = Math.hypot(x - TOWER_B[0], z - TOWER_B[2]);
      if (r < 2.15 + 0.15 || r > 3.75 - 0.15) issue(a.id + ' / against the lantern or the rail', f);
    } else if (Math.abs(y - groundY(x, z)) > 0.012) issue(a.id + ' / feet off the ground', f);
  }
}
for (const [label, fs] of bad) console.error(label + ' at frame ' + fs[0] + '..' + fs[fs.length - 1] + ' (' + fs.length + ')');
console.log(frames + ' frames, ' + samples + ' actor poses. ' + (bad.size ? bad.size + ' failures.' : 'CLEAN.'));
if (bad.size) process.exitCode = 1;
