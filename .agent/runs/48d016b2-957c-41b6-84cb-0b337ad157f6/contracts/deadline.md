# Design deadline

## PHP: `php artisan test --filter=FilmTest --fail-on-skipped` (isolated worker and API, no skips)
1. **Aged job survives:** set up a 16-shot Explainer film with ten designs, a delayed fixture writer and a fake `created_at` more than 240 s ago that also eats into the 300 s `PreviewBudget::DESIGN_SECONDS`. Poll the job status. Each poll returns `running` with a lease that has not expired, and no deadline error appears. When it finishes, the film has one custom writer scene in `films.scene` and ten custom (not stock) designs, each recording that scene id.
2. **Three failure cases, each in its own test:**
   - Not enough drawing time left (under 60 s): the job fails without calling the writer. The error names the queue or drawing budget, not the writer.
   - Writer timeout (the real `FILM_DESIGN_WRITER_SECONDS` path, faked short): the error says the writer timed out, and earlier designs are kept unchanged.
   - Drawing stopped partway (timeout, cancel or Modal error after the scene is written): the error names drawing. The written scene is saved to `films.scene`. A retry draws only what is missing or out of date, with zero writer calls.
   In each case the status endpoint returns that error text and Try again is available.

## Browser: `node tests/Browser/production.mjs deadline` (disposable Laravel, isolated SQLite and storage)
1. Sign in. Open a seeded 16-shot Explainer draft at Cast and sets (`?part=cast`).
2. With a design job aged past 240 s, watch real status polls (at least 2 network responses). The UI shows progress, not an error. The lease stays valid on the server.
3. When it completes, all ten design cards load images (`naturalWidth > 0`) from the custom fixture scene.
4. Save a running screenshot, a completed screenshot and an `assertions.json` (pass or fail for each check) under `.agent/session/production/deadline/`. The script exits non-zero if any check fails.

## Live checks
No live provider is called. If a live variant is requested, it must find authorized evidence of a live run (for example a recorded Modal or writer job id with owner approval). If that evidence is missing, it fails with exit code ≠ 0 and does not report a pass.
