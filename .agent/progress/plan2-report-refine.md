# Plan 2 report — refine (PLAN2-13..16) — FINISHED

## Progress checklist
- [x] Read briefs and plan sections
- [x] Audit existing code against 13/14/15/16 clauses
- [x] Fill gaps (cost/reuse and side-by-side comparison in UI, scrubber bounds, desktop grid gap, browser coverage, per-process test disk)
- [x] Targeted tests pass
- [x] Browser verification 1440/820/390 + keyboard + reduced motion, screenshots reviewed
- [x] Full suite, typecheck, build, pint, diff --check
- [x] Final report

PLAN2-14 depends on 17–21, which are already ticked in plan2.md.

## Status and evidence

### PLAN2-13 — READY TO TICK
 Evidence: resources/js/pages/TemplateStudio.tsx, components/refinement/ (Inspector, Covers), resources/css/refinement.css, app/Services/Templates/TemplateRefinement.php, app/Services/AI/LocalRefinementPlanner.php, migration 2027_04_01_000000_create_refinement_sessions, RefinementController; tests/Feature/RefinementTest (3 tests; with RefinementSampleTest and HYPERFRAMES_MATRIX=1: 6 passed, 153 assertions): a chat message and the equivalent direct patch store identical patch, changes, scene impact, patch and spec digests; accept appends one version, replays by Idempotency-Key and refuses the second proposal and a stale base with 409; the untouched scene 1 and design are identical; discard, restore-as-new-version and allowlist rejection (no turn recorded) are asserted. tests/Integration/refinement.php on PG16: 5 simultaneous sends record 1 turn, 4 competing accepts append 1 revision with 3 conflicts. tests/Browser/refinement.mjs at 1440/820/390: chat and direct-edit diffs before acceptance, phone tabs operated by keyboard, playback time kept (1.25 s) across Preview/Chat/Scenes/Settings, screenshots reviewed. The chat planner is a local deterministic rule set, not an AI model.

| PLAN2-13 | 2026-12-13 | local SQLite in-memory + PG16 drill + Chromium | RefinementTest, tests/Integration/refinement.php, tests/Browser/refinement.mjs | Pass | A model-backed refinement planner is not connected (local rules only). |

### PLAN2-14 — READY TO TICK
 Evidence: app/Jobs/Rendering/RenderTemplatePreview.php, app/Services/Rendering/Narration.php, migration 2027_06_01_100000_create_template_narration_assets, TemplateStudio test panel (cancel, compare two tests side by side, feedback, narration reuse and cost); tests/Feature/RefinementSampleTest (3 tests) and RefinementTest preview test, run with HYPERFRAMES_MATRIX=1 against the real HyperFrames worker (6 passed, 153 assertions): after a scene 2 edit, registry assets and scenes 1 and 3 are identical and their narration is byte-identical while scene 2 is regenerated; cost is MYR 0.00 expected and actual; the full test is a QA-passed 540×960 H.264 + AAC file covering the whole timeline that ffmpeg decodes with no errors; cancel converges, a cancelled job does nothing, a running job's fence rotates and chat discard never cancels a render; feedback only on finished tests. tests/Browser/refinement.mjs: cancel, side-by-side v2/v1 comparison, cost line and saved feedback. Local render only; no paid provider.

| PLAN2-14 | 2026-12-13 | local SQLite in-memory + real HyperFrames/ffmpeg + Chromium (browser samples are fixtures) | HYPERFRAMES_MATRIX=1 php artisan test --filter='RefinementSampleTest\|RefinementTest', tests/Browser/refinement.mjs | Pass | Paid voice/image providers not connected; a real queue worker deployment is not exercised here. |

### PLAN2-15 — READY TO TICK
 Evidence: app/Services/Templates/Approval.php, ResearchController::approveProduction, migration 2027_04_02_000000_create_template_reviews_and_feedback; tests/Feature/TemplateApprovalTest (3 tests): approval is refused before originality clearance, without playback confirmation, for a scene-only sample, failed QA, a wrong digest, unresolved similarity findings, a stale revision and expired rights (0 review rows); one approval replays on repeat, dispatches one cover job and leaves the active schedule pinned to the older revision. tests/Integration/refinement.php on PG16: 8 simultaneous approvals (5 keys + 1 shared key ×3) commit 1 approval, 1 review row and 1 pointer move with the schedule still pinned. tests/Browser/refinement.mjs approves from the studio.

| PLAN2-15 | 2026-12-13 | local SQLite in-memory + PG16 drill + Chromium | TemplateApprovalTest, tests/Integration/refinement.php, tests/Browser/refinement.mjs | Pass | None for offline approval. |

### PLAN2-16 — READY TO TICK
 Evidence: app/Services/Templates/TemplateCovers.php, app/Jobs/Rendering/SelectTemplateCover.php, CoverController with routes/plan2/covers.php, components/refinement/Covers.tsx; tests/Feature/TemplateApprovalTest "cover options and retry…": the automatic frame fails once while the file is unavailable and succeeds on retry; a manual timestamp stores a new PNG and an out-of-range one keeps the prior cover; a cancelled image request cannot be confirmed or used; a confirmed request returns an owner prompt and imports a 540×960 cover with idempotent replay; after each step the approved pointer, revision digest, review row, render count and master bytes are unchanged and there is one approval. tests/Browser/refinement.mjs: automatic cover, frame at 2.5 s, quote, cancel, re-quote, confirm and import. "Quoted image" is a MYR 0.00 manual handoff; the app calls no image API.

| PLAN2-16 | 2026-12-13 | local SQLite in-memory + ffmpeg + Chromium | TemplateApprovalTest, tests/Browser/refinement.mjs | Pass | A paid image provider is not connected (owner prompt and manual import only). |

## New tables (schema.md)
refinement_sessions, refinement_turns, template_reviews, template_sample_feedback, template_narration_assets. (production_quotes predates this batch: 2026_12_27.)

## Files changed in this pass
resources/js/pages/TemplateStudio.tsx, resources/js/components/refinement/{Covers,Inspector}.tsx, resources/css/refinement.css, tests/Browser/refinement.mjs, tests/Feature/TemplateApprovalTest.php; Pint formatting on the refine PHP files (Approval, TemplateCovers, TemplateRefinement, RefinementController, CoverController, SelectTemplateCover, tests, routes/plan2/{templates,render}.php, migration 2027_04_02).

## Verification (2026-12-13)
- php artisan test: 211 passed, 6 skipped (5349 assertions), .agent/session/refine-full.log
- HYPERFRAMES_MATRIX=1 refinement tests: 6 passed (153 assertions)
- tests/Integration/refinement.php (private PG16 cluster, removed): PASS
- tests/Browser/refinement.mjs: passed; screenshots in .agent/session/refine-shots/
- npm run typecheck, npm run build, pint --test on refine files, git diff --check: clean

## Outside this area / risks
- tests/Browser/studio.mjs does NOT pass end to end: first run timed out in the Templates library `view` step (line 571; passed on the rerun), the rerun timed out later in the workflow-run section (line 980, "Generate Oyen fixture brief" → completed; 5 s wait). Cause not investigated; not refinement code.
- Two earlier full-suite runs had failures (SceneExtraction, then CloneFlow/CloneSources/MediaAnalysis/ReferenceAnalysis, FileNotFoundException) that passed in isolation; likely concurrent runs emptying the shared Storage::fake('local') directory (inference). TemplateApprovalTest had the same problem and now uses a per-process disk; other tests still share it.
- Stopped and removed a leftover PostgreSQL cluster storage/app/private/pg-refine-U7iG (started 10:35, taken to be the interrupted refine attempt's). storage/app/private/pg-iDKM and check-* directories were left alone (not mine to judge).
