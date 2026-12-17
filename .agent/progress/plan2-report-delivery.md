# Plan 2 delivery report (PLAN2-29..31) — complete

## Progress checklist (for restart)
- [x] Read briefs and audit existing code
- [x] Migration 2027_09_01_000000_extend_delivery_evidence
- [x] PLAN2-29 adapters + EpisodeDelivery callback/authorization/readiness + tests
- [x] PLAN2-30 attribution/reconcile/profit + Analytics UI + tests + tests/Browser/delivery.mjs
- [x] PLAN2-31 template recommendations + refinement history UI + tests
- [x] PG drills, pint, typecheck, build, full suite, studio.mjs, delivery.mjs

All provider behaviour below is **simulated** (local fixture transports, signed fixture callbacks, synthetic owner figures). Real platform readiness stays Open: no live client, credentials, post or audience data.

## Status
| Item | Status |
|---|---|
| PLAN2-29 | READY TO TICK (simulated; live API readiness Open) |
| PLAN2-30 | READY TO TICK (synthetic figures) |
| PLAN2-31 | READY TO TICK (synthetic figures; see limits below) |

## Evidence sentences

**PLAN2-29** — ` Evidence: DestinationDeliveryTest (5 tests) proves scoped private-by-default metadata from App\Services\Publishing\Adapters for YouTube, TikTok, Instagram and Facebook, export packages carrying the reviewed master, failed authorization (missing API route, scope, grant, connection) blocking only that destination and recovering on reconnect, duplicate, stale, forged and foreign signed callbacks converging on one release, and separate simulated and real readiness rows with real never ready; ScheduledDeliveryTest passes. Simulated evidence only: TikTok, Instagram and Facebook are manual export routes and no platform is live-ready.`

**PLAN2-30** — ` Evidence: TemplateAttributionTest (2 tests) reconciles two masters and six delivery intents, attributes reports by revision, topic, account and age, keeps unknown values unknown and simulated totals apart, and allows real profit only for complete non-simulated single-currency reports; tests/Browser/delivery.mjs passed at 1440/820/390 (grouping by arrow keys, keyboard owner report and replay, "No real profit claim" for missing and simulated evidence, MYR 32.50 only for the fully reported TikTok account). Synthetic figures.`

**PLAN2-31** — ` Evidence: TemplateRecommendationTest (3 tests) proves a recommendation is refused on insufficient data, then tests candidate revision B (same originality, rights and full-QA-sample checks as a release, approved for testing only) against active revision A in a frozen Learning experiment: seeded paired slots render their arm's revision (one B slot through the real HyperFrames renderer), real share-rate reports give n=3 pairs with a 95% interval (simulated reports ignored), acceptance needs that evidence, only the owner's separate approval moves the active pointer, and rejection or rollback returns unproduced slots to A; PinnedRevisionTest proves a schedule pinned to an older revision still renders after a newer approval and is refused without review evidence, after expiry or after removal; tests/Browser/delivery.mjs passed at 1440/820/390. Synthetic figures.`

## Section 12 rows
| PLAN2-29 | 2026-12-13 | local SQLite in-memory; fixture transports (simulated) | DestinationDeliveryTest, ScheduledDeliveryTest | Pass | Live API clients, credentials, audits and owner approval for every platform |
| PLAN2-30 | 2026-12-13 | local SQLite; Chromium | TemplateAttributionTest; tests/Browser/delivery.mjs 1440/820/390 | Pass | Real platform reports from a real release |
| PLAN2-31 | 2026-12-13 | local SQLite + PG16 drills; Chromium; HyperFrames | TemplateRecommendationTest, PinnedRevisionTest; delivery.mjs; tests/Integration/{postgres,schedule,refinement,topics}.php | Pass | Real audience data |

## New tables for schema.md (migration 2027_09_01_000000)
- occurrence_deliveries: + external_id, provider_state, provider_at, visibility
- delivery_callbacks (uuid; unique delivery_id+event_id; digest, status, outcome)
- delivery_readiness (uuid; unique brand+platform+mode, mode simulated|real)
- delivery_reports (uuid; intent/episode/occurrence/family/revision/topic/account attribution, source, simulated, age_minutes, metrics, money in minor units)
- template_recommendations (uuid; family, base/candidate/rollback revision, dimension, metric, change, evidence, sample_size, state proposed|accepted|rejected|rolled_back, seed)
- template_experiment_assignments (uuid; unique recommendation+occurrence; pair, arm, revision_id, state assigned|withdrawn)

## New config / env
`studio.learning.min_episodes` / `LEARNING_MIN_EPISODES=3` (floor 2), added to .env.example and .env.production.example.

## Endpoints
routes/plan2/delivery.php (deliveries approve/simulate/callback/package/metrics, analytics/attribution, destinations/readiness); routes/plan2/learning.php: GET|POST v1/families/{family}/recommendations, POST v1/template-recommendations/{id}/experiment, POST .../{id}/decision (Idempotency-Key required).

## Files
- New: app/Services/Publishing/** (Destinations, EpisodeDelivery, Adapters), app/Services/Templates/Recommendations.php, app/Http/Controllers/TemplateRecommendationController.php, resources/js/components/{DeliveryAttribution,TemplateRecommendations}.tsx, migration, tests/Feature/{DestinationDelivery,TemplateAttribution,TemplateRecommendation}Test.php, tests/Feature/EpisodeDeliveryFixture.php, tests/Browser/delivery.mjs, tests/Browser/DeliverySeed.php (not in the suite).
- Edited: Metrics.php, Publications.php, Accounts.php, Learning.php (templateRecommendations; pint also reformatted familyHistory), ScheduledDeliveryController, pages/Analytics.tsx, components/LearningHistory.tsx, resources/css/{app,refinement}.css (appended blocks), config/studio.php, .env*.example, routes/plan2/learning.php.
- Shared fixes the lead should know about: app/Console/Commands/TransferDatabase.php was missing 12 tables (other agents' too: refinement_*, template_reviews, template_sample_feedback, template_narration_assets, topic_runs, episodes) and tests/Integration/postgres.php now seeds one row for each. Both were needed for the transfer drill.

## Verification (2026-12-13)
- Full suite (.agent/session/delivery-full.log): `6 skipped, 213 passed (5488 assertions)`, EXIT 0. An earlier run had `6 failed, 207 passed` (Clone/Media/ReferenceAnalysis, "Failed to open stream ... storage/framework/testing/disks/local/..."); those 22 tests passed on their own and the rerun was clean. Likely concurrent test runs sharing Storage::fake('local').
- npm run typecheck: clean. npm run build: built. pint --test on touched files: passed. git diff --check: clean.
- PG16 private cluster (removed afterwards): postgres.php PASS (92 tables, 189 rows), delivery.php, ownership.php, workflow.php, backup.php, generation.php PASS.
- tests/Browser/delivery.mjs PASS; tests/Browser/studio.mjs PASS. Screenshots reviewed: .agent/session/delivery-shots/.
- Not run: recovery.php, encoding.php, clone/templates/schedules drills, HyperFrames tests (areas not touched).

## Limits
- Only hook and pacing changes can be A/B tested (they change the video for the same topic). Language and topic changes create a version on acceptance without a test; posting time and cost are recorded advice only.
- The template experiment's primary metric is the existing Learning `share_rate` (shares / views from real owner reports, pooled per episode across destinations). The recommendation's own metric (for example completion) is proposal evidence, not the experiment outcome.
- The B test needs a connected account to register the experiment, and the same source-rights checks as production.
- Recommendation changes are owner-authored; the system supplies the evidence.
- PinnedRevisionTest and TemplateRecommendationTest each run one real HyperFrames render (about 70 s each); the suite takes about 4 minutes.

## Round 2 (lead hold on PLAN2-31) — done 2026-12-13
- Bug confirmed by a failing test first (.agent/session/delivery-pinned-before-fix.log: "Choose a tested and approved revision."). Fix: PlanTemplates::producible (active, or released earlier with a matching review, or a test-approved arm assigned in a registered experiment; status, archive, rights and revocation checked every time), used by Episodes::prepare and PlanRenderer. PlanTemplates::approved is unchanged, so new schedules and covers still require the active revision. This replaces the "existing behaviour" risk noted earlier.
- Migration 2027_09_02_000000_add_template_test_approvals: template_reviews.purpose (release|test), template_recommendations.experiment_id. Add both to schema.md.
- New endpoints: POST v1/template-recommendations/{id}/candidate and /test-approval; /experiment now registers the Learning experiment and accepts account_id, observation_minutes, min_effect_bp, decision_on.
- Learning.php: templateTest, assignEpisode, templateBaseline and delivery-report evidence; manual assign, revise and strategy recommend refuse a template test (409). Approval.php: approveForTest shares the release checks. Episodes.php and PlanTemplates.php edits are small; the topics agent's subtitle changes are intact.
- New tests: PinnedRevisionTest.php, RevisionApprovalFixture.php; TemplateRecommendationTest.php rewritten.
- Verification: full suite with private LARAVEL_STORAGE_PATH `6 skipped, 221 passed (5774 assertions)`, EXIT 0; pint --test on touched files passed; typecheck clean; build passed; git diff --check clean; PG16 postgres, schedule, delivery, workflow, topics, refinement drills exit 0; delivery.mjs and studio.mjs pass; screenshots reviewed.
