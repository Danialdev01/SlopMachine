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

Deploy again after any change to `workers/hyperframes` that changes `BUILD`. The app refuses requests from a different build. Deploy again after changing `workers/film3d` too, and after installing or updating the explainer engine, the 3D kit or the Orbital kit.

### Films on Modal

When Modal is enabled and connected for the film's brand, **Draw the preview** and **Approve and make the video** run on Modal instead of this server. Progress, the scene repair loop and every file check work the same way.

Redeploy the worker before updating the studio. Video submissions now include an optional top-level `parts` count (1–8). Older workers reject it with 422. Older clients retain the two/four split. All film backends including Orbital target eight CPU containers for video, including single shots. Each container draws its assigned frame ranges using two browsers. The studio polls the original job after a lost acknowledgement and backs off on transient errors without repeating the submission.

The deploy copies what this server has into your private Modal image:

- the owner's Orbital kit from `ORBITAL_KIT` (default `docs/external/orbital`; its `assets` folder without the offline preview, listed as the `orbital` backend);
- the explainer-video engine from `EXPLAINER_ROOT` (default `storage/app/explainer-video`, installed with `bash scripts/fetch-explainer-video.sh`);
- the 3D kit from `FILM_3D_KIT` (`references/source/src` of the licensed folder). The licence allows this because the image lives only in your own Modal account. Never share or publish the image or the app.

A template that was missing at deploy time fails on Modal with "This Modal app cannot draw the … template". **Check connection** lists the templates the deployed app can draw. The studio still needs the engine and the kit locally, because it builds the AI prompts from them.

## Limits and cost

| Setting | Value |
| --- | --- |
| `MODAL_MONTHLY_SECONDS` | Render seconds allowed per workspace and calendar month. Default 36000, which is ten hours. |
| `MODAL_POLL_SECONDS` | Wait between status checks. Default 5. |
| Render container | 4 CPU, 4 GiB memory, no network access, at most eight at once, stopped after 20 minutes |
| Film container (`film`) | 8 CPU, 16 GiB memory, no network access, one job per container, at most four at once. Stills stop after 20 minutes, videos after 2 hours |
| Video part (`film_part`) | 8 CPU, 16 GiB memory, no network access, at most eight at once, stopped after 30 minutes |
| Video join (`film_join`) | 4 CPU, 8 GiB memory, no network access, stopped after 30 minutes |
| Web container | 0.25 CPU, 512 MiB, at most one, stops after about a minute without requests |

For Cast and sets and previews, send top-level `parts` (2–8) with `request.mode` set to `stills` and a list of distinct shot indices in `request.only`. The studio targets one container per picture, capped at eight containers, and may request fewer to fit the budget. Each offline `still_part` keeps the full sheet and draws its share of the indices with up to four browsers. The web worker sums progress and container seconds and returns one shot-sorted manifest without a join container. A failed part cancels unfinished siblings. Requests without a split stay in one container.

The studio reserves 1200 seconds per stills container. HyperFrames uses up to eight containers for contiguous frame ranges and one for final encoding, each reserved for 1200 seconds. The encoder verifies frame signatures and order before producing the original signed report. Split videos reserve 1800 seconds per part plus 1800 for the join (16200 total at eight parts). An unsplit video reserves 7200 seconds. It reduces parallelism to fit the remaining `MODAL_MONTHLY_SECONDS`, down to one container without a join. Confirmed usage replaces the reservation. Uncertain or cancelled usage retains the full hold until you settle it: `php artisan studio:modal-holds` lists reservations, and `studio:modal-holds <id> --seconds=<n>` records the time shown on the Modal dashboard. The cap excludes web overhead and is measured in seconds. Set a monetary budget in Modal too.

A failed Modal render is never repeated on the server automatically. Freezing spending, pausing work or turning paid work off blocks new Modal renders.

## Files and privacy

Requests and results pass through the private volume `slopmachine-render-jobs`. The studio deletes a job after downloading it. Jobs it never collects are deleted after one day, when the next render starts. The app never receives the ElevenLabs key, only finished audio.

## Test locally

These commands never contact Modal. Use Python with `modal`, `fastapi`, `httpx` and `uvicorn`, and install the HyperFrames worker dependencies first.

```sh
python workers/modal/test_app.py            # HTTP routes
python workers/modal/test_app.py --render   # also renders 15 seconds with the local worker
python workers/modal/test_app.py --eight-stills --signed-eight  # eight stills and signed HyperFrames join
python workers/modal/test_app.py --eight    # local eight-part video and join
python workers/modal/test_app.py --film     # also draws explainer stills, a two-shot film and the same film in two parts with workers/film3d (needs EXPLAINER_ROOT)
MODAL_LOCAL_PYTHON=/path/to/python php artisan test --filter=ExternalServicesTest
```

The last command serves the same routes with `serve_local.py` and renders through the studio over local HTTP. Without `MODAL_LOCAL_PYTHON` that test is skipped.

## GPU films

The authenticated POST /films body accepts optional top-level `hardware` values `cpu` (default), `L4` or `T4`. GPU jobs require one part. Each device has its own network-blocked, single-use function with one container maximum, eight CPUs, 16 GiB, 120 seconds for startup, 1200 seconds for execution and zero retries. Only GPU subprocesses receive FILM_GPU. Chromium must verify NVIDIA WebGL. Check the renderer and encoder separately in the worker output. Completed jobs include hardware and seconds. Execution time excludes startup and is not a billing measurement.

## Private benchmark

Run offline checks from workers/modal with `python -B test_app.py` and `python -B test_benchmark.py`. The separate slopmachine-film-benchmark app has no web route or production storage. The runner requires a prebuilt private deployment and an authenticated Modal SDK profile. It never builds or deploys. Only the runner should invoke the private functions.

Do not run without an independent enforced cap covering all attempts, including fees and credits. The runner cannot establish that cap or verify account pricing. If unavailable, stay offline. Use a dedicated workspace with no concurrent spending and a single persistent checkout. Reconcile prior gross charges including builds before each authorization. Never clear the reservation to retry a timeout.

The live invocation from this directory is `python -B benchmark.py L4 request.json budget.json --spend` (or T4). Supply a self-contained Node video request with local narration, 1080×1920 at 30 fps, 30–60 seconds. Match the CPU fixture, sampling and audio. Budget JSON requires hardware, checked_at (Unix seconds within the last minute), enforced_cap_verified (true only after external verification), and nonnegative integer microdollar values for prior_gross, monthly_remaining, per_second_max (positive combined GPU, CPU and memory upper bound) and other_max (positive bound for all other charges including idle time, storage, transfer and overhead). The check reserves 120 startup plus 420 execution seconds and rejects totals over $1 gross or remaining monthly funds. It consumes the remaining attempt before lookup using an exclusive file under storage/app/private. Keep that file. Compare wall_seconds and seconds with reconciled billing and check playback of the adjacent MP4 before counting a success.
