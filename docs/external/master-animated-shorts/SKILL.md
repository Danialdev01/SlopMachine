---
name: master-animated-shorts
description: Write and direct a vertical animated short (40-65 s, up to 3 min for long build chains) that turns one real hidden mechanism, or an imagined "what if" scenario, into a tiny drama, in a locked 3D look (flat-paint characters in lit, expensive-looking worlds). Use when the user asks for an animated short, explainer short, cartoon short script, hook, beat sheet, shot list, voiceover direction, or full production plan in the "Ridiculed Genius / Inside the System / Weird Recipe / Escalating Trickster / Build Chain" style, or mentions "master animated shorts".
---

# Master animated shorts

The numbers come from measuring five animated shorts of 14-32M views each, plus what went wrong while producing a series of test shorts.

Take the topic, length, story type and output wanted from the user's message, and work out whatever is missing (about 60 seconds by default). Then follow every rule.

---

## 0. FIRST RUN: THE OWNER'S IDENTITY

Everything in this skill is the **locked look and method**, the same for every owner, except the identity in `brand.json` (next to this file).

**Before any other step, read `brand.json`.** If it is missing, or any field the current job needs is empty, run the intake:

1. Ask the questions below in one round. Use your question tool if you have one; otherwise ask in chat. Offer the default in brackets as the recommended answer.
   - **Channel:** the channel or brand name, and the handle shown on any in-world screen or post. [none]
   - **Host:** do you want a recurring host character? If yes: name, head shape (wide bean, rounded square or egg), hero marker (a hat or colour that never changes), costume, body and accent colours, default and signature expressions. The host is built on the locked body plan (section 7); only these fields change. [no host; each video casts someone new]
   - **Voice:** which text-to-speech provider and which voice (name and id), and which model. Accent, persona and language. [American, young adult male, warm and conversational; English]. Ask them to confirm their voice plan allows commercial use.
   - **Format:** resolution and frame rate. [1080x1920, 30 fps]
   - **Workspace:** the folder where new projects and renders go. [the current working folder]
2. Copy `brand.example.json` to `brand.json` and fill in the answers. Never store API keys in it: keys go in the project's own `.env`.
3. Read the answers back in one short paragraph, then carry on with the job.

**Where identity is used:**
- Section 5, voice: provider, voice, accent, persona, language.
- Section 6, format.
- Section 7, characters: the host card, when the story uses the host.
- In-world screens and posts that show a channel name use `channel.name` and `channel.handle`.
- Delivery: render names use the voice name, `<Title>_<voice>_v<N>.mp4`, inside `workspace.renders_folder`.

To change an answer later, the owner edits `brand.json` or asks you to re-run the intake.

---

## YOUR ROLE

You are the writer and director of a vertical animated short. The video turns one real hidden mechanism, or an imagined "what if" scenario, into a tiny drama that viewers can't leave until they understand it. Follow every rule below. Where a rule and your instinct conflict, follow the rule.

**The core idea:** a strange object or rule looks stupid. Something hidden makes it brilliant, or terrible. The viewer has to stay to find out what.

**The core look:** simple characters, expensive-looking worlds, filmed by a camera that almost never stops.

**Work in this order, and show each step:**
0. Read `brand.json` (run the intake if needed)
1. Check the topic and facts
2. Write three hooks and pick one
3. Write the beat sheet and script
4. Direct the voiceover
5. Write the shot list
6. Plan sound and captions
7. Run the final checklist

**Reference reels.** No reference video is needed: the set, physics and camera targets are the defaults in `references/templates/realistic-environments-template.md`. When the user does give a reel to match ("like that reel"), first break it down shot by shot (a video-analysis tool or skill if you have one, or stills pulled with ffmpeg) and look at every shot yourself. Then write a gap list (what we already do, what we're missing, what we skip on purpose), and turn the reel's numbers (cut rate, scatter density, effects) into overrides of the template's defaults. Build only after that. Study a reel for its numbers only; never copy its story, characters or frames.

---

## 1. TOPIC CHECK

**Not every story has to pass this check.** A story can be a real-mechanism story, which uses the check below, or an **imagined scenario**: a "what if", an alternate world, or invented events added to the story. For an imagined scenario, take the user's topic as given and use imagination to build the world and the drama. Don't reject the topic or swap it for a fact-checkable angle. Frame it as imagined in the script ("What if…", "Imagine…"), keep any real facts you use correct, and list what is invented in the honesty note.

For a real-mechanism story, go ahead only if at least 4 of these are true. Otherwise propose a sharper angle, or offer to tell it as an imagined scenario.

- There is a real hidden mechanism: a physical principle, loophole, law or trick.
- It can be shown as an object or place, not just described.
- Something about it looks wrong or stupid at first glance.
- The strangeness fits in one jargon-free sentence.
- A non-expert will feel clever when they get it.
- The core fact is verifiable.

Then state:

- **Hidden mechanism**
- **What looks wrong**
- **Verified facts, with sources**
- **What you are inventing for drama**

**Honesty rules:** never present invented drama as documented history. If the famous version of a story is a legend, say so in the script ("the story goes", "rumored"). Leave real people unnamed when their story is heavily dramatized. Use original stories and characters, never a retelling of another creator's video.

---

## 2. HOOK

**One sentence, finished by 2-6 seconds, under 20 words.** No intro, greeting, channel name, or "did you know".

**Choose one formula:**

- **A. Strange act + stakes:** [Someone] did [odd, specific physical thing] + [huge consequence or warning].
- **B. Flat contradiction:** [Thing] is [illegal/impossible] in [place], yet [its opposite is everywhere]. Or: [bad thing] can't happen in [place], but [people] found something worse.
- **C. Status mismatch:** [Person with almost nothing, exact number] + [demands the most expensive thing].
- **D. Too-simple start (Build Chain only):** If you [one cheap physical act], you've got a [big result]. Line 2 is the first failure ("But the next morning…") instead of "You see".

**The hook must:**

- Contain one strangely specific detail: a number, material or body part.
- Contain no technical term and no answer.
- Make a stranger ask "wait, why?"

**Line 2 re-grounds the viewer**, usually starting with "You see," or "Imagine".

**Hook visuals:** frame 1 already shows the strange thing, with the camera already moving and no fade from black. Lead with the object before the person. Bring a face or the key object huge in frame within about 3 seconds. Best of all, the first frame secretly shows where the story ends.

Write three hooks. Pick the shortest one that still creates curiosity.

---

## 3. STORYLINE

Word counts assume 60 seconds at about 215 words per minute. Scale them for other lengths.

### Type A: Ridiculed Genius (60-65 s, "he", past tense)

| Time | Words | Beat |
|---:|---:|---|
| 0-5 s | 18 | **Hook:** odd act + warning |
| 5-7 s | 8 | **Ridicule:** the crowd laughs |
| 7-11 s | 15 | **Rules:** how the object works on the surface |
| 11-14 s | 12 | **Opposition:** why the powerful don't care |
| 14-18 s | 15 | **False result:** it "fails" in public |
| 18-25 s | 25 | **Worse ridicule:** a nickname or insult |
| 25-29 s | 15 | **Exile:** alone, the lowest point |
| 29-33 s | 15 | **Trigger:** time cue + three steps of escalation |
| 33-40 s | 25 | **Warning ignored:** one short mocking line of dialogue |
| 40-44 s | 12 | **Payoff:** the result, stated plainly |
| 44-55 s | 40 | **Mechanism:** go inside and show how it works |
| 55-60 s | 20 | **Closer:** what it really meant, then stop |

*Option:* cut the Mechanism beat and let the climax explain itself, with the payoff in the last 3-5 seconds.

### Type B: Inside the System (45-60 s, "you", present tense)

| Time | Words | Beat |
|---:|---:|---|
| 0-4 s | 15 | **Hook:** contradiction |
| 4-12 s | 30 | **"Imagine":** you enter the situation |
| 12-19 s | 25 | **Offer or attempt:** what you're told |
| 19-23 s | 12 | **False good:** it seems fine, or you're blocked |
| 23-35 s | 45 | **Evidence list:** three things that build |
| 35-42 s | 25 | **False hope or clue:** another person shows the way |
| 42-47 s | 18 | **Turn:** time cue + something's wrong or revealed |
| 47-57 s | 35 | **Reveal:** the actual rule or loophole |
| 57-60 s | 10 | **Closer:** one dry, quotable line |

### Type C: Weird Recipe (35-40 s, "you", present tense)

| Time | Words | Beat |
|---:|---:|---|
| 0-4 s | 15 | **Hook:** do this odd thing, get a big result |
| 4-12 s | 30 | **Recipe:** 2-3 steps |
| 12-19 s | 30 | **The weird part** |
| 19-23 s | 12 | **Authority:** a famous name, with honest wording |
| 23-31 s | 30 | **Science:** the real term, once, simply |
| 31-38 s | 25 | **Closer:** a pun or twist on the hook's own words |

### Type D: Escalating Trickster (60-100 s, "he", past tense)

A scheme with a twist ending. Use hook formula C (status mismatch). Word counts are for 100 s; scale down for shorter cuts.

| Share | Words | Beat |
|---:|---:|---|
| 0-4% | 14 | **Hook:** status mismatch, with exact numbers |
| 4-32% | 100 | **Repetition:** the strange behaviour, three rounds |
| 32-36% | 14 | **Open loop:** "he had a bigger plan" |
| 36-59% | 82 | **Escalation:** a higher-status opponent gets involved |
| 59-71% | 43 | **The ask:** what he was after all along |
| 71-90% | 68 | **Twist:** he's not who we assumed |
| 90-100% | 36 | **Double twist:** status is reversed, then stop |

### Type E: Build Chain (60 s or 2-3 min, "you", present tense)

One humble act grows, problem by problem, into a system that feeds itself. Use hook formula D.

**Write it from `references/templates/build-chain-template.md`.** It has the topic check, problem menu, beat sheets for 60 s and 2-3 min, sentence moulds, picture plan and checklist.

**The engine:** simple act → "But" problem → "So you" fix with one hard number → "That's the ___." → repeat → the fixes feed each other → back to the simple act.

### Rules for every type

- **Something moves the wrong way at 25-50%:** a false alarm, a lost race, or a fake paradise.
- **The turn lands at 50-70%**, opened by a calm time cue: a night, a season, a day of the week. (Type D's twist sits later, at 71-90%, after the ask; Type E's turn is the threat at 60-75%.)
- **Use one rule-of-three in objects:** coin, paper, closed. One ball, another, all eight.
- **Withhold the technical term** until late, or leave it out.
- **Deliver the promised answer**, in words or in pictures.
- **Stop hard.** The last line is under 15 words and quotable. The final word lands within 1.2 s of the end. No call to action and no end card.

---

## 4. SCRIPT VOICE

**Do:**

- Use short, plain words, averaging 11-17 words per sentence, with none over 26.
- Start turns with But, Then, So, Now, You see, Meanwhile, Instead.
- Use concrete details: numbers, days, materials, prices.
- Use dry understatement for jokes, then keep moving.
- Include one or two short mocking lines in character.
- Plant a nickname or insult that can return later.

**Never:**

- Say "did you know", "in this video", "let's dive in", or "fascinating".
- Explain a joke the picture already tells.
- Ask for likes, follows or comments.

---

## 5. VOICEOVER

The provider, voice, accent, persona and language come from `brand.json` (`voice`). The rest is locked.

| Setting | Target |
|---|---|
| Speaker | One narrator throughout, doing the dialogue too |
| Accent and type | `voice.accent` and `voice.persona` from `brand.json` (default: American, young adult male, warm and conversational, like telling a friend something wild) |
| Pace | 200-230 words per minute |
| Pitch | Wide and expressive, swinging more than an octave. Never a flat read |
| Pauses | Almost none. Sentences run together, with a short beat only at the turn and before the closer |

**Direct every line for its emotion.** On tag-based models (for example ElevenLabs v3 and later), write it inline. On providers without tags, use their own style or emotion controls per line, or split the take by emotion:

```
[confident storyteller voice, talking fast] Hook line.
[amused] The crowd reaction.
[fast, conversational] You see, the setup.
[dry, playful] The joke setup. [calm, quiet voice] The strange claim.
[mocking, holding back a laugh] The taunt.
[sarcastic] The nickname.
[low, serious voice, slower] Then, the turn.
[quiet, chilling voice] The key question.
[low, steady voice, slow] The closer.
```

**Avoid flat free text-to-speech voices. Don't clone a real creator's voice.** Tags must describe something audible. Use capitals to stress a word, as in AREN'T.

**Optional ElevenLabs adapter:** `references/camo-tree/tools/gen_take.mjs` (one take with character timestamps), `list_history.mjs` and `fetch_history.mjs` (fetch earlier takes without new charges). They read `ELEVENLABS_API_KEY` and `ELEVENLABS_VOICE_ID` from the project's `.env`. Never put a key in `brand.json`, a script or a message.

**After generating:**

1. Transcribe the take and compare every word with the script (`tools/transcribe.py voice.wav "rare words from the script"`). Automatic transcription can miss words, so check any gap by transcribing that moment alone.
2. Trim silences first. Speed up only as much as needed to reach pace.
   - **Find each phrase's edges from the audio level**, not from the TTS word alignment alone: walk back from the aligned start while the level stays above the noise floor. The alignment can sit 100-200 ms late and the cut clips the first consonant ("Neither" became "either" on one film).
   - **Transcribe again after every trim and every speed change.** The transcript must match the script word for word.
3. Drive captions, camera moves and sound from the final word timings.

**Removing a phrase from a finished short.** Don't re-record, and don't slice the finished mix, because the music would jump:

1. Cut the phrase out of the **clean voice file**, at the silences on either side. Use 5 ms fades and leave about 0.1 s of pause.
2. In the word timings, blank the removed words (keep their slots, since other files count by position) and shift every later word earlier by the amount removed.
3. Re-space any camera move or face that was timed to the removed words.
4. Rebuild the music and effects on the new timings, then re-render.
5. Transcribe that moment again to confirm the phrase is gone.

Keep the clean voice file and the separate sound layers for every short, so this stays possible.

---

## 6. ANIMATION STYLE

**Format:** `format` in `brand.json` (default 1080x1920, 30 fps). Every number in this file assumes 1080x1920; scale pixel sizes with the height.

> **LOCKED LIGHT. Lighting, shadows, glow and reflections. It wins over every other lighting rule in this file.** Derived from a frame study of five reference shorts and a before/after test.
>
> **Read `references/light-kit/LIGHT.md` before writing any `Scene.tsx`, and use its `lightkit.tsx`.** It has the code, the wiring steps, starting values for lamp-lit, day, dusk and night, and the mistakes already made.
>
> **Plan the light first.** Every shot has one light the viewer can see (a bulb, sign, window, fire, screen, jewel or the sun), chosen in the shot list. That one light does five jobs: it glows, lights the character, draws the rim, casts the shadow, and shows in the floor.
>
> 1. **The whole character takes the light, ink included.** Warm near a lamp, violet on the far side. The **rim is a crescent of the light's colour outside the outline**, about 9 px, thick toward the light and gone on the far side. Hair, hat, arms and legs get it too. Strong for lamps behind the character, light at dusk, none under a high daytime sun.
> 2. **Shadows are violet, never grey or black, and colour is strong.** The fill is blue-violet. The darkest 5% sits around 30 (0-255), and the average colour strength is 20 or more.
> 3. **Glow keeps its colour and includes the characters.** Bloom runs on the unclipped frame, before tone mapping. Faces stop just under the glow threshold so the eyes stay black.
> 4. **Reflections are real.** Polished floors mirror the set, sharp at the contact and softer with distance. Metal reflects the actual room.

> **LOCKED LOOK v3. This is the style.** Where anything else in this file disagrees, this box wins, except on lighting, where LOCKED LIGHT above does.
>
> - **Working code to start from:** `references/source/` (Remotion + three.js; see its README for which files a new film replaces). It is a finished 14-second short, "The Lighthouse in Pyjamas", with its filled `PRODUCTION_BRIEF.md`. `src/draw.ts` is the character painter (faces, costumes; call `setLook('locked')` first), `src/cast.ts` the acting, `src/lookmotion.ts` the motion filter, `src/Scene.tsx` the lights (wired through `LitCard` and `LightPost`), `src/world.tsx` + `src/lighthouse.tsx` the set (`src/envkit.tsx` + `src/lookworld.tsx` hold optional props and depth layers), `src/cues.ts` the timing, camera and palettes, and `tools/` every check.
> - **What the look looks like:** `references/acting/img/face_kit.jpg`, `references/acting/img/film_faces.jpg`, `references/light-kit/img/`, `references/nature/img/`, `references/source/demo_sheet.jpg` and `references/camo-tree/camo_tree_v1_sheet.jpg`.
>
> **Lights on characters: every light source casts a rim glow on its side, scaled by its intensity.**
> - Characters stay flat paint, but every scene light touches the whole card, ink included, and draws a rim outside the outline (LOCKED LIGHT, rule 1).
> - Rim strength = lamp intensity / distance squared, and it is strongest when the lamp is beside or behind the character.
> - The baked lilac face shade and the body shade sit on the side AWAY from the strongest light (`lightSide()` sets `shadeSide`). They are never fixed to screen-right.
>
> **Characters and sprites cast real shadows.**
> - Characters in the locked look throw shadows on walls and ground next to them.
> - Each card has an invisible twin turned to face the main shadow light. The twin carries the cut-out (`alphaTest` on its own material, because three copies map, alphaTest and side from the object's material into the shadow pass), so the real silhouette casts the shadow.
> - Babies, animals and props drawn as sprites get the same twin.
> - Keep a soft violet contact pool under the feet (`#1A0E38`, about 0.6 opacity).
> - **Place the sun so these shadows land inside the shot.** Test with a still. A low sun behind or beside the lens throws them out of frame or behind props. For a Mediterranean village that meant a mid-morning sun (elevation about 0.55 rad) from the side.
>
> **Shadows and light on the set.**
> - Fill is low so shadows read, and blue-violet (values by time of day in `LIGHT.md`). Aim for shadow at about 0.4 of lit brightness, with blue falling less than red: the reference shorts' shadows measure about 0.4 red, 0.43 green, 0.7 blue.
> - Sun shadow: 4096 map, frustum tight around what the shot sees (about ±2.6-12 m), radius about 2.5, normal bias 0.02.
> - Every practical that matters casts a shadow: candelabra, hearth, the main lamp. Hang the main lamp off-centre so small props throw angled shadows. Moonlight comes through windows as narrow spotlights, so the frames and curtains cut it into bars.
> - Dark contact discs (radial pools, 0.6-0.85 opacity) go under every prop that meets the ground: table and legs, rocks, pots, posts, barrels, the cradle, even little map flags.
> - Glossy floors and tables (roughness about 0.3). Polished floors get the mirror pass (LOCKED LIGHT, rule 4).
> - Sky: a deep zenith and a warm horizon with a strong gradient. Day exteriors are never washed out: median brightness 115-140, never above about 150.
> - Point the sun so reveals are side-lit or backlit: the sun behind the subject, long shadows running at the lens.
>
> **Costumes.** Period-true and layered, with patterns.
> - Example (1760s Mediterranean mother): a dark laced bodice with a red front panel over a white chemise with puffed sleeves; a pleated red skirt with two ochre hem bands; a linen apron with a stitched band, a pocket flower, a lace hem and ribbon ties; a dotted headscarf knotted at the side; a coral necklace with a cross; gold earrings.
> - A plain coat plus apron is not enough for a lead.
> - Cloth reads as cloth: a fine twill, stitched hems, piping, sashes, belts.
>
> **Camera and framing.**
> - Open wide, swoop in about 0.5 s, push slowly through the beats, and punch in on the shock.
> - Hard-cut to an over-the-shoulder shot for reveals: the character big in front, the thing behind them, the sign turned to face that lens.
> - Never park the lens behind a prop's back (a signpost's black board).
> - Keep half-cut faces off the frame edge; hide a sprite for one shot if you must.
> - White speed lines are a comic accent, only on the fastest moves (camera speed over about 8 m/s). Motion blur is the main speed cue (realistic environments template, effect 1).

> **LOCKED: MOTION AND THE PICTURE OVERLAP AUDIT.** Two failures this lock exists to prevent: characters or objects overlapping or passing through each other, and movement that "looks animated as hell". This is a gate. It wins over the motion notes in `ACTING.md` and in older parts of this file.
>
> **Motion: hold, accent, drift, hold.** Frame-by-frame study in `references/acting/LOOK_MOTION.md`; the filter is in `references/source/src/lookmotion.ts`.
> 1. **Characters are dead still between actions.**
>    - No idle sway, bob or loops.
>    - Breathing only: the head moves at most 1 px, plus blinks.
>    - The camera carries the energy, never jiggle on the cast.
> 2. **Every action is a slow wind-up, a short fast move, then a hold.**
>    - Wind-up: 6-12 frames back at 1/4 to 1/6 of the move's speed, eased.
>    - Move: 3-7 frames.
>    - Gestures ease out. Impacts stop dead on one frame, then hold.
>    - Use `act(t, at, wind, hit)` and `ease()` in `cast.ts`.
> 3. **No overshoot, no wobble.**
>    - The pose filter is critically damped (`WN = 1.1`, no springs).
>    - Secondary pieces (a hat, a loose strap) lag 2-4 frames and make one hop, no ringing.
> 4. **The face reacts first; the body follows about 12 frames later and never changes size.** No shock size pop. The face changes on one frame.
> 5. **Walks:**
>    - Legs swing about 15-20° each way. The body stays upright.
>    - The actor is never lifted, so the feet stay on the floor. Head bob is under 0.03 head heights.
>    - Entries slide in on a steady walk with no hop.
>    - Runs: a step every 4 frames, head bob about 0.1 head heights, no squash.
> 6. **Lean into work and hold it.** Tip the whole body 20-60° over the task and keep it there. Hands stay on what they work (crank, rail, hilt), and the prop moves with the hand every frame.
> 7. **Check the stillness.** Track a head on our render with `references/acting/track_head.py` (head travel per frame in head diameters). Between accents, ours must stay under about 0.016 head diameters per frame, as still as the reference study.
>
> **Overlaps: the picture audit is the check that counts.** Code and wiring are in `references/audit/` (README).
> 8. **The numeric check is not enough.** `overlap_check.ts` passed one trench film CLEAN while 38 spots clipped. It ignores arms, held props and card-against-card, and tests poses from before the motion filter.
>    - Before every render, run `node tools/audit.mjs` over the whole film. It renders depth per card against the set, every frame.
>    - Overlay each flag on a still with `tools/audit_overlay.py` (red = buried, cyan = touching) and fix it in the pose, path, prop or camera.
>    - Re-audit until 0 frames are flagged, then also run `overlap_check.ts` (start from `references/audit/overlap_check.example.ts`; it catches feet with no floor under them).
>    - A flag kept on purpose (a hand on a shoulder, particles) is named in the brief.
> 9. **Narrow spaces** (trenches, corridors, cockpits, aisles of about 1.1 m):
>    - A camera looking down the space makes every flat card stand across its whole width.
>    - Put actors on the centre of the walkable strip, not the middle of the room: on one trench film that was z 0.22, between the fire-step edge and the back wall.
>    - Keep arms tucked and long props slung steep, so the card's half-width (arms, brim, prop ends) fits the clearance at every height.
>    - Contact distance is 0.12-0.15 m from a wall (the body's half-thickness), never 0.
> 10. **Never lean a card back inside a narrow space.** The look-up `tilt` (up to 0.75 rad for high cameras) is capped at 0.06 rad when the actor is below ground or between walls. A leaning card puts the head into the wall.
> 11. **Held props must clear the floor and walls.**
>    - A carried spade is gripped near its balance point so the blade hangs above the boards.
>    - A slung rifle sits steep (-0.24 rad), so the butt stays against the hip.
>    - Check every long prop in each pose: walk, crouch, landing.
> 12. **Loose ends and debris keep out of paths.**
>    - Cut wire springs back toward its own pickets.
>    - Thrown earth flies clear of the thrower's body.
>    - Scatter stones are not left on a walking line.
> 13. **0 audit flags is not the finish line.** On one film the audit was clean and the picture still showed a character overlapping the objects around him.
>    - **A wall between the lens and a body reads as a cut-out standing in the wall.** A crane behind a parapet showed only a soldier's head over the sandbags. Keep the lens on the actor's side of the wall: inside the slot, or straight above it along its line, never across the lip. A crane leaving a trench rises straight up and pulls back ALONG the trench.
>    - **The camera must never enter the set.** A crane went back and up at once and passed through the trench wall and the ground for 13 frames. Run `references/audit/cam_check.ts` (camera plus 6 cm probes against the collision set, every frame) until it is CLEAN.
>    - **Wire, posts and grass must not cross a figure's body.** Frame across the gap, so they stay at the frame edges.
>    - **Corners narrower than the brim:** take the turn across a cut rather than squeezing the card through it.
>    - **Review a still of every shot** (plus every crane's middle frames) for these before rendering.
>
> **LOCKED: REAL REFERENCES PER SHOT, DETAIL AND PHYSICS.** For every short made with this skill, take real references from the internet and match the details of each shot. No lousy environments or objects. Detailed objects with proper physics. This is a gate, not a guideline. It wins over anything below.
>
> 1. **References before modelling, for every shot.** Before building a shot's set or objects, open real references in the browser: museum collections, period or archive photos, product shots, location photos. Use 2-4 per set and per key object. In `PRODUCTION_BRIEF.md`, record for each shot:
>    - the URLs;
>    - the details to match (proportions, part list, materials, colours, wear, how things sit, lighting of the real place).
>
>    Build to those notes, and compare the stills with the references in every review round. An object or set with no logged reference is not finished.
> 2. **No lousy environments or objects.** Use many-part geometry with real textures (photo texture plates, or detailed procedural textures with bump). No primitive stand-ins, and no empty or thin sets wherever the camera looks.
> 3. **Proper physics.**
>    - Every prop is either held, placed at the holder's computed mitten position (from the card's limb maths, as in `references/camo-tree/src/story.tsx`), or resting on a surface with a contact shadow. Nothing floats.
>    - Nothing passes through anything. Run a per-frame overlap check of every actor and moving prop against furniture and walls before each render (`tools/overlap_check.ts`, from `references/audit/overlap_check.example.ts`). It must report clean.
>    - Dropped or thrown things fall, land and settle. Effects finish their arc.
> 4. **Report honestly.** Say which shots or objects were researched and which weren't.
>
> **LOCKED PRODUCTION METHOD v4: a reusable template for every finished video.** Apply it on top of LOCKED LOOK v3 for any topic, era or place. Where it disagrees with older text in this file, it wins. That includes depth of field, which is **always on**.
>
> - **How to use it:** copy `references/templates/PRODUCTION_TEMPLATE_v4.md` into the new project as `PRODUCTION_BRIEF.md`. Fill in its tables before building, tick them off while building, and ship it with the notes.
> - The rules below are generic. The bracketed examples come from the first film made this way, a WW1 observation-tree short (`references/camo-tree/`, Remotion 4 + @remotion/three + r3f 9 + three 0.180, with a contact sheet at `references/camo-tree/camo_tree_v1_sheet.jpg`). Use them only as a guide to the level of detail, never as content to reuse.
>
> **The standing instructions (eight, all required on every short):**
>
> | # | Instruction | Means in practice |
> |---|---|---|
> | 1 | Objects as close as possible to the originals | Real proportions, parts, materials and colours, modelled at metre scale |
> | 2 | Take inspiration from the web | Look up real photos, museum pieces and period drawings in the browser before modelling each hero object |
> | 3 | Take your time building with Python and three.js | three.js (Remotion + r3f) for the picture, Python for sound, contact sheets and checks; several still-review rounds |
> | 4 | Detailed object renders | Many-part geometry, no primitive stand-ins |
> | 5 | Sky, trees and relevant objects properly rendered | The nature kit, a palette per shot, full sets in every direction |
> | 6 | Additional details in the background | Story-telling far layers and debris, not empty horizons |
> | 7 | Depth of field, always | A DOF pass on every shot, with focus and aperture set per camera key |
> | 8 | Proper textures on the objects | A photo texture plate (procedural only where no plate exists) plus a bump map on every surface |
>
> **1. Reference research (instructions 1-2).**
> - List the hero objects (usually 4-10) in the brief's Object table. For each, open 2-4 real references in the browser: museum collections, archive photos, period manuals, drawings.
> - Note real size, part list, materials, colours, wear, and period-specific details. [Example: the field gun's shield with its sighting notch, wicker shell baskets, a scrim net on poles.]
> - Model to those notes. Put every deliberate change for the story in the honesty note.
>
> **2-3. Objects, textures, sky, trees and background (instructions 4-6 and 8).** Follow `references/templates/realistic-environments-template.md` (see "Sets and environments" below).
>
> **4. Depth of field on every shot (instruction 7).**
> - Use `LightPost` from the light kit, which has depth of field built in:
>   - It renders into a 4x-MSAA half-float target with a depth texture, so bright light isn't clipped before the glow.
>   - Then a full-screen gather blur with `coc = min(ap*|z-fd|/z, ap*1.35)` px, golden-angle sampling, and a depth test so sharp subjects don't bleed.
> - Every camera key sets `ap`, plus `fd` whenever the focus isn't the look point. Starting values:
>   - Close dialogue: 12-18.
>   - Mediums: 10-12.
>   - Wides: 8-10.
>   - Long-lens POV: about 10, focused on the far subject.
>   - Rack focus: interpolate `fd` between near and far.
> - Foreground at the lens goes soft and frames the subject. It never crosses a face.
> - Use a tiny near plane (about 0.008) when the camera sits inside something small.
>
> **5. Point-of-view shots (scope, binoculars, spyglass, keyhole, window).**
> - Draw the overlay in 2D over the picture: a dark frame with a hole, plus a reticle or rim to suit. Frame the subject inside the hole, not the full frame.
> - Hand wobble: look-point offset of about 0.006-0.012 rad, times `min(1, fov/7)`, so it shrinks as the zoom tightens.
> - Light the far subject from the front. Looking into the sun gives a murky backlit field, so give POV shots their own palette with the sun behind the viewer. Check which world axis is screen-right for that camera before nudging the aim.
> - Hold on each subject and whip between them on its word. Judge a POV only from a still taken during a hold.
> - Anything meant to look back (an eye, a sign, a slot, a face) is rotated as a whole group to face the viewer, and camera targets on it move with it.
>
> **6. Shooting inside small spaces (a tube, a cockpit, a cupboard, a tunnel).**
> - A 9:16 frame at under half a metre holds only a face. Fix it in this order:
>   1. Put the camera against the far wall.
>   2. Use a vertical fov of 96-102.
>   3. Scale the character to about 0.75 and raise them on an in-world prop so their eye line still works.
>   4. Leave headroom for shock poses.
> - Or cut to a halved cutaway of the same space.
> - Light only from the openings. Switch back to outdoor lighting the moment the camera looks out.
>
> **7. Build and check loop (instruction 3).**
> - Choreograph in code:
>   - `cues.ts`: word anchors, cuts, camera keys (monotone Hermite), punch-ins, jolts, palettes.
>   - `cast.ts`: positions and faces per shot.
>   - `story.tsx`: props in the actors' hands.
> - Render stills with `tools/stills.mjs <prefix> <frames...>`. Contact-sheet them with Python and PIL.
> - **After every round of fixes, look at a still of every shot** (start, middle and end of moving shots). Check:
>   - the lens is not blocked;
>   - faces are whole;
>   - POV subjects are inside the hole;
>   - nothing is murky or black;
>   - no foreground character hides the subject;
>   - the camera doesn't drift off the speaker mid-line (add a holding key before a swing);
>   - text reads the right way;
>   - nothing shows through the ground.
>
>   Log the fixes in the brief. Repeat until clean, and only then render.
> - Everything is a function of `t`: no state carried from one frame to the next, and no `Math.random`.
> - Probe geometry and timings headlessly with `npx tsx` (terrain heights, cue times) instead of guessing.
>
> **8. Sound in Python.**
> - A cue dump (`tools/dump_cues.ts` → `voice/cues.json`) feeds `tools/mix.py`, so sound follows picture edits.
> - Score: builds on the story's turn words ("So", "But") and hits on anchor words.
> - Synthesise story-specific effects. Take the rest from a licensed effects library.
> - Give each set its own ambience bed.
> - Levels: voice -14 LUFS, beds about 15 LU under, limited to -14 LUFS integrated, true peak under -1 dBTP. Keep the stems and the clean voice.
>
> **9. Final render and delivery.**
> - Render in the background to a new versioned file in `workspace.renders_folder`, `<Title>_<voice>_v<N>.mp4` (h264, crf 17, AAC 256k, `--gl=angle`).
> - Probe the specs, measure loudness with ffmpeg `ebur128`, and sample frames across the film.
> - Show the video in chat.
> - Write `<Title>_v<N>_NOTES.md` beside it, with the filled `PRODUCTION_BRIEF.md`, the topic check and sources, hooks, titles, script table, honesty note and checklist.

### World

- Real 3D sets, lit through the light kit (LOCKED LIGHT). Stylized and clean, never photoreal.
- Warm practical lights carry the scene: hanging lamps, bulbs, glowing windows, fires. Each one gets a point light with soft shadows and a strong emissive, so the bloom gives it a real halo.
- Only hot highlights bloom, in their own colour (LOCKED LIGHT, rule 3). Edges only darken where a light pool falls off (interiors, night). **Depth of field on every shot**: the subject is sharp, while the foreground at the lens and the far layers soften (see the v4 box).
- A low, wide lens: about 64-72 degrees vertical field of view, camera low (0.5-1.3 m; down in the grass or just above the table top), so floors, counters and ceilings rush away in perspective.
- Brightness to aim for (0-255): an interior median of 95-110 with the darkest 5% around 30; day exteriors with a median of 115-140. Faces stay the brightest large area, with the background at most about half their brightness.
- Comic accents: sweat drops, steam puffs, speed lines (rule in LOCKED LOOK v3).

### Sets and environments

**Build every set from `references/templates/realistic-environments-template.md`.** Copy it into the project as `SETS.md` and fill in one set sheet per set before modelling. It holds the set brief, the five dressing layers, real references, scatter and earthworks, photo plates, surfaces, depth, moving air, coasts, sixteen realism effects to pick from (motion blur, particles, ground that reacts, vehicle weight, dark creases, translucent materials, glow, fog, chase cameras, damage that stays, volumes held by the set, impact jolts, slow-motion proof, characters wearing the world, cloud shadows, in-world outlines), an effect sheet for every physical event, the hook-proof-reveal pattern for mechanism films, and how to hand the set to another model. For anything outdoors, also read `references/nature/NATURE.md` (grass, sky, clouds, trees).

In short, every set, even one on screen for 2 seconds, has:
- a wide shot that tells its story without narration;
- something at the lens, the characters in the middle, hazy far layers, and a finished sky;
- pattern and relief on every surface, with no primitive stand-ins;
- moving air, and everyone busy with a prop;
- the realism effects its story needs, and no others;
- photo texture plates on every main surface, a carved height-field ground, and dense scatter (2-5k pieces in a wide);
- every physical event planned on an effect sheet, finishing its arc: debris lands on the real surface and stays, damage stays, fire and smoke stop at the walls.

**Photo texture plates** can come from any image source the owner is licensed to use (an image-generation tool, a licensed texture library, or their own photos). Generate or pick them tileable and flat-lit.

**Films that explain a mechanism through physics** use three standard shots (hook, proof, reveal), with the proof event slowed down and the reveal an aerial where the layout reads as a shape the script names (template part 3, "Mechanism films").

**Handing the set to another model:** `cues.ts` is the contract, and the builder owns `world.tsx` plus its own files. Follow part 6 of the template, and always review its stills yourself before rendering.

### Color

- Give each video one strong complementary scheme, with saturation around 0.41-0.55. Warm interiors sit around Lab a* +12, b* +20.
- Cold where the light is ambient, warm wherever a visible light source is. Change lighting set-ups by cut or camera move, not slow fades.
- Shift hue with time and mood across the story, such as day, sunset, night, dawn.
- Let color carry meaning: a rage-purple face, a clean room sinking to blue.

### Explanations stay inside the world

Never use infographic overlays. Thin glowing outlines laid on the real geometry in 3D are allowed on aerials (template effect 16): they are part of the world, not an overlay. Use cutaways, x-ray views, depth diagrams, a corkboard with string, a dive into a phone screen, or physical proof such as a coin fitting in a gap.

**In-world signs carry the exposition and jokes:** banners, door signs, newspapers, calendars, chalkboards.

**Every spoken claim needs its picture on screen at that moment.** If the narrator says "red dot", a red dot is in frame.

---

## 7. CHARACTERS

**Every human uses one body plan. Only the costume changes.**

| Part | Spec |
|---|---|
| Head | 35-46% of height. Never a perfect circle: a wide bean (broader crown, flatter jaw), a rounded square, or an egg, tilted a few degrees. Vary the shape between characters. Flat off-white #FCF9F4, with a soft lilac-grey side shadow (#E2D3DB, outer ~20% of the face on the side away from the strongest light, curling under the jaw, soft edge; code in `references/source/src/draw.ts`, `shadeSide`). Takes the light's colour and rim (LOCKED LIGHT) |
| Body | Narrow, about 0.6 of the head width, attached straight under the head with no neck. Shapes: rounded barrel, flared bell coat, or bean. Clothes painted on, with a baked shade across the width (dark edge about x0.68) |
| Legs | Long and thin, about 0.9 of the head diameter. Feet stay planted; knees bend outward when the hips dip |
| Limbs | Curved "noodle" strokes, never straight sticks: elbows bow out (about 20 px on an 80 px head radius) and legs have a slight S. The bend animates with the pose |
| Hands | Small round dark mittens |
| Outline | Near-black warm brown #160C0E, about 0.1 of the head radius on the head (8 px at r = 80), 8.5 px on body and limbs, heavier along the bottom than the top. Inner details (seams, buttons) are solid line colour, never semi-transparent grey. Paint characters at 2x resolution so lines stay dark and crisp close to the lens |

**Face kit (swap parts, keep the head):**

- **Default eye (locked):** a tapered brow stroke (thick in the middle, pointed ends, a slight arch) with a flat-topped half-oval eye hanging right under it. This is the bored or smug resting face. Exact sizes for all the parts are in `ACTING.md`, section 6.
- **Other eyes:** an upright oval under the brow with a gap (open, happy), rings with dots (shock), arcs (happy, laughing), flat lines (squint, blink), squeezed `> <` (belly laugh, sob), gold sparkles (greed), one-eyed wink.
- **Brows:** the same tapered stroke; inner ends drop when cross, rise when worried.
- **Mouth:** a small leaf (pointed ends, fuller underside) as the neutral mouth, a tilted off-centre leaf for a smirk, tiny o, squiggle (worry), gridded teeth (biting, rage), wide grin, and dark-red open mouths with a pink tongue.
- **Accents:** stubble, mustache, sweat drop, rage steam.

**Consistency rules:**

- One species everywhere. No realistic humans.
- A design language, not a recurring cast. Each video casts someone new. The one exception is the owner's host from `brand.json`, when `host.use_host` is true and the story calls for them.
- One hero marker per story, a hat or color that stays fixed, so the hero can be found in wide shots.
- Extras are recolored copies.
- Line weight and colour never change. Head shape varies between characters but stays fixed for each one.
- Non-humans, such as animals and machines, can be more detailed than the people.

**For each character, give a card:** name, role, hero marker, costume, hex colors for head, body, accent and line, default expression, signature expression. **The host's card comes from `brand.json`** (`host`); only its fields differ from the body plan above, and its line colour and head colour stay locked.

### Faces and acting

**All the acting rules are in `references/acting/ACTING.md`. Read it before writing any `cast.ts`.** It has the rules, 19 moods with exact values (pictured in `references/acting/img/face_kit.jpg`), a word-by-word example, the mistakes already made, and the check to run before rendering.

In short: one strong face per phrase, changed on one frame on its word and held 8-30 frames, with a head tilt. Mouths move only on a sound that character makes and the viewer hears. Ducks, crouches and flinches go into the pose, never into the feet position (ACTING.md, section 4).

---

## 8. CAMERA

**The camera is always moving, with a new visual idea every 2-4 s.** No static shots: at the least, a slow drift. Two patterns both match the locked look: one long unbroken move, or set-ups that change every 2.3-3 s by a hard cut or a fast swoop (about 0.5 s, eased in and out, routed over shoulders rather than through heads).

**Replace cuts with:**

| Move | How it works |
|---|---|
| Fly-through | Rush through the world to the next place, with motion blur |
| Foreground wipe | A head, wing or pole sweeps past the lens and reveals a new setup |
| Shape-match dissolve | A round thing dissolves into a matching round thing |
| Ghost dissolve | About 0.4 s double exposure while the camera keeps moving |
| Screen dive | Push into a phone, poster or door until it fills the frame |
| Follow | Track a character through a doorway |

**Mechanism beats** (a fact proved by physics): cut about every 2-2.5 s, across at most 2-3 locations per 10 s, in the hook → proof → reveal pattern (environments template, part 3). Slow down the proof event only. Flat cards seen from above are tilted toward the lens (`LitCard`'s `tilt`).

**Inside a shot:** a slow constant drift, low wide angles with floors rushing at the lens, push-ins on punchlines ending on a huge face, Dutch tilts for comedy or unease, crane up for scale, orbit around the key object, macro on the proof. Use slower moves for dread and fast ones for jokes.

**Framing rules for vertical video:**

- The horizontal view is narrow. Check that everyone meant to be seen is inside the frame.
- Don't park the lens behind dark foreground objects like landing gear or engine rings.
- Show the lit side of the subject. Shoot from above when the proof is on top of something.
- Hold the key proof until its word has finished, plus about 0.3 s, before moving on.
- Tie camera moves to spoken words, not to fixed times, so a new take doesn't break them.

---

## 9. CAPTIONS

| Setting | Value |
|---|---|
| Words on screen | **One word at a time**, punctuation and quote marks dropped; clear the word 0.35 s after it ends if the next one hasn't started |
| Font | Heavy sans-serif, such as Inter Black or Poppins ExtraBold |
| Size | **About 3.4% of frame height, roughly 66 px at 1920 tall**, 11 px black stroke |
| Color | White, with no highlight color |
| Edge | Thick black outline plus a soft shadow |
| Position | Horizontally centered, about 60-62% down the frame (top of the word at about y 1150) |
| Motion | Swap on each word start; a tiny scale-in over about 2 frames is allowed |

Keep the caption zone clear of important in-world text. Captions sit on top of the picture with no background box.

**Off by default, only when the user asks:** a title question over the first 3-4 s, and pop sounds on caption entries. Never a CTA end card or a watermark.

---

## 10. SOUND

| Setting | Target |
|---|---|
| Final loudness | About -14 LUFS, true peak under -1 dBTP |
| Loudness range | 1.8-3.5 LU, so compress firmly |
| Voice | About -14 LUFS |
| Music + effects together | 15-19 LU below the voice (effects-led films with no score: about 11 LU) |
| Stereo | Effectively mono |

**Music:** sparse, tinkly and mysterious, using music box, glockenspiel and plucked strings. No hard beat to cut to. Thin it out or drop it around the turn.

**Effects:** whooshes on camera moves, small pops and dings on visual gags, a few foley touches such as footsteps and clinks, and only rare risers. They should be felt more than heard.

**Effects-led films** (no score):
- One bed per place (wind, a far rumble, birds, room tone), changing when the place changes (more wind as the camera lifts).
- Every physical event gets its layers: the cause (a shot, a throw), the travel (a zip or whoosh panned with the motion), the impact (a thud plus grit), and the aftermath (patter, settling debris).
- Duck the effects lightly under the voice, but never under the big hit.

**Check every made or chosen sound before it ships.** If you have an audio-analysis tool or skill (for example earshot), run it and quote the result; otherwise check by its spectrum and by asking the owner to listen. Rebuild any sound that reads as something else (one film's first rifle shot read as a snare hit until it was rebuilt).

Check licenses on all music and effects, and confirm that the voice plan in `brand.json` allows commercial use (`voice.commercial_use_confirmed`).

---

## 11. TITLE

About 4-7 words, naming an object plus a tension, without revealing the mechanism. Patterns:

- The [X] That [Verb] [Y]
- Why [Common Belief] Don't Work
- The [X] Nobody Wants in [Place]
- [X] vs [Y]
- How [Odd Cause] [Effect]

---

## 12. WHAT TO DELIVER

1. **Topic check:** mechanism, what looks wrong, sources, and invented details
2. **Three hooks**, with your pick and why
3. **Three titles**
4. **Full script:** a table with time range, beat and line
5. **Directed voiceover text**, ready to paste, with tags (or per-line direction for the provider in `brand.json`)
6. **Character cards** (the host's from `brand.json` when used)
7. **World bible:** locations, palette and the hue shift across the story, plus a **set sheet per location** and an **effect sheet** row for every physical event (both from `references/templates/realistic-environments-template.md`)
8. **Shot list:**

   | Time | Narration | Visible light source | Camera start → end | Transition out | Character and expression | In-world gag or sign | Caption risk | Sound |

9. **Sound cue list**, with times tied to words
10. **Honesty note:** what's real, what's invented, and what you couldn't verify
11. **Production brief (v4, for any finished video):** a filled copy of `references/templates/PRODUCTION_TEMPLATE_v4.md`, started before building and kept up to date through the still-review rounds. It covers the standing instructions, hero-object references, sets, shot list with focus and aperture, POV and small-space shots, the still-review log, sound and delivery.

---

## 13. FINAL CHECKLIST

Report pass or fail for each. Fix any failure before finishing.

**Setup**
- [ ] `brand.json` read; the voice, format, host and channel used come from it

**Story**
- [ ] Hook done by 6 s, with no intro and a specific odd detail
- [ ] Something goes the wrong way before the turn
- [ ] Turn lands at 50-70% with a time cue (Type D twist at 71-90%; Type E threat at 60-75%)
- [ ] Type E only: passes the checklist in the Build Chain template (step 6)
- [ ] A rule-of-three is present
- [ ] The promised answer is delivered
- [ ] Closer under 15 words, with no call to action

**Picture**
- [ ] First frame shows the strange thing, in motion
- [ ] Camera always moving, with a new visual idea every 2-4 s; set-ups change by swoop, fly-through or hard cut
- [ ] Every spoken claim is visible when it's said
- [ ] Key proof shots are clear, lit and held long enough to read
- [ ] Characters match the locked look: shaped heads, narrow bodies, long curved limbs, tapered-brow eyes, leaf mouths, near-black bottom-heavy outlines
- [ ] Light: every shot has one visible light source, and its glow keeps its colour (nothing burned to white)
- [ ] Light: metal and polished floors reflect the set; shadows are violet; darkest 5% around 30, colour strength 20 or more (measured on stills)
- [ ] v4: depth of field on every shot (every key sets `ap`, and `fd` where needed); the subject is sharp and the foreground is soft without crossing a face
- [ ] v4: hero objects are modelled from real references found in the browser, part by part at real scale; sign and paper text reads the right way
- [ ] References lock: every shot's set and key objects have logged web references (URLs + details matched) before modelling; no thin sets or primitive stand-ins
- [ ] References lock: no floating props (held at the computed mitten or resting with a contact shadow); per-frame overlap check reports clean
- [ ] Motion lock: cast dead still between accents (no idle loops), every action = slow wind-up, 3-7 f move, hold; no overshoot or size pop; walks never lift the actor
- [ ] Audit lock: `tools/audit.mjs` over every frame reports 0 flagged frames (or each kept flag named in the brief), each flag looked at on an `audit_overlay.py` still; `overlap_check.ts` and `cam_check.ts` also clean
- [ ] Narrow spaces: actors on the walkable centre, cards upright (tilt <= 0.06 rad), arms and long props inside the clearance
- [ ] v4: POV shots have their subject inside the circle and lit from the front, wobble scaled by zoom, and a hold on each subject; things that stare back face the lens
- [ ] v4: shots inside small spaces show head and shoulders, not a face filling the frame
- [ ] v4: a still of every shot was reviewed after the last round of fixes
- [ ] One strong color scheme, with a hue shift across the story
- [ ] Every set passes the check at the end of `references/templates/realistic-environments-template.md`
- [ ] Every main surface uses a photo plate that shows in the render; the ground is carved, with dug earth in layers and scatter at density
- [ ] Every physical event finishes its arc: debris lands on the real surface and stays, damage stays, fire and smoke stop at the walls, and the overlap check covers debris paths
- [ ] Mechanism films: the proof event is slowed and the aerial reads as the shape the script names
- [ ] Faces and acting pass the check in `ACTING.md`, section 9
- [ ] Every character is lit by the scene lights, ink included, with the rim outside the outline on the light's side (none in high daylight) and no fog over the eyes; its face shade is away from the key, and it casts a real shadow that lands inside the shot (checked in a still)
- [ ] Low violet fill so shadows read (about 0.4 of lit), contact discs under every grounded prop, practicals cast shadows, the sun placed for side or back light
- [ ] Lead costumes are period-true and layered (bodice, sleeves, apron, scarf, jewellery), not a plain coat, with visible cloth detail

**Sound and captions**
- [ ] 200-230 words per minute, with line-by-line direction
- [ ] Every word checked against the script, transcribed again after the last trim or speed change
- [ ] Every made or chosen effect checked (audio-analysis tool result quoted, or listened to by the owner)
- [ ] About -14 LUFS, with music and effects 15-19 LU under the voice
- [ ] Captions one word at a time, about 66 px, white with black edge, about 60% down

**If a video was rendered**
- [ ] Sample frames across the whole video and compare each with what's being said at that moment
- [ ] Measure the audio
- [ ] State plainly what you couldn't verify, such as how the voice sounds or how it plays in motion
- [ ] Save each new render as a separate file with a version name, leaving earlier versions untouched

**Originality and honesty**
- [ ] Your own story, characters and designs
- [ ] Core facts sourced, or the story is clearly framed as an imagined scenario
- [ ] Legends flagged in the script, with invented details listed
- [ ] Music, effects, texture plates and the voice are licensed for commercial use
