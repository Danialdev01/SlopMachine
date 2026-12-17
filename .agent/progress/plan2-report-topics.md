# Plan 2 report: topics (PLAN2-22, 23, 24)

## Progress checklist (for restart)
- [x] Audit existing code
- [x] Removed failing Artisan stub tests/Feature/ProductionEpisodeTest.php
- [x] Episodes: hook-window fit + 4th alternative hook, provenance, committed release + re-reserve
- [x] EpisodeProductionTest rewritten (per-style en+ms matrix, holds)
- [x] Matrix run (HYPERFRAMES_MATRIX=1) — 7 passed, 410 assertions
- [x] TopicSourcesTest, plus tie-break/rationale test
- [x] TopicQueue Move up/down, labels, selection rationale; tests/Browser/topics.mjs, screenshots viewed
- [x] PG drill tests/Integration/topics.php
- [x] pint, typecheck, build, full suite, git diff --check
- [x] Final report

## PLAN2-22 — READY TO TICK
Evidence line:
 Evidence: app/Services/Topics.php, Topics/{Discovery,Scorer}.php, Research/Feeds.php, app/Jobs/Discovery/RunTopicDiscovery.php, components/topics/TopicQueue.tsx; TopicDiscoveryTest (2 passed, 34 assertions: news fetch with claim held for review, redirect off the approved host and switched-off fetching refused, idempotent replay, website extraction drops hidden and script text), TopicSelectionTest (2 passed, 64: owner, AI, RSS, website and analytics candidates with citations, unapproved host refused, stale story never reserved, instruction-like text flagged, XML entity file refused) and TopicSourcesTest (5 passed, 91: analytics ideas cite owned unexpired reports and simulated reports stay held, outbound pause, paused source and revoked host send no request, near duplicates merge citations, feed fields cannot set state or queue position, manual queue order drives reservation, foreign records 404); tests/Browser/topics.mjs at 1440/820/390 (keyboard Move up/down keeps focus and persists order, citation and claim review). All fetches are Http::fake fixtures and AI suggestions are deterministic offline ideas; no host is approved and no live feed or planner was used.

Row: | PLAN2-22 | 2026-12-13 | SQLite in-memory + local Chromium, simulated fetches | TopicDiscovery/Selection/Sources tests; tests/Browser/topics.mjs | Pass | Owner approval of real feed hosts (TOPIC_HOSTS, TOPIC_FETCH) and a live fetch check |

## PLAN2-23 — READY TO TICK
Evidence line:
 Evidence: Topics::reserve with Topics/Scorer (eight equal-weight criteria, inputs and rationale persisted); TopicSelectionTest (all eight criteria carry an explanation, manual queue before score, replay returns the same reservation, release and consume, consumed titles never re-added, empty queue returns null), TopicSourcesTest (ties go to the oldest unused candidate then ID, selection rationale persisted), EpisodeProductionTest (empty or unreviewed queue holds the slot; a story that goes stale after reservation is expired, released and not produced); `php tests/Integration/topics.php` on private PostgreSQL 16 passed (five competing processes claim one candidate exactly once; five retries of one slot converge; five slots share two candidates without a double claim); tests/Browser/topics.mjs shows the per-criterion score explanations, "Why chosen" rationale in history, duplicate refusal and the labelled empty queue.

Row: | PLAN2-23 | 2026-12-13 | SQLite in-memory + private PG16 drill + local Chromium | TopicSelection/Sources/EpisodeProduction tests; tests/Integration/topics.php; tests/Browser/topics.mjs | Pass | None for offline scope |

## PLAN2-24 — READY TO TICK (lead: check dependency ticks 16, 18, 19, 20)
Evidence line:
 Evidence: app/Services/Production/{Episodes,Subtitles}.php with `studio:produce-occurrences`; `HYPERFRAMES_MATRIX=1 php artisan test --filter=EpisodeProductionTest` (7 passed, 781 assertions) produced six private 1080×1920, 15 s voiced masters (two unique topics, one English and one Bahasa Melayu, for each of faceless, flat cartoon and generative), asserting reviewed claims linked to dated citations, four distinct alternative hooks with the spoken opening fitting the hook window, font, composition and subtitle hashes and licences, burned-in captions taken from the signed render report that are contiguous, stay inside their narration cue and show every spoken word once in order (render manifest text and durations equal to the cues), a private WebVTT file per episode tagged en or ms with ordered cues covering exactly the master duration, byte-identical on replay and included in manual export packages, private per-destination title, description and hashtags, master and cover digests equal to the stored files, idempotent replay, project handoff and topic consumption, and no publications; DestinationDeliveryTest checks the packaged subtitle digest; `npm test` in workers/hyperframes 12 passed. Local espeak-ng narration and synthetic fixtures only; QA is the automated worker report, not owner viewing; caption timing divides each scene's cue evenly into word groups, not word-level speech alignment.

Row: | PLAN2-24 | 2026-12-13 | SQLite in-memory + local HyperFrames/espeak-ng | EpisodeProductionTest with HYPERFRAMES_MATRIX=1 (7 passed, 781 assertions); DestinationDeliveryTest; workers/hyperframes npm test (12) | Pass | Owner viewing of masters; live planner and voice; delivery-time recheck belongs to PLAN2-27/29 |

Notes:
- The episode cover is the automatic frame from its own master, so there is no code dependency on PLAN2-16's owner-picked template cover.
- Section 8's "recheck before rendering and delivery": verified here before and after rendering only.
- Subtitle pass (2026-12-13, after lead review): render.mjs adds `captions` (painted footer text as frame intervals) to the signed report; PlanAssets::storeCaptions; migration 2027_07_01_000000 adds episodes.subtitle_id/subtitle_digest (NOT applied to database/database.sqlite); EpisodeDelivery::package adds subtitles.<lang>.vtt (delivery's file) and DestinationDeliveryTest's file list was updated to match (delivery's test).
- Verification after this pass: matrix 7 passed (781 assertions); full suite with isolated LARAVEL_STORAGE_PATH 218 passed, 6 skipped (5620 assertions); npm build, typecheck, git diff --check and pint on touched files clean.

## Tables for docs/03-database/schema.md
- topic_sources (2026_12_30; 2027_03_01 adds language, state, last_fetched_at, last_status, last_error)
- topic_candidates (2026_12_30; 2027_03_01 adds family_id, summary, hold_reason, simulated, merged_count, scored_revision_id, scored_at, selection, release_count, release_reason, unique reserved_for)
- topic_runs (2027_03_01; unique brand_id + request_key)
- episodes (2027_05_01; unique occurrence_id, topic_id, project_id, master_id; 2027_07_01 adds subtitle_id, subtitle_digest)

## Files changed this session
- resources/js/components/topics/TopicQueue.tsx, resources/css/topic-queue.css
- app/Http/Controllers/ScheduleController.php (shared, schedule's file: topics() also returns decoded `selection`)
- app/Services/Production/Episodes.php (earlier step), pint formatting on Topics*, Research/Feeds, Jobs/Discovery, TopicController, routes/plan2/topics.php, ProduceOccurrences and my tests
- tests/Feature/{TopicSourcesTest,EpisodeProductionTest}.php, tests/Browser/topics.mjs (new), tests/Integration/topics.php

## Verification (2026-12-13)
- Full suite with isolated storage: `LARAVEL_STORAGE_PATH=<tmp> php artisan test` → 6 skipped, 211 passed (5349 assertions), .agent/session/topics-full.log
- Matrix, after pint: 7 passed (410 assertions), .agent/session/topics-matrix.log
- PG drill: PASS (3 runs before pint, 1 after); private cluster removed
- tests/Browser/topics.mjs: passed; screenshots .agent/session/shots/topics-{1440,820,390}.png and topics-empty.png viewed
- npm run typecheck, npm run build, git diff --check, pint --test on touched PHP: passed
- tests/Browser/studio.mjs not run by this agent

## Risk for the lead
Two full-suite runs without isolation failed (2, then 6 failures, FileNotFoundException and state mismatches in Clone*/MediaAnalysis/SceneExtraction tests) while other agents were also testing: Storage::fake shares storage/framework/testing/disks. CloneSourcesTest passed alone (6/6) and the isolated full run passed. Run the final suite alone or with its own LARAVEL_STORAGE_PATH.
