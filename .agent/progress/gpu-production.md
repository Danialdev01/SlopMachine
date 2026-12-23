# Accelerated film production

The approved live benchmark allowance is $1 gross across all attempts, including credits. The separate monthly allowance is $20 net after actual credits. Do not infer a credit balance from the advertised Starter allowance.

Before the GPU benchmark, the local Modal profile could list slopmachine-render. The read-only monthly billing summary showed $0.02009707 metered, $0.02 credits applied and $0 billed. This is a workspace snapshot, not a benchmark cost or proof of remaining credits. Use a fresh reading immediately before any run and compare after reconciliation. Include image builds, startup, failures, parallel workers, storage and transfer. Do not start if the allowance cannot be protected.

Compare matching fixtures at 1080×1920, 30 fps with the same duration, scene, audio and sampling. Track wall seconds separately from summed container seconds. Confirm the browser renderer and encoder independently. Count only verified playable outputs. Compute monthly capacity by dividing remaining production dollars by the observed mean cost per completed film including failed attempts, designs and previews.

Read-only workspace billing rates confirmed $0.04730 per CPU core-hour, $0.008 per GiB-hour, $0.74 per L4-hour and $0.54 per T4-hour. Eight cores with 16 GiB cost $0.5064/hour before GPU. Rounded-up compute reservations per second are 141, 347 and 291 microdollars respectively for CPU, L4 and T4. Platform overhead is separate. The local database migration ran and RenderSelector::summary returned $20 paid limit, zero verified credits and no video estimate on the initial read.

The studio reads RenderSelector::summary on Generate and AI providers. Apply both 2027\_10\_06 migrations. Credits require MODAL\_VERIFIED\_CREDITS\_USD and MODAL\_CREDIT\_CYCLE for the UTC cycle starting on MODAL\_CYCLE\_DAY. MODAL\_PAID\_LIMIT\_USD is capped at 20. Keep MODAL\_GPU\_ENABLED=false until the worker is deployed and tested. CPU sends no hardware key. GPU attempts reserve 1320 seconds. Confirmed NVIDIA verification failures settle before a separate CPU reservation. Unknown GPU outcomes retain the hold.

Offline checks included one real Chromium still compiled from ScenePlannerTest data. The compact planner supports two styles. No production deployment or GPU benchmark was performed. The current CLI provides rates and billing summaries without proof of an enforced $1 gross benchmark limit. The local allowance check does not independently bound deployment overhead.

2026-12-22 deployment update. Deployed slopmachine-render in main. Modal function info confirmed film\_l4 with one L4 and film\_t4 with one T4, each with eight CPU cores and 16 GiB. GPU routing and live benchmark remain off.

## Live benchmark 2026-12-22 (8-container CPU split vs L4)

`php artisan studio:modal-benchmark {film} --hardware=cpu|L4 --parts=8 --cut=30 --wall=…` drives Modal directly (no CPU fallback), caps estimated spend at $2 via storage/app/private/modal-benchmark.json and books usage as `modal-bench:<job>`. Film 17c7c2b5 (3D, 21 shots, studio voice, 1080x1920 30 fps). Cost is container-seconds × listed rates (no SDK token, so not reconciled with billing).


| Run                    | Frames | Wall   | Cold start | Container-s | Est. cost | Result                                     |
| ---------------------- | ------ | ------ | ---------- | ----------- | --------- | ------------------------------------------ |
| CPU 8 parts, 30 s cut  | 964    | 160 s  | 27 s       | 895         | $0.126    | MP4 ok (ffprobe 1080x1920 30 fps, AAC)     |
| L4, 30 s cut           | —      | 1200 s | none       | ≤1200       | ≤$0.416   | cancelled, zero progress                   |
| L4 retry               | —      | 1204 s | none       | ≤1200       | ≤$0.416   | cancelled, zero progress                   |
| CPU 8 parts, full 60 s | 2032   | 301 s  | 27 s       | 1708        | $0.241    | MP4 ok (67.7 s), local baseline was 3330 s |


Full-film timeline: frames 27–238 s (≈9.6 frames/s across 8 containers; the last part straggled 1920→2032 for \~30 s), then join (voice + mux + encode) ≈60 s. Benchmark total ≤$1.20 estimated.
The L4 never wrote progress.json, which render.mjs writes before drawing, so the GPU container never reached the renderer (no L4 start, or a hang during startup). Needs Modal container logs (SDK token) before any further GPU spend. Both L4 holds stay `unknown` in service\_usage and keep counting their full 1200 s reservation.
Production Modal::film would use only 4 parts for this film: it reserves 7200 s per part + 1800 s join against MODAL\_MONTHLY\_SECONDS=36000. No defaults were changed.

## L4 diagnosis
The project-local Modal profile returned system logs for film_l4 (fu-Mzq7FKtlCeJGG9gdG2N9Ak) reporting “waiting to be scheduled on a GPU_L4 worker” during both attempts. DELETE returned 200 at 12:30:55 and 12:51:47 UTC. Billing remains unresolved. No additional paid run. The Laravel benchmark accepts --hardware=T4. Both Laravel paths request cancellation after 120 seconds without progress. Unknown calls retain reservations and temporarily exclude that GPU from automatic selection for 30 minutes.

## GPU re-run 2026-12-22 15:37–15:41 UTC
- L4 (30 s cut, job c1ec8f7c): Modal logged "waiting to be scheduled on a GPU_L4 worker"; stall guard cancelled at 120 s. No L4 capacity a third time.
- T4 (30 s cut): container started in about 15 s, then failed after 35.6 container-seconds (≈$0.01) with `Error: Timed out after waiting 30000ms`, the puppeteer launch timeout. Chromium with the Vulkan args in graphics.mjs never started, so no NVIDIA WebGL check ran. Likely cause (unverified): the GPU image lacks the NVIDIA Vulkan/GL userspace (ICD) Chromium needs. Diagnosis needs a short T4 probe (nvidia-smi, icd.d, vulkaninfo, Chromium with dumpio).
- DELETE /films did not remove queued L4 inputs: `modal function calls slopmachine-render/film_l4` showed all three test calls Pending (fc-01MAETJVBV4QNFHEZRK3ZB87GB, fc-01MAEVRY1K973V4HPYXBFWN6C2, fc-01MAF6D8WWRP9HMET9QPFYFS1H), and FunctionCall.cancel() left them Pending a minute later. Their job folders are gone from slopmachine-render-jobs, so a late start fails at once. Recheck and confirm on the dashboard. Pending GPU inputs that cannot be cancelled are a production risk for the app's GPU path.
- Benchmark ledger total ≤ $1.63 estimated (L4 waits counted at worst case).
