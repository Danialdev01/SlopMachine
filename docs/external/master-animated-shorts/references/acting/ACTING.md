# Faces and acting: the locked method

How characters act in the locked look (the worked example film is in `../source/`). Read this before writing any `cast.ts`.

- **Pictures:** `img/face_kit.jpg` (every mood with its values) and `img/film_faces.jpg` (the same moods in the film).
- **Code:** `../source/src/cast.ts` (who wears which face, when), `lookmotion.ts` (easing, blinks), `draw.ts` `drawFace` / `drawMouth` (the painting), `FaceSheet.tsx` (renders the face kit).
- **Checker:** `../source/tools/facecheck.mjs`. Run it before rendering.

Numbers are read from the code and measured in the film. Where a comment in the code gives another number, use the one here. Keep the method. Every story still gets its own characters, costumes and gags.

## 1. The seven rules

1. **One feeling per phrase.** Split the narration into phrases and give the lead one clear feeling for each. If you can't name it in one word, it isn't clear enough.
2. **A face changes on one frame, on the word that causes it** (0-3 frames after the word starts). Eyes, brows and mouth all change together. Never blend between faces.
3. **Hold it.** A story beat holds 8-30 frames. A resting mood can hold a whole quiet shot (up to about 90 frames). Only a wind-up, a hit or a pre-beat flicker is shorter than 8.
4. **The head moves with every face change:** a tilt, a dip or lift, or a turn. A sad head drops and tips, a laugh rolls back, a scowl tucks the chin.
5. **Brows carry the feeling.** They are thick, always visible on skin, and tilt hard.
6. **A mouth moves only when that character makes a sound the viewer hears.** Under narration it stays still.
7. **The face has to be seen.** Frame the beat close enough to read on a phone (the face about a third of the frame), with the whole head in frame.

## 2. The mood table

Start from these. `headRot` is in radians: negative tips toward screen-left, positive toward screen-right. `brow`: positive is angry (inner ends down), negative is worried or raised. `headDY`: positive drops the head (px), negative lifts it. `look`: which way the eyes point. `turn`: how far the face slides round the head.

| Mood | Eyes | Mouth | Brow | headRot | headDY | look / turn | Extra |
|---|---|---|---|---|---|---|---|
| Smug | half | smirk | 0.25 | -0.16 | -2 | 0.45 / 0.15 | |
| Proud | half | grin | -0.25 | 0.22 | -4 | 0.25 / 0 | lean -0.04 |
| Devious | half | teeth | 0.55 | -0.12 | 5 | 0.1 / -0.05 | lean 0.12 |
| Greedy | dot | grin | 0.35 | -0.24 | 7 | -0.7 / -0.3 (at the prize) | lean 0.1 |
| Gloating laugh | arc | open | -0.2 | -0.28 | -6 | 0 / 0 | body bounces 3 px |
| Worried | dot | line | -0.45 | 0.14 | 4 | -0.85 / -0.3 (at the threat) | |
| Alarm | ring | o | -0.4 | -0.1 | -4 | -0.8 / -0.25 | lean -0.05 |
| **Shock** | ring | open | -0.7 | -0.3 | -6 | -0.6 / -0.15 | sweat, arms up, stretch 0.06 |
| Gulp | dot | squiggle | -0.55 | 0.12 | 6 | eyes snap threat / lens every 7 f | |
| Rage | half | teeth | 0.65 | -0.22 | 3 | | steam, squash -0.04 |
| Brave | half | line | 0.4 | -0.2 | -5 | 0.3 / 0 | |
| In love | arc | grin | 0 | 0.26 | -3 | | blush, lean 0.1 |
| Defeated | half | line | -0.55 | 0.26 | 8 | | arms hang, lean 0.06 |
| Tender | arc | smile | -0.15 | 0.2 | 3 | -0.5 / -0.25 | |
| Beaming | dot | grin | -0.35 | -0.14 | -3 | 0.35 / 0.15 (at the lens) | blush |
| Belly laugh | shut | open | -0.3 | -0.22 | -5 | | blush, body bounces |
| Suspicion | dot | line | 0.15 | -0.04 | 0 | 0.85 / 0.35 | |
| Scowl | half | squiggle | 0.6 | 0.16 | 5 | 0.8 / 0.3 | |
| Outrage | ring | open | -0.6 | -0.26 | -6 | 0.6 / 0.2 | arms up, lean -0.08 |

**Greed (`rich`):** gold `sparkle` eyes, mouth `grin`, brow -0.35, head tilt 0.24, `headDY` -5, blush. Tested in two films. `wedge` eyes (a wink) are painted but not used in a film yet, so test them in a still first.

**Head tilt:** 0.12-0.30 rad (7-17°) on a face change. That is what the films measured for this kit use; the biggest was 19°. The reference shorts range about 10-40°, so a huge beat may go to 0.4, but check it in a still. Alternate the direction between beats so each change reads.

## 3. How a run of beats is built

The film's opening, word by word. This is the pattern to copy:

| Word | Face | Held |
|---|---|---|
| "If you were" | smug, chin up, side-eye at us | 11 f |
| "[the hero's name], you'd" | proud grin, head cocked the other way | 21 f |
| (wind-up) | plain dot eyes, 2 frames | 2 f |
| "[big verb]" | devious teeth, leaning in | 10 f |
| "half of" | greedy, eyes drop to the map | 9 f |
| "[the prize]" | 2 f wind-up, 4 f slam with squeezed eyes, follow-through | 12 f |
| (after) | gloating laugh | 7 f |
| "and still" | the laugh fades to a smile, eyes slide away | 10 f |
| "lose" | worried, head drops | 7 f |
| "a fight to a" | alarm, pulling back | 7 f |
| (flicker) | dot, then line: 2-3 f each | 5 f |
| **"[the twist object]"** | **shock**, held | 15 f |
| (after) | gulp, eyes snapping between the object and us | to the cut |

The shape: **confident, more confident, biggest laugh, first doubt, shock, gulp.** Build up before you knock them down.

**Tools in `cast.ts`:**
- `set(h, {...})` inside `within(t, a, b)`: wear a face for a phrase.
- `flick(h, t, at, [...])`: 2-3 quick faces, 0.08 s each, ending exactly on the beat. One per big beat at most.
- `beat(h, t, at, wind, hit, follow)`: a 2-frame wind-up (0.07 s), the hit (about 0.12 s), the follow-through (about 0.18 s).
- `glance(h, t, a, b, look)`: the eyes jump and come back. Never slide them. They go to what is being talked about, or to the lens.
- `life(t, phase, k)`: the restless idle, added last. k is 0.5-0.8 for a lively character and 0.3-0.4 for a sad one. Give each character its own phase.

## 4. Motion (`lookmotion.ts`), from a 30 fps study of the reference shorts

The full study is in `LOOK_MOTION.md`, next to this file. An older version of this section (a spring with 7% overshoot, a 22% shock pop, idle sway) read as "animated as hell" and was rejected.

- **Animate on 1s.** A new drawing every frame.
- **Hold, accent, drift, hold.** Between actions a character is still. The only idle is breathing (the head moves at most 1 px) and blinks. Nothing sways on a loop.
- **Faces are never eased; poses are.** Poses go through a critically damped smoother (`WN = 1.1`, 95% in about 4 frames, **no overshoot**). The acting timing is written in `cast.ts`.
- **Every action has three parts.**
  1. A slow wind-up: 6-12 frames back, at 1/4 to 1/6 of the move's speed, eased.
  2. The move: 3-7 frames.
  3. The end: an ease-out for gestures, or a dead stop on one frame for impacts, then a hold.

  Use `act(t, at, wind, hit)`. Measured examples: a bomb roll (9 f back, then 7 f forward at 4x the speed); a sword whack (12 f back, 4 f strike at 6x, stops in 1 f); a laugh (3 f drop, then a slow drift on, then a hold).
- **Shock:** the face changes on one frame. The body reacts about 12 frames later (arms rise over 4 frames). **No size change.**
- **Secondary action** (a hat, a strap) lags 2-4 frames and makes **one** hop, no ringing.
- **Lean into the work and hold it.** Tip the whole body 20-60° over the task. Hands stay on what they work.
- **Walks:**
  - Legs scissor about 15-20°, with about 6 frames from passing pose to full stride. The body is upright. The actor's `pos.y` is never lifted, so the feet stay on the floor.
  - Runs: a step every 4 frames, head bob about 0.1 head heights.
  - Entries slide in on a steady walk.
- **Put the shot number in each character id** (`you_4`), or the filter blends a pose across a hard cut.
- **Blinks:** half, shut, shut, half (4 frames), every 2.3-5 s, sometimes doubled 15 frames later, never within a few frames of a face change. Automatic.
- **Impacts:** a 4-frame camera jolt, and the character stops dead.
- **Vertical acting goes into the pose.** Ducks, crouches and flinches use `bodyY`, `legBend`, `sq` and the arms. Never lower `pos.y` unless the character leaves the ground (jumps, falls, climbs), or the feet sink into the floor.
- **In narrow spaces, keep poses narrow.** A camera looking down a trench makes the card span the trench. Wide crouches, flung arms and slanted long props reach the walls. Check them with the picture audit (SKILL.md, motion and overlap lock).

## 5. Mouths

- **Narration: mouth still.** A flapping mouth under the narrator reads as that character speaking the narration.
- **The character's own line, laugh, sob or cheer:** a new shape every 1-2 frames from 4-5 drawings, with a closed frame about every 5 (`talk()`). **The sound must be in the mix.** If there is no sob in the mix, hold a squiggle mouth with squeezed eyes and tears instead.
- **Nerves under narration:** a held `squiggle`.

## 6. Painting the face (head radius r = 80 px)

| Part | Value |
|---|---|
| Eyes | 11 px (0.14 r) above centre, 24 px (0.3 r) either side |
| Dot eye | upright oval, radii 10.2 x 13.6, white catchlight 2.6 |
| Half eye | flat-topped half-oval, radii 12.4 x 16.5, hanging under the brow |
| Ring eye | white disc radius 19.5, outline 4.5, pupil 5.6 |
| Arc / line / squeezed `> <` | 7.5 px strokes |
| Brow | 42 px long, 2.2 px at the tips to 11.6 px in the middle, slight arch. 15 px above a half eye, 24 px above a dot, 32 px above a ring |
| Mouth | 24 px (0.3 r) below centre, all shapes scaled 1.32x |
| Open mouths | dark red #6A1E2C, tongue #E0708A; the wide one gets a strip of teeth |
| Face shade | lilac #E2D3DB on the side **away** from the strongest light |

Hats and hair start high enough to leave the brows on skin. Check the **ring-eye** faces under a hat: brows sit highest there, and the shock and outrage brows still slip partly under the hat and headscarf in the current kit.

## 7. Background characters

- They react to the same beat as the lead, 2-5 frames later: a glance, a brow, a smile or an o.
- Each is busy with a prop in between.
- No mouth flaps unless they are the ones laughing or cheering out loud.

## 8. Mistakes already made

- **A one-frame wrong face.** Two time windows with a gap between them let the base face flash through. On an earlier film it happened twice in one minute. Make each window start exactly where the last one ends.
- **A face beat nobody saw.** The Toulon smirk plays behind the cannon smoke, and the "in love" face plays while the camera is on the cannon. Check that the face is on screen during its own beat.
- **A face cut by the frame edge** on its biggest moment (the mother's outrage, frame 245).
- **Twitching.** The first version changed face every few frames and read as nervous. Fewer, stronger, held.
- **Only the face changing.** Upright heads with swapping faces looked like stickers. The tilt fixes it.
- **Hidden brows.** Under the hat brim, the whole performance was lost.
- **Sobbing with no sob** (the jetty). The mouth flaps and the mix is silent.
- **Springy, jittery motion** (trench film v1): a constant idle slide and head bob, 7% overshoot on every pose, a 22% size pop on shocks, and a walk that lifted the actor 6.5 cm. All of it was rejected as "animated as hell". The fix is section 4.
- **Cards leaning into walls** (trench film v1): the look-up tilt leaned cards up to 43° inside a 1.1 m trench, and heads and hats went into the revetment. The tilt is now capped at 0.06 rad between walls.
- **Props through the floor** (trench film v1): the spade blade dragged through the duckboards, and a rifle butt went into the fire step and the wire pickets.
- **A duck that sank the feet** (trench demo). The duck lowered `pos.y` by 0.22 m, so four soldiers' feet went through the duckboards. The overlap check caught it; the duck now bends the knees and dips the hips instead.

## 9. Check before rendering

- [ ] The picture audit (`tools/audit.mjs`) reports 0 flagged frames over the whole film
- [ ] A head track on a still stretch shows the cast still between accents, and no pose overshoots

- [ ] `node tools/facecheck.mjs <lead ids>` shows no LEAK or STILL, and every FLAP has its sound in the mix
- [ ] One feeling per phrase, changed on its word, held 8-30 frames, with a head tilt
- [ ] Big actions use the whole body: wind-up, hit, follow-through
- [ ] A still at every face beat: whole head in frame, brows visible, readable at phone size
- [ ] Neighbouring beats differ in eyes **and** mouth **and** tilt direction
- [ ] The biggest face of the shot lands on the biggest word
- [ ] Nobody in the background is frozen or chattering
- [ ] Feet stay on the walking surface through every duck, crouch and flinch
