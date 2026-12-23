# Single VPS deployment

```mermaid
flowchart TB
  Browser --> Caddy
  subgraph VPS
   Caddy --> Laravel
   Scheduler --> Laravel
   Laravel --> PostgreSQL
   Laravel --> Redis
   Redis --> Horizon
   Horizon --> PostgreSQL
   Horizon --> Python
   Python --> FFmpeg
  end
  Horizon --> Platforms
  Horizon --> Models
  Python --> Objects
  PostgreSQL --> Backup
```

Start with a supported Linux LTS host, Docker Compose, 4 vCPUs, 8 GiB RAM and 160 GiB SSD. Keep the database, queue and workers private. Caddy terminates HTTPS. Use the same immutable Laravel image for web, scheduler and Horizon with distinct process commands. Isolate media processing from the credential-bearing workers. Store persistent PostgreSQL data separately from disposable render scratch.

## Provisioning order

1. Estimate expected monthly charges using [provider examples](cloud-services.md). Confirm region, disk, bandwidth, independent backups and account permissions.
2. Create a restricted operator identity, install updates and pin image digests. Expose only the web entry point publicly. Use restricted administration access.
3. Initialize private networks, database and least-privilege application roles. Apply additive migrations. Establish backup and deletion procedures before live connections.
4. Configure storage with private buckets and short-lived grants. Run one synthetic 12-second render. Check hash, duration, space recovery and resource use.
5. Enable web and control workers with publication and spending paused. Verify authentication, HTTPS callbacks and private endpoint isolation.
6. Start one scheduler and verify deduplication. Exercise a dry-run workflow, failure, pause, restore and reauthorization. Enable one owner-approved integration at a time.

## Local readiness (prepared, not deployed)

Nothing has been purchased, provisioned or deployed. The following is ready in the repository and tested locally.

| Need | Prepared | Evidence |
|---|---|---|
| Production settings | [`.env.production.example`](../../.env.production.example) sets `APP_DEBUG=false`, HTTPS URL, secure, HTTP-only, encrypted session cookies, PostgreSQL and Redis on private service names, empty secrets and `OUTBOUND_PAUSED=true` | `ProductionEnvTest` |
| Global outbound pause | `OUTBOUND_PAUSED` blocks provider submit and cancel, every Laravel HTTP client request and outgoing mail. Outbound workflow steps wait with reason `outbound_paused` and use no attempt. The sweep resumes them after unpausing. Status and receipt reads stay available for reconciliation | `OutboundTest`, `WorkflowTest` |
| Backup | `php artisan studio:backup [--connection=]` writes a `0600` snapshot (`pg_dump -Fc` or SQLite `VACUUM INTO`) and a manifest with SHA-256 and row counts to `BACKUP_PATH`. Set `PG_BINDIR` to client tools matching the server | `BackupTest`, `tests/Integration/backup.php` |
| Restore test | `php artisan studio:restore <file> <connection>` refuses unless outbound actions are paused, refuses the application connection and non-empty targets, checks the checksum and compares counts | Same drill. Restored outbound work stays waiting |
| Database cutover | [Cutover procedure](../plan/postgres-cutover.md) and `studio:transfer` | `tests/Integration/postgres.php` |

Still required on a real host: Caddy HTTPS, private networks and firewall, least-privilege database roles, off-host encryption of snapshots (for example restic or age) with a key held outside the VPS, scheduled backups, restricted monitoring, Redis with a password on the private network, Horizon, and a restore rehearsal on the host itself. Redis and Horizon are not installed. The database queue with the outbox and sweep is the current worker path.

## Host settings and processes

- PHP: set `upload_max_filesize=20M` and `post_max_size=64M`, and allow the same body size in Caddy. The PHP defaults (2 MB and 8 MB) refuse pictures and clips the studio accepts (six 8 MB pictures, one 20 MB clip).
- Web, scheduler and queue workers run as the same system user with one `storage/` folder. Film jobs start their own background process from the web request, so that user also needs Chromium, FFmpeg, Python 3 and Node. Under systemd, a restart of PHP-FPM must not kill them: use `KillMode=process`.
- Scheduler: `* * * * * php artisan schedule:run`.
- Queue workers, restarted by the supervisor when they exit. A plain `queue:work` serves only the `default` queue, so name them all:

```sh
php artisan queue:work --queue=workflows,probes --timeout=60 --max-time=3600
php artisan queue:work --queue=analysis,default,renders --timeout=1900 --max-time=3600   # one per render slot
```

- `APP_KEY` encrypts provider connections. Keep it with the off-host backups: a restored database is unreadable without it.

## Release steps

```sh
php artisan down
composer install --no-dev --optimize-autoloader
npm ci --include=dev && npm run build
(cd workers/film3d && npm ci --omit=dev) && (cd workers/hyperframes && npm ci --omit=dev)
bash scripts/fetch-explainer-video.sh      # first release, or when its pinned commit changes
php artisan studio:backup
php artisan migrate --force
php artisan optimize                       # caches config, routes, views and events
php artisan queue:restart
php artisan up && curl -fsS "$APP_URL/up"
```

Deploy `workers/modal/app.py` again whenever the renderer build changes. The app sends `X-Frame-Options`, `X-Content-Type-Options`, `Referrer-Policy` and `Permissions-Policy`, plus `Strict-Transport-Security` over HTTPS. That last one needs `TRUSTED_PROXIES` set when Caddy forwards plain HTTP.

A cancelled or unanswered Modal render keeps its reservation. List them with `php artisan studio:modal-holds`, read the real container seconds on the Modal dashboard and settle each with `studio:modal-holds <id> --seconds=<n>`.

## Initial capacity and release gate

Provision one render slot. Plan 3 GiB for media, 2 GiB for PostgreSQL, 1.5 GiB for web and queues and 1.5 GiB for host and cache overhead. These are hypotheses. Measure peak resident memory, disk and latency with a representative 1080 × 1920 job. If control requests stall, reduce render concurrency or move it off-host before expanding.

For an upgrade, stop new dispatch, drain or fence active attempts and snapshot recovery state. Apply backward-compatible schema additions, replace workers and application, check health and run an unpaid fixture. Restore the previous images on regression. Defer destructive migrations until old jobs drain. Keep publishing paused until outstanding external operations reconcile.

References for implementation include [Compose](https://docs.docker.com/compose/), [Caddy HTTPS](https://caddyserver.com/docs/automatic-https) and [FFmpeg](https://ffmpeg.org/ffmpeg.html). Verify supported versions at build time.
