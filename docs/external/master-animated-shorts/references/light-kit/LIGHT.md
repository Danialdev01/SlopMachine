# The light kit: how to light a short

Four changes measured off the reference shorts and tested on a full film before being locked. Read this before writing any `Scene.tsx`.

- **Code:** `lightkit.tsx` (`LitCard`, `setCardLights`, `LightPost`). Copy it into the project's `src/`.
- **Pictures:** `img/four_changes.jpg` (each change, before and after) and `img/by_time_of_day.jpg` (six lighting set-ups).
- **Wiring example:** `../source/src/Scene.tsx` (the lighthouse demo) shows where the lights, cards, contact pools, sun shadow box and post pass sit in a scene; `../source/src/cues.ts` `palette()` holds its two set-ups (day and backlit).

## Plan the light first

**Every shot needs one light source the viewer can see**: a bulb, sign, window, fire, screen, jewel or the sun. Pick it while writing the shot list. Without one there is nothing to glow, rim or reflect, and the kit does very little.

That one light then does five jobs: it glows, it lights the character, it draws the rim, it casts the shadow, and it shows in the floor.

## The four changes

| # | Change | How it's built |
|---|---|---|
| 1 | **The whole character takes the light**, ink included, and the **rim sits outside the outline** | `LitCard` shades every pixel of the card by each light's colour, distance and direction. The rim is the card's silhouette slid about 9 px toward the light and drawn behind it, so it is thick on the lit side and gone on the far side |
| 2 | **Violet shadows, stronger colour** | A blue-violet hemisphere light fills the set. Contact pools are `#1A0E38` at 0.6. The grade lifts the blacks toward violet and raises saturation 1.28x |
| 3 | **Glow keeps its colour** | The frame stays linear and unclipped (half float). Bloom happens before tone mapping, characters included. The tone curve compresses the brightest channel and the others follow, so orange stays orange. Lit paint tops out just under the bloom threshold, so a bright face never fogs its own eyes |
| 4 | **Real reflections** | The scene is rendered again from under the floor, and polished floors show it, sharp at the contact and softer with distance. Metal reflects a probe of the actual room |

## Wiring it in

1. Copy `lightkit.tsx` to `src/`. Give materials a name: in the `tm()` factory add `m.name = key`.
2. Replace `RimCard` with `LitCard` (same props). **Keep** `setRimLights` and `lightSide`: they still pick the side for the face's painted shade.
3. Replace the `DOF` component with `<LightPost fd ap bloom probe pkey floors />`. Depth of field is inside it. Don't keep both.
4. Call `setCardLights(lights, { amb, ambI, at, level })` each frame, before the characters. The **first** light throws their shadows. `at` is where the lead stands; `level` is how bright they read there.
5. Give every visible source a strong emissive (bulb 40, jewel 10-30). Its point light goes in the same place.
6. Other passes go inside `LightPost`: AO and mist between the scene render and the depth of field, motion blur after the depth of field and before the bloom. **They haven't been combined with the kit yet**, so check a still.

```tsx
const lights = [
  { pos: LAMP, col: '#FFE3BC', cardCol: '#FFF1D6', i: 25 },          // key; cardCol keeps the face from going pink
  { pos: BULB, col: '#FF9838', i: 26, rim: 4 },                      // behind the lead: draws the gold rim
  { pos: JEWEL, col: '#4C86FF', i: 0.5, fill: true },                // small local glow: tints, no rim
];
setCardLights(lights, { amb: '#6E6CFF', ambI: 0.055, at: lead.pos, level: 1.65 });
// in the JSX: a pointLight for each entry, and
<hemisphereLight args={['#5258E8', '#3A2470', 0.5]} />
<LightPost fd={c.fd} ap={c.ap} bloom={0.42} probe={[x, 1.2, z]} pkey={'s' + shot} floors={['hallFloor']} />
```

## Values by time of day

Start here, then judge a still.

| | Lamp-lit room | Day | Dusk, low sun | Night |
|---|---|---|---|---|
| Hemisphere (sky, ground, strength) | `#5258E8` `#3A2470` 0.5 | `#8C98FF` `#6A588C` 1.0 | as day | `#3A48C0` `#1E1436` 0.5 |
| Card ambient `amb`, `ambI` | `#6E6CFF` 0.055 | `#DCDCFF` 0.5 | `#A89CFF` 0.3 | `#C0B4F0` 0.14 |
| `level` | 1.65 | 1.3 | 1.15 | 0.75 |
| Rim | 4 on a lamp behind | **0** | 0.6 on the sun | 0.8 moon, 3 on a lamp |
| `bloom` | 0.42 | 0.14 | 0.42 | 0.14 if a sign must be read, else 0.42 |

## Check against these numbers (0-255)

| | Aim for |
|---|---|
| Middle brightness, interiors | 95-110 |
| Darkest 5% | about 30. Never crushed to black |
| Average colour (Lab chroma) | 20 or more. the reference shorts average 27 |
| Colour in the shadows | 15 or more, leaning violet. the reference shorts average 28 |
| Lit face | about 250, 231, 226 in warm light. Pink means the key is too orange: set `cardCol` |

## Mistakes already made

| Symptom | Cause | Fix |
|---|---|---|
| Grey, foggy eyes | The face is brighter than the bloom threshold | Keep the cap in `LitCard`; lower `level` |
| White outline round people in daylight | Rim on an overhead sun | Rim 0 by day |
| Purple faces by day, blue faces at night | A saturated card ambient | Use the pale ambients in the table |
| Sign letters wash out | Bloom from a large bright area | `bloom` 0.14 |
| Glow turns yellow or white | Colours clipped one channel at a time | Only clamp by the brightest channel |
| The floor pool is bigger than the lamp | The floor's own glossy highlight on top of the mirror | Keep the `directSpecular *= 0.2` line |
| Everything hazy | Too much bloom on mid-tones | Keep the `0.010` floor in `PRE` small |

## Not solved yet

- **Props don't throw shadows onto characters.** In the reference shorts they do. A sun-only version can be built by giving `RimCard` a receive-shadow pass for the sun alone.
- **Only one shot has been checked in motion so far.** The other set-ups were checked as stills, so check yours in motion.
- **The set itself sets the colour ceiling.** Beige walls stay dull under any light, so paint sets in stronger colours.
