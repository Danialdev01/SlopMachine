# Source: the worked example film ("The Lighthouse in Pyjamas")

A finished 14-second short in the locked look, with all of its code (Remotion 4 + @remotion/three + react-three-fiber 9 +
three 0.180). A dory fisherman in yellow oilskins wonders why one of two identical lighthouses is painted like a candy cane.
The answer is the daymark: by day a lamp tells a sailor nothing, so each tower wears its own pattern. Six shots, two
characters, one coast set. Every rule in SKILL.md shows up somewhere in this code. `PRODUCTION_BRIEF.md` is its filled
brief (sources, honesty note, shot list, still-review log, checks).

**No voice is included.** `src/words.json` holds placeholder timings made from the script by `tools/make_words.mjs`
(202 wpm). Record your own take, transcribe it, replace `src/words.json`, and the cuts, faces, captions and sound all
follow, because everything is tied to words.

## Run it

```
npm install
npx remotion studio src/index.ts                    # live preview
node tools/stills.mjs r1 15 100 190 245 300 370 420 # test stills -> out/stills/
python tools/sheet.py r1                            # contact sheet of those stills
npx remotion render src/index.ts Film out/Demo_v1.mp4 --gl=angle --crf=17
```

Add `--props='{"noAudio":true}'` until `public/mix.wav` exists (build it with the sound steps below).

## Start a new film from it

Copy the folder, then replace the story files (★) and keep the engine files.

| File | What it holds |
|---|---|
| ★ `src/cues.ts` | The contract: word anchors, cuts, set coordinates, the sea swell, the boat's path, palettes, camera keys |
| ★ `src/cast.ts`, `src/chars.ts` | Acting (who wears which face and pose, when) and the cast's costumes |
| ★ `src/world.tsx`, `src/lighthouse.tsx` | The set: sky, sea, land, dune grass, houses, the towers, the dory, the oar |
| ★ `src/seakit.ts` | A costume kit (oilskin smock, sou'wester) plugged into `draw.ts`; add your own kit the same way |
| ★ `src/words.json` | Word timings from your voice take |
| ★ `src/Scene.tsx` | The lighting wiring for this set: `LitCard`, sun shadow box, contact pools, `LightPost` (bloom, depth of field, metal probe). Keep the pattern, change the lights |
| `src/draw.ts` | Character painter: heads, faces, costumes, outline (call `setLook('locked')` first) |
| `src/genie.ts`, `src/acw.ts`, `src/mongol.ts` | More costume kits (robes and props; 19th-century uniforms; steppe riders) |
| `src/lookmotion.ts` | The motion filter (`castLook`): critically damped poses, blinks |
| `src/lightkit.tsx` | The light kit (`LitCard`, `setCardLights`, `LightPost`); same file as `../light-kit/lightkit.tsx` |
| `src/rimcard.tsx` | Rim-light helpers (`setRimLights`, `lightSide`) used by `LitCard` |
| `src/audit.tsx` | The picture audit pass (`AuditPass`): depth per card against the set |
| `src/nature.ts` | Sky shader, clouds, grass and tree helpers (see `../nature/NATURE.md`) |
| `src/tex2.ts`, `src/tex3.ts` | Procedural surface textures with bump (wood, iron, plaster, cloth...) |
| `src/envkit.tsx`, `src/lookworld.tsx`, `src/props.ts` | Optional props and depth layers: rocks, barrels, laundry, ridges, gulls, ships, light beams, painted signs |
| `src/Video.tsx` | Captions (one word at a time) and speed lines |
| `src/FaceSheet.tsx` | Renders the face kit: `npx remotion still src/FaceSheet.tsx Faces out/face_kit.jpg` |

## Checks (run all of them before a render)

| Command | What it catches |
|---|---|
| `node tools/run-ts.mjs tools/cam_check.ts` | The camera inside the ground, the sea, a tower or the hull |
| `node tools/run-ts.mjs tools/overlap_check.ts` | Feet with no floor under them (boat boards, gallery deck, ground); legs in a thwart |
| `node tools/audit.mjs [from to]` | Any card buried in or touching the set, every frame (`out/audit.jsonl`); draw a flag with `python tools/audit_overlay.py out/audit.jsonl <prefix> <frame>` |
| `node tools/facecheck.mjs` | Face leaks (1-frame flashes), flapping mouths, frozen heads |

Results on this film: camera CLEAN, overlap CLEAN, audit 0 of 428 frames, facecheck clean.

## Sound

```
node tools/dump_cues.mjs        # voice/cues.json: cuts and word anchors
node tools/camspeed.mjs         # voice/cam_moves.json: the fast camera moves (a whoosh goes on each)
python tools/mix.py <project folder>   # needs earshot's sound bank; writes public/mix.wav and voice/stems/
```

With your voice at `voice/voice_tight.wav`, the mixer sets it to -14 LUFS and the bed about 16.5 LU under it.
Voice take to word timings: `tools/transcribe.py`, `tools/tighten3.py`, `tools/words.py`; captions: `tools/captions.py`,
`tools/caps_manual.py`.

The composition id is `Film` (`src/Root.tsx`). For lighting values see `../light-kit/LIGHT.md`; for grass, trees and sky
see `../nature/`.
