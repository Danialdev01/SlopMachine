/** Shot and word timing. Pure functions, shared by the worker and the tests. */
export const LEAD = .12, GAP = .1, TAIL = .7, MIN_SHOT = 1.2;

export const tokens = line => String(line).trim().split(/\s+/u).filter(Boolean);
/** What a caption shows for one word: quotes and closing punctuation are dropped. */
export const shown = word => word.replace(/["“”«»()[\]]/gu, '').replace(/[.,!?:;…—–-]+$/u, '');

/** Share a spoken span between words by length. Closing punctuation earns a short pause. */
export function spread(line, start, end) {
    const list = tokens(line);
    const weight = list.map(w => 1.6 + Array.from(shown(w)).length + (/[.!?…]$/u.test(w) ? 2.2 : /[,;:]$/u.test(w) ? 1.2 : 0));
    const total = weight.reduce((a, b) => a + b, 0) || 1;
    let at = start;
    return list.map((w, i) => {
        const s = at;
        at += (end - start) * weight[i] / total;
        return {w: shown(w), s, e: at};
    });
}

/**
 * Lay lines end to end. `spoken[i]` is the seconds of sound for shot i, or null to estimate from the
 * text at `pace` words a minute.
 */
export function layout(shots, spoken = [], pace = 205) {
    let t = 0;
    const out = [];
    shots.forEach((shot, i) => {
        const count = tokens(shot.line).length;
        const sound = spoken[i] ?? Math.max(.6, count * 60 / pace);
        const lead = i === 0 ? LEAD : .04;
        const last = i === shots.length - 1;
        const length = Math.max(MIN_SHOT, lead + sound + (last ? TAIL : GAP));
        const s = t + lead;
        out.push({shot: i, start: t, end: t + length, voice: s, words: spread(shot.line, s, s + sound)});
        t += length;
    });
    return {shots: out, duration: t};
}

/** Snap shot edges to frames, so every shot owns whole frames. */
export function frames(timeline, fps) {
    const shots = timeline.shots.map(s => ({...s, from: Math.round(s.start * fps), to: Math.round(s.end * fps)}));
    return {...timeline, shots, total: shots.at(-1).to};
}

/** First and last loud moment of 16-bit mono sound, in samples. Walks outwards so soft consonants stay. */
export function active(pcm, rate, floor = 260) {
    const size = Math.floor(rate / 100), count = Math.floor(pcm.length / 2 / size);
    const loud = i => {
        let sum = 0;
        for (let k = 0; k < size; k++) sum += Math.abs(pcm.readInt16LE((i * size + k) * 2));
        return sum / size > floor;
    };
    let a = 0, b = count - 1;
    while (a < count && !loud(a)) a++;
    while (b > a && !loud(b)) b--;
    if (a >= count) return null;
    return [Math.max(0, a - 4) * size, Math.min(count, b + 8) * size];
}
