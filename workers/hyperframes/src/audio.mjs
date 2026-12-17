import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {rmSync} from 'node:fs';

export const TARGET = {lufs: -14, true_peak: -1, music_gap: [15, 19]};
const TOLERANCE = 1;

/** Integrated loudness, true peak and range of anything FFmpeg can read. */
export function measure(...input) {
    const run = spawnSync('ffmpeg', ['-nostdin', '-hide_banner', '-nostats', '-threads', '2', ...input, '-vn', '-af', 'ebur128=peak=true', '-f', 'null', '-'],
        {encoding: 'utf8', maxBuffer: 20000000});
    assert.equal(run.status, 0, 'Loudness measurement failed');
    const summary = run.stderr.slice(run.stderr.lastIndexOf('Summary:'));
    const read = label => {
        const found = summary.match(new RegExp(label + ':\\s+(-?[\\d.]+|-inf)'));
        assert(found, 'Loudness summary missing ' + label);
        return found[1] === '-inf' ? -120 : Number(found[1]);
    };
    return {lufs: read('I'), true_peak: read('Peak'), range: read('LRA')};
}

const raw = file => ['-f', 's16le', '-ar', '48000', '-ac', '1', '-i', file];

/** The export's audio settings. `master` tests its peaks through the same encoder. */
export const ENCODE = ['-c:a', 'aac', '-b:a', '192k'];

/** Raise or lower the whole voice track to the target. One gain for every clip keeps their balance. */
export function master(ff, source, target) {
    const before = measure(...raw(source));
    assert(before.lufs > -60, 'Narration is too quiet to master');
    // Short words have sharp peaks. Firm compression leaves room to reach the target under the limiter.
    const level = `volume=${(-18 - before.lufs).toFixed(2)}dB,acompressor=threshold=0.08:ratio=5:attack=2:release=90:knee=4`;
    let gain = 6;
    // Encoding adds peak level, by an amount that depends on the voice. Lower the limiter until the encoded peak fits.
    for (const limit of [.8, .7, .6, .5]) {
        let last = null;
        for (let pass = 0; pass < 10; pass++) {
            ff(...raw(source), '-af', `${level},volume=${gain.toFixed(2)}dB,alimiter=limit=${limit}:attack=2:release=60:level=disabled`, '-ar', '48000', '-ac', '1', '-f', 's16le', target);
            const {lufs} = measure(...raw(target));
            const error = TARGET.lufs - lufs;
            if (Math.abs(error) <= .3) break;
            // Near the limiter each decibel of gain adds less loudness, so step by what the last one achieved.
            const slope = last && gain !== last.gain ? (lufs - last.lufs) / (gain - last.gain) : 1;
            last = {gain, lufs};
            gain = Math.min(36, gain + error / Math.min(1, Math.max(.2, slope)));
        }
        ff(...raw(target), ...ENCODE, target + '.m4a');
        const {true_peak} = measure('-i', target + '.m4a');
        rmSync(target + '.m4a');
        if (true_peak <= TARGET.true_peak - .2) return;
    }
}

/**
 * The delivery rule: voice near -14 LUFS, true peak under -1 dBTP and any music bed 15 to 19 LU below
 * the voice. `music` is the bed's own loudness, or null when the piece has none.
 */
export function checkMix(voice, music = null) {
    assert(Math.abs(voice.lufs - TARGET.lufs) <= TOLERANCE, `Voice measures ${voice.lufs} LUFS, expected ${TARGET.lufs}`);
    assert(voice.true_peak <= TARGET.true_peak, `True peak measures ${voice.true_peak} dBTP`);
    const gap = music === null ? null : Math.round((voice.lufs - music) * 10) / 10;
    assert(gap === null || (gap >= TARGET.music_gap[0] && gap <= TARGET.music_gap[1]), `Music sits ${gap} LU below the voice, expected 15 to 19`);
    return {...voice, music_gap: gap};
}
