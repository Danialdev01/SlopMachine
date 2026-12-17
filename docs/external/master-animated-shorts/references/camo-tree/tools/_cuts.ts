import { CUTS_T, DURATION, FPS } from '../src/cues';
const c = CUTS_T(); const out = [];
for (let i = 0; i < c.length; i++) { const a = c[i], b = i + 1 < c.length ? c[i + 1] : DURATION; out.push(`${i + 1}: ${a.toFixed(2)}-${b.toFixed(2)} mid ${Math.round((a + b) / 2 * FPS)} late ${Math.round((b - 0.15) * FPS)}`); }
console.log(out.join('\n')); console.log('frames', Math.round(DURATION * FPS));
