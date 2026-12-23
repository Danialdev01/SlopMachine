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
  "cast": [{"id": "hero", "name": "", "role": "", "description": "",  // description: how they look and behave, at most 300 characters "outfit": "suit", "coat": "#26304A", "trousers": "#2E3440", "accent": "#C9A23A",
            "hat": "bowler", "hat_color": "#1A2036", "head": "bean", "build": "barrel", "facial_hair": "mustache",
            "hair": "none", "hair_color": "#6A4128", "glasses": false}],              // 1-4, ids [a-z0-9_]{1,20}
  "objects": [{"id": "machine", "name": "", "parts": [
      {"shape": "box", "size": [1, 0.6, 0.4], "at": [0, 0.3, 0], "turn": [0, 0, 0], "color": "#888888", "material": "metal"}]}],
                                          // 0-4 objects, 1-24 parts each; metres; y up from the ground; turn in degrees
  "sets": [{"set": "room", "time": "night", "light": "lamp", "description": ""}],  // optional: one note per set, time and light the shots use, at most 300 characters
  "shots": [{                             // 6-40 shots
    "beat": "Hook",                       // at most 40 characters
    "speaker": "narrator",                // who says the line: "narrator" or a cast id
    "line": "",                           // the words spoken in this shot, 2-40 words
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

## Video style

The owner picks one of the styles in [styles.v1.json](styles.v1.json), or leaves the film on Auto (`films.style` is null). On Auto, the improve-idea reply may add `"style": "<id>"` beside the title and description, and the draft reply may add a top-level `"style"`. Laravel takes it only while the film is still on Auto, refuses an unknown id, and keeps it out of the saved plan. The catalog and the 360x640 preview frames in `public/styles` come from [doorlessai/explainer-video](https://github.com/doorlessai/explainer-video) (MIT) at the commit in the file; `node scripts/explainer-styles.mjs <checkout>` rebuilds them by drawing a frame of each style's own demo.

Ground coordinates are metres: x from -6 (left) to 6 (right), z from -10 (far) to 2 (near). The camera looks along -z. A person is about 1.7 m tall. `color` may be "" for the default. `text` is written on signs, screens, phones and doors (at most 40 characters).

## Worker: `workers/film3d`

Laravel runs `/usr/bin/python3 -I workers/film3d/src/limits.py` in an empty private folder, with an empty environment and one JSON request on stdin:

```jsonc
{"mode": "stills" | "video",
 "film": { /* film.v1 */ },
 "kit": "/abs/…/references/source/src",   // the licensed 3D kit, read only, bundled at run time
 "width": 1080, "height": 1920, "fps": 30,
 "only": [0, 3],                          // stills only, optional: shot indexes to redraw
 "voice": [{"shot": 0, "file": "line-0.mp3"}],  // video only, optional. Missing: the local voice reads every line
 "browsers": 3,                           // optional, 1-8 (default 2): browsers drawing at once. Laravel sends FILM_BROWSERS or a third of the cores, at most 4
 "small": true}                           // optional: a 3D film longer than 100 s is drawn at half size and scaled up, so a slow server ends in time
```

Stills and 3D video frames are drawn at the full `width` x `height`. The 3D kit's light pass renders into a 4x multisampled target, so edges are smoothed without a larger canvas.

A video can be split across machines (the Modal app does this). Each machine runs `"mode": "video-part"` with `"part": {"index": i, "count": n}`: it records or reads the voice, cuts the same frame ranges as the others (each within one shot, at most 100 frames, small enough to keep `browsers` x `count` browsers busy) and encodes every range whose number modulo `count` is `index` as `part-NNN.mp4`; the part with frame 0 also writes `cover.jpg`. It reports `{"ok": true, "parts": ["part-000.mp4"], "frames": 0}`. One machine then runs `"mode": "video-join"` with the same `part.count` and every part file and `cover.jpg` in its folder, and reports exactly what `video` reports. A missing or foreign part fails the join. These two modes run without the supervisor, inside the Modal sandbox.

With `"backend": "explainer"`, `"scene": "<ES module>"` and `kit` set to the explainer-video engine folder, the same stills and video are drawn by the scene the owner's AI wrote for the Explainer styles template (`workers/film3d/src/explainer.mjs`). The scene reads `window.FILM` (`{mode: "film", title, language, fps, duration, width, height, shots: [{start, end, beat, line, visual}], captions: [{text, start, end}]}`), may import only `three`, `three/addons/…` and `/core/runtime/*.js`, and always gets a 9:16 stage in capture mode. Stills are then 1080x1920. A page error or a scene that draws only flat frames fails the job with that message, which Laravel sends back to the AI up to twice.

With `"backend": "orbital"`, `kit` set to the owner's Orbital assets folder (`docs/external/orbital/assets`, `ORBITAL_KIT`), `words` and `samples` (1–16, default 8), the owner's licensed Orbital film is drawn with the owner's words (`workers/film3d/src/orbital.mjs`). The film must be an `orbital.v1` plan with exactly four shots, one spoken line per beat (Hook 0–2.52 s, Questions 2.52–5.1, Astronaut 5.1–10.5, Keyword 10.5–12.7). Stills take `times` (1–8 moments in seconds; `only` indexes them) and come out 1080x1920. A video is always 381 frames at 30 fps: each line starts 0.15 s into its beat and must end 0.1 s before it ends, or the job fails before drawing with "Line N is too long for its beat"; the film's music dips 8 dB under the voice and the master is checked at -14 LUFS. `film.js` is bundled in memory at run time with the worker's three.js and never copied.

### orbital.v1

The plan the Orbital skill stores. It keeps the film plan's shared fields (`title`, `titles`, `idea`, `hooks`, `caption`, `hashtags`, `cast: []`, `objects: []`, `sets: []`) so the Voices, Preview, Generate and Publish steps read it the same way, and adds `words`: `{hook: [5], questions: [4], win: [4], action, keyword}`. Labels are capitals, at most 14 characters per line, and `|` breaks one onto two lines once; `action` stays on one line; `keyword` has exactly four letters. `shots` are the four beats: `{beat, speaker: "narrator", line, direction, visual, from, to}`, with lines of at most 35, 36, 80 and 30 characters. Checked by `App\Services\Films\Orbital::check`.
