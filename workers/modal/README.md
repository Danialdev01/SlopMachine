# Modal render app

`app.py` runs the [HyperFrames worker](../hyperframes/README.md) on your own Modal account. It uses CPU only. The studio sends one signed render request, waits for it, downloads the files and checks them exactly as it checks a local render.

It is off by default. It has been tested locally, but not yet deployed to Modal from this project.

## Set up

1. Install the Modal client and sign in: `pip install modal`, then `modal setup`.
2. Deploy from the project root: `modal deploy workers/modal/app.py`. Modal prints the web address, for example `https://workspace--slopmachine-render-web.modal.run`.
3. In the Modal dashboard, create a proxy auth token. It has an ID (`wk-…`) and a secret. Requests without this token are refused.
4. In the studio, open **AI providers → Modal**. Save the app address, the proxy token ID and the token secret. The address must be the plain `https://….modal.run` origin, without a path. The secret is stored encrypted. The connection belongs to the active brand.
5. Set `MODAL_ENABLED=true` in `.env`. Run `php artisan config:clear` if the configuration is cached, and restart the queue worker.
6. Turn on paid work in Settings. Press **Check connection** on the Modal panel. It confirms the address, the token and the renderer version.

Once Modal is enabled and connected for a brand, all its new template tests and masters render there. `HYPERFRAMES_ENABLED` can stay off on the server. The server still needs FFmpeg and ffprobe to check the results, and a running queue worker. See the [queue settings](../hyperframes/README.md#queue-settings).

Deploy again after any change to `workers/hyperframes` that changes `BUILD`. The app refuses requests from a different build.

## Limits and cost

| Setting | Value |
| --- | --- |
| `MODAL_MONTHLY_SECONDS` | Render seconds allowed per workspace and calendar month. Default 36000, which is ten hours. |
| `MODAL_POLL_SECONDS` | Wait between status checks. Default 5. |
| Render container | 4 CPU, 4 GiB memory, no network access, at most two at once, stopped after 20 minutes |
| Web container | 0.25 CPU, 512 MiB, at most one, stops after about a minute without requests |

The studio holds 1200 seconds before each render and replaces them with the time used. If Modal stops answering, the full hold stays counted. A render is refused when fewer than 1200 seconds remain. The cap counts render seconds, not money, and does not include the web container. Set a budget in Modal too.

A failed Modal render is never repeated on the server automatically. Freezing spending, pausing work or turning paid work off blocks new Modal renders.

## Files and privacy

Requests and results pass through the private volume `slopmachine-render-jobs`. The studio deletes a job after downloading it. Jobs it never collects are deleted after one day, when the next render starts. The app never receives the ElevenLabs key, only finished audio.

## Test locally

These commands never contact Modal. Use Python with `modal`, `fastapi`, `httpx` and `uvicorn`, and install the HyperFrames worker dependencies first.

```sh
python workers/modal/test_app.py            # HTTP routes
python workers/modal/test_app.py --render   # also renders 15 seconds with the local worker
MODAL_LOCAL_PYTHON=/path/to/python php artisan test --filter=ExternalServicesTest
```

The last command serves the same routes with `serve_local.py` and renders through the studio over local HTTP. Without `MODAL_LOCAL_PYTHON` that test is skipped.
