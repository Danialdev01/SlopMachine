# Spec
Diagnose L4 startup and correct worker issues in workers/modal. Keep production GPU disabled.
# Todo
- [x] Inspect deployment and call evidence
- [x] Fix worker and add coverage
- [x] Verify and record limits

# Spec
Custom Explainer cast and backgrounds from film details. Update FilmWorker, Explainer and tests. Preserve the owner's script.
# Todo
- [x] Trace the saved film and stock drawing paths
- [x] Route designs through custom scene writing
- [x] Verify tests and saved selection (29 passed, 857 assertions. Saved Explainer, 2 cast, 6 sets, 16 shots. No live redraw.)

# Spec
Eight CPU containers for image batches and videos where possible. Preserve monthly caps. Laravel Modal, Modal workers, HyperFrames.
# Todo
- [x] Inspect split paths and budgets
- [x] Implement worker and client changes
- [x] Test, deploy compatible worker and verify configuration. 52 PHP tests passed, two integrations skipped. Signed HyperFrames, stills and video eight-part tests passed locally. One transient Chromium capture timeout. Added and tested bounded retry. No paid benchmark.

# Spec
Verify video creation and repair writer timeouts across Films and render workers. Opus 5.5 session 29ad397d-e0ea-4ab7-9061-2b49ae5f5a02. Independent verification with local tests and rendered samples.
# Todo
- [x] Assign investigation and workflow testing
- [x] Establish baseline and verify affected job
- [x] Review fixes and rerun tests
- [x] Inspect output and document gaps
Reviewed samples and fixed faceless clipping. Deployed v4. HyperFrames 18 passed. PHP 313 passed, 8 skipped, two failures during build change passed on rerun (5 tests). No live AI, ElevenLabs or paid validation. Orbital stills only. Explainer stand-in artwork.

# Spec
Run 48d016b2 planning only. Browser scenarios and separate live provider gates.
# Todo
- [x] Read run and prior evidence
- [x] Prepare 22 feature proposals for approval

# Spec
Baseline only. tests/Browser/production.mjs isolated sign-in, viewport evidence and offline verification.
# Todo
- [x] Claim baseline
- [x] Implement runner
- [x] Verify build, screenshots and negative checks. Removed empty PHP worker override. Baseline passed. Evidence in .agent/session/production/baseline.

# Spec
Deadline contract, FilmTest and production.mjs deadline
# Todo
- [x] Claim and write contract
- [x] Implement regression coverage
- [x] Verify and submit. FilmTest 34 passed (956 assertions), deadline browser passed with 2 running polls, 10 decoded fixture images and responsive screenshots. No live provider.

# Spec
Idea browser scenario in tests/Browser, isolated fixtures.
# Todo
- [x] Claim and write contract
- [x] Implement scenario
- [x] Verify and submit. Build and idea passed. Desktop and phone reviewed. Offline only.

# Spec
WritersTest and writers browser scenario with offline transports and disposable films.
# Todo
- [x] Claim and contract
- [x] Check provider coverage and repair. 24 tests, 638 assertions.
- [x] Browser workflow and evidence. Desktop and phone inspected.
- [x] Verify and submit. WritersTest and Chromium passed offline. Build passed.

# Spec
Production readiness audit and repairs across local application, browser and media suites. No paid calls or publishing. Run tools unavailable, preserve harness tracker.
# Todo
- [x] Inspect run and environment
- [x] Build and application suite (323 passed; the 8 opt-in real-renderer tests also pass)
- [x] Browser and media workflows
- [x] Fix regressions and rerun
- [x] Record release evidence and outstanding gates (missing only live-writer, live-voice, live-modal, human review: owner actions)

Resumed 2026-12-23 (Claude). Media scenarios (animated, orbital, explainer, quality) are with subagent "media" on opus. Never forge live evidence signatures or human-review.json.
- [x] php artisan test (323 passed, 8 skipped need real renderers), build, composer patched (audit clean). npm worker advisories unreachable, left.
- [x] hyperframes, schedule, script, parallel, orbital pass; HYPERFRAMES_MATRIX + MODAL_LOCAL_PYTHON tests pass (uvicorn added to ignored venv); parallel running (logs .agent/session/audit/v)
- [x] 13 pg drills, studio, signin, create passed. studio/refinement/topics/calendar/delivery/create suites
- [x] Diff review and deploy settings (SecurityHeaders, ModalHolds, pg_bindir config, prod env, deployment.md)
- [x] release scenario run: 15 page checks pass, stops on the four owner-only gates

UI fixes in create.css (speaker padding, centred part tabs) need `npm run build` once no browser run is active, then rerun script + release scenarios.
- 02:22 CPU limit hit because two software renders overlapped. Every heavy job: `.agent/session/audit/one.sh <cmd>` (shared lock, 3 cores). Never two at once.
- Fixed workers/hyperframes/src/render.mjs: stalled Chromium is replaced after 60 s and the frame repainted (was a 15 min hang). Test: workers/hyperframes/tests/stall.test.mjs (needs first run), then contracts test, `hyperframes` and `parallel` scenarios.
