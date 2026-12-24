# The engine: commands and checks

Run these from the channel folder. `<slug>` is the episode's folder name.

## How a video is drawn

The engine is a web page. A script opens it in Chrome, asks for one moment in time, saves that picture and repeats. ffmpeg joins the pictures into a video. Any frame can be drawn on its own, so a long video could be split between several machines.

## Commands

| Task | Command |
|---|---|
| Check the computer | `node "<skill>/scripts/doctor.mjs"` |
| Install the engine and caption font | `node "<skill>/scripts/install-engine.mjs" --font` |
| Start an episode | `node tools/new-episode.mjs <slug>` |
| Start from an example film | `node tools/new-episode.mjs <slug> --example golden-spike` |
| List example films | `node tools/new-episode.mjs --list-examples` |
| Draw still pictures | `node tools/render.mjs episodes/<slug>/index.html --q "s=1" --stills "0.5,2.5" --dir qc/<slug>` |
| Draw a video | `node tools/render.mjs episodes/<slug>/index.html --q "<quality>" --out <file>.mp4` |
| Draw part of a video | Add `--t0 <seconds> --t1 <seconds>` |

`<skill>` is the pack's `sz-setup` folder.

## Quality settings

| Use | Value for `--q` |
|---|---|
| Rough moving version | `s=.6` |
| Preview | `s=1` |
| Final | `s=2&mb=6&mbmax=32&sh=.7` |

`s` sets how finely the picture is drawn. The `mb` values set motion blur, which draws each frame 6 to 32 times, depending on how fast the camera moves, and makes the final version much slower.

## Without a graphics card

- `render.mjs` refuses to run on software graphics unless you add `--allow-soft`.
- It gives a scene two minutes to load. Our `scripts/sz-probe.mjs` has no time limit and reports loading and drawing time separately.
- `scripts/chromium-soft.sh` starts Chromium with software graphics. Set `CHROME_PATH` to it. It turns off the browser sandbox, so only use it for the pack's local pages.

## Automatic checks

| Check | What it finds |
|---|---|
| `tools/gate.mjs <slug>` | No approved style image, or an unfinished reference review. It reads the notes, not the pictures |
| `tools/lookcheck.mjs <stills>` | Pictures that are too dark, bright, flat, dull or over-coloured. It judges the average, so give it at least three |
| `tools/framecheck.mjs <page>` | Characters framed badly, hands or tools that miss their target, sliding feet. It draws nothing, and the film must list its characters for it |
| `render.mjs … --camcheck` | A camera that stands still, unplanned cuts, missing focus blur |
| `render.mjs … --holes "<times>"` | Places where the camera sees through a model or past the edge of the ground |
| `tools/diff.mjs <a> <b>` | Differences between two pictures |

`tools/sheet.mjs` and `tools/grid.mjs` arrange pictures for review by eye. `tools/nb.mjs` makes reference images through Google Gemini, which costs money.

## Asset catalog

`private/segment-zero-style/plugin/skills/sz-visual/CATALOG.md` lists every ready asset and when to use it. Places, props and characters also have a picture. Read it before choosing a topic.
