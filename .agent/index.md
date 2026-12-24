# SlopMachine

Project settings recorded by UltraChillCodingHarness when the project was created.
Edit freely, people and agents alike: it is written once, and afterwards the harness only
refreshes the file list at the end.

## About

SlopMachine is a private factory for short 3D story videos, built on the paid "Segment Zero style" skill. An admin types a topic. Codex writes the script and builds the scenes, ElevenLabs speaks, Modal draws. The admin approves the script, the stills and the final video, then downloads it.

- Start with [the documentation](../documentation/README.md): [architecture](../documentation/architecture.md), [contract between the parts](../documentation/contract.md), [deployment](../documentation/deploy-dokploy.md), [Modal](../modal/README.md) and [factory notes](../documentation/segment-zero-style/factory-notes.md). Change the contract before changing an interface.
- **Never commit the paid pack.** The GitHub repository is public and the licence forbids it. The pack, the saved purchase page and the welcome video stay in `documentation/segment-zero-style/private/`; anything built from the engine stays in `workspace/`. Git ignores both, and a fresh checkout does not have them. Write notes and prompts in our own words.
- Stack: React Router 8 framework mode (no RSC), React 19, TypeScript, Node 24, PostgreSQL, Drizzle, pg-boss, Better Auth. This is not a Laravel project any more: ignore the Framework section below and do not restore the old code from git.
- Folders: `app/` pages, `server/` database, login, keys, spending and service clients, `worker/` background jobs and the video steps, `codex/` the service that runs the Codex program, `modal/` the Python renderer, `tests/`.
- Setup: `npm install --include=dev`, copy `.env.example` to `.env`, `npm run db:migrate`, `npm run admin`, then `npm run dev`, `npm run worker` and `npm run codex`. Check with `npm run typecheck` and `npm test` (needs PostgreSQL programs and ffmpeg). Modal tests are described in modal/README.md.
- Service keys are entered on the Connections page, never in `.env`, and sealed with `ENCRYPTION_KEY`. Never log or return a key, a sign-in link or a code.
- Nothing may draw or encode on our server. AI-written scene code runs only in Modal containers without internet.
- Every paid call: reserve with `server/spending.ts` and save its id before the call. Never repeat a paid call whose outcome is unknown.
- Only admins connect services and make videos (the skill is licensed per person); members watch and download. There is no public sign-up.
- Browser code must not import server code, only types. `tests/bundle.test.ts` checks this.

## Project

- Mode: Development
- Source: cloned from https://github.com/Danialdev01/SlopMachine.git (branch `main`)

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
- `progress/de86ce71.md`
- `progress/production-brief.md`
- `references/todo/`: images and files attached to the todos in `todo.md`, one folder per task; generated -- read, do not edit
- `runtimes.json`
- `session/`: per-session scratch, never committed: browser screenshots (`session/shots/`), recordings and captures, and chat attachments (`session/attachments/`); a session's files are deleted with it
- `todo.md`: the planned work: every task on the app's Tasks board by stage, with its description and attachments; generated -- read, do not edit
<!-- agent:files:end -->
