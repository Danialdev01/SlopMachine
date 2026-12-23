"""Voice and mix with real ffmpeg and generated tones."""

import json

import numpy as np
import pytest

import audio
from audio import RATE, Wrong

pytestmark = pytest.mark.usefixtures("ffmpeg")
LINES = [{"id": "l1", "text": "A keeper climbed down."}, {"id": "l2", "text": "The train – was coming!"}]


def tone(seconds, pitch=220, level=0.2):
    t = np.arange(round(seconds * RATE)) / RATE
    sound = level * np.sin(2 * np.pi * pitch * t)
    edge = min(len(t) // 2, RATE // 500)
    sound[:edge] *= np.linspace(0, 1, edge)
    sound[len(t) - edge:] *= np.linspace(1, 0, edge)
    return sound[:, None].astype(np.float32)


def silence(seconds):
    return np.zeros((round(seconds * RATE), 1), np.float32)


def take(folder, lines=LINES, gap=0.3, spoken=None, word=0.25):
    """A take where every word is a tone. As at ElevenLabs, the last letter lasts until the next word."""
    folder.mkdir(exist_ok=True)
    pieces, letters, starts, ends, now = [silence(0.5)], [], [], [], 0.5
    for text in spoken or [line["text"] for line in lines]:
        for i, name in enumerate(text.split()):
            pieces += [tone(word), silence(gap)]
            for k, letter in enumerate(name):
                letters.append(letter)
                starts.append(now + word * k / len(name))
                ends.append(now + word * (k + 1) / len(name))
            ends[-1] = now + word + gap - 0.01
            letters.append(" ")
            starts.append(ends[-1])
            ends.append(now + word + gap)
            now += word + gap
    audio.encode(np.vstack([*pieces, silence(1)]), folder / "take.mp3", "-c:a", "libmp3lame", "-b:a", "192k")
    (folder / "alignment.json").write_text(json.dumps({"characters": letters, "character_start_times_seconds": starts, "character_end_times_seconds": ends}))
    return folder


def speak(tmp_path, folder, lines=LINES, pauses=(), rate=150):
    out = tmp_path / "out"
    out.mkdir()
    done = audio.voice(folder, {"lines": lines, "pauses": [{"word": w, "seconds": s} for w, s in pauses], "wordsPerMinute": rate}, out)
    assert [f.name for f in done["files"]] == ["vo.wav", "vo.mp3", "timeline.json"]
    return done["result"], json.loads((out / "timeline.json").read_text()), audio.decode(out / "vo.wav", 1), out


def heard(sound):
    """Start and end of every tone, in seconds."""
    loud = np.concatenate([[False], audio.blocks(sound, 48, audio.rms) > 0.01, [False]])
    edges = np.flatnonzero(np.diff(loud.astype(int))).reshape(-1, 2) / 1000
    joined = [list(edges[0])]
    for a, b in edges[1:]:
        if a - joined[-1][1] < 0.02:
            joined[-1][1] = b
        else:
            joined.append([a, b])
    return joined


def test_voice_times_match_the_sound(tmp_path):
    result, timeline, sound, out = speak(tmp_path, take(tmp_path / "in"), pauses=[(4, 0.4)], rate=150)
    words = timeline["words"]
    assert [w["w"] for w in words] == "A keeper climbed down. The train – was coming!".split()
    assert [w["i"] for w in words] == list(range(9)) and [w["line"] for w in words] == ["l1"] * 4 + ["l2"] * 5
    assert timeline["lines"] == LINES and timeline["dur"] == result["duration"] == round(len(sound) / RATE, 3)
    tones = heard(sound)
    assert len(tones) == 9
    for word, (start, end) in zip(words, tones):
        assert abs(word["t0"] - start) < 0.035 and abs(word["t1"] - end) < 0.035, (word, start, end)
    gaps = [b[0] - a[1] for a, b in zip(tones, tones[1:])]
    assert abs(gaps[3] - 0.4) < 0.03 and max(gaps[:3] + gaps[4:]) < 0.15  # the planned pause, and the cap for the others
    assert tones[0][0] < 0.06 and len(sound) / RATE - tones[-1][1] < 0.1


def test_voice_reaches_the_rate(tmp_path):
    lines = [{"id": f"l{i}", "text": "one two three four five six seven eight nine ten"} for i in range(6)]
    result, _, sound, out = speak(tmp_path, take(tmp_path / "in", lines, gap=0.15, word=0.2), lines, [(10, 0.3)], rate=210)
    assert abs(result["wordsPerMinute"] - 210) < 3 and 0.8 < result["speed"] < 1.35
    assert all(check["ok"] for check in result["checks"])
    assert abs(len(audio.decode(out / "vo.mp3", 1)) - len(sound)) < RATE * 0.06


def test_voice_adds_a_pause_where_nobody_paused(tmp_path):
    folder = tmp_path / "in"
    result, timeline, sound, _ = speak(tmp_path, take(folder, gap=0.004), pauses=[(4, 0.3)], rate=240)
    words = timeline["words"]
    silent = audio.blocks(sound[round(words[3]["t0"] * RATE):round((words[4]["t0"] + 0.05) * RATE)], 480, audio.rms) < 0.001
    assert 0.25 <= silent.sum() * 0.01 <= 0.35


def test_directions_are_not_words_but_missing_words_are_an_error(tmp_path):
    lines = [{"id": "a", "text": "It was over."}]
    folder = take(tmp_path / "in", lines)
    alignment = json.loads((folder / "alignment.json").read_text())
    tag = "[whispers softly] "
    alignment["characters"] = [*tag, *alignment["characters"]]
    for name in ("character_start_times_seconds", "character_end_times_seconds"):
        alignment[name] = [0.1] * len(tag) + alignment[name]
    (folder / "alignment.json").write_text(json.dumps(alignment))
    _, timeline, _, _ = speak(tmp_path, folder, lines)
    assert [w["w"] for w in timeline["words"]] == ["It", "was", "over."]
    with pytest.raises(Wrong, match="Not found: never"):
        audio.voice(folder, {"lines": [{"id": "a", "text": "It was never over."}], "pauses": [], "wordsPerMinute": 200}, tmp_path)
    with pytest.raises(Wrong, match="pause"):
        audio.voice(folder, {"lines": lines, "pauses": [{"word": 3, "seconds": 1}], "wordsPerMinute": 200}, tmp_path)


def test_voice_finds_uneven_sentences(tmp_path):
    folder = take(tmp_path / "in")
    sound = audio.decode(folder / "take.mp3", 1)
    sound[:round(2.6 * RATE)] *= 0.2
    audio.encode(sound, folder / "take.mp3", "-c:a", "libmp3lame", "-b:a", "192k")
    result, *_ = speak(tmp_path, folder)
    assert not result["checks"][0]["ok"] and "l1 is" in result["checks"][0]["text"]


# --- mix

def noise(seconds, level, seed=1):
    return (np.random.default_rng(seed).normal(0, level, (round(seconds * RATE), 2))).astype(np.float32)


def film(folder, cues, dips=(), music=20.0, start=1.5):
    (folder / "sfx").mkdir(parents=True)
    words = [{"i": i, "w": "word", "t0": round(i * 0.5 + 0.02, 3), "t1": round(i * 0.5 + 0.35, 3), "line": "l1"} for i in range(12)]
    voice = np.vstack([np.vstack([silence(0.02), tone(0.33, 200 + 20 * i, 0.3), silence(0.15)]) for i in range(12)])
    audio.encode(voice, folder / "vo.wav")
    t = np.arange(round(music * RATE)) / RATE
    chords = sum(np.sin(2 * np.pi * f * t) for f in (110, 165, 220, 440)) * 0.2
    audio.encode(np.column_stack([chords, chords]).astype(np.float32), folder / "music.mp3", "-b:a", "192k")
    hit = np.vstack([noise(0.2, 0.001), noise(0.02, 0.3), noise(0.3, 0.02)])
    audio.encode(hit, folder / "sfx/hit.mp3", "-b:a", "192k")
    audio.encode(np.vstack([noise(1, 0.05, 2), noise(0.05, 0.4, 3), noise(1, 0.05, 4)]), folder / "sfx/whoosh.mp3", "-b:a", "192k")
    audio.encode(noise(2, 0.02, 5), folder / "sfx/wind.mp3", "-b:a", "192k")
    (folder / "timeline.json").write_text(json.dumps({"dur": 6, "lines": [], "words": words}))
    (folder / "sound.json").write_text(json.dumps({"music": {"startAt": start, "dips": [{"word": w, "seconds": s} for w, s in dips]}, "cues": cues}))
    return folder


CUES = [{"file": "hit.mp3", "word": 1, "kind": "hit", "db": -3}, {"file": "sfx/whoosh.mp3", "word": 6, "kind": "whoosh", "db": -8, "seconds": 0.8},
        {"file": "sfx/wind.mp3", "word": 0, "kind": "bed", "db": -12, "seconds": 5}]


def test_mix_passes_its_own_checks(tmp_path):
    done = audio.mix(film(tmp_path / "in", CUES, dips=[(8, 1.0)]), {"duration": 6.0}, tmp_path)
    result, sound = done["result"], audio.decode(tmp_path / "mix.wav", 2)
    checks = {check["name"]: check for check in result["checks"]}
    assert [name for name, check in checks.items() if not check["ok"]] == [], checks
    assert abs(result["loudness"] + 14) <= 0.5 and result["peak"] <= -2 and len(sound) == 6 * RATE
    assert audio.measure(tmp_path / "mix.wav") == (result["loudness"], result["peak"])


def test_effects_peak_on_their_word_and_dips_are_deep(tmp_path, monkeypatch):
    parts = []
    monkeypatch.setattr(audio, "master", lambda sound, out: (parts.append(sound), audio.encode(sound, out), (-14.0, -3.0))[2])
    quiet = film(tmp_path / "a", [], dips=[(8, 1.0)])
    audio.mix(quiet, {"duration": 8.0}, tmp_path)
    (quiet / "sound.json").write_text(json.dumps({"music": {"startAt": 1.5, "dips": [{"word": 8, "seconds": 1.0}]}, "cues": CUES[:2]}))
    audio.mix(quiet, {"duration": 8.0}, tmp_path)
    effects = np.abs(parts[1] - parts[0]).max(axis=1)
    assert abs(np.argmax(effects[:2 * RATE]) / RATE - 0.52) < 0.001 and abs(np.argmax(effects[2 * RATE:]) / RATE + 2 - 3.02) < 0.001
    rest = lambda a, b: audio.db(float(np.sqrt(np.mean(parts[0][round(a * RATE):round(b * RATE)] ** 2))))
    assert 14 < rest(6.2, 6.9) - rest(4.38, 4.48) < 24  # after the voice, against a gap between words inside the dip


def test_mix_fills_a_long_film_with_short_music(tmp_path):
    result = audio.mix(film(tmp_path / "in", CUES, music=3.0, start=0), {"duration": 8.0}, tmp_path)["result"]
    assert result["checks"][-1]["ok"]
    assert audio.measure(audio.decode(tmp_path / "mix.wav", 2)[round(6.3 * RATE):round(7 * RATE)])[0] > -45


@pytest.mark.parametrize("cues, message", [
    ([{**CUES[0], "file": "../../../etc/passwd"}], "missing"), ([{**CUES[0], "word": 99}], "timeline"), ([{**CUES[0], "word": -1}], "timeline"), ([{"file": "hit.mp3"}], "timeline"),
])
def test_mix_refuses_a_bad_plan(tmp_path, cues, message):
    with pytest.raises(Wrong, match=message):
        audio.mix(film(tmp_path / "in", cues), {"duration": 8.0}, tmp_path)


def test_mix_reports_weak_spots(tmp_path):
    result = audio.mix(film(tmp_path / "in", [{**CUES[0], "word": 11}, {**CUES[0], "word": 11}]), {"duration": 8.0}, tmp_path)["result"]
    bad = {check["name"]: check["text"] for check in result["checks"] if not check["ok"]}
    assert "No effect" in bad["effects at the start"] and "hit.mp3" in bad["repeated effects"]


def test_the_limiter_keeps_quiet_sound_unchanged():
    sound = np.repeat(tone(1, 300, 0.1), 2, axis=1)
    assert np.allclose(audio.limit(sound, -2), sound, atol=1e-6)
    assert audio.measure(audio.limit(noise(2, 0.6), -3.0))[1] <= -2.5
