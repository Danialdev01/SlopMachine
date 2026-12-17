# SQLite to PostgreSQL cutover

This procedure moves the studio from the local SQLite database to PostgreSQL. It has been rehearsed only against disposable local PostgreSQL 16 clusters, using `php tests/Integration/postgres.php` and `php tests/Integration/backup.php`. No production database has been switched. Run it on the host that serves the studio, with a verified backup and a written rollback decision point.

## What moves

`php artisan studio:transfer <source> <target>` copies every application table in dependency order. It keeps every primary key, including the integer user, draft, audit, job and dispatch IDs. Then it resets each PostgreSQL sequence one above the largest copied ID and compares row counts, the primary key set and full row content for each table. It refuses to run in these cases:

- the source and target are the same database
- either schema has a table missing from its list, so a new table cannot be skipped silently
- the migration histories differ
- the target already holds rows. Only the `roles` rows seeded by the target's own migrations are replaced, with the source's rows and IDs

`cache` and `cache_locks` are not copied. They are disposable, and locks must not carry over. Sign-in throttle counters reset at cutover. Sessions, pending jobs, failed jobs, claims, audit events, probes and workflow runs, steps, attempts and dispatches are copied. Signed-in owners stay signed in only if `APP_KEY` stays the same.

`--compare` repeats the comparison without writing. The command prints counts and match results only, never row contents.

## Procedure

1. **Prepare the target.** Create an empty database and a least-privilege application role on a private network. Add a second connection, for example `pgsql`, to the server's `.env` or a temporary config. Keep `DB_CONNECTION=sqlite` for now. Set `OUTBOUND_PAUSED=true`.
2. **Pause writes.** Run `php artisan down`. Stop the scheduler and queue workers after they finish their current job, for example with `php artisan queue:restart` and then stopping the supervisor. Confirm that `jobs` holds only work you intend to carry over.
3. **Take a private backup of the source.** Run `php artisan studio:backup`. It writes a `0600` SQLite snapshot and a manifest with its checksum and row counts to `BACKUP_PATH`. Copy both files off-host with an independent encrypted tool. Run `php artisan studio:reconcile` and keep the count-only output.
4. **Migrate the target.** Run `php artisan migrate --database=pgsql --force`. The target must reach the same migration version as the source.
5. **Transfer.** Run `php artisan studio:transfer sqlite pgsql`. Every row must read `match` and the command must end with `All tables match.` On any failure, drop and recreate the target database and repeat from step 4. Never transfer into a partly filled target.
6. **Compare again.** Run `php artisan studio:transfer sqlite pgsql --compare`. Then back up the target with `php artisan studio:backup --connection=pgsql` before it accepts writes.
7. **Switch.** Set `DB_CONNECTION=pgsql` and the `DB_*` values in `.env`. Run `php artisan config:clear`, or `config:cache` if production caches configuration. Keep `OUTBOUND_PAUSED=true`.
8. **Smoke test.** Run `php artisan up` for the owner only, behind the VPN or allowlist. Sign in. Check that drafts, brands and pending claims appear and that `studio:reconcile` shows the same counts as in step 3. Create, edit and archive a test draft. In Settings, run the worker check with a worker running and confirm that it completes. Start the scheduler and run `php artisan studio:sweep`.
9. **Resume.** Restart the workers and scheduler. Unpause outbound actions only once queued outbound work has been reviewed, one integration at a time.

## Rollback

- **Before step 7:** Nothing has changed for users. Run `php artisan up` on SQLite and drop the target database.
- **After step 7, before new writes:** Set `DB_CONNECTION=sqlite` back, clear config and bring the site up. The SQLite file is unchanged.
- **After new writes on PostgreSQL:** Do not discard them. Put the site back into maintenance mode, then back up PostgreSQL. Either transfer PostgreSQL into a new, empty SQLite database with `php artisan studio:transfer pgsql <new-sqlite-connection>`, or restore the step 3 snapshot into a separate database and carry the later writes across. `tests/Integration/ownership.php` rehearses this: it restores a pre-ownership backup in isolation, reports new, edited and reassigned drafts by count, copies them into the rollback copy and checks that the live database was not touched. Switch only after the rollback copy holds every live row.
- **Restore drill:** Run `php artisan studio:restore <file> <empty-connection>` with `OUTBOUND_PAUSED=true`. It refuses to restore while outbound actions are enabled, into the application connection or into a non-empty target. It verifies the manifest checksum before restoring and the row counts afterwards.

Migrations that add ownership cannot be reversed with `migrate:rollback`. They raise an error on purpose. Recovery always means restoring into an isolated database and reconciling.
