# Modal render app

`app.py` runs two workers on your own Modal account, CPU only:

- the [HyperFrames worker](../hyperframes/README.md) for template tests and episode masters (`render`, `/renders`);
- the film worker from **New video** (`workers/film3d`) for preview stills and finished videos (`film`, `/films`), with the Explainer styles engine and the 3D template.

The studio sends one request, waits for it, downloads the files and checks them exactly as it checks a local render.

It is off by default. It was first deployed and run on Modal on 2026-12-22: explainer stills, a two-shot explainer video and 3D stills, all through the `film` function.

## Set up

1. Install the Modal client and sign in: `pip install modal`, then `modal setup`.
2. Deploy from the project root: `modal deploy workers/modal/app.py`. Modal prints the web address, for example `https://workspace--slopmachine-render-web.modal.run`.
3. In the Modal dashboard, create a proxy auth token. It has an ID (`wk-…`) and a secret. Requests without this token are refused.
4. In the studio, open **AI providers → Modal**. Save the app address, the proxy token ID and the token secret. The address must be the plain `https://….modal.run` origin, without a path. The secret is stored encrypted. The connection belongs to the active brand.
5. Set `MODAL_ENABLED=true` in `.env`. Run `php artisan config:clear` if the configuration is cached, and restart the queue worker.
6. Turn on paid work in Settings. Press **Check connection** on the Modal panel. It confirms the address, the token and the renderer version.

Once Modal is enabled and connected for a brand, all its new template tests and masters render there. `HYPERFRAMES_ENABLED` can stay off on the server. The server still needs FFmpeg and ffprobe to check the results, and a running queue worker. See the [queue settings](../hyperframes/README.md#queue-settings).

Deploy again after any change to `workers/hyperframes` that changes `BUILD`. The app refuses requests from a different build. Deploy again after changing `workers/film3d` too, and after installing or updating the explainer engine or the 3D kit.

### Films on Modal

When Modal is enabled and connected for the film's brand, **Draw the preview** and **Approve and make the video** run on Modal instead of this server. Progress, the scene repair loop and every file check work the same way.

A video with two or more shots is split: the web function starts `film_part` containers (two for a film estimated under 20 seconds, else four), each drawing its share of the frames with two browsers, and when all have finished it starts one `film_join` container that adds the voice and checks the film. Progress adds up the parts' frames. A failed part stops the others and fails the video with its error; cancelling stops every container. The render containers stay offline; only the web function starts and stops them. An app deployed before this change still draws videos in one container, because the studio sends the same request.

The deploy copies what this server has into your private Modal image:

- the explainer-video engine from `EXPLAINER_ROOT` (default `storage/app/explainer-video`, installed with `bash scripts/fetch-explainer-video.sh`);
- the 3D kit from `FILM_3D_KIT` (`references/source/src` of the licensed folder). The licence allows this because the image lives only in your own Modal account. Never share or publish the image or the app.

A template that was missing at deploy time fails on Modal with "This Modal app cannot draw the … template". **Check connection** lists the templates the deployed app can draw. The studio still needs the engine and the kit locally, because it builds the AI prompts from them.

## Limits and cost

| Setting | Value |
| --- | --- |
| `MODAL_MONTHLY_SECONDS` | Render seconds allowed per workspace and calendar month. Default 36000, which is ten hours. |
| `MODAL_POLL_SECONDS` | Wait between status checks. Default 5. |
| Render container | 4 CPU, 4 GiB memory, no network access, at most two at once, stopped after 20 minutes |
| Film container (`film`) | 8 CPU, 16 GiB memory, no network access, one job per container, at most four at once. Stills stop after 20 minutes, videos after 2 hours |
| Video part (`film_part`) | 8 CPU, 16 GiB memory, no network access, at most eight at once, stopped after 2 hours |
| Video join (`film_join`) | 4 CPU, 8 GiB memory, no network access, stopped after 30 minutes |
| Web container | 0.25 CPU, 512 MiB, at most one, stops after about a minute without requests |

The studio holds 1200 seconds before each render or set of stills, and 7200 before each film video, then replaces the hold with the time used. A split video reports the seconds of all its containers added up (up to four times the hold), so it finishes sooner but uses more seconds than one container would: each extra container adds a start-up of a minute or two, and full-size 3D frames cost about twice the drawing of the old 2/3-size frames. If Modal stops answering, the full hold stays counted. A render is refused when fewer than 1200 seconds remain. The cap counts render seconds, not money, and does not include the web container. Set a budget in Modal too.

A failed Modal render is never repeated on the server automatically. Freezing spending, pausing work or turning paid work off blocks new Modal renders.

## Files and privacy

Requests and results pass through the private volume `slopmachine-render-jobs`. The studio deletes a job after downloading it. Jobs it never collects are deleted after one day, when the next render starts. The app never receives the ElevenLabs key, only finished audio.

## Test locally

These commands never contact Modal. Use Python with `modal`, `fastapi`, `httpx` and `uvicorn`, and install the HyperFrames worker dependencies first.

```sh
python workers/modal/test_app.py            # HTTP routes
python workers/modal/test_app.py --render   # also renders 15 seconds with the local worker
python workers/modal/test_app.py --film     # also draws explainer stills, a two-shot film and the same film in two parts with workers/film3d (needs EXPLAINER_ROOT)
MODAL_LOCAL_PYTHON=/path/to/python php artisan test --filter=ExternalServicesTest
```

The last command serves the same routes with `serve_local.py` and renders through the studio over local HTTP. Without `MODAL_LOCAL_PYTHON` that test is skipped.
