# Shared brief for Plan 1 implementation batches

Project: SlopMachine, Laravel 12 + Inertia 2 + React 19 + TypeScript + Vite, at /data/workspaces/1e896feb-ef8f-4d27-9fb7-6ffedd6bd5b2. Work only inside it. NEVER git commit or push.

## Read first
- docs/plan/plan1.md: the checklist (read "How to use this checklist", your phase section, section 9 and section 10). Earlier phases are done or annotated with "Open:" / "Evidence:" notes.
- .agent/index.md, README.md, docs/03-database/schema.md ("Implemented identifiers"), the docs the phase section links to.
- Existing code to reuse rather than duplicate: app/Services/Studio.php (scoping, audit with trace IDs), app/Services/Workflow.php + app/Jobs/RunWorkflowStep.php (runs/steps/attempts, lease + fencing, outbox, sweep), app/Providers/FakeMedia/* (provider interface, fake, Guarded pause wrapper), app/Support/Outbound*.php + config/studio.php (OUTBOUND_PAUSED switch), resources/js/ (Studio.tsx, Layout.tsx, pages/, Cards.tsx, Figures.tsx, types.ts), tests/Feature, tests/Integration (support.php helpers), tests/Browser/studio.mjs. Follow existing style and patterns.

## Hard constraints
- No live/paid provider calls, no social posting, no network fetches to real services, no purchases, no VPS. Use deterministic fakes and fixtures. Paid work and outbound effects default OFF and respect OUTBOUND_PAUSED.
- Every new table is workspace/brand scoped and authorized server-side (404 foreign, 403 forbidden), audited via Studio::audit with trace IDs where a mutation happens.
- Money: exact decimals (store minor units or decimal strings; never floats), round only at settlement.
- New UI follows the existing design and must work at 320/390/768/1280px and by keyboard. Before writing CSS/client JS run the bare command `node /app/server/node_modules/.pnpm/modern-web-guidance@1.0.2/node_modules/modern-web-guidance/skills/modern-web-guidance/modern-web.mjs search "<capability>"` and follow relevant guides. Screenshot new screens with puppeteer at 1280 and 390 and look at them.

- NEVER run migrate:fresh, migrate:refresh, migrate:reset, db:wipe or any destructive command against database/database.sqlite (the working database). There is no .env.testing, so --env=testing does NOT redirect it. Use php artisan test (in-memory), or set DB_DATABASE explicitly to a temp file under storage/app/private.

## PostgreSQL
PG16 binaries in /usr/lib/postgresql/16/bin. Private disposable cluster: `D=$(mktemp -d -p storage/app/private pg-XXXX)`; `initdb -D $D/pg -A trust -U $(whoami)`; `pg_ctl -D $D/pg -o "-k $PWD/$D -c listen_addresses=''" -l $D/log start`. Run drills with PGHOST=<abs socket dir> PGUSER=$(whoami). Stop with pg_ctl stop and rm -rf the temp dir when done. Never touch the system postgres on 127.0.0.1 and never delete storage/app/private/tmpn7nev4ty.

## Verification (all must pass before you finish)
- php artisan test ; npm run typecheck ; npm run build ; git diff --check
- Every tests/Integration/*.php drill (PG ones with PG env), including the ones you add.
- Browser: `npm run build` then `CHROMIUM_NO_SANDBOX=1 PUPPETEER_MODULE=/usr/local/lib/node_modules/@mermaid-js/mermaid-cli/node_modules/puppeteer-core/lib/esm/puppeteer/puppeteer-core.js CHROMIUM_PATH=/usr/bin/chromium node tests/Browser/studio.mjs`. Extend it for new UI.
- ffmpeg/ffprobe 5.1 are available at /usr/bin. No redis-server.

## Ticking rules (critical)
- Tick `- [ ]` → `- [x]` in docs/plan/plan1.md ONLY after the item's full acceptance text is demonstrated by a passing test/drill you ran. Tick as you finish each item, not at the end. Append "Evidence: …" naming the test/command.
- If any part needs live services, credentials, Redis, a VPS, real audience data or an owner decision, leave it unchecked and append "Open: <what is built> <what remains>". Never mark a live gate complete from mock evidence; label simulated evidence as simulated.
- Add a verification log row per item (date 2026-12-12, scope, command, result and limits). At the end update the header status line and the "**Next implementation handoff:**" paragraph. Update milestone status lines where your phase has one.
- Update schema.md "Implemented identifiers" for new tables, and README/.agent/index.md status briefly.
- Never claim something passed that you did not see pass.

## Report back
Concise: items ticked (evidence), items open and why, files added/changed, exact verification results (test counts), risks.
