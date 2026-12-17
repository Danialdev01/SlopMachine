# film.v1

The AI writes one film plan. It is data only, never code. Laravel validates it (`App\Services\Films\FilmContract`), the owner edits it, and `workers/film3d` draws it. Allowed words are in [vocabulary.v1.json](vocabulary.v1.json).

```jsonc
{
  "schema": "film.v1",
  "language": "en",                       // en | ms
  "title": "The Shovel Nobody Wanted",    // at most 100 characters
  "titles": ["", "", ""],                 // three options
  "story": "overlooked",
  "idea": {
    "summary": "", "mechanism": "", "looks_wrong": "", "imagined": false,
    "facts": [{"text": "", "source": "https://…"}],   // 0-8; source may be "" when unverified
    "invented": [""],                                  // 0-8
    "unverified": [""]                                 // 0-8
  },
  "hooks": [{"formula": "stakes", "text": ""}],        // exactly 3; formula is a key of Craft::HOOKS
  "hook": 0,                                           // index of the chosen hook; shots[0].line starts with it
  "caption": "", "hashtags": ["#"],                    // post text; 0-8 tags
  "cast": [{"id": "hero", "name": "", "role": "", "outfit": "suit", "coat": "#26304A", "trousers": "#2E3440", "accent": "#C9A23A",
            "hat": "bowler", "hat_color": "#1A2036", "head": "bean", "build": "barrel", "facial_hair": "mustache",
            "hair": "none", "hair_color": "#6A4128", "glasses": false}],              // 1-4, ids [a-z0-9_]{1,20}
  "objects": [{"id": "machine", "name": "", "parts": [
      {"shape": "box", "size": [1, 0.6, 0.4], "at": [0, 0.3, 0], "turn": [0, 0, 0], "color": "#888888", "material": "metal"}]}],
                                          // 0-4 objects, 1-24 parts each; metres; y up from the ground; turn in degrees
  "shots": [{                             // 6-40 shots
    "beat": "Hook",                       // at most 40 characters
    "line": "",                           // the narrator's words in this shot, 2-40 words
    "direction": "amused",                // voice direction, at most 80 characters
    "visual": "",                         // what the viewer sees, plain words, at most 300 characters
    "set": "village", "time": "day", "light": "sun",
    "camera": {"framing": "wide", "move": "push_in", "focus": "hero"},  // focus: cast id, object id or "scene"
    "actors": [{"id": "hero", "at": [0, 0], "facing": "right", "mood": "smug", "action": "point", "held": "none"}],   // 0-4
    "props": [{"kind": "barrel", "at": [1.5, -1], "scale": 1, "turn": 0, "color": "", "motion": "none", "text": ""}], // 0-8; kind is a prop word or an object id
    "effect": "none",
    "sound": ""                           // at most 120 characters; a note, no sound effects are added yet
  }]
}
```

Ground coordinates are metres: x from -6 (left) to 6 (right), z from -10 (far) to 2 (near). The camera looks along -z. A person is about 1.7 m tall. `color` may be "" for the default. `text` is written on signs, screens, phones and doors (at most 40 characters).

## Worker: `workers/film3d`

Laravel runs `/usr/bin/python3 -I workers/film3d/src/limits.py` in an empty private folder, with an empty environment and one JSON request on stdin:

```jsonc
{"mode": "stills" | "video",
 "film": { /* film.v1 */ },
 "kit": "/abs/…/references/source/src",   // the licensed 3D kit, read only, bundled at run time
 "width": 1080, "height": 1920, "fps": 30,
 "only": [0, 3],                          // stills only, optional: shot indexes to redraw
 "voice": [{"shot": 0, "file": "line-0.mp3"}]}  // video only, optional. Missing: the local voice reads every line
```

It writes `progress.json` (`{"done": 12, "total": 900, "step": "frames"}`) as it works, and prints one JSON line last:

- stills: `{"ok": true, "files": [{"shot": 0, "file": "shot-0.jpg", "sha256": ""}]}` (540x960 JPEG, the shot's key moment, with a caption)
- video: `{"ok": true, "video": "film.mp4", "cover": "cover.jpg", "sha256": "", "cover_sha256": "", "duration_ms": 0, "frames": 0, "loudness": {"lufs": -14, "true_peak": -1.5}, "shots": [{"shot": 0, "start_ms": 0, "end_ms": 0}]}`

On failure it exits non-zero with a one-line `Error: …` on stderr.
