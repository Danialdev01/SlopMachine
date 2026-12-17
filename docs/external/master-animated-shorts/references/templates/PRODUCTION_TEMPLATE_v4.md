# Production brief: [TITLE] (v4 method)

Copy this file into the new project as `PRODUCTION_BRIEF.md`. Fill in every `[ ]` and table before building, tick items off while building, and ship it with the notes file.
The rules behind each part are in SKILL.md, section 6, in the box "LOCKED PRODUCTION METHOD v4".
A filled-in example is the WW1 observation-tree short in `references/camo-tree/`; its rows are shown in the examples below.

---

## 0. Standing instructions (always on, every short)

| # | Instruction | Done? | Where it shows |
|---|---|---|---|
| 1 | Objects as close as possible to the originals | [ ] | |
| 2 | Inspiration taken from the web (real references) | [ ] | |
| 3 | Built with Python + three.js, time taken (still-review rounds) | [ ] | |
| 4 | Detailed object renders | [ ] | |
| 5 | Sky, trees and relevant objects properly rendered | [ ] | |
| 6 | Additional details in the background | [ ] | |
| 7 | Depth of field, always | [ ] | |
| 8 | Proper textures on every object | [ ] | |

Extra instructions from the user for this short (verbatim):
- [ ]

---

## 1. Basics

- **Topic:** [ ]
- **Story type / length:** [ ]
- **Era, place, season:** [ ]
- **Voice:** [ ]
- **Project folder:** [ ]
- **Output file:** `[Title]_[voice]_v1.mp4`

---

## 2. Hero objects: reference research (instructions 1, 2, 4, 8)

One row per object that is seen close or matters to the story. Fill in the references *before* modelling.

| Object | References looked at (site, item) | Real size | Parts to model | Materials and textures (with bump) | Period details | Changed for the story |
|---|---|---|---|---|---|---|
| [ ] | [ ] | [ ] | [ ] | [ ] | [ ] | [ ] |

*Example row:* field gun | museum photos of a 77 mm field gun | about 1.5 m wheels, 2 m barrel | wheels, axle, bent shield with sighting notch, tapered barrel, recoil cylinder, breech, trail, spade, shells, wicker baskets, scrim net on 4 poles | painted steel (rough 0.6, metal 0.4, bump 1.8), plank wheels, wicker canvas, net with alpha | grey-green paint, wicker shell baskets | none

---

## 3. Sets: sky, trees, background (instructions 5, 6)

Copy `realistic-environments-template.md` (in this folder) into the project as `SETS.md`, and fill in one set sheet per set. List the sets here.

| Set | Shots | Set sheet filled in | Realism effects ticked | Passed the check (part 5) |
|---|---|---|---|---|
| [ ] | [ ] | [ ] | [ ] | [ ] |

---

## 4. Shot list with camera and depth of field (instruction 7)

| # | Words | Camera start → end (position, look, fov) | Focus `fd` | Aperture `ap` | POV? | Inside a small space? | Checked in still |
|---|---|---|---|---|---|---|---|
| 1 | [ ] | [ ] | [ ] | [ ] | [ ] | [ ] | [ ] |

Aperture starting values: close dialogue 12-18, mediums 10-12, wides 8-10, long-lens POV about 10 focused on the far subject. A rack focus interpolates `fd`.

### Light plan (SKILL.md, LOCKED LIGHT; values in `references/light-kit/LIGHT.md`)

| Shot | Visible light source | Its colour and place | Set-up (lamp-lit / day / dusk / night) | Rim, and from which side | Polished floor or metal to reflect it | Checked in still |
|---|---|---|---|---|---|---|
| [ ] | [ ] | [ ] | [ ] | [ ] | [ ] | [ ] |

### POV shots (scope, binoculars, keyhole, window)

| Shot | Overlay (reticle or rim) | Subjects to hold, each on its word | Wobble (0.006-0.012 rad × min(1, fov/7)) | Palette lights the subject from the front? | What stares back, rotated to face the lens? |
|---|---|---|---|---|---|
| [ ] | [ ] | [ ] | [ ] | [ ] | [ ] |

### Shots inside small spaces

| Shot | Space size | Camera against the far wall? | fov 96-102 | Character scale and riser prop | Light from openings only | Head and shoulders fit? |
|---|---|---|---|---|---|---|
| [ ] | [ ] | [ ] | [ ] | [ ] | [ ] | [ ] |

---

## 5. Still-review log (instruction 3)

Render: `node tools/stills.mjs <round> <frames...>`, then contact-sheet the results with Python and PIL.
Each round, check every shot for:
- a blocked lens;
- a whole face;
- the POV subject inside the hole;
- murk or black areas;
- text the right way round;
- ground showing through.

| Round | Frames | Problems found | Fixes made |
|---|---|---|---|
| a | [ ] | [ ] | [ ] |

Render the final film only after a round with no problems.

---

## 6. Sound (Python)

- [ ] `npx tsx tools/dump_cues.ts` → `voice/cues.json`
- [ ] `python tools/mix.py`: score on the turn words, story effects (synthesised, or from a licensed effects library), a bed per set
- [ ] Voice -14 LUFS, beds about 15 LU under, -14 LUFS integrated, true peak under -1 dBTP
- [ ] Stems and the clean voice kept

---

## 7. Delivery

- [ ] Rendered in the background to a new versioned MP4 (h264, crf 17, AAC 256k, `--gl=angle`)
- [ ] Specs probed, loudness measured (ffmpeg `ebur128`), frames sampled across the film
- [ ] Video shown in chat
- [ ] `[Title]_v[N]_NOTES.md` written: topic check and sources, 3 hooks, 3 titles, script table, honesty note, checklist, plus this brief
