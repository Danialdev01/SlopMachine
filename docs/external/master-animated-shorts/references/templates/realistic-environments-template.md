# Realistic environments and details: reusable template

For any film whose world should look rich and real. The characters stay flat cartoon cards; the realism comes from the set, the physics and the camera around them.

**No reference video is needed.** The defaults below are the targets. A reference reel, when the user gives one, only overrides some of them (SKILL.md, "Reference reels").

**How to use it**

1. Copy this file into the new project as `SETS.md`.
2. **Find the proof event:** the one physical event that shows the film's mechanism (a bullet stopped by a corner, a bow wave cancelling a hull wave). It becomes the slowed-down proof shot (effect 13), and the layout it explains becomes the aerial reveal (part 3, "Mechanism films").
3. Fill in one set sheet (part 1) for every set, before modelling anything, starting with its real references.
4. Fill in one effect sheet row (part 1b) for every physical event.
5. Tick the realism effects (part 2) that the story needs. Skip the rest.
6. Build with part 3, plus part 4 for the effects you ticked. If another model builds the set, hand it over with part 6.
7. Run the check (part 5) on stills before rendering.

**Every set gets the full build, not just the opening ones**. A 2-second set still counts. Set building is the main work; camera changes alone never count as the upgrade.

Read these too. They aren't repeated here:
- **Lighting, glow and reflections:** `references/light-kit/LIGHT.md`
- **Shadows:** SKILL.md section 6, LOCKED LOOK v3
- **Grass, sky, clouds and trees:** `references/nature/NATURE.md`
- **Reference photos for hero objects:** the object table in `PRODUCTION_TEMPLATE_v4.md`

(Paths are from the skill folder.)

---

## Part 1. Set sheet (copy one per set)

**Set:** [ ]  **Shots:** [ ]  **Place, time, season, weather:** [ ]

| | This set | Example |
|---|---|---|
| **What happened here just before?** | [ ] | Zombies overran the street |
| **Who lives here, and how are they coping?** | [ ] | A family, holding out |
| **What do the season and weather do to every surface?** | [ ] | Snow on every top edge, icicles, visible breath |
| **One joke the set tells on its own** | [ ] | A polite sign on a barricaded door |

Dress it in these five layers, in this order:

| Layer | What it means | This set | Example (zombie street, December night) |
|---|---|---|---|
| **1. Story props** | 3-6 props that answer the first two questions. Each one reads in the wide shot | [ ] | Ground floor boarded up, a trampled snowman, a knocked-over bin, snapped fence pickets |
| **2. Traces** | Marks the event left: prints, scratches, stains, tracks, wear | [ ] | Mitten prints on the siding, drag ruts in the snow leading to the house |
| **3. Weather on every surface** | Whatever falls or grows settles on every top and edge; whatever is cold hangs or fogs | [ ] | Snow caps on picket tops, rails and mailbox; icicles off eaves; the hero's breath |
| **4. Lights that belong to the story** | Each light has a reason to be on, and spills onto nearby surfaces | [ ] | Christmas lights, lamplight leaking through the boards onto the snow, a porch lantern |
| **5. One sign or written joke** | Dry understatement, in the world, never giving away the twist | [ ] | "NO SOLICITING" with "OR BITING" sprayed below, on the door |

Then fill the space:

| | This set | Example (no-man's-land, WW1) |
|---|---|---|
| **At the lens**, in every shot | [ ] | Grass tufts, poppies, a splintered stake |
| **Middle:** where the characters stand, and what each one is doing | [ ] | A soldier climbing inside a hollow tree |
| **Far layers**, in every direction the camera looks | [ ] | Ruined village, enemy guns and kitchen, a balloon, smoke columns, wire belts |
| **Near-ground details** | [ ] | Dud shell, holed helmet, dropped rifle, cart wheel |
| **Sky, clouds and palette per shot** (time, sun direction, fog) | [ ] | Morning, dawn, golden, night, noon; cumulus; fog the colour of the horizon |
| **Trees and plants** | [ ] | One dead tree, skeleton tree lines |
| **What moves in the air** | [ ] | Drifting smoke, dust |
| **Sight lines to clear** | [ ] | From the enemy loophole to the tree; the path of low cameras |
| **Real references**: one photo of the real place, one layout (plan, aerial, diagram, cutaway), one material photo per main surface. URLs go in NOTES | [ ] | Trench warfare (Wikipedia); Loos-Hulluch aerial, July 1917; Cheshire Regiment trench, Ovillers 1916 |
| **Ground and earthworks**: what is dug, piled or worn; the topsoil, main soil and subsoil colours | [ ] | Brown loam over white chalk; chalk on spoil heaps and crater rims |
| **Scatter**: types, 3 sizes, 2-3 colours; where it piles and where it is trampled | [ ] | Chalk and flint clods, grass tufts, poppies; dense in no-man's land, thin on paths, piled at wall feet |
| **Set metaphor** (optional): one prop idea that runs through the film and pays off | [ ] | Bowling pins planted early, paying off as "every man is a pin" |

---

## Part 1b. Effect sheet (one row per physical event)

| Event | Word it lands on | Cause | Travel | Impact layers (flash, puff, debris, mark, jolt, light) | Where each piece lands and stays | What holds it in | Slowed? | Sound layers |
|---|---|---|---|---|---|---|---|---|
| [ ] | [ ] | [ ] | [ ] | [ ] | [ ] | [ ] | [ ] | [ ] |
| Rifle round (trench demo) | "corner" | Muzzle flash, smoke wisp | Tracer, about 1 s over 8 m | Dirt puff, 29 clods, a bullet hole, a small jolt | Clods on the duckboards, the hole in the traverse face | - | Yes: the proof | Crack, zip panned with the round, thud and grit, patter |
| Shell (trench demo) | "blast" | Falling whistle | - | Flash, fire burst, dark billow, 100 pieces of debris, a big jolt, a fireball light | Parapet, field and bay A floor; a scorch and broken duckboards | Bay A's walls and the traverses | No | Air crack, sub body, roar, earth raining down |

---

## Part 2. Pick the realism effects

| # | Effect | Use it when | This film? | Working code |
|---|---|---|---|---|
| 1 | Motion blur | The camera moves fast, or something spins | [ ] | Shop, Tank |
| 2 | Particles | Something is thrown, blown or falling; snow or rain | [ ] | Tank |
| 3 | Ground that reacts | Someone walks, drives or digs on soft ground | [ ] | Tank |
| 4 | Weight in machines | A vehicle or machine moves | [ ] | Tank |
| 5 | Dark creases (ambient occlusion) | Any cluttered or close-up set | [ ] | Shop, Tank |
| 6 | Translucent materials | Ice, snow, glass, water or wax is seen close | [ ] | None yet |
| 7 | Glow | Always on: it comes with the light kit | [x] | `references/light-kit/` |
| 8 | Fog you can fly through | Mist, steam, dust or a whiteout | [ ] | Shop, Tank |
| 9 | Chase cameras and archive proof | The film follows a vehicle, or shows a real photo | [ ] | None yet |
| 10 | Damage that stays and spreads | Anything is hit, broken, spilled or leaks | [ ] | Trench |
| 11 | Volumes held by the set | Fire, smoke, gas, water or dust fills a space | [ ] | Trench |
| 12 | Impact jolt and layers | Every impact | [ ] | Trench |
| 13 | Slow-motion proof | One event proves the mechanism | [ ] | Trench |
| 14 | Characters wear the world | Dust, mud, sand or soot lands on someone | [ ] | None yet |
| 15 | Cloud shadows | Any sunlit exterior | [ ] | None yet |
| 16 | In-world highlight outlines | An aerial or wide shows a layout the film explains | [ ] | None yet |

- **Where the effects live in the example code:** `../camo-tree/src/` (`front.tsx` and `sets.tsx`: debris, smoke, fire, impact jolts, carved ground and photo-plate surfaces; search for the effect's name).
- **Overlap check for actors and debris paths:** `../audit/overlap_check.example.ts`.
- Older example code has its own glow and blur passes. Move the effect you want into the kit's `LightPost`; don't run both.

---

## Part 3. How to build the set

The direction behind this part: "not just the camera movements, take your time building those proper environments."

- **Set code to start from:** `../source/src/` (`envkit.tsx` props and nature kit; `lookworld.tsx` grass, ridges, clouds, sun glow, village, gulls, ships, light beams and the night window view).

### Surfaces and objects

- **Photo texture plates for every main surface** (wall, floor, cloth, wood, ground), not painted textures: one square, tileable plate per surface (generate them in Google Flow, or use a licensed scan), with a bump map made from the same image, warmed and brightened a little to sit in the film's light. Procedural canvas textures only where no plate exists. The world stays stylized and clean, never photoreal.
- **Load the plates before the first draw.** During a render `<ThreeCanvas>` draws once per frame, so a texture that arrives after that draw is captured black (the trench demo rendered as night until this was fixed). Preload every plate at module load under one `delayRender`, and once they are all in, redraw once with `useThree().advance(performance.now())` before releasing the frame. Code: `platesReady` in the trench demo's `trenchArt.ts` and the redraw in its `world.tsx`.
- Every material gets a pattern and relief, not a flat colour: boards with grain, joints and a shadow line under each; snow with hollows and sparkle on a displaced ground mesh; stone with deep joints.
- Make every texture through one cached material factory. In the example project that is `tm(key, tex, { rough, metal, bump, rep, side, alpha })` in `tex3.ts`, which reuses the map as the bump map. Grow a texture library per project and reuse it.
- **No primitive stand-ins.** Build each object from its real parts at metre scale. A hero object is never one box, cylinder or sphere. Rocks are lumpy displaced meshes with a speckled, cracked texture, never smooth spheres.
- Break every straight edge somewhere: trim and corner boards, sills, shutters, downpipes, a door frame, a step.
- **10-20 objects in a wide, 3-5 in a close-up**, that say when and where without narration: banners, a fireplace, a painting, sconces, barrels, baskets, nets, chickens, a watchtower. At least one readable sign per set.
- Paper, signs and labels carry real readable text. Check from the camera that sees them that it isn't mirrored or upside down.
- Decals and spills follow the surface they sit on, with no floating or z-fighting.

### Ground, earthworks and scatter

- **The ground is a height field, never a flat plane.** Anything dug, piled or worn (trenches, craters, banks, paths, ruts) is carved into it or raised from it.
- **Dug earth shows its layers:** a topsoil band, then the main soil, then the subsoil (chalk, clay, sand or rock), in the walls of every cut. Everything thrown out (spoil heaps, crater rims, debris) is the subsoil colour.
- **Every wide has four layers:** the structure (walls, floors, main forms); 10-20 story props, each with all its real parts; the scatter; the far layers.
- **Scatter** is instanced and faceted low-poly: pebbles, clods, leaves, litter, grass tufts, flowers. Aim for 2-5k pieces in a wide, in 3 sizes and 2-3 colours. It doesn't count toward the prop count.
- **Scatter follows how the place is used:** dense where nobody walks, thinned or trampled on paths, piled where things fall (wall feet, crater rims, under a damaged sandbag). Keep it out of sight lines and out of the caption band.

### Depth and scale

- **The camera lives inside the world.** Something sits right at the lens in every shot: grass, a map and its flags, a rope coil, a rock. Use leading lines and diagonals (a path, a wall going back to an arch), not flat horizontals.
- **Three layers plus sky:** near at the lens, characters in the middle, then far layers: ridge after ridge of hills, a village, ships, rooftops with a few lit windows, or a view through a window or arch.
- **Fill every direction the camera looks** with far layers that tell the story: ruins, distant activity, vehicles, smoke, landmarks, plus near-ground debris that shows what happened here.
- Far layers fade into the sky colour so they read as miles away (the example village set's fog runs from about 14 m to 210 m). The sky gets soft clouds and a sun or moon glow.
- **The world is big, the characters are small.** In wides and mediums they stand in the middle distance, about a quarter to a third of the frame height. Open each location on a wide that shows the whole place and its story props, then push in. Save big faces for punch-ins.
- Keep plants and debris out of sight lines: cull them in the wedge between a POV camera and its subject, and around the path of low cameras. Distant terrain never shows through a near set as a false floor.

### Light in the set

- Warm against cool in every shot: blue sky and cool shade against warm sun, or a cool moon key against warm lamps, so every form has a lit side and a dark side.
- Side light (the sun to one side of the lens), not flat front light.
- Give each shot a palette (sun colour, strength and direction; hemisphere light; sky; fog; cloud cover) to carry time and mood across the story.
- **Golden or low sun with blue-violet shadows**, never grey. Trench floors, interiors and anything below ground level sit a stop darker than the ground above, with darker creases where walls meet the floor.
- **Effects give off light:** muzzle flashes and fireballs are real point lights (at most 3 at once, from `fxLights`), lighting both the set and the characters. Keep a flash light 0.3-0.5 m off a character's card and modest in strength, or it burns the card to white (trench demo: strength 29 at the muzzle burnt the raider out; 7, set 0.4 m away, reads).
- **Practical lights** (a lamp, a brazier, a window) have glowing sources placed exactly where their light comes from.
- **Cloud shadows** cross sunlit ground on exteriors (effect 15).

### Air and life

- **The air moves:** chimney and candle smoke, dust in light pools, light shafts through windows, laundry and flags flapping, foam round posts, gulls, swaying grass and trees.
- **Everyone is busy with a prop**, background people too: pegging washing, rowing, mending a net, carrying a load, rocking a cradle. Nobody just stands.

### Mechanism films: hook, proof, reveal

When the film explains how something works through physics, build its sets around three standard shots:

1. **Hook:** low and fast, close in the space, with the lens near the floor and the odd thing in frame.
2. **Proof:** high or over the shoulder, looking down the line of action, with the proof event slowed down (effect 13).
3. **Reveal:** a crane up to a high aerial where the layout reads as a shape the script names ("castle walls", "a maze", "a grid").

- Cut about every 2-2.5 s, across 2-3 locations at most per 10 s.
- **The world is the diagram.** On the aerial, the explanation is the real set seen from above, plus thin glowing outlines laid on the geometry in 3D if the shape needs help (effect 16). Never a 2D overlay.
- **Flat cards seen from above** are tilted toward the lens, so they never read as slivers: `LitCard`'s `tilt` prop (the trench demo uses `clamp((pitch - 0.25) * 0.75, 0, 0.75)`). Use top-view art for shots looking straight down.
- **Transitions happen in the world:** fly through fog, smoke or dust between places or times of day, or whip-pan with motion blur. No dissolves for these films.

### Coasts, islands and land seen from above

A method for any land you see from above, taken from an island set built for an earlier film (the worked example's coast, `groundY` in `references/source/src/cues.ts` and `Land` in `src/world.tsx`, uses the same height-map approach):

- Sculpt the land as one height map, not stacked shapes: a flat pad where characters and buildings stand, rolling ground, a ridge behind for a backdrop, cliffs with gullies, a valley down to the water.
- Make the coastline wander (a few sine waves added to the radius), so it never reads as a circle.
- Colour by slope and height: grass where it is flat, banded rock where it is steep, dark wet rock at the waterline.
- Build the water in layers: turquoise shallows, a broken foam line hugging the coast, a second line rolling out, whitecaps on the open sea, boulders and sea stacks with foam round them. Never one white ring.
- Put signs of life at three distances: a house with a garden and smoke, a village or a fort, ships and birds.
- Light it from the side so the cliffs show their shape.

### Keep the detail from hurting the shot

- **The face stays king.** Tone down anything near the face that out-shines it (white railings, glowing windows behind the head). Darken wall colours a step when the set gets busy.
- **Nothing crosses the face.** Railings, posts and foreground props pass below the chin or beside the head, never across the eyes.
- **Weather and effects must not sit on a face.** Breath or steam leaves from the side of the head, not over the mouth.
- **Keep the caption band clear** (about 58-66% down the frame) of signs and key props.
- **Hero prop big and readable** in the close-up: scale it up if needed, and move labels so the key detail (the flies in the jar) shows.
- If a story prop never reaches the frame, move it or cut it.
- The story props stay whimsical and dry, never gory: prints instead of blood, a trampled snowman instead of a body.

---

## Part 4. The realism effects

Effects 1-9 come from studying a 64 s code-built snow-train reel, and 10-16 from a code-built WW1 trench reel.

**One rule covers them all: everything is a function of time.** Remotion renders frames out of order and in parallel, so nothing may build up from the previous frame.
- **Particles:** compute each particle's age from its birth time and seed.
- **Simulations:** re-run them from zero inside the frame, at fixed steps. The 2nd-order pose filter does this already.
- **Randomness:** seed it with a hash, never `Math.random`.

### 1. Real motion blur (the main speed cue)

- **The pass:** render a velocity buffer (screen-space motion from last frame's camera and object matrices to this frame's), then blur each pixel along its own motion. Run it after the depth-of-field pass, before the grade.
  - Use 8-12 taps along the vector, clamped to about 40 px.
  - Use a shutter of 0.5 (a 180° shutter) by default.
  - Mask characters out, or keep their blur small, so faces stay readable.
- **Cheaper version when only the camera moves:** rebuild last frame's camera from the camera function at `t - 1/30` and reproject depth. No extra buffer is needed.
- **Spinning parts** (fans, wheels, propellers, saw blades):
  - add a radial blur in the part's own UV space, with a strength of angular speed × shutter;
  - above about 3 turns a second, also cross-fade to a blurred-disc texture so the spokes don't strobe.

### 2. Particle physics for anything thrown, blown or falling

- **Ballistics:** `p = p0 + v0·τ(age) + ½·g·age²`, where `τ(age) = (1 - e^(-k·age))/k` gives air drag. Use a k of 0.5-3: heavy chunks low, powder and spray high.
  - **Every piece lands on the real surface it hits:** the terrain height (`H(x,z)`), a board top, a step, a parapet or a character's head, never y = 0. Check each path against walls as well (the trench demo's `trenchCollision.ts`).
  - **Chunks then stop, settle and stay** for the rest of the film. Only powder fades (over 1-3 s), or joins a growing pile (see 3).
- **Emitters** (spray from a chute, sparks, debris, dust, snow, rain, leaves):
  - birth rate × seed hash gives each particle its birth time;
  - spread the launch velocity in a cone;
  - the size grows with age for powder and stays fixed for chunks.
- **Powder and steam clouds** are lit puff cards:
  - Lambert material, depth-sorted;
  - an alpha-cut depth material so they cast shadows;
  - brighter on the sun side;
  - backlit puffs get a rim term so their edges glow.
- **Falling weather** (snow, rain, ash, petals):
  - a box of particles that wraps around the camera and drifts with the wind;
  - a slow sine sway, falling at a terminal speed (snow 0.8-1.5 m/s, rain 6-9 m/s);
  - a few flakes catch the sun as star glints.
- Budget: about 5-20k particles as instanced quads. Big clouds are fewer, larger puffs.

### 3. The world reacts live (traces made during the shot, not only pre-dressed)

- **Deformable ground:** keep a heightfield texture (about 512² over the set) and stamp it as a function of time, by re-stamping every event up to `t`:
  - **footprints:** a pair per step, at the steps' times along the walk path;
  - **wheel and track ruts:** a swept groove along the path driven so far;
  - **a plow or blade cut:** a channel with raised berms on both sides.
- Displace the ground mesh from that heightfield and darken the bottoms of fresh cuts (wet or packed material is darker).
- **Piles:** material that lands from (2) raises the heightfield where it falls, so a berm grows beside a plow.
- **Contact makes marks:** a dragged sack leaves a trail; a falling chunk leaves a dent and a puff.

### 4. Weight in vehicles and machines

- **Speed:** drive the speed with a simple model, not a hand curve: `a = (thrust - drag·v² - resistance) / mass`, integrated from zero. A drift, mud or a slope adds resistance, so the vehicle slows when it ploughs in and surges when it breaks free.
- **Impacts:**
  - the body pitches forward, then recovers on a damped spring (2-4 Hz, damping 0.3-0.5);
  - the camera gets the jolt one frame later;
  - loose parts (lamps, chains, hats) lag behind the body.
- **Coupled cars and trailers:** treat each coupling as a spring-damper with 5-15 cm of slack. On a stop the cars run in and bunch up one after another (bang, bang, bang); on a start they stretch out the same way. Each bang gets a sound.
- **Suspension:** a spring per axle or bogie that follows the ground height plus bumps; the body averages its axles.
- **Linked parts move from one driver:**
  - side and connecting rods follow the wheel angle (the rod end sits on a crank circle, and the piston is solved from the rod length);
  - gears turn in their tooth ratios;
  - blades and fans spin from engine speed;
  - valve gear, walking beams and pistons follow their crank.

  Never animate a linked part on its own.

### 5. Real ambient occlusion

- Add a screen-space AO pass (GTAO or N8AO style; three 0.180 has `GTAOPass`, or write it into the post shader from the depth buffer):
  - radius about 0.5-1.5 m;
  - intensity 0.6-1.0;
  - applied before depth of field;
  - multiplying ambient light only, never the sun.
- It replaces the gradient-strip stand-ins where it reads better. Keep the strips only where SSAO fails (very thin gaps).
- Check the creases: under vehicles, where wheels and rails meet the ground, between parked cars, under eaves, along wall feet. Characters stay out of the AO (mask them).

### 6. Translucent ice, packed snow, glass, water and wax

- **Ice and glass:** `MeshPhysicalMaterial` with `transmission` 0.6-0.95, `thickness` 0.2-2 m, `ior` 1.31 for ice or 1.5 for glass, and a pale blue `attenuationColor`.
- **Packed snow and wax:** a fake subsurface term (wrap lighting plus a thickness-tinted back-light: `color += sss * pow(saturate(dot(V, -L)), 4)`) so thin edges glow blue-white against the sun.
- **Cutaways through a mass** (a drift, a wall, a glacier, the ground):
  - show the layers as translucent bands, denser and bluer with depth;
  - add a faint glow at the cut face;
  - optional caustic flecks.
- It reads as a physical cross-section, not an overlay.

### 7. Glow on hot highlights only

- Use `LightPost` from the light kit (`references/light-kit/`). It sets the threshold, keeps the colour of the glow, includes the characters, and does the light grade.
- What should glow: the sun disc, backlit spray, sun-struck snow, lamp bulbs, fire, a muzzle flash.
- Optional on sun-facing shots: a faint veiling glare (lift the shadows by 2-4% in the sun's direction).

### 8. Fog you can fly through

- **Height fog:** in the fog shader, density falls off with height above the ground. Valleys, rails and riverbeds fill with mist, and mountain tops poke out.
- **Local fog volumes** (whiteout banks, steam clouds, dust storms): large soft puff clusters, or raymarched boxes or spheres in the post pass using depth. As the camera passes through one, the screen goes milky and then clears. That is a cut-free transition.
- **Blowing streaks:** thin stretched particles along the wind, near the ground, low opacity. They are what sells wind on snow, sand or ash.
- Keep the far-layer haze rules. This is about near and mid volumes.

### 9. Chase cameras and archival proof

- **Vehicle-locked cameras** (they sit in the vehicle's own frame, so the world streams past and depth of field and motion blur do the rest):
  - **a nose cam:** low on the front, looking back or forward;
  - **a side tracking cam:** level with the wheels, moving with the vehicle;
  - **a top-down drone:** looking straight down and following, with slow yaw;
  - **an aerial follow:** high behind, along a road or pass.

  Add a little lag (a 2nd-order follow) so the camera trails the vehicle's lurches.
- **Archival proof:** a real historic photo or document as an in-world prop: on a desk, under a magnifying glass (a lens with refraction and a hot rim), pinned to a board, or held by a character. Rules:
  - only public-domain or licensed images;
  - note the source in the NOTES file;
  - never retouch a photo to change what it shows;
  - say so in the script if it's a lookalike.

### 10. Damage that stays and spreads

- **Marks stay:** bullet holes, scorches and dents are decals that follow their surface and stay for the rest of the film. Broken things (snapped boards, burst sandbags) swap to their broken version and stay broken. Things fade only if the story says so.
- **Containers leak:** a hit sandbag, sack, barrel or pipe streams its contents as particles falling at terminal speed from the hole, building a small pile below (effect 3).
- **Stains spread:** a growing decal radius by age (water, oil, wine, mud).

### 11. Volumes held by the set

- Fire, smoke, gas, water and dust fill their space and stop at its walls, spilling only over openings (the top of a trench, a doorway). Spread the puffs along the space's axis with `span = 1 - e^(-k·age)` and clamp each puff's width to its distance from the walls. A check proves no puff crosses a wall.
- **Fire is additive glowing sprite puffs** (colour pushed 2-3x so only they bloom). Each lives 0.3-0.6 s and cools from white to amber to deep orange. Never use opaque solid meshes for fire: they read as orange clay.
- A dark billow of smoke puffs is born inside the fire at 0.1-0.4 s, rolls up out of the space, and hands over to a long column drifting downwind. Add a short flash (under 0.15 s) and a light from `fxLights` while it burns.

### 12. Impact jolt and layers

- **Every impact gets its layers:** a flash, a puff (lit on the sun side, expanding and thinning over about 1.2 s, drifting with the wind), thrown debris (effect 2), a lasting mark (effect 10), a light if it is hot, and a camera jolt.
- **The jolt** is a decaying shake (8-14 Hz, settled in 0.3-0.6 s), scaled by energy over distance, one frame after the impact. Effect 4's vehicle jolt is one case of this.

### 13. Slow-motion proof

- The one event that proves the mechanism runs slow enough to follow: 0.5-1 s of travel for something that is really instant (a bullet over 8 m). Everything else runs in real time.
- Its sound follows the slowed timing (a zip panned with the round).

### 14. Characters wear the world

- Dust, mud, sand, soot or snow that lands on a character builds up on their card from the moment it lands, and stays: blotches clipped to the body, hat or face in `draw.ts`, with an amount that grows from the event time.
- Never over the eyes or brows (the face stays readable).

### 15. Cloud shadows

- Multiply the sun's light on the terrain by a moving noise mask (two octaves, 20-60 m across, drifting with the wind at 1-3 m/s) that darkens it by 15-30%.
- Sample the same mask at each character's position for their card's sun strength, so they pass through the shadows too.

### 16. In-world highlight outlines

- Thin glowing tubes or lines laid on the real geometry (the top edges of the traverses, a wall line), 2-5 cm wide at aerial scale, in one warm colour, the only thing blooming in the shot.
- They draw on along their length as a function of `t`, on the word that names the shape. They sit in the world and move with the camera: never a 2D overlay.

---

## Part 5. Check before rendering

Take a still of every shot and look at each one.

**Every set**
- [ ] Has a filled set sheet, including the short sets late in the story
- [ ] The wide shot tells the story without narration
- [ ] Every surface has pattern and relief; no smooth-sphere rocks, ball trees, flat grass or bare boxes
- [ ] Something at the lens, characters about a third of the frame in wides, hazy far layers in every direction the camera looks, and a finished sky
- [ ] Something in the air moves, and everyone is busy with a prop
- [ ] Nothing out-shines or crosses a face, and nothing important sits in the caption band
- [ ] The set dressing can actually be seen in this framing
- [ ] Real references logged for the set (place, layout, materials), with URLs in NOTES
- [ ] The ground is a height field; dug earth shows its layers, and spoil shows the subsoil colour
- [ ] Scatter at density in every wide (2-5k pieces), thinned on paths, piled where things fall
- [ ] Every main surface uses a photo plate, and the plates show in rendered stills (not black)
- [ ] Mechanism films: hook, proof and reveal shots; the aerial reads as the shape the script names; cards seen from above are tilted
- [ ] Effect lights warm the characters without burning them to white

**Only the effects ticked in part 2**
- [ ] Nothing builds up from frame to frame: every effect is worked out from `t`
- [ ] 1: Motion blur on fast moves and spinning parts, with faces still readable
- [ ] 2: Thrown and falling material has gravity, drag and a landing on the real surface, and chunks stay where they land; clouds are lit and cast shadows
- [ ] The overlap check covers debris paths as well as actors, and reports clean
- [ ] 3: Footprints, ruts, cuts and piles appear as things happen
- [ ] 4: Vehicles slow under load, pitch on impact and follow the ground; couplings bunch up; linked parts move from one driver
- [ ] 5: Creases are dark, characters are not
- [ ] 6: Ice, glass and packed snow let light through
- [ ] 7: Only hot highlights bloom
- [ ] 8: Fog sits low or in banks, and clears as the camera passes through
- [ ] 9: Vehicle shots use a locked camera with lag; any archive photo is public domain or licensed, with its source in the NOTES
- [ ] 10: Marks, breaks and leaks stay for the rest of the film
- [ ] 11: Fire and smoke fill their space and stop at its walls; fire is glowing and short-lived, then hands over to dark smoke
- [ ] 12: Every impact has its flash, puff, debris, mark and jolt
- [ ] 13: The proof event is slowed enough to follow, and nothing else is
- [ ] 14: What lands on a character stays on them, clear of the eyes
- [ ] 15: Cloud shadows drift across the ground and the characters
- [ ] 16: Outlines sit on the geometry and draw on with the word

---

## Part 6. Handing the set to another model

When another model (for example Codex) builds the environment while you keep the story:

- **`cues.ts` is the contract:** timing, layout constants, camera keys and the story positions (hit points, muzzle, light positions, where each character stands).
- **The builder owns** `world.tsx` and its own new files, and exports `World` (props `t`, `cam`, `actors`) plus `fxLights(t)`. It never edits the story, cast, characters, camera, light rig or captions. If the contract makes something impossible, it stops and says so instead of editing it.
- **The brief** (a `BRIEF_ENV.md` in the project) gives the layout, the real references, the texture plates, the gap list or this template's defaults, the effect sheet, the physics rules, the render budget (frame time) and the checks.
- **The builder proves its own work:** at least 3 rounds of stills at fixed frames (start, middle and end of each shot, plus every effect peak), a clean overlap check, the frame render time, and notes on what's done and not done.
- **Then you review** every shot's stills before the final render and fix what floats, clips, is unlit or is unfinished. Don't assume it ran its checks: on one film the builder ran out of usage before rendering any stills, and the set it left rendered black.
- **Usage can run out mid-build** on the builder's side, so plan to finish the review yourself.
