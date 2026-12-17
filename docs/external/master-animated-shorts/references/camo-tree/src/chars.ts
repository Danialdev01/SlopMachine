// The cast of "The Tree That Watched Back", in the locked look. Period kit from the 1916 references (IWM, museum uniforms).
// Hero marker: the horizon-blue Adrian helmet with the bullet hole in it (from shot 2 on) and the black walrus mustache.
import { CharSpec } from './draw';

const BASE = { eyes: 'half', mouth: 'line', brow: 0, armL: 0.3, armR: 0.3, legL: 0.05, legR: -0.05, bendL: 20, bendR: 20 } as const;
export const HORIZON = '#7F95B2';

// the scout: a wide bean head, the walrus mustache, horizon blue from helmet to puttees
export const SCOUT: CharSpec = {
  ...BASE, coat: HORIZON, trousers: '#71869F', accent: '#D9A93A', outfit: 'poilu', puttees: '#6E829C',
  hat: 'adrian', hatCol: '#7C8DA6', hairStyle: 'slick', hairCol: '#231B18', mustache: true,
  headShape: 'bean', headTilt: 0.05, bodyShape: 'barrel',
};
export const SCOUT_HOLED: CharSpec = { ...SCOUT, dent: true };
export const SCOUT_BARE: CharSpec = { ...SCOUT, hat: 'none' };

// his mate: older, a grey beard, the same kit, a forage cap (calot) instead of the helmet at night
export const MATE: CharSpec = {
  ...BASE, coat: '#74889F', trousers: '#6A7C92', accent: '#D9A93A', outfit: 'poilu', puttees: '#65788F',
  hat: 'adrian', hatCol: '#74859C', beard: '#8A8580', headShape: 'squircle', headTilt: -0.05, bodyShape: 'bell',
};
export const MATE_CAP: CharSpec = { ...MATE, hat: 'cap', hatCol: '#5E7090' };

// the sniper: an egg head, upturned waxed mustache, field grey and the coal-scuttle helmet, tall boots
export const SNIPER: CharSpec = {
  ...BASE, coat: '#7A7D6A', trousers: '#5E6156', accent: '#9A9A8A', outfit: 'feldgrau', boots: true,
  hat: 'stahlhelm', hatCol: '#6C7163', mustache: true, headShape: 'egg', headTilt: -0.06, bodyShape: 'barrel', brow: 0.2,
};

// the other side's cooks and gunners: recoloured copies
export const COOK: CharSpec = { ...SNIPER, hat: 'cap', hatCol: '#5A5E52', headShape: 'round', headTilt: 0.04, mustache: false, beard: '#5A4A3A', bodyShape: 'bell', coat: '#7E816E' };
export const GUNNER: CharSpec = { ...SNIPER, hat: 'cap', hatCol: '#4E5248', headShape: 'squircle', headTilt: -0.03, mustache: false, coat: '#73766A' };
