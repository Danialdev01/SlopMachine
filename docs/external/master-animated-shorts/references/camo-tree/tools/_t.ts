import { T, SHELLS } from '../src/cues';
console.log(SHELLS().map(x => Math.round((x + 0.15) * 30)).join(' '), Math.round(T.exist * 30), Math.round(T.armies * 30));
