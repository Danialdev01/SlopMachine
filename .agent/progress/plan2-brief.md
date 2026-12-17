# Shared brief for Plan 2 implementation batches

Project: SlopMachine, Laravel 12 + Inertia 2 + React 19 + TypeScript + Vite, at /data/workspaces/1e896feb-ef8f-4d27-9fb7-6ffedd6bd5b2. Work only inside it. NEVER git commit or push.

## Read first
- docs/plan/plan2.md in full: product contract (1), integration map (2), UI spec (3), data design (4), HTTP/job contracts (5), AI/creative contracts (6), HyperFrames spec (7), topics/automation (8), reliability (9), checklist (10), verification (11), evidence table (12).
- .agent/index.md, docs/03-database/schema.md ("Implemented identifiers"), .agent/progress/batch-brief.md (Plan 1 conventions, PostgreSQL drill setup, browser test command — all still apply).
- EARLIER SESSIONS ALREADY WROTE PARTIAL PLAN 2 CODE, never verified against the checklist. Audit it first and extend/fix rather than duplicate. Known pieces: app/Http/Controllers/{Clone,Cover,Plan,PlanRender,Schedule,Research}Controller.php, app/Services/{CloneEvidence,ClonePlanner,PlanRenderer,PlanAssets,PlanTemplates,Scheduling,Topics,Spend,ReferenceAnalysis,ReferenceTemplates,RemoteReference,Research,CodexSubscription,MediaLibrary,RenderJobs,Projects,Storyboards}.php, app/Jobs/References/AnalyzeClone.php, app/Jobs/RenderTemplatePreview.php, contracts/clone/analysis.v1.json, migrations 2026_12_27..2026_12_30, resources/js/components/CloneModal.tsx, resources/js/pages/Templates.tsx, workers/hyperframes/ (package.json pins @hyperframes/core 0.10.40, src/compiler.mjs, render.mjs, isolate.py, limits.py, compositions/*.mjs, tests/), tests/Feature/{CloneFlow,HyperFramesContract,PlanStorage,ScheduleOccurrence,TopicSelection}Test.php. Use code search/grep to find more.
- Proposed paths in plan2 (e.g. app/Services/References/, MediaAnalysis/, AI/, Templates/, Rendering/, Topics/, Production/, Scheduling/, app/Jobs/Analysis, components/templates) are suggestions. Prefer them for NEW code where it keeps things organized, but do not churn existing working files just to move them. Record the actual location in evidence.

## Hard constraints
- No live/paid provider calls, no social posting, no real network fetches, no CLI logins. Deterministic fakes and fixtures only (reserved hosts such as *.example.invalid via fake transports; production must reject them). Paid/outbound effects default OFF, respect OUTBOUND_PAUSED and new disabled-by-default switches in config/studio.php (document new env keys in .env.example).
- Every new aggregate is workspace+brand scoped, authorized server-side (404 foreign, 422 field errors, 409 invalid transitions), audited via Studio::audit with trace IDs. Job creation/confirmation endpoints require Idempotency-Key (same key+payload = same result, changed payload = 409).
- Money in minor units/decimal strings, never floats.
- Generate Laravel classes/migrations with `php artisan make:*`. Migrations additive only.
- NEVER run migrate:fresh/refresh/reset, db:wipe or anything destructive against database/database.sqlite. php artisan test uses in-memory SQLite. For drills use a temp DB under storage/app/private. Running plain `php artisan migrate` on the dev DB to apply new additive migrations is allowed (back it up first with cp to storage/app/private/database-before-migrate-<timestamp>.sqlite).
- New UI follows the existing design system (light theme, Layout.tsx, existing CSS files, lucide-react icons) and must work at 390/820/1440 px and by keyboard, with reduced motion respected. Before writing CSS/client JS run the bare command `node /app/server/node_modules/.pnpm/modern-web-guidance@1.0.2/node_modules/modern-web-guidance/skills/modern-web-guidance/modern-web.mjs search "<capability>"` and follow relevant guides. Screenshot new screens with puppeteer (see batch-brief browser command) at 1440 and 390 and LOOK at them (Read the png) — fix anything broken.

## Verification (all must pass before you finish your batch)
- php artisan test (baseline before Plan 2 batches: 129 passed, 1 skipped); npm run typecheck; npm run build; ./vendor/bin/pint (on files you touched; review its changes); git diff --check.
- Relevant tests/Integration/*.php drills (PG ones with a private PG16 cluster per batch-brief) and tests/Browser/studio.mjs when you touch UI. For workers/hyperframes: `cd workers/hyperframes && npm test` and the matrix when you touch rendering.
- Chromium /usr/bin/chromium, ffmpeg/ffprobe at /usr/bin, Node v26, PHP with pgsql. No redis-server.

## Ticking rules (critical — the owner said "make no mistakes")
- Tick `- [ ]` → `- [x]` in docs/plan/plan2.md ONLY after the item's FULL passing observation text is demonstrated by a test/drill you ran and saw pass. Tick each item as you finish it, not at the end of the batch. Append " Evidence: <test names / commands>." to the item line.
- Every acceptance clause in the item text must map to an assertion or an observed check (screenshot looked at, drill output). If a clause genuinely cannot be demonstrated offline, leave unchecked and append " Open: <what is built> <what remains>." Never tick from mock evidence a claim about live services; simulated evidence must be labelled simulated.
- Replace the placeholder row in section 12's evidence table on first use and add one row per completed task: | PLAN2-xx | 2026-12-13 | <env e.g. local SQLite in-memory + PG16 drill> | <exact check> | Pass | <remaining live prerequisites or none> |.
- Update docs/03-database/schema.md "Implemented identifiers" for new tables. Keep plan1.md history intact.
- Never claim something passed that you did not see pass.

## Report back (concise)
Items ticked with evidence, items left open and why, files added/changed, exact verification results (test counts, build, drills), risks or follow-ups for later batches.
