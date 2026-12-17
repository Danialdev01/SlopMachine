// The cast, in the locked look (one body plan, costume changes only).
// Hero marker: the sailor's yellow sou'wester. Nobody else wears yellow.
import { CharSpec } from './draw';

const BASE = { eyes: 'half', mouth: 'line', brow: 0, armL: 0.3, armR: 0.3, legL: 0.05, legR: -0.05, bendL: 20, bendR: 20 } as const;

// the sailor: a dory fisherman, yellow oilskin smock and sou'wester over a navy jersey, dark wool trousers, sea boots,
// a big brown mustache; a squircle head tipped a little
export const SAILOR: CharSpec = {
  ...BASE, coat: '#E9B52C', trousers: '#2E3440', accent: '#26304A', outfit: 'oilskin', hat: 'souwester', hatCol: '#F0B82A',
  boots: true, headShape: 'squircle', headTilt: 0.05, bodyShape: 'barrel', mustache: true, beard: '#6A4128', beardStyle: 'stache',
};
// the keeper on the gallery: a dark-blue service coat with brass buttons, a peaked cap; grey mustache
export const KEEPER: CharSpec = {
  ...BASE, coat: '#202A46', trousers: '#202A46', accent: '#C9A23A', outfit: 'uniform', hat: 'peaked', hatCol: '#1A2036',
  boots: true, headShape: 'egg', headTilt: -0.04, bodyShape: 'bean', mustache: true, beard: '#9A9A98', beardStyle: 'stache',
};
