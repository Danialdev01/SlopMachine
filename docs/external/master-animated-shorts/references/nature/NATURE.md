# Nature reference: grass, sky, clouds, trees (locked look)

Built for an earlier film in the locked look and matched frame by frame against the reference shorts. Not every tree or cloud will look the same, but this shows how each one should work.

**Treat this as a method, not a template.** Every set needs its own trees, sky and grass: change the seeds, species, colours, cloud cover and light to fit the place, season and mood. What should carry over is how each element is built and why.

Status: a reference method, not a locked look. Used in four films so far, including the WW1 example in `../camo-tree/`.

## Files

| Path | What it is |
|---|---|
| `code/nature.ts` | The kit: `skyMaterial`, `makeGrass`, `makeFlowers`, `groundTex`, `makeTerrain`, `buildTree`, `canopyCards`, `leafMaterial`, `coreMaterial`, `barkMaterial` |
| `code/Lab.tsx` | Five example shots: tree and grass presets (`OAK`, `OLIVE`, `farTree`, `buildCypress`), the `meadow()` grass layering, terrain height and colour, light and camera per shot |
| `code/Root.tsx`, `code/stills.mjs` | Remotion composition plus a still renderer (`node tools/stills.mjs <tag> <shot...>`) |
| `img/new_*.jpg` | The reference stills: grass, sky, wide, the oak and olive, and the oak in golden hour, overcast and autumn |
| `img/trees_by_environment.jpg` | The same oak under five foliage palettes: how the greenery should change with the place |

To render the lab: copy `code/` into a Remotion project's `src/` (`Root.tsx` registers the `EnvLab` composition). Stack: Remotion 4 + @remotion/three, three 0.180. Each still takes about 7-9 s at 1080x1920 with ANGLE.

## What the reference frames actually do (and what we got wrong first)

- **Grass is a painted lawn with tufts on it.** It is not a uniform carpet of blades. The ground is a soft green surface with big light/dark blotches; tall bright tufts sit on it in patches, with lawn showing between them. A uniform carpet of blades read as a wheat field.
- **Canopies are dark leaf-mass blobs with bright leaves breaking out.** Each clump is a lumpy dark-green mass of tiny leaves, and bright yellow-green rounded leaves (in rosettes) stick out past its edge. Pinnate twig cards read as ferns or acacia.
- **Clouds are volumetric cumulus.** They have lit white tops, soft blue-grey bellies, ragged bases and wispy, streaky edges, with blue gaps between them. Billboard puffs and smooth blobs both look wrong.
- **Haze makes the distance.** Far hills lerp toward the horizon colour, and peaks are grey rock. Depth of field then goes on top, in every shot (SKILL.md, v4 method).

## Light and air (all shots)

- **Hemisphere light, tone mapping and grade: use the light kit** (`../light-kit/LIGHT.md`, values by time of day). It replaces the ACES set-up and the blue-green hemisphere light these stills were rendered with.
- Midday sun: `#FFF1DC` at intensity 3.1-3.3.
- Sun shadow map 4096, frustum ±9-22 m around what the shot sees, bias -0.0003, normal bias 0.02, radius 2.
- `FogExp2` density about 0.0006. **The fog colour is the sky's horizon hex.** Set it as a plain hex: the light kit puts both the fog and the sky into its linear frame, so they still match.

## Sky and clouds: `skyMaterial()`

- Use a dome shader on a large sphere around the camera with `toneMapped: false`, `depthTest: false`, and `gl_Position.z = gl_Position.w` so it always sits behind everything. It writes display colours directly, and the light kit's `LightPost` converts them.
- Gradient: zenith `#3F82D6` (deep) to `#6A9AD6` (lighter), horizon `#D6E2EE` to `#E6E2DA` (warm for a Mediterranean set). Sun disc plus a broad halo.
- Clouds are raymarched through a slab: `base` 1.4-1.5 and `thick` 0.9-1.1, in units where the camera is at height 0.
  - **Coverage:** 2D domain-warped fbm, stretched (0.5 × 0.8) so the patches streak; `cover` 0.38-0.52.
  - **Density:** coverage × height profile (towers grow taller where coverage is high), eroded by 5-octave detail at 5.6× (x squeezed 0.6 for wind streaks) and a 17× fine pass. The base is made ragged with noise so the bellies aren't flat shelves.
  - **Lighting:** 5 light-march steps toward the sun, absorption 3.2, Henyey-Greenstein phase g 0.35 (silver edges near the sun), powder term. Ambient goes from belly `#B6C0D0` up to near-white at the tops.
  - **March:** 72 steps over at most 3 units of slab, with per-pixel jitter. Fade far clouds into the horizon with `exp(-t0 * 0.055)`.
- Ways to vary it: `cover` (0.25 for a fair day, 0.7 for overcast), `off` (a different sky layout), `base`/`thick` (flat stratocumulus versus towering cumulus), `belly` (darker for a storm), and the zenith/horizon colours by time of day.

## Grass: `groundTex()` + `makeGrass()` + `meadow()`

1. **Lawn.** The terrain gets a neutral, light canvas texture with 70 big soft blotches, 6000 short upright streaks and speckle. It is tiled at about 6 m, and vertex colours supply the hue.
   **Fade the texture to its average colour between 60 and 220 m.** Otherwise it causes moiré stripes on the hills.
2. **Near tufts.** These run from 0.55 m out to about 7-12 m. Each tuft has 26 blades within a 7 cm radius; blades are 0.16-0.5 m tall and 1.6-2.8 cm wide. Tufts are kept only where `fbm(x*1.4, z*1.4) > 0.5`, which makes the patches. They cast shadows.
3. **Short scatter.** About 18k blades, 4-10 cm tall, to break up the lawn near the lens.
4. **Mid tufts.** These run out to 45-80 m: 18 blades within a 10 cm radius, 0.12-0.3 m tall. They are wider (3-5 cm) so they still read at distance, and they cast no shadow.

The blade itself:
- 5 tapering segments. Vertex colour goes from 0.2 at the root to 1.0 at the tip, with a slight warm tint at the tip.
- Instance colour: HSL hue 0.22-0.28, saturation 0.7-0.92, lightness 0.33-0.5.
- Bend in the shader: `z += aBend * y²`.
- **Normals are pulled 72% toward up**, so the field lights as one surface.
- **Turn off the back-face normal flip.** Otherwise half the blades go black.
- Roughness 0.92, so there is no grey sheen.

Variants and other uses:
- Corsica / dry summer: hue 0.2-0.27, saturation 0.55-0.8, with about 7% straw blades (`dry`).
- Add a few yellow flower discs about 3 cm across.
- Ring each tree trunk with denser tufts.
- Never start blades closer than about 0.5 m from the lens: at 5 cm they fill the frame.

## Trees: `buildTree()` + `canopyCards()`

- **Skeleton.** The tree is grown recursively as tapered tubes with a base flare (0.8) and a canvas bark texture with fissures, bump 3.5.
  - The trunk stays straight (`trunkWobble` 0.04 for the oak) unless the species is gnarled (olive: 0.22 plus `twist` 0.3).
  - Limbs: 6, starting at 62-100% of trunk height. Spread [0.72, 0.6, 0.55] rad, length ×0.72 per level, depth 3.
- **Crown.**
  - Clusters go at the branch tips and at limb midpoints, plus `fill` clusters (oak: 26) placed inside the hull so the crown reads as one mass.
  - **Drop clusters whose bottom hangs below `minY × trunkH`** (oak 0.92, olive 0.95). Otherwise the canopy drags on the ground.
- **Each cluster has two parts.**
  - **Core:** a lumpy icosphere at 0.8 r with a *triplanar* leaf-mass texture (9000 tiny leaves; plain UVs smear). Vertex AO darkens it low in the crown and toward the crown's core. It takes the same foliage shader as the cards, at 0.6 of their fill.
  - **Leaf cards:** rosettes of 5-6 rounded leaves, about 11 cards per m² of cluster shell, card size about 0.42 m, sitting from 0.6 to 1.15 r so some break out past the core.
    - Shading normal = 55% cluster normal + 45% crown normal + 0.15 up (soft volume lighting).
    - Vertex AO; `alphaTest` 0.45; no back-face flip.
    - Each card is tinted at build time by which way it faces the sun: the sunlit side shifts warmer and lighter, the shaded side cooler (`sun`, `shade`). Pass the sun in the tree's own space (`sunIn(sun, ry)`).
    - The foliage shader adds the palette's glow, light through the leaves and fill (see "Foliage by environment" below).
- **Distant trees.** Same builder at depth 2, about 3 cards/m², bigger cards. Build 3 geometries and reuse them with random scale and rotation for tree lines and hedgerows.
- **Species presets in `Lab.tsx`:**
  - `OAK`: broad, bright yellow-green cards, dark cores.
  - `OLIVE`: short twisted trunk, silver-green narrow leaves, airy core (0.6).
  - `buildCypress`: a vertical stack of clusters in a flame profile, dark green.
  - `farTree`.
- Ways to vary it:
  - `seed`, `limbs`, `spread`, `leafR`, `lean`, the `leafCol` HSL list, and `cardsPerM2`. Colour comes from a `FOLIAGE` palette (below); sparse winter crowns come from low `cardsPerM2` and no cores.
  - Give each hero tree in a shot its own seed.
  - Add new species as new presets plus a new card drawing in `leafCardTex` (pine needles, palm fronds).

## Foliage by environment: `FOLIAGE` palettes in `nature.ts`

The first trees looked dull: one flat leaf colour, heavy occlusion, and no response to the light. Greenery has to come from the place, the season and the light. **Pick a palette per set, or write a new one.** Don't reuse summer green everywhere.

| Palette | When | What it does |
|---|---|---|
| `summer` | Temperate meadow at midday (the reference oak) | Saturated yellow-green, lime where the sun hits, cooler green in shade |
| `golden` | Late sun, low and warm | The same greens, with gold on the lit side and a strong rim glow from the backlight. Pair it with a warm sun (`#FFC27A`), a low side-back sun direction and a warm horizon |
| `overcast` | Grey sky, soft light | Deep, rich greens; little glow, more fill. Pair it with a weak sun (about 1.15), strong hemisphere light (about 2.1) and cloud `cover` about 0.86. Not tested with the light kit yet, so check a still |
| `autumn` | Autumn | Oranges, golds and rusty browns, with a few holdout greens |
| `mediterranean` | Corsica, olives | Silver-green, with pale gold-green on the sunlit tops |
| `cypress` | Evergreens, cypress | Dark and cool, with a little sheen on the sun side |

Fields in each palette:
- `leaf`: HSL choices for the cards.
- `core` / `coreBase`: colours of the leaf-mass texture.
- `glow` / `glowK`: the tint and strength on the sun side.
- `trans` / `transK`: light through the leaves.
- `fill`: base self-light.
- `shade`: hue shift on the shaded side.

How the shader applies it (`foliageShader`):
- **Sun-side glow multiplies `reflectedLight.directDiffuse`** by `1 + glowK × 1.4 × glow`. It rides on the real sunlight, so leaves in shadow don't glow. An emissive glow did glow in shadow, and that flattened the crown.
- **Light through the leaf** is emissive, only when the lens looks toward the sun (`pow(dot(-view, sun), 4)`), and strongest on leaves turned away from the sun. This is the bright edge of a backlit tree.
- **Fill** is a small emissive (0.08-0.2 × albedo) so shaded leaves keep their colour. Too much fill flattens the crown again.
- All three work in world space, so a tree can be rotated freely.

Also make sure that:
- The far trees take the same palette as the set (or summer for Corsica's broadleaf trees).
- The grass and sky light match the palette: a golden-hour tree under a midday sky looks pasted in.

## Terrain: `makeTerrain()` with `land()` and `landCol()` in `Lab.tsx`

- **Shape by distance from the set:**
  - flat meadow out to about 45 m;
  - gentle rolls of ±3.5 m out to about 200 m;
  - hills of 70-120 m between 180 and 560 m;
  - mountains starting 900-1600 m back, with an fbm base plus ridged noise for peaks.
- **Colour:**
  - meadow green near the set;
  - a patchwork of field cells (46 × 34 m) on the hills;
  - dark-green wood blotches;
  - grey rock above 165-310 m, with a noisy edge.
- **Beyond 250 m, use only low-frequency colour noise.** Detail finer than the 10 m vertex grid causes stripes.

## Pitfalls already hit (check for these)

| Symptom | Cause | Fix |
|---|---|---|
| Wheat-field grass | A uniform carpet of blades, yellow tips, specular sheen | Lawn plus patchy tufts, greener tips, roughness 0.92 |
| Black blades or leaves at random | three flips the normal on back faces of double-sided materials | Replace `faceDirection` with 1.0 in `normal_fragment_begin` |
| Fern-like canopy | Pinnate twig cards | Rosette cards of round leaves over dark leaf-mass cores |
| Dull, grey-green trees | One flat leaf colour, heavy AO, no response to the sun | A `FOLIAGE` palette per set, sun-side tint on the cards, glow on the direct light, a backlight term, AO floor about 0.42 |
| Flat crown with no depth | The glow added as emissive, which lights leaves in shadow too | Multiply `directDiffuse` instead; keep fill at or below 0.1 in sun |
| Whole crown turns yellow at golden hour | Backlight too strong with the sun straight behind the tree | Cap `transK` at about 0.9, multiply it by leaf albedo, put the sun at the side-back |
| Autumn cores look like orange balls | Uniform, bright core colours | Darker, mixed core colours (rust, brown, olive) |
| Lopsided tree with a leaning trunk | Trunk wobble and random limb angles | Low `trunkWobble`, limbs spread evenly around, `fill` clusters |
| Canopy dragging on the ground | Mid-limb and fill clusters below the crown | `minY` cull |
| Stacked grey bands in clouds | Too few march steps over too long a span | 72 steps, span capped at 3 units, jitter, ragged base |
| Blurry overhead clouds | Detail frequency too low for near clouds | Detail at 5.6×, plus a 17× fine pass |
| Stripes on the hills | Lawn texture tiling at distance, or colour noise finer than the mesh | Fade the map with view distance; low-frequency colour beyond 250 m |
| Far hills don't match the sky | Fog colour converted by hand | Fog hex = sky horizon hex, as it is |
| Shader fails to build after a scripted edit | A literal newline written inside a JS string | Keep `\n` escaped; run `npx esbuild file.ts` before rendering |

## Before calling a nature shot done

- [ ] Put it side by side with a reference frame of the same element (one you have the rights to study).
- [ ] Grass: is lawn visible between the tufts near the lens? Do the tufts read as bright lime against a darker base?
- [ ] Trees: dark cores, bright leaves at the edges, branches visible under the crown, a shadow on the ground, nothing hanging to the grass.
- [ ] Greenery fits the place: is the palette right for the season, light and region? Is there lime on the sun side, cool shade, and a glowing edge when backlit? Does it match the grass and sky light?
- [ ] Sky: clouds with lit tops and soft bellies, no banding, a milky horizon that matches the far hills.
- [ ] Far layers fade into the horizon colour, with no stripes on the hills.
- [ ] Characters still win: the face stays the brightest large area, and nothing busy sits behind the head.
