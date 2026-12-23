# Spec
Live Modal benchmark: 8-container CPU split vs one L4, 30 s cut on both, then 60 s on the winner (lower wall time; within 10% → lower $/frame). Cap $2 estimated (CPU 8-core 141 µ$/s, L4 347 µ$/s, join 70.5 µ$/s). L4 retry once on timeout. No CPU fallback. Report only, no default changes.
Film 17c7c2b5-3583-4944-a8a3-580cdd907ef9. Command app/Console/Commands/ModalBenchmark.php, test tests/Feature/ModalBenchmarkTest.php, ledger storage/app/private/modal-benchmark.json.

# Todo
- [x] Command + Modal::benchClient
- [x] Offline test (4 pass; ExternalServicesTest 13 pass 2 skip)
- [x] Pre-flight (health ok hf-0.10.40-v3, budget $19.99)
- [x] Run 1 CPU 8 parts 30 s: 160 s wall, cold 26.6 s, 895 container-s, $0.126, 964 frames
- [x] Run 2 L4 30 s: two attempts, both cancelled at 1200 s, zero progress (never reached render.mjs); counted $0.416 each
- [x] Run 3 60 s CPU 8 parts: 301 s wall, 1708 container-s, $0.241
- [x] ffprobe + frame check (both MP4s ok)
- [x] Write-up gpu-production.md + index line

# Spec 2: keep every film job's logs and output (2026-12-23)
App\Services\Films\FilmLog writes storage/app/private/film-logs/<film>/<job>/ (job.json, film.json, result.json, events.jsonl, ai-NN/, render-NN/ with outputs hard-linked). Never breaks a job, redacts keys, no pruning. Command studio:film-log reviews it. Modal worker also returns per-container timings and stderr (needs deploy, ask owner).

# Todo 2
- [x] FilmLog + hooks (FilmWorker, Progress, Writers, Claude, Codex, ApiWriter, Modal, Films::delete)
- [x] Worker stderr stacks and per-container report
- [x] studio:film-log command
- [x] Tests, docs
- [~] skipped: deploying workers/modal/app.py updates the live Modal app; waiting for the owner's OK
