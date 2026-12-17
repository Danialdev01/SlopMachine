# Parallel finishing brief (2026-12-13, resume 3)

Read .agent/progress/plan2-brief.md first: all of its rules apply (read list, hard constraints, verification, honesty). Also .agent/progress/batch-brief.md for the PostgreSQL cluster recipe and browser command.

Four agents run AT THE SAME TIME in the same checkout:
- refine: PLAN2-13..16 (TemplateStudio, refinement, samples, approval, covers)
- topics: PLAN2-22..24 (topic sources, scoring/reservation, production orchestration)
- schedule: PLAN2-25..28 (Scheduling, mode gates, Calendar, scheduler dispatch/recovery drills)
- delivery: PLAN2-29..31 (platform adapters/handoff, Metrics/Analytics, Learning/recommendations)

Much code already exists from earlier sessions (see the git working tree, .agent/progress/refinement.md, topics.md, 4ca4c6e5.md). AUDIT FIRST against the item's exact acceptance text in docs/plan/plan2.md section 10 (plus sections 3–9 that describe it), then fill the gaps. Do not duplicate or rewrite working code.

## Coordination rules (important)
- DO NOT edit docs/plan/plan2.md, docs/03-database/schema.md, .agent/index.md or README.md. The lead ticks items. Put everything the lead needs in your report file.
- Shared files (routes/web.php, app/Http/Controllers/StudioController.php, resources/js/Studio.tsx, Layout.tsx, types.ts, config/studio.php, .env.example, tests/Browser/studio.mjs, tests/Integration/postgres.php): another agent may be editing them right now. Always re-Read immediately before an Edit, make small surgical Edits (never Write over a shared file), and keep unrelated changes intact. Prefer your own new files (e.g. routes/plan2/<area>.php, your own browser test file tests/Browser/<area>.mjs, your own drill tests/Integration/<area>.php).
- Migrations: new additive migration files only, unique timestamp prefix per agent: refine 2027_06_01_*, topics 2027_07_01_*, schedule 2027_08_01_*, delivery 2027_09_01_*.
- Builds and browser runs share public/build. Always wrap them: `flock /tmp/slop-browser.lock sh -c 'npm run build && <browser command>'` (also wrap a bare `npm run build` in the same flock). Browser tests use port 0 already.
- PostgreSQL: your own private cluster under storage/app/private (recipe in batch-brief.md), stopped and removed when done.
- php artisan test is slow; run targeted `--filter` runs while working, then the full suite once at the end in the background, writing to a log under .agent/session/ (e.g. .agent/session/<area>-full.log), and read its tail. If a failure is in another agent's area and clearly not caused by you, report it rather than "fixing" their in-progress work.
- Run ./vendor/bin/pint only on files you touched (pass paths). npm run typecheck must pass for your files.

## Definition of done per item
Every clause of the item's acceptance text maps to an assertion in a test/drill you ran and saw pass, or a screenshot you looked at. Anything that truly needs live services stays "Open" with a reason. Simulated evidence is labelled simulated.

## Report file
Write .agent/progress/plan2-report-<area>.md containing, per item: status (READY TO TICK / OPEN), the exact " Evidence: …" sentence to append to the plan2.md line (same style as the ticked PLAN2-01..12 lines: name files, tests with pass counts, what each assertion proves), and a section-12 table row (| PLAN2-xx | 2026-12-13 | env | check | Pass | outstanding |). Also: new tables for schema.md, files changed, exact verification output (test counts, typecheck, build, drills, browser), and risks. Keep your own progress checklist in that file as you go so a restart can resume.
