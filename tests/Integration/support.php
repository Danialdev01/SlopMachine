<?php

// Shared helpers for local PostgreSQL drills. They accept only a Unix socket
// directory, so a drill cannot reach a shared or remote server by accident.
use Illuminate\Contracts\Console\Kernel;
use Illuminate\Support\Facades\DB;
use Symfony\Component\Process\Process;

require_once __DIR__.'/../../vendor/autoload.php';

function checkDrill(bool $ok, string $message): void
{
    if (! $ok) {
        throw new RuntimeException($message);
    }
}

/** @return array{host:string, port:int, user:string, admin:PDO} */
function pgServer(): array
{
    static $server;
    if ($server) {
        return $server;
    }
    $host = getenv('PGHOST');
    $user = getenv('PGUSER');
    $port = (int) (getenv('PGPORT') ?: 5432);
    checkDrill($host && preg_match('#^/[a-zA-Z0-9_./-]+$#D', $host) && file_exists("$host/.s.PGSQL.$port"), 'Set PGHOST to a local PostgreSQL socket directory.');
    checkDrill($user && preg_match('/^[a-zA-Z0-9_-]+$/D', $user), 'Set PGUSER to a local role with CREATEDB.');
    $admin = new PDO("pgsql:host=$host;port=$port;dbname=postgres", $user);
    $admin->setAttribute(PDO::ATTR_ERRMODE, PDO::ERRMODE_EXCEPTION);

    return $server = compact('host', 'port', 'user', 'admin');
}

function pgConnection(string $database): array
{
    $pg = pgServer();
    checkDrill(str_starts_with($database, 'studio_drill_'), 'Drills use studio_drill_ databases only.');

    return ['driver' => 'pgsql', 'host' => $pg['host'], 'port' => $pg['port'], 'database' => $database,
        'username' => $pg['user'], 'password' => '', 'charset' => 'utf8', 'prefix' => '',
        'search_path' => 'public', 'sslmode' => 'prefer'];
}

function drillName(): string
{
    return 'studio_drill_'.bin2hex(random_bytes(8));
}

/**
 * A newer pg_dump writes settings an older server rejects on restore (for
 * example transaction_timeout from 17+). Use client tools matching the server.
 */
function pgTool(string $name): string
{
    $major = intdiv((int) pgServer()['admin']->query('SHOW server_version_num')->fetchColumn(), 10000);
    $bin = getenv('PG_BINDIR') ?: (is_dir("/usr/lib/postgresql/$major/bin") ? "/usr/lib/postgresql/$major/bin" : '');

    return $bin === '' ? $name : rtrim($bin, '/')."/$name";
}

/** Dump one drill database and restore it into another, both private to this cluster. */
function pgCopy(string $from, string $to, string $dump): void
{
    $pg = pgServer();
    $args = ['-h', $pg['host'], '-U', $pg['user'], '-p', (string) $pg['port'], '-w'];
    (new Process([pgTool('pg_dump'), ...$args, '-Fc', '-f', $dump, $from]))->mustRun();
    (new Process([pgTool('pg_restore'), ...$args, '--exit-on-error', '-d', $to, $dump]))->mustRun();
}

/** Boot the application in a child or parent process against a drill database only. */
function bootDrill(array $env): void
{
    foreach ($env as $key => $value) {
        putenv("$key=$value");
        $_SERVER[$key] = $_ENV[$key] = $value;
    }
    $app = require __DIR__.'/../../bootstrap/app.php';
    $app->make(Kernel::class)->bootstrap();
    checkDrill(DB::getDriverName() === 'pgsql' && str_starts_with(DB::connection()->getDatabaseName(), 'studio_drill_'), 'Not a drill database');
}
