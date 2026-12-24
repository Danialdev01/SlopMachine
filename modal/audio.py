"""Voice and mix. Every sound is a 48 kHz float array. Each kind returns {files, result} with files in `out`."""

import difflib
import json
import re
import subprocess
from pathlib import Path

import numpy as np

from bundles import Wrong
from studio import read_json

RATE = 48000
SILENCE = -50.0  # dBFS. Higher would cut quiet last words
CAP = 0.12  # longest silence that is not a planned pause
LOUDNESS, PEAK = -14.0, -2.0  # LUFS and dBTP
UNDER_VOICE, DUCK, DIP = 14.0, 3.0, 18.0  # music: LU below the voice, dB while somebody speaks, dB in a dip


def db(value: float) -> float:
    return 20 * float(np.log10(max(value, 1e-9)))


def gain(decibels):
    return 10 ** (np.asarray(decibels) / 20)


def decode(path: Path, channels: int) -> np.ndarray:
    """Samples as an array of shape (n, channels)."""
    done = subprocess.run(["ffmpeg", "-loglevel", "error", "-i", str(path), "-map", "0:a:0", "-f", "f32le", "-ac", str(channels), "-ar", str(RATE), "-"], capture_output=True, timeout=120, stdin=subprocess.DEVNULL)
    if done.returncode or not done.stdout:
        raise Wrong(f"{path.name} is not a sound file that can be read")
    return np.frombuffer(done.stdout, np.float32).reshape(-1, channels).copy()


def encode(sound: np.ndarray, path: Path, *options) -> Path:
    """Write an array through ffmpeg. `options` can hold a filter or a codec."""
    done = subprocess.run(["ffmpeg", "-y", "-loglevel", "error", "-f", "f32le", "-ac", str(sound.shape[1]), "-ar", str(RATE), "-i", "-", *options, str(path)],
                          input=sound.astype(np.float32).tobytes(), capture_output=True, timeout=300)
    if done.returncode:
        raise RuntimeError(f"ffmpeg failed: {done.stderr.decode(errors='replace').strip()[-300:]}")
    return path


def measure(source) -> tuple:
    """Integrated loudness in LUFS and true peak in dBTP, of a file or an array. Silence gives -70 or less."""
    command, data = ["ffmpeg", "-nostats", "-hide_banner"], None
    if isinstance(source, np.ndarray):
        if len(source) < RATE * 0.5:  # the meter needs 0.4 s
            source = np.vstack([source, np.zeros((RATE // 2, source.shape[1]), np.float32)])
        command += ["-f", "f32le", "-ac", str(source.shape[1]), "-ar", str(RATE), "-i", "-"]
        data = source.astype(np.float32).tobytes()
    else:
        command += ["-i", str(source)]
    done = subprocess.run([*command, "-map", "0:a:0", "-af", "ebur128=peak=true", "-f", "null", "-"], input=data or b"", capture_output=True, timeout=300)
    text = done.stderr.decode(errors="replace").rsplit("Summary:", 1)
    loud, peak = re.search(r"I:\s+(-?[\d.]+|-inf|nan) LUFS", text[-1]), re.search(r"Peak:\s+(-?[\d.]+|-inf|nan) dBFS", text[-1])
    if done.returncode or len(text) < 2 or not loud or not peak:
        raise RuntimeError("ffmpeg could not measure the loudness")
    number = lambda found: float(found[1]) if found[1] not in ("-inf", "nan") else -120.0
    return number(loud), number(peak)


def level_checks(loudness: float, peak: float) -> list:
    return [{"name": "loudness", "ok": abs(loudness - LOUDNESS) <= 0.5, "text": f"{loudness:.1f} LUFS, target {LOUDNESS:.0f} ± 0.5"},
            {"name": "true peak", "ok": peak <= PEAK, "text": f"{peak:.1f} dBTP, at most {PEAK:.0f}"}]


def blocks(sound: np.ndarray, size: int, how) -> np.ndarray:
    """One number per block of `size` samples, over all channels."""
    count = -(-len(sound) // size)
    padded = np.zeros((count * size, sound.shape[1]), np.float32)
    padded[:len(sound)] = sound
    return how(padded.reshape(count, -1))


rms = lambda x: np.sqrt(np.mean(x.astype(np.float64) ** 2, axis=1))
top = lambda x: np.max(np.abs(x), axis=1)


# ---------------------------------------------------------------- voice

def plain(word: str) -> str:
    return re.sub(r"[^\w]", "", word.lower().replace("_", ""))


def spoken(alignment: dict) -> list:
    """Words of the take as (text, start, end) from ElevenLabs' times per character."""
    alignment = alignment.get("alignment") or alignment
    pick = lambda *names: next((alignment[name] for name in names if isinstance(alignment.get(name), list)), None)
    letters = pick("characters")
    starts, ends = pick("character_start_times_seconds", "characterStartTimesSeconds"), pick("character_end_times_seconds", "characterEndTimesSeconds")
    if not letters or not starts or not ends or not len(letters) == len(starts) == len(ends):
        raise Wrong("alignment.json does not hold a time for every character")
    words, open_word, tag = [], None, None
    for letter, start, end in zip(letters, starts, ends):
        if tag is None and letter in "[<":
            tag = {"[": "]", "<": ">"}[letter]  # directions for the speaker, like [whispers], are not spoken
        if tag is not None or letter.isspace():
            open_word = None
            tag = None if letter == tag else tag
            continue
        if open_word is None:
            open_word = ["", float(start), float(end)]
            words.append(open_word)
        open_word[0] += letter
        open_word[2] = float(end)
    return words


def align(lines: list, heard: list) -> list:
    """The script's words with their times in the take."""
    script = [{"w": word, "line": line["id"]} for line in lines for word in line["text"].split()]
    if not script:
        raise Wrong("The script has no words")
    ours, theirs = [plain(word["w"]) or word["w"] for word in script], [plain(word[0]) or word[0] for word in heard]
    for block in difflib.SequenceMatcher(None, ours, theirs, autojunk=False).get_matching_blocks():
        for k in range(block.size):
            _, script[block.a + k]["t0"], script[block.a + k]["t1"] = heard[block.b + k]
    missing = [word["w"] for word in script if "t0" not in word and plain(word["w"])]
    if missing:
        raise Wrong(f"The take does not match the script. Not found: {', '.join(missing[:8])}")
    before = 0.0
    for i, word in enumerate(script):  # a lone dash is a word to the engine, but nobody says it
        if "t0" not in word:
            word["t0"] = word["t1"] = before
        before = word["t1"]
    return script


def quiet_runs(sound: np.ndarray) -> list:
    """Silent stretches as [start, end) in samples."""
    hop = RATE // 200
    silent = np.concatenate([[False], blocks(sound, hop, rms) < gain(SILENCE), [False]])
    edges = np.flatnonzero(np.diff(silent.astype(int)))
    return [[a * hop, min(b * hop, len(sound))] for a, b in edges.reshape(-1, 2)]


def voice(folder: Path, input: dict, out: Path) -> dict:
    take, alignment = folder / "take.mp3", read_json(folder / "alignment.json")
    if not take.is_file() or not isinstance(alignment, dict):
        raise Wrong("The bundle needs take.mp3 and alignment.json")
    sound = decode(take, 1)
    words = align(input["lines"], spoken(alignment))
    pauses = {pause["word"]: pause["seconds"] for pause in input["pauses"]}
    if any(word >= len(words) for word in pauses):
        raise Wrong(f"A pause names a word that does not exist. The script has {len(words)} words")

    runs = quiet_runs(sound)
    first = runs[0][1] if runs and runs[0][0] == 0 else 0
    last = runs[-1][0] if runs and runs[-1][1] >= len(sound) and runs[-1][0] > 0 else len(sound)
    if last - first < RATE // 5:
        raise Wrong("The take is silent")
    first, last = max(0, first - RATE // 50), min(len(sound), last + RATE // 20)
    gaps = [[a, b, None] for a, b in runs if a > first and b < last]
    for word in words:  # ElevenLabs counts the silence around a word as part of it
        for a, b in runs:
            a, b = a / RATE, b / RATE
            if word["t0"] < a < word["t1"] <= b + 0.03:
                word["t1"] = a
            if a - 0.03 <= word["t0"] < b < word["t1"]:
                word["t0"] = b
    for index, seconds in pauses.items():
        if index == 0:
            continue  # nothing comes before the first word
        low, high = words[index - 1]["t1"] - 0.15, words[index]["t0"] + 0.15
        near = [(min(b, high * RATE) - max(a, low * RATE), gap) for gap in gaps for a, b in [gap[:2]] if gap[2] is None]
        overlap, gap = max(near, key=lambda pair: pair[0], default=(0, None))
        if overlap > 0:
            gap[2] = seconds
        else:  # no silence there: cut at the quietest moment between the two words
            a = int(max(first, min((words[index - 1]["t0"] + words[index - 1]["t1"]) / 2, words[index]["t0"] - 0.03) * RATE))
            b = int(min(last, max(words[index]["t0"] + 0.02, a / RATE + 0.02) * RATE))
            size = RATE // 200
            at = a + (int(np.argmin(blocks(sound[a:b], size, rms))) * size + size // 2)
            gaps.append([at, at, seconds])
            words[index - 1]["t1"] = min(words[index - 1]["t1"], at / RATE)
            words[index]["t0"] = max(words[index]["t0"], (at + 1) / RATE)
    gaps.sort(key=lambda gap: gap[0])

    # One speed for the whole voice, so that the words and all silences together reach the wanted rate.
    speech = last - first - sum(b - a for a, b, _ in gaps)
    length = lambda speed: speech / speed + sum(min((b - a) / speed, CAP * RATE) if planned is None else planned * RATE for a, b, planned in gaps)
    target, slow, fast = len(words) * 60 / input["wordsPerMinute"] * RATE, 0.8, 1.35
    for _ in range(40):
        speed = (slow + fast) / 2
        slow, fast = (speed, fast) if length(speed) > target else (slow, speed)

    pieces, here, size = [], first, 0
    source, edited = [], []  # the same moments in the take and in the edited sound
    fade = np.linspace(0, 1, RATE // 100, dtype=np.float32)[:, None]

    def add(piece, a, b, soft_start, soft_end):
        nonlocal size
        piece = piece.copy()
        n = min(len(fade), len(piece))
        if soft_start and n:
            piece[:n] *= fade[:n]
        if soft_end and n:
            piece[-n:] *= fade[:n][::-1]
        pieces.append(piece)
        source.extend([a + 1e-3, b])
        edited.extend([size, size + len(piece)])
        size += len(piece)

    cut = False
    for a, b, planned in gaps:
        wanted = round((min((b - a) / speed, CAP * RATE) if planned is None else planned * RATE) * speed)
        if wanted == b - a:
            continue
        # Keep the ends of the silence, so quiet starts and ends of words stay whole.
        keep = min(b - a, wanted)
        left = keep // 2
        add(sound[here:a + left], here, a + left, cut, True)
        if wanted > keep:
            blank = np.zeros((wanted - keep, 1), np.float32)
            pieces.append(blank)
            size += len(blank)
        here, cut = b - (keep - left), True
    add(sound[here:last], here, last, cut, False)
    done = np.vstack(pieces)

    raw = encode(done, out / "raw.wav", "-af", f"atempo={speed:.6f}", "-c:a", "pcm_f32le")
    final = decode(raw, 1)
    scale = len(final) / len(done)
    move = lambda seconds: float(np.interp(seconds * RATE, source, edited)) * scale / RATE
    duration, clock, timeline = len(final) / RATE, 0.0, []
    for i, word in enumerate(words):
        t0 = min(max(move(word["t0"]), clock), duration)
        clock = min(max(move(word["t1"]), t0), duration)
        timeline.append({"i": i, "w": word["w"], "t0": round(t0, 3), "t1": round(clock, 3), "line": word["line"]})

    level = lambda part: db(float(np.sqrt(np.mean(part.astype(np.float64) ** 2)))) if len(part) else -120.0
    odd = []
    for line in input["lines"]:
        times = [word for word in timeline if word["line"] == line["id"]]
        if times:
            off = level(final[int(times[0]["t0"] * RATE):int(times[-1]["t1"] * RATE)]) - level(final)
            if off < -6 or off > 4:
                odd.append(f"{line['id']} is {abs(off):.0f} dB {'louder' if off > 0 else 'quieter'} than the rest")
    rate = len(words) * 60 / duration
    checks = [{"name": "level", "ok": not odd, "text": "; ".join(odd) or "All sentences are about equally loud"},
              {"name": "rate", "ok": abs(rate - input["wordsPerMinute"]) <= 10, "text": f"{rate:.0f} words a minute, target {input['wordsPerMinute']:.0f}, speed changed by {speed:.2f}"}]

    encode(final, out / "vo.wav", "-c:a", "pcm_s16le")
    encode(final, out / "vo.mp3", "-c:a", "libmp3lame", "-b:a", "160k")
    lines = [{"id": line["id"], "text": line["text"]} for line in input["lines"]]
    (out / "timeline.json").write_text(json.dumps({"dur": round(duration, 3), "lines": lines, "words": timeline}, ensure_ascii=False, indent=1))
    return {"files": [out / "vo.wav", out / "vo.mp3", out / "timeline.json"],
            "result": {"duration": round(duration, 3), "wordsPerMinute": round(rate, 1), "speed": round(speed, 4), "checks": checks}}


# ---------------------------------------------------------------- mix

def smooth(values: np.ndarray, width: int) -> np.ndarray:
    """Moving average that keeps the ends."""
    padded = np.pad(values, width // 2, mode="edge")
    return np.convolve(padded, np.ones(width) / width, "valid")[:len(values)]


def spread(values: np.ndarray, size: int, count: int) -> np.ndarray:
    """One value per block to one value per sample."""
    return np.interp(np.arange(count), np.arange(len(values)) * size + size / 2, values)[:, None].astype(np.float32)


def soft_edges(sound: np.ndarray, seconds: float) -> np.ndarray:
    n = min(round(seconds * RATE), len(sound) // 2)
    if n:
        ramp = np.linspace(0, 1, n, dtype=np.float32)[:, None]
        sound[:n] *= ramp
        sound[-n:] *= ramp[::-1]
    return sound


def repeat(sound: np.ndarray, count: int, overlap: float) -> np.ndarray:
    """Exactly `count` samples: cut, or repeated with a crossfade."""
    cross = min(round(overlap * RATE), len(sound) // 3)
    while len(sound) < count:
        ramp = np.linspace(0, 1, cross, dtype=np.float32)[:, None]
        joined = sound[-cross:] * (1 - ramp) + sound[:cross] * ramp
        sound = np.vstack([sound[:-cross], joined, sound[cross:]])
    return sound[:count].copy()


def limit(sound: np.ndarray, ceiling: float) -> np.ndarray:
    """Keep the true peak under `ceiling` dB. The gain falls a few milliseconds before a peak, so nothing clips."""
    size = RATE // 1000
    done = subprocess.run(["ffmpeg", "-loglevel", "error", "-f", "f32le", "-ac", "2", "-ar", str(RATE), "-i", "-", "-af", f"aresample={RATE * 4}", "-f", "f32le", "-"],
                          input=sound.astype(np.float32).tobytes(), capture_output=True, timeout=300, check=True)
    peaks = blocks(np.frombuffer(done.stdout, np.float32).reshape(-1, 2), size * 4, top)
    peaks = np.pad(peaks, (0, max(0, -(-len(sound) // size) - len(peaks))), mode="edge")[:-(-len(sound) // size)]
    need = np.minimum(1, gain(ceiling) / np.maximum(peaks, 1e-9))
    lowest = np.lib.stride_tricks.sliding_window_view(np.pad(need, 6, mode="edge"), 13).min(axis=1)
    return sound * spread(smooth(lowest, 9), size, len(sound))


def master(sound: np.ndarray, out: Path) -> tuple:
    """Bring the sum to the target loudness and peak. Returns (loudness, peak) of the written file."""
    boost, ceiling = LOUDNESS - measure(sound)[0], PEAK - 0.4
    for _ in range(6):
        encode(limit(sound * gain(boost).astype(np.float32), ceiling), out, "-c:a", "pcm_s24le")
        loudness, peak = measure(out)
        if abs(loudness - LOUDNESS) <= 0.1 and peak <= PEAK:
            break
        boost += LOUDNESS - loudness
        ceiling -= max(0, peak - PEAK)
    return loudness, peak


def inside(folder: Path, name: str) -> Path:
    path = (folder / name).resolve()
    if not path.is_relative_to(folder.resolve()) or not path.is_file():
        path = (folder / "sfx" / name).resolve()
    if not path.is_relative_to(folder.resolve()) or not path.is_file():
        raise Wrong(f"The sound file {name[:80]} is missing")
    return path


def mix(folder: Path, input: dict, out: Path) -> dict:
    plan, timeline = read_json(folder / "sound.json"), read_json(folder / "timeline.json")
    for name, found in (("sound.json", plan), ("timeline.json", timeline), ("vo.wav", (folder / "vo.wav").is_file()), ("music.mp3", (folder / "music.mp3").is_file())):
        if not found:
            raise Wrong(f"{name} is missing or damaged")
    try:
        words, score, cues = [(float(w["t0"]), float(w["t1"])) for w in timeline["words"]], plan["music"], plan["cues"]
        start = float(score.get("startAt") or 0)
        dips = [(words[at(dip["word"])][0], float(dip["seconds"])) for dip in score.get("dips") or []]
        cues = [{"file": str(c["file"]), "time": words[at(c["word"])][0], "kind": c["kind"], "db": float(c["db"]), "seconds": c.get("seconds") and float(c["seconds"])} for c in cues]
    except (KeyError, IndexError, TypeError, ValueError, AttributeError) as problem:
        raise Wrong(f"sound.json does not fit the timeline ({type(problem).__name__}: {problem})") from problem

    count = round(input["duration"] * RATE)
    spoken_part = decode(folder / "vo.wav", 2)
    if len(spoken_part) > count + RATE // 10:
        raise Wrong(f"The voice is {len(spoken_part) / RATE:.1f} s long, the film only {input['duration']:.1f} s")
    talk = np.zeros((count, 2), np.float32)
    talk[:min(count, len(spoken_part))] = spoken_part[:count]
    talk_loudness, _ = measure(talk)
    if talk_loudness < -60:
        raise Wrong("The voice is silent")
    block = RATE // 100
    levels, heads = blocks(talk, block, rms), blocks(talk, block, top)
    speaking = levels > gain(SILENCE)
    talk_rms, talk_peak = float(np.sqrt(np.mean(levels[speaking] ** 2))), float(np.percentile(heads[speaking], 99))

    # Music: from its start point, lower while somebody speaks, almost away in the dips, 14 LU below the voice.
    music = decode(folder / "music.mp3", 2)
    from_start = music[round(start * RATE):]
    music = soft_edges(repeat(from_start if len(from_start) > RATE else music, count, 1.0), 0.02)
    tail = min(count, round(0.8 * RATE))
    music[-tail:] *= np.linspace(1, 0, tail, dtype=np.float32)[:, None]
    ducked = smooth(np.clip((20 * np.log10(np.maximum(levels, 1e-9)) - db(talk_rms) + 25) / 15, 0, 1), 31) * -DUCK
    times, hole = np.arange(len(levels)) * 0.01, np.zeros(len(levels))
    for begin, seconds in dips:
        hole = np.minimum(hole, np.where((times >= begin - 0.05) & (times < begin + seconds), -DIP, 0))
    curve = ducked + smooth(hole, 7)
    music *= spread(gain(curve), block, count)
    music_loudness, _ = measure(music)
    if music_loudness < -65:
        raise Wrong("The music is silent from the chosen start")
    music *= np.float32(gain(talk_loudness - UNDER_VOICE - music_loudness))
    under, _ = measure(music)

    effects, loudest, early, late, hashes = np.zeros((count, 2), np.float32), -120.0, 0, 0.0, {}
    for cue in cues:
        path = inside(folder, cue["file"])
        sound = decode(path, 2)
        hashes.setdefault(hash(sound.tobytes()), []).append(cue["file"])
        head = float(np.max(np.abs(sound)))
        if head < 1e-5:
            raise Wrong(f"The sound file {cue['file'][:80]} is silent")
        if cue["kind"] == "bed":
            seconds = cue["seconds"] or len(sound) / RATE
            sound = soft_edges(repeat(sound, max(1, min(round(seconds * RATE), count)), 0.3), min(0.4, seconds / 4))
            parts = blocks(sound, block, rms)
            sound *= np.float32(talk_rms * gain(cue["db"]) / max(1e-9, float(np.sqrt(np.mean(parts ** 2)))))
            begin = round(cue["time"] * RATE)
        else:
            highest = int(np.argmax(np.max(np.abs(sound), axis=1)))
            if cue["seconds"]:
                a = max(0, highest - round(cue["seconds"] * RATE / 2)) if cue["kind"] == "whoosh" else 0
                sound, highest = sound[a:max(a + round(cue["seconds"] * RATE), highest + RATE // 20)], highest - a
            sound = soft_edges(sound, 0.008)
            highest = int(np.argmax(np.max(np.abs(sound), axis=1)))
            sound *= np.float32(talk_peak * gain(cue["db"]) / max(1e-9, float(np.max(np.abs(sound)))))
            begin = round(cue["time"] * RATE) - highest
            late = max(late, abs((max(begin, 0) + highest + min(begin, 0)) / RATE - cue["time"]))
        # Nothing may startle: no cue is louder than the loudest moments of the voice.
        sound *= np.float32(min(1.0, talk_peak / max(1e-9, float(np.max(np.abs(sound))))))
        loudest = max(loudest, db(float(np.max(np.abs(sound)))))
        early += cue["time"] < 5.5
        a, b = max(0, begin), min(count, begin + len(sound))
        if b > a:
            effects[a:b] += sound[a - begin:b - begin]

    path = out / "mix.wav"
    loudness, peak = master(talk + music + effects, path)
    length = len(decode(path, 1)) / RATE
    first = round(min(5.5, input["duration"]) * RATE)
    hook = measure(effects[:first])[0] - measure(talk[:first])[0]
    twice = [", ".join(sorted(names)) for names in hashes.values() if len(names) > 1]
    checks = [
        *level_checks(loudness, peak),
        {"name": "music level", "ok": abs(talk_loudness - under - UNDER_VOICE) <= 1, "text": f"{talk_loudness - under:.1f} LU below the voice, target 13 to 15"},
        {"name": "effects at the start", "ok": early > 0 and hook >= -9, "text": f"{-hook:.0f} LU below the voice in the first 5.5 s, target about 5 to 6" if early else "No effect in the first 5.5 s"},
        {"name": "effects per second", "ok": len(cues) / input["duration"] >= 0.4, "text": f"{len(cues) / input['duration']:.1f}, target about 1"},
        {"name": "loudest effect", "ok": loudest <= db(talk_peak) + 0.1, "text": f"{loudest - db(talk_peak):.1f} dB against the voice's peaks, at most 0" if cues else "No effects"},
        {"name": "timing", "ok": late <= 0.03, "text": f"Every effect is within {late * 1000:.0f} ms of its word"},
        {"name": "repeated effects", "ok": not twice, "text": "Used more than once: " + "; ".join(twice) if twice else "None"},
        {"name": "length", "ok": abs(length - input["duration"]) <= 0.02, "text": f"{length:.2f} s, film {input['duration']:.2f} s"},
    ]
    return {"files": [path], "result": {"loudness": loudness, "peak": peak, "checks": checks}}


def at(word) -> int:
    """A word index. Negative numbers would silently count from the end."""
    if not isinstance(word, int) or word < 0:
        raise ValueError(f"{word!r} is not a word number")
    return word
