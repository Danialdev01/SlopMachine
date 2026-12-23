# Renders on Modal

Draws films in many containers at once, joins the parts and offers them through a private web address.

**Licence.** The three.js engine is paid and may not be published. It stays in the git-ignored `workspace/` folder and is copied only into your private Modal image. Never put engine files or text in this folder, and never make the image public.

## Settings

| Name | Meaning |
| --- | --- |
| `MODAL_TOKEN_ID`, `MODAL_TOKEN_SECRET` | Your Modal API token, for deploying and probing |
| `GPU_ENABLED` | `1` when deploying adds final quality on T4 graphics cards. Leave it out until the probe passes |
| `SZ_WORKSPACE` | Folder with `engine/` and `node_modules/`. Default: `workspace/sz-test` |

## First time

1. Set a $3 workspace budget in Modal under Settings, Usage & Billing. Modal stops work when it is reached.
2. Install the tools:

       python3 -m venv /tmp/studio-venv
       /tmp/studio-venv/bin/pip install -r modal/requirements.txt

3. Create a proxy token in Modal under Settings, Proxy Auth Tokens. The Node app sends its two halves as the headers `Modal-Key` and `Modal-Secret`. This is not the API token above.

## Deploy

Run from the project root:

    /tmp/studio-venv/bin/modal deploy modal/app.py                  # preview only
    GPU_ENABLED=1 /tmp/studio-venv/bin/modal deploy modal/app.py    # preview and final

Modal prints the web address. Check it:

    curl -H "Modal-Key: $KEY" -H "Modal-Secret: $SECRET" https://YOUR-ADDRESS/health

## Probe: can the T4 draw?

    /tmp/studio-venv/bin/modal run modal/probe.py

Modal's [GPU guide](https://modal.com/docs/guide/gpu.md) says graphics is off by default and that turning it on needs an Enterprise plan. So the probe may well fail. It then prints a message you can send to Modal support.

It allows three attempts, counted in `workspace/modal-probe.json`, and saves its frames in `workspace/modal-probe/`. One attempt costs at most about $0.09, not counting the image build.

To see whether the old app still has waiting GPU calls, without changing anything:

    /tmp/studio-venv/bin/python modal/probe.py --check-old

## Costs

Estimates from Modal's list prices in December 2026: core $0.0000131, GiB $0.00000222 and T4 $0.000150 per second.

| Render | Expected | Limit if every part runs to 15 minutes |
| --- | --- | --- |
| Preview, 10 CPU parts | about $0.65 | about $1.30 |
| Final, 4 T4 parts | not measured yet | about $1.05 |

The preview estimate uses speeds measured on another computer, so check the first real bill. A $3 budget covers about four previews. Nothing runs, or costs compute, when there is no work, apart from a few seconds of cleanup each day. Failed parts are not tried again.

## Tests

No Modal account needed:

    /tmp/studio-venv/bin/python -m pytest -m "not slow" modal/tests    # under a minute
    /tmp/studio-venv/bin/python -m pytest -m slow modal/tests          # real engine, about 3 minutes, uses all cores

Browser tests are skipped when Chromium, ffmpeg or the engine workspace is missing.

## Files

- `app.py`: Modal functions. `images.py`: what goes in the containers.
- `studio.py`: starting, joining, cancelling and the web API, without Modal.
- `render_part.mjs`: draws a range of frames to an MP4.
- `probe.py`: the graphics test.

Render files are removed after 14 days. A small `status.json` stays, so an old id can never start a second render.
