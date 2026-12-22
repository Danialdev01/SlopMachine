# SlopMachine

Project settings recorded by UltraChillCodingHarness when the project was created.
Edit freely, people and agents alike: it is written once, and afterwards the harness only
refreshes the file list at the end.

## About

SlopMachine is an early AI video studio prototype for creating original short series, measuring audience response and improving profitable formats across separate Malaysian and global accounts.

## Project

- Mode: Development
- Source: cloned from https://github.com/Danialdev01/SlopMachine.git (branch `main`)
- Stack: Laravel 12, Inertia 2, React 19, TypeScript, Vite and CSS

## Blueprint

- Phase 1 (private studio) passes Milestone A locally. It has owner sign-in, a private workspace, brands, revisioned drafts, opt-in import of legacy session drafts, a fake provider and a lease-fenced probe worker. Analytics and publications are still fixtures. Start with the [product blueprint](../README.md) and [engineering index](../docs/README.md).
- Run `composer setup` on a fresh checkout, then `php artisan owner:create you@example.com` and `php artisan serve`. Check `php artisan test` and `npm run build`. Drills: `tests/Integration/postgres.php`, `ownership.php`, `workflow.php`, `backup.php`, `generation.php`, `delivery.php` (need PGHOST socket dir and PGUSER; PG_BINDIR overrides client tools), `tests/Integration/recovery.php`, `tests/Integration/encoding.php` (needs the Chromium variables below), and `tests/Browser/studio.mjs` (PUPPETEER_MODULE, CHROMIUM_PATH, CHROMIUM_NO_SANDBOX=1 in containers). Redis, Horizon, Python workers and media storage are future work.
- [Plan 2](../docs/plan/plan2.md) specifies Clone, template refinement, HyperFrames production and scheduling. All of PLAN2-01 to 31 pass offline (simulated transports, synthetic metrics); live platform, provider and audience gates stay open. Areas: Clone and References/ adapters (drill `clone.php`); MediaAnalysis/, AI/ planners; Templates/ (library at /templates, families, refinement studio at /templates/{id}/refine, Approval, TemplateCovers, Recommendations; drills `templates.php`, `refinement.php`); HyperFrames worker in workers/hyperframes (render matrix with HYPERFRAMES_MATRIX=1); Topics/ and Production/Episodes with WebVTT subtitles (drill `topics.php`); Scheduling/ with Calendar page, failure notifications, studio activity feed and `studio:dispatch-schedules`/`studio:produce-occurrences` (drill `schedule.php`); Publications::scheduledGate; Publishing/ adapters, delivery reports and attribution on Analytics. Browser suites: tests/Browser/{studio,refinement,topics,calendar,delivery}.mjs. Tests share storage/framework/testing; run concurrent suites with their own LARAVEL_STORAGE_PATH.
- HyperFrames adapts the Claude Shorts Skills caption workflow for voiced template previews and episode masters. It plans short captions from local narration PCM, checks every cue before encoding, verifies the signed track in Laravel and exports it as private WebVTT for scheduled masters. See the [worker guide](../workers/hyperframes/README.md#shorts-production).
- Track implementation and evidence in [Plan 1](../docs/plan/plan1.md). Open phase 1 items are P1.23 (Redis and Horizon) and P1.25 (VPS; local readiness done). P3.01 is implemented through authenticated promotion and free project-run endpoints. P3.03 storyboard storage and timing validation are available in App\Services\Storyboards. P3.02 project pages and version history and P3.04 private media API are verified. P3.05 signed worker contracts are locally tested. P3.06 and P3.08–10 pass with the local Oyen HTML canvas fixture. P3.07 needs separate approval for a live route. Phase 4 (P4.01–P4.06) passes locally. Research accepts private notes, attribution bookmarks and authorized clips. RemoteReference is the only fetch path and refuses everything until RESEARCH_REMOTE_HOSTS lists an approved host; none is approved. ReferenceAnalysis measures authorized clips in the sandbox. ReferenceTemplates produces versioned templates with an originality review that can start projects. Revocation or expiry revokes templates and deletes analyses. Phase 5: P5.01 and P5.03–P5.05 pass with `App\Providers\FakeYouTube\Server` as the HTTP transport (YOUTUBE_DRIVER=fake); Accounts, Publications and YouTube services; drill `tests/Integration/delivery.php`. P5.02 live Google checks and P5.06 real owner delivery remain open. YOUTUBE_API_PUBLISHING and YOUTUBE_PUBLIC_RELEASE default off. Phases 6–7 (P6.01–P6.06, P7.01–P7.06) pass on synthetic data: App\Services\Metrics (versioned definitions, owner and simulated API reports, age checkpoints, `studio:collect-metrics`) and App\Services\Learning (frozen experiments, paired assignment, evidence, recommendations, append-only strategy versions), shown on Analytics. Milestone E (live learning) is open until P5.06 and a real day-7 report.
- Writing rules live in App\Services\Creative\Craft (hook formulas, five story structures, script checks, facts versus invented details). Planner prompts, template `story`, refinement suggestions and episode review all use it. Findings are advice, not blocks. The rules are written in our own words: the skill in docs/external is licensed, so never copy its text or code into the app.
- External services: App\Services\External has ElevenLabs (licensed voice, one cached take per line) and Modal (CPU rendering through [workers/modal](../workers/modal/README.md)). Modal also draws New video stills and videos (`film` function, `/films` routes, Modal::film, chosen in FilmWorker::render when Modal is enabled and connected for the brand); the deploy bakes in the explainer engine and the 3D kit from this server. Services.php applies the server switches, owner spending controls and monthly unit caps. ELEVENLABS_ENABLED and MODAL_ENABLED default off. Both are set up per brand in /ai-provider. Tests use fakes or local HTTP; no live call has been made.
- Renderer build is hf-0.10.40-v3: picture changes inside scenes, hold-action-hold cartoon motion and a -14 LUFS mix check. No music source exists yet. Render jobs run up to 1840 s, so the queue timeout and DB_QUEUE_RETRY_AFTER must be higher. Redeploy the Modal app when BUILD changes.
- Keep Laravel, Inertia and React. Production media will come from external APIs or HTML-to-video. Local development uses deterministic fixtures. No GPU inference service is planned.
- New video is a page, not a modal: /create and /create/{film} (pages/Create.tsx, components/create/*, create.css). Steps: Idea → Research and draft → Preview → Generate → Publish. Backend: App\Services\Films (Films state, FilmContract film.v1 data-only plan in contracts/film, FilmPrompt, SkillKit, FilmWorker, Writers), FilmController under /v1/films, tables films and film_jobs, command `studio:film-worker {lane}`. Films need no queue worker: App\Support\Detached starts one background process per lane (each writer, previews, videos), and a job that has not started after 120 s fails with Try again. FILM_WORKER overrides the worker script in tests. The 3D Animated Template is the licensed folder docs/external/master-animated-shorts (FILM_3D_KIT): SkillKit reads SKILL.md at run time and workers/film3d bundles its kit at run time; never copy either into tracked files. Writers: saved Codex or Claude Code profiles (browser sign-in or Claude setup token), OpenAI/Anthropic/OpenRouter keys (paid work on, monthly token caps) or copy and paste. Every step shows the same provider and model picker (create/Ai.tsx; films.writer/model is the one saved choice). The `ask` job changes one thing per step: idea, script, look, voice or post. FilmRevision merges only the fields that task may touch; post text keeps the approval and video, voice directions keep the approval, and POST /undo restores the plan in the job's input.before. Narration is chosen too (VoicePicker: studio or ElevenLabs with a model, sent with approve and video). The renderer itself uses no AI. Publish is download plus post text; direct publishing is not built. Saved films also appear as cards on Videos and Overview (Films::cards, the `films` prop) and open at the step they reached. Worker check: `FILM3D_VIDEO=1 node --test workers/film3d/tests/worker.test.mjs` includes the two-shot MP4 smoke test. Tests: FilmTest, WritersTest, tests/Browser/create.mjs (isolated SQLite, manual import and FFmpeg fixture by default, FILM3D_FULL=1 for the installed renderer), tests/Browser/studio.mjs (drafts are seeded through /drafts; New video is `header .new-video`, a link).
- Research and draft has three parts (Draft.tsx, `?part=script|cast|voices`): Script and research; Cast and sets (create/Cast.tsx: per character, set and object fields, a one-item AI change via `ask` with `target`, and a design sheet, job kind `designs` on the preview lane, stored in films.designs and used as the drawing reference, marked out of date by Films::designDigest); Voices (create/Voices.tsx: every shot has a `speaker`, narrator or a cast id; the `voices` ask task lists the owner's ElevenLabs voices plus the public library for the film's language (ElevenLabs::candidates, read-only), the AI suggests 3 per speaker in films.voice_suggestions, samples play through /voice-sample, and Confirm adopts library voices into the account and saves films.voices). Preview and Generate show VoiceSummary with Change voices. Jobs report progress through App\Services\Films\Progress (step N of M, a percentage that only rises, counts, and estimates from the median of film_timings; Claude streams reply length with --include-partial-messages). The studio voice gives each speaker an eSpeak variant.
- Video styles (explainer-video by doorlessai, MIT, pinned commit in contracts/film/styles.v1.json): 132 styles with real 9:16 preview frames in public/styles, rebuilt with `node scripts/explainer-styles.mjs <checkout>`. The Research and draft step has no template picker: Explainer styles is used when ready (chosen style plus an AI writer), else the 3D template. The Idea step shows the chosen style under Describe it with a Browse styles dialog (create/StylePicker.tsx); films.style null is Auto, and the improve-idea or draft reply picks one only while on Auto (App\Services\Films\Styles). The style steers prompts (palette, sets, pacing). The Explainer styles template (App\Services\Films\Explainer, id `explainer`) has the writer produce one scene module for the engine at storage/app/explainer-video (`bash scripts/fetch-explainer-video.sh`, EXPLAINER_ROOT); it is checked (no network, eval or other imports), stored in films.scene per plan version and style, drawn by workers/film3d/src/explainer.mjs in the same sandbox, and sent back to the AI with the page error up to twice. Tests: FilmTest (style and explainer cases), `EXPLAINER_ROOT=… node --test workers/film3d/tests/explainer.test.mjs` (FILM3D_VIDEO=1 for the MP4).
- Drawing speed and quality (2026-12-22): one Explainer scene per plan version and style (films.scene) draws the design sheet (`sheet: true`, FILM.mode "sheet"), the stills and the video. The design step writes it; a preview reuses it without an AI call, otherwise the new scene is written from the last one with up to 6 current design pictures attached. Designs and stills record the scene that drew them (`scene` id) and only missing, out-of-date or other-scene pictures are drawn again (3D designs too). 3D stills and video frames are full 1080x1920 (local films over 100 s at half size via `small`). Local renders get `browsers` (FILM_BROWSERS, default a third of the cores, at most 4). On Modal a video of 2+ shots is split: the web function spawns 2 or 4 `film_part` containers and a `film_join`, and settles all their seconds (Modal::film allows up to 4x the hold); redeploy the Modal app for this. ElevenLabs records missing lines ELEVENLABS_CONCURRENCY (3) at a time. Benchmarks: .agent/progress/d78de80e.md.
- Studio navigation groups dashboard, production and workspace pages in Layout.tsx. Workspace follows Production in the desktop sidebar and drawer. The logo header has 26px of bottom padding above Overview. Overview includes production shortcuts. Settings links to workspace, demo data, spending, stop controls and worker checks. Freeze spending and Pause all work live only in Settings; other pages show a red status link while either is on. All pages share a light theme. The Dashboard 01 sidebar is adapted in resources/js/ui/sidebar.tsx with Ctrl or Cmd+B and a saved desktop preference. A black Clone button (CloneModal, state in Studio.tsx) sits immediately left of the lime New video button; a persistent clone activity row appears in the context bar, which also shows the brand and example date in demo mode and is hidden when empty. Templates stays in the sidebar.
- StudioController::PAGE_PATHS defines canonical studio URLs. Overview lives at / and legacy ?view= bookmarks redirect with filters preserved. Sidebar links use the pagePaths Inertia prop.
- Accounts and AI providers share branded platform selectors and responsive setup panels in Directory.tsx and directory.css.
- /accounts manages YouTube authorization and brand-specific manual profiles for YouTube, TikTok, Instagram and Facebook. /ai-provider stores encrypted OpenAI, Anthropic and OpenRouter keys (unverified, API calls disabled) and the ElevenLabs and Modal connections. Gemini is retired, older keys are preserved. Subscription profiles are brand-specific. Codex and Claude Code profiles sign in from the browser (SignIn.tsx, SubscriptionLogin): a detached `studio:subscription-login` process runs the vendor's own CLI login in a PTY, the two sides share storage/app/private/logins/{profile}/{attempt} (deleting it cancels; call clearstatcache when polling), and the finished folder replaces storage/app/private/{codex,claude}/{profile}. Only a subscription login counts. These folders are not encrypted: keep them out of backups, and never log or store links or codes. php artisan studio:codex-login {id} remains as a terminal fallback and a Claude setup token still works; a sign-in and a token replace each other. Codex can run one confirmed Oyen brief; Claude Code briefs use a manual prompt and JSON import. Tests: SubscriptionLoginTest and tests/Browser/signin.mjs. See CodexSubscription, StudioController, pages/Directory.tsx and CodexSubscriptionTest. Use fake CLI tests only. No live login, generation or paid calls during development.
- Studio motion uses CSS only (65–140 ms), gated by prefers-reduced-motion. Browser regression checks cover modal motion and reduced motion.
- Phase 2 passes Milestone B locally with simulated generation, manual imports, audited owner controls and a reservation ledger. Run tests/Integration/generation.php with the other PostgreSQL drills. No paid or live provider work is authorized. See [roadmap](../docs/13-development/roadmap.md) and [Oyen walkthrough](../docs/13-development/first-mvp.md).
- Keep a master separate from its publications. Require explicit spending limits, account-specific permissions and reversible learning decisions. Do not assume subscription API access or unattended TikTok posting. Recheck [sources](../docs/14-references/official-sources.md) before integration.

## Development database

Local SQLite in `database/database.sqlite` (ignored). Drafts belong to a workspace and brand. Legacy session drafts remain unclaimed until their owner imports them. Integer user and draft keys are kept and most new tables use UUIDs (see `docs/03-database/schema.md`). No UCCH-managed database is required.

## The .agent folder

Documentation in `notes/` is editable and synchronized with the app. Each page has YAML frontmatter with a `ucch` JSON object (id, title, parentId, icon, cover, position). Preserve IDs; edit the title in frontmatter. New Markdown files without metadata become pages. Rich editor blocks use fenced `ucch-node` JSON; preserve their full content. Ordinary text uses Markdown. Do not edit `cache/`. Conflicts are reported in the documentation editor; preserve both versions before resolving them.

When asked to create run buttons, inspect project scripts, then edit `.agent/commands.json`: {"commands":[{"id":"dev","label":"Run dev","command":"pnpm dev","cwd":".","icon":"play"}]}. Keep existing unrelated commands. IDs must be unique lowercase letters, digits, dashes or underscores (max 40 characters); cwd is relative to the project. Buttons refresh automatically. To run a saved command when asked, read the current file and execute its command in its cwd using your shell tool. Editing the file does not run it.

`.agent/` is where this project keeps its application settings, context and knowledge
for AI agents and the people working with them. Every agent the harness runs --
whichever provider -- reads this file at the start of every turn.

Read whatever here is relevant before working, refer to it, and keep it current when
the project changes, the About section above included. The list below is kept up to
date by the harness.

<!-- agent:framework:start -->
## Framework

- Laravel, on PHP latest, Composer latest, Node.js lts (.agent/runtimes.json; choices in .agent/framework.json).
- Commands: Dev: `php artisan serve --host=0.0.0.0 --port=8000`; Test: `php artisan test`; Pint: `./vendor/bin/pint`.
- Laravel. Use `php artisan make:*` generators rather than writing classes by hand. Run `php artisan test` and `./vendor/bin/pint` before finishing. Never commit `.env`; add new keys to `.env.example`.
<!-- agent:framework:end -->

## Files in .agent

<!-- agent:files:start -->
- `cache/`: the harness's cache; safe to delete
- `commands.json`: the project's command buttons (label, shell command, working directory), run from the app's header in a terminal tab
- `env.val`: the project's environment variables, values encrypted with the project key; managed from the app's Environment Variables section -- do not edit or try to decrypt it
- `framework.json`
- `index.md`: this file: what the project is and what is in this folder
- `notes/`: the Knowledge section as editable Markdown, synchronized with the app; preserve ucch frontmatter and ucch-node rich blocks
- `progress/01452cc3.md`
- `progress/4ca4c6e5.md`
- `progress/6b28ca95.md`
- `progress/6e0ec801.md`
- `progress/9e8ea946.md`
- `progress/b6406f36.md`
- `progress/batch-brief.md`
- `progress/d78de80e.md`
- `progress/d84e0d18.md`
- `progress/film-studio.md`
- `progress/plan2-brief.md`
- `progress/plan2-parallel.md`
- `progress/plan2-render.md`
- `progress/plan2-report-delivery.md`
- `progress/plan2-report-refine.md`
- `progress/plan2-report-schedule.md`
- `progress/plan2-report-topics.md`
- `progress/refinement.md`
- `progress/topics.md`
- `references/todo/`: images and files attached to the todos in `todo.md`, one folder per task; generated -- read, do not edit
- `runtimes.json`
- `session/`: per-session scratch, never committed: browser screenshots (`session/shots/`), recordings and captures, and chat attachments (`session/attachments/`); a session's files are deleted with it
- `todo.md`: the planned work: every task on the app's Tasks board by stage, with its description and attachments; generated -- read, do not edit
<!-- agent:files:end -->
