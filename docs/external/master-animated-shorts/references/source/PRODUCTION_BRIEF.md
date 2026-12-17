# Production brief: "The Lighthouse in Pyjamas" (demo short)

A worked example of the whole method on a 14-second short. Use it to see how the files fit together, then replace the story
files with your own (see README.md).

## 0. Topic check

- **Hidden mechanism:** a daymark. By day a lighthouse lamp tells a sailor nothing, so each tower is painted in its own pattern
  and a sailor identifies it at a glance.
- **What looks wrong:** a serious government building painted like a candy cane.
- **Verified facts, with sources:**
  - The Outer Banks towers were painted different daymarks after the new Cape Hatteras and Bodie Island towers (1870s) looked
    the same from a distance as Cape Lookout: NPS, "An Aid-to-Navigation" FAQ,
    https://www.nps.gov/caha/learn/historyculture/aidtonavigationfaqs.htm
  - Cape Hatteras: black-and-white spiral; Bodie Island: horizontal bands; Cape Lookout: a "diagonal checker" (diamonds);
    Currituck Beach: unpainted red brick: NPS, https://www.nps.gov/places/000/bodie-island-lighthouse.htm ,
    https://www.nps.gov/calo/learn/kidsyouth/upload/Cape-Lookout-Lighthouse-for-Kids_508_final.pdf ,
    https://www.ncpedia.org/lighthouses
- **Invented for the drama:** the pair of towers side by side on one cape, "same brick, same lamp, same height", the sailor
  and the keeper. Shot 4 shows tower B bare as a "what if": that is the line's counterfactual, not a real view.

## 1. Hooks (pick: A)

- A: "Two lighthouses. Same brick, same lamp, same height. So why is one painted like a candy cane?" (picked: the strange
  thing is in frame 1)
- B: "This lighthouse wears pyjamas, and it's a government order."
- C: "At noon, a lighthouse is useless. Unless it's dressed."

Titles: "The Lighthouse in Pyjamas" / "Why Lighthouses Wear Stripes" / "The Paint That Names a Tower"

## 2. Script (Type C, Weird Recipe beats compressed to 14 s; placeholder timings at 202 wpm)

| Shot | Words | Beat | Line |
|---|---|---|---|
| S1 | 0-7 | Hook | Two lighthouses. Same brick, same lamp, same height. |
| S2 | 8-16 | The weird part | So why is one painted like a candy cane? |
| S3 | 17-24 | Reason, part 1 | You see, at noon, a lamp is useless. |
| S4 | 25-29 | Reason, part 2 (a "what if") | Without paint, they look identical. |
| S5 | 30-35 | The answer | So each one wears a pattern. |
| S6 | 36-45 | Closer | One look, and a sailor knows exactly where he is. |

Directed voiceover (tag-based TTS):

```
[confident storyteller voice, talking fast] Two lighthouses. Same brick, same lamp, same height.
[amused, puzzled] So why is one painted like a candy cane?
[fast, conversational] You see, at noon, a lamp is useless.
[dry, playful] Without paint, they look identical.
[calm] So each one wears a pattern.
[low, warm, slower] One look, and a sailor knows exactly where he is.
```

No voice is shipped: `src/words.json` holds placeholder timings from `tools/make_words.mjs`. Generate your take, transcribe it
(`references/source/tools/transcribe.py`), replace `src/words.json`, and every cut, face and caption follows.

## 3. Character cards

| Name | Role | Hero marker | Costume | Head / body / accent / line | Default | Signature |
|---|---|---|---|---|---|---|
| The sailor | dory fisherman | yellow sou'wester | oilskin smock (seakit.ts), navy roll-neck, dark wool trousers, sea boots, big brown mustache | #FCF9F4 / #E9B52C / #26304A / #160C0E | intent | grin |
| The keeper | lighthouse keeper | peaked cap on the gallery | dark-blue service coat, brass buttons, grey mustache, a polishing cloth | #FCF9F4 / #202A46 / #C9A23A / #160C0E | bored | (one shot) |

## 4. References per set and hero object (logged before modelling)

| Object | References | Details matched |
|---|---|---|
| Coast towers | NPS Bodie Island and Cape Hatteras pages above; NCpedia lighthouses | tapering brick shaft about 8.6 m to 5.6 m across, octagonal brick-and-granite pedestal with seaward door, small windows alternating sides, iron corbels under the gallery, railing, ten-sided black lantern, ventilator ball and rod; spiral daymark, bare red brick for the second tower |
| Fresnel lens | NPS Cape Hatteras / Cape Lookout lens pages | first-order lens about 1.8 m across, central bull's-eye drum, prism rings above and below, brass frame; linen curtains drawn by day to keep the sun off the glass |
| Dory | Maine Memory Network 101370 (sculling from the stern, c. 1885); Historic New England GUSN 333427 and 191270 | flat narrow bottom with rocker, flared lapstrake sides, raked stem, narrow "tombstone" transom with a sculling notch, thwarts, floorboards, tholes |
| Oilskins and sou'wester | Mary Evans print 8360712 (oilskins, 1911); Nova Scotia Archives MacAskill 4082 (dory fisherman in a sou'wester) | yellow oiled smock with high collar, short buttoned placket, stiff shiny creases; sou'wester short in front, long behind, chin ties |
| Keepers' quarters | NPS Cape Hatteras light station | two-storey clapboard, porch, shuttered windows, brick chimneys, picket fence |

## 5. Shot list

| Time | Narration | Visible light | Camera start → end | Out | Character and face | Gag / sign | Caption risk | DOF (ap / fd) |
|---|---|---|---|---|---|---|---|---|
| S1 0-2.6 s | Two lighthouses... | the sun, side-lit | low over the water behind the dory, rising and pushing in | cut | sailor small, sculling, intent | red nun buoy "2" | none (sky) | 6 / 70 m |
| S2 2.6-5.1 | So why is one painted... | the sun | behind the stern, push in, towers over his shoulder | cut | deadpan, puzzled on "candy", hand to the hat 12 f later | shipped oars | word sits on his chest | 12 / 3.9→3.2 m |
| S3 5.1-7.4 | You see, at noon... | the sun + the lamp, lit low | round the lantern at gallery height | cut | keeper polishing, bored | the curtain drawn on the sun side | gallery rail | 10 / 8.6→7.6 m |
| S4 7.4-9.2 | Without paint... | the sun behind the towers | long lens far out at sea, slow creep | cut | none | both towers bare, twins in the haze | water | 6 / 330 m |
| S5 9.2-10.9 | So each one wears a pattern. | the sun, front-lit | swoop across the plain from tower A to tower B | cut | none | the spiral fills the frame | sky | 8 / 38 m |
| S6 10.9-14.3 | One look, and a sailor knows... | the sun | behind the stern, push in | end | intent; grin on "knows"; one stroke on "exactly" | the striped tower over his shoulder | his chest | 12 / 3.7→3.0 m |

## 6. Set sheet: the cape

Five layers: at the lens (dory, transom, oar, buoy); subject (sailor, towers); middle (dunes with sea oats, keepers' houses,
fences, shrubs); far (maritime forest ridge, sea to the horizon); sky (volumetric clouds, sun glow, gulls). The sea is one
swell function shared by the shader and the dory (`swell()` in cues.ts), so the boat rides the water you see. Two palettes:
`day` (late morning, sun on the lens side) and `backlit` (S4).

## 7. Still-review log

| Round | Found | Fixed |
|---|---|---|
| 1 | beard drew a white oval that read as an open mouth; tower cut at the frame edge in S2; S4 washed out; sea ripples tiled | mustache only; camera moved to the sailor's right; backlit palette re-graded; ripples rotated and layered |
| 2-4 | S4 too hazy, towers on the frame edges; then the spiral still read, so "identical" was false | wider long lens; the line rewritten as a "what if" and tower B drawn bare in S4 |
| 5 | overlap check: the sailor's legs inside the aft thwart | thwart moved forward, sailor stands nearer the transom |
| 6-8 | sailor too big, hat cut by the left edge in S2 and S6 | cameras pulled back 0.5 m and re-aimed |
| 9 | audit: the keeper's feet 0.17 m inside the gallery deck (66 frames in S3); facecheck: frozen heads in S1 and S3 | keeper stands on the deck plate's top (`GALLERY_DECK`); a glance up on "height" (S1) and out to sea on "noon" (S3) |
| 10 | frames sampled from the render: the caption sat over his mouth in S2 and S6 | look points lowered 0.3 m so the face rides above the caption line |

## 8. Checks

- `node tools/run-ts.mjs tools/cam_check.ts`: CLEAN (428 frames)
- `node tools/run-ts.mjs tools/overlap_check.ts`: CLEAN (322 actor poses)
- `node tools/audit.mjs`: 0 of 428 frames flagged
- `node tools/facecheck.mjs`: no leaks or frozen heads
- Not audited on purpose: the sculling oar is a held prop (`auditSkip`), so it may touch the mitten.
- Sound: earshot timeline on the render: -14.1 LUFS, true peak -2.6 dBTP, LRA 3.1 LU; all 5 cuts have an onset within 100 ms. A ding on "useless" read as a snare hit and was replaced by a muted celesta note.

## 9. Delivery

Render: `npx remotion render src/index.ts Film out/LighthouseDemo_v1.mp4 --gl=angle --crf=17 --audio-bitrate=256k`. No voice or
`public/mix.wav` ships with the demo: build the mix (README, Sound) or add `--props='{"noAudio":true}'`.
