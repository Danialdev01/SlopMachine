# Renders on Modal

Draws films in many containers at once, joins the parts and offers them through a private web address.

**Licence.** The three.js engine is paid and may not be published. It stays in the git-ignored `workspace/` folder and is copied only into your private Modal image. Never put engine files or text in this folder, and never make the image public.

## How it gets there

The app installs this by itself. On the Connections page an admin stores a Modal API token and a proxy token. The worker then runs `deploy.py` with that token (see `worker/modal-setup.ts`), asks the new address a question, and does it again whenever the pack or this folder changes. You need the steps below only for work on the renderer itself.

| Setting | Meaning |
| --- | --- |
| `MODAL_TOKEN_ID`, `MODAL_TOKEN_SECRET` | The Modal API token |
| `GPU_ENABLED` | `1` draws everything on T4 graphics cards. The worker sets it after the graphics test has passed |
| `SZ_WORKSPACE` | Folder with the unpacked pack. The worker uses its own copy. Default: `workspace/sz-test` |

    python3 -m venv /tmp/studio-venv
    /tmp/studio-venv/bin/pip install -r modal/tests/requirements.txt
    /tmp/studio-venv/bin/python modal/deploy.py result.json    # installs, writes the address to result.json
    /tmp/studio-venv/bin/python modal/probe.py result.json     # the graphics test, one short paid attempt

Modal's [GPU guide](https://modal.com/docs/guide/gpu.md) says graphics is off by default and that turning it on needs an Enterprise plan, so the graphics test may well fail. Ordinary processors then draw everything, in preview or balanced quality.

## Costs

`tuning.json` holds the prices per second, the measured speeds and the time limits. Both this folder and `server/modal.ts` read it, so change speeds only there. Estimates from Modal's list prices in December 2026, on ordinary processors:

| Work | Expected | Most it can cost |
| --- | --- | --- |
| Demo, preview | $0.56 | $1.75 |
| Demo, balanced | $0.95 | $2.84 |
| 55-second film, preview, 100 containers | $6.50 | $20 |
| 55-second film, balanced, 100 containers | $11 | $33 |
| One round of 24 stills with checks | under $1 | $1.15 |

The speeds were measured on another computer, so compare the first real bill. The app reserves the highest amount before it starts and books the real use afterwards. One part in ten may be drawn a second time after a failure. Nothing costs compute while there is no work, apart from a few seconds of cleanup each day.

## Tests

No Modal account needed:

    /tmp/studio-venv/bin/python -m pytest -m "not slow" modal/tests    # about two minutes
    /tmp/studio-venv/bin/python -m pytest -m slow modal/tests          # real engine, several minutes, uses all cores

Browser tests are skipped when Chromium, ffmpeg or the engine workspace is missing.

## Files

- `app.py`: Modal functions. `images.py`: what goes in the containers. `deploy.py`: installs both.
- `studio.py`: starting, following, repeating and cancelling, and the web API, without Modal.
- `work.py`: what the containers do. `audio.py`: voice timing and the mix. `bundles.py`: checks and unpacks uploads.
- `render_part.mjs`: draws frames. `pack_preload.mjs`: lets the pack's own check tools run on software graphics.
- `probe.py`: the graphics test.

Files are removed after 14 days. A small `status.json` stays, so an old id can never start a second time.
