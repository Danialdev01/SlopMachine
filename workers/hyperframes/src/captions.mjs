const glue = /^(?:a|an|at|for|in|its|of|on|the|to|with|dan|di|ke|yang|dengan)$/iu;

export function keywordIndex(text) {
    return Math.max(0, text.split(' ').findIndex(word => !glue.test(word)));
}

// Snap phrase changes to the speech activity in rendered PCM. Without word alignment,
// character counts approximate how much of that activity belongs to each phrase.
export function planCaptions(clip, settings, pcm) {
    const phrases = [];
    const width = settings.max_lines === 1 ? 18 : 32;
    const limit = settings.highlight === 'word' ? 1 : 3;
    const words = clip.text.trim().split(/\s+/u);
    for (let start = 0; start < words.length;) {
        let choice = words[start];
        let bestScore = -Infinity;
        let length = 1;
        for (let count = 1; count <= limit && start + count <= words.length; count++) {
            const last = words[start + count - 1];
            const candidate = words.slice(start, start + count).join(' ');
            if (count > 1 && Array.from(candidate).length > width) break;
            const pause = /[,.!?;:]$/u.test(last);
            const remaining = words.length - start - count;
            const score = count - (remaining && !pause && glue.test(last) ? 4 : 0)
                - (remaining === 1 && !pause ? 2 : 0);
            if (score > bestScore) {
                choice = candidate;
                length = count;
                bestScore = score;
            }
            if (pause) break;
        }
        phrases.push(choice);
        start += length;
    }

    const activeFrames = [];
    for (let frame = clip.start; frame < clip.stop; frame++) {
        let amplitude = 0;
        for (let sample = 0; sample < 1600; sample += 8) {
            amplitude += Math.abs(pcm.readInt16LE(frame * 3200 + sample * 2));
        }
        if (amplitude >= 200 * 96) activeFrames.push(frame);
    }

    const weights = phrases.map(text => Array.from(text.replace(/\s/gu, '')).length);
    const total = weights.reduce((sum, weight) => sum + weight, 0);
    let elapsed = 0;
    let start = clip.start;
    return phrases.map((text, group) => {
        elapsed += weights[group];
        const remaining = phrases.length - group - 1;
        const estimated = activeFrames[Math.floor(elapsed * activeFrames.length / total)]
            ?? clip.start + Math.round(elapsed * (clip.stop - clip.start) / total);
        const end = remaining ? Math.min(clip.stop - remaining, Math.max(start + 1, estimated)) : clip.stop;
        const cue = {scene: clip.i, group, start, end, text};
        start = end;
        return cue;
    });
}
