# How characters move in the locked look (frame-by-frame study)

**Sources:** four reference shorts in the locked look, studied at 30 fps (contact sheets at 1 fps, every-frame strips of 12 actions, and head tracks made with `track_head.py`, next to this file).

Distances are in head diameters (D); speeds are in D per frame. The tracks include some camera motion, so treat the numbers as close, not exact.

## 1. The rule underneath everything: hold, accent, drift, hold

A character in the locked look is **dead still most of the time**. Motion comes in short accents between holds.

- **A laugh:**
  - He holds for 10 frames, with the head moving ≤ 0.012 D/frame.
  - Then comes a **3-frame accent**: the head drops 0.31 D, peaking at 0.16 D/frame, as he doubles over.
  - A second 3-frame accent sways it 0.26 D sideways.
  - Then a slow drift of about 0.03 D/frame for about 20 frames, and a hold again (14 frames under 0.016 D/frame).
  - He **never springs back**: after an accent the body keeps easing the same way, then stops.
- **Drilling:** for 30 frames the body barely moves. Only the hand cranks in small circles, and the hand stays on the crank.
- **Shared idle:** none. Characters waiting their turn just stand there. The only "life" is a blink or a face swap.

## 2. Anticipation → action → stop (measured)

| Action | Anticipation | Main move | Stop |
|---|---|---|---|
| Rolling a heavy ball | 9 frames back, about 0.03 D/frame, eased in and out | 7 frames forward, peak 0.13 D/frame (about 4× the anticipation) | Eases to a stop, then **one** slow 0.08 D return over 5 frames (follow-through), no wobble |
| Sword whack | 12 frames winding back 0.6 D at 0.05–0.07 D/frame | **4 frames**, 0.4 D/frame (about 6× the wind-up) | **Dead stop in 1 frame** on impact, held; only a small impact shake (about 0.06 D) |
| Laugh (above) | 10-frame hold | 3 frames | Slow drift, then hold |

**The pattern:**
- The anticipation is slow, about 1/4 to 1/6 of the action's speed.
- The action is short: 3–7 frames.
- Impacts stop on a frame; gestures ease out.
- Nothing overshoots and oscillates.

## 3. Walking and running

- **Walk:**
  - Thin legs scissor about 15–20° each way.
  - About 6 frames from passing pose to full stride.
  - Body upright.
  - Head bob too small to measure (under 0.03 D).
  - Arms hang or hold their prop.
  - The foot on the ground does not slide.
- **Run toward the lens:**
  - Head bob of about 0.12 D peak to peak, one step every 4 frames (an 8-frame cycle).
  - Almost no sideways sway.
  - The body stays in one piece; it doesn't squash.
- **Entering frame:** characters slide in on a steady walk. There's no hop, bounce or ease-in on the position.

## 4. Body acting: they lean into things and stay there

- **Whole-body pitch is the main tool:**
  - 20° over a drill, held;
  - 45° in a heavy wind-up, over 20 frames;
  - about 60° over a cart rail, held through the line.
- **The head rides with the body.** It may add a small extra tilt.
- **Hands stay in contact** with what they work: a crank, a rail, a held object, a sword hilt. The prop moves with the hand on every frame.
- **Feet stay planted** unless walking. A lunge is done by bending the legs and pitching the body, never by sliding the feet.

## 5. Faces lead, bodies follow

- **Shock:** the eyes swap to rings **on one frame**. The body doesn't react until about 12 frames later, when both arms rise over about 4 frames.
- **Head turn:** from the back of the head to full face in about **5 frames**, with the face sliding round the head. Then the body squares up over the next few frames.
- **Mouths:**
  - The speaking character's mouth flaps on syllables, and only that character's.
  - Listeners keep a fixed face with an occasional blink.

## 6. Fast comic moments

- **Dive or startle:**
  - Seated characters pop to standing in 3–4 frames.
  - Their hats keep going up after the body stops: secondary action lags 2–4 frames.
- **Pickaxe smash:** the same pattern as the whack. A slow raise, a 3–4 frame strike, and a hard stop.
- **Comic accents are rare and fast:** speed lines, a jolt. Everything around them is still.

## 7. Groups and space

- People stand apart in depth.
- They sit **on** benches and lean **on** rails. Nobody passes through furniture or through each other in any frame studied.
- Background characters hold a pose and react late (a few frames after the lead).

## 8. Camera versus character

- The camera is always moving: slow push, drift, orbit.
- The characters are mostly still.
- The sense of life comes from the camera plus the accents, **not** from constant jiggle on the characters.

## The mistakes this study fixed

| Before | Locked look |
|---|---|
| `life()`: a constant body slide of ±6 px plus a head bob at about 1 Hz on everyone | Dead still between accents |
| Spring filter, damping 0.65: every pose overshoots about 7% and wobbles back | No overshoot; ease out, or a hard stop on impacts |
| The whole sprite scales up 22% on every shock | Face swaps on one frame; the body reacts about 12 frames later, without changing size |
| The walk lifts the whole actor 6.5 cm (feet leave the boards) and the legs swing about 24° | Feet on the ground, legs about 15°, no visible bob |
| Gestures arrive at one speed | Slow anticipation, then a 3–7 frame action at 4–6× the speed |
| Few held leans | Big held leans into the task (20–60°) |

## Checking your own render

```
python track_head.py <your_render.mp4> <start_s> <frames> <head_x> <head_y> ours
```

Between accents, the speed column should stay under about 0.016 D/frame.
