# Brief for every builder

Working folder: this repository's root. Read `documentation/contract.md` (binding), `server/types.ts`, `server/connections.ts`, `server/spending.ts`, `server/secrets.ts`, `server/db/schema.ts` and the files you change.

Product: a private web app for one owner and a few members. Topic -> script -> voice -> 3D scenes -> final 45-60 s vertical video. Codex (owner's ChatGPT plan) writes, ElevenLabs speaks, Modal draws.

Rules
- The GitHub repository is PUBLIC. The paid skill pack lives only in the ignored folders `documentation/segment-zero-style/private/` and `workspace/`. Never copy its text or code into tracked files. Reading it is fine. Do not change files in those folders; copy to a new folder in /tmp to experiment.
- Never commit, push, deploy, or call paid services. There are no real keys here. Do not run `codex login`, and do not use, read or print any sign-in found on this machine (including any existing CODEX_HOME). Never read .agent/env.val.
- Never log, return to a page, or put in a URL: keys, tokens, sign-in links or codes.
- Several builders share this folder. Edit only the files you own, plus the smallest necessary line edits in shared files (app/routes.ts, package.json, app/routes/shell.tsx). Never run git stash/checkout/reset. Do not reformat. Do not regenerate migrations; if the schema must change, say so in your report.
- Style: small, simple, typed code like the existing files; few, useful comments; no speculative options. Texts for people in plain English with sentence case and no em dashes.
- Exact pinned versions for new npm packages (`npm install --include=dev --save-exact`). Avoid packages you do not need.
- Tests: vitest, in `tests/<area>*.test.ts`. Run only yours: `TEST_PORT_BASE=<yours> TEST_SKIP_BUILD=1 npx vitest run tests/<file>`. Do NOT run `npm run build` or the full suite; the integrator does. Page tests that need the build: write them, mark in the report. `npm run typecheck` may show errors in other builders' files; yours must be clean.
- Drawing with Chrome uses every core. Only the Modal builder may do it, one at a time.
- Make tests finish within about a minute and run independent slow checks in parallel. Clean up your processes and /tmp folders.
- Report in under 400 words: files, what is tested (with real results), deviations from the contract, what is not verified, risks.
