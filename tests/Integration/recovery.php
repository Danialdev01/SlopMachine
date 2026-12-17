<?php

use App\Services\OwnerProvisioner;
use App\Services\Probe;
use Illuminate\Contracts\Console\Kernel;
use Illuminate\Support\Facades\Artisan;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Event;
use Symfony\Component\Process\Exception\ProcessSignaledException;
use Symfony\Component\Process\Process;

require __DIR__.'/../../vendor/autoload.php';
chdir(dirname(__DIR__, 2));

if (($argv[1] ?? '') === 'crash') {
    if (getenv('APP_ENV') !== 'testing' || getenv('DB_CONNECTION') !== 'sqlite' || ! str_starts_with(getenv('DB_DATABASE'), storageRoot().'/probe-')) {
        exit(2);
    }
    $app = require 'bootstrap/app.php';
    $app->make(Kernel::class)->bootstrap();
    Event::listen('probe.claimed', fn () => posix_kill(getmypid(), SIGKILL));
    exit(Artisan::call('queue:work', ['--once' => true, '--queue' => 'probes']));
}

function storageRoot(): string
{
    return getcwd().'/storage/app/private';
}

function ensure(bool $ok): void
{
    if (! $ok) {
        throw new RuntimeException('Recovery invariant failed');
    }
}

$path = tempnam(storageRoot(), 'probe-');
try {
    $env = ['DB_DATABASE' => $path, 'DB_CONNECTION' => 'sqlite', 'DB_URL' => '', 'APP_ENV' => 'testing',
        'APP_CONFIG_CACHE' => $path.'.config', 'QUEUE_CONNECTION' => 'database', 'CACHE_STORE' => 'array',
        'APP_KEY' => 'base64:'.base64_encode(random_bytes(32))];
    foreach ($env as $key => $value) {
        putenv("$key=$value");
        $_SERVER[$key] = $_ENV[$key] = $value;
    }
    $app = require 'bootstrap/app.php';
    $app->make(Kernel::class)->bootstrap();
    ensure(DB::connection()->getDatabaseName() === $path);
    ensure(Artisan::call('migrate', ['--force' => true]) === 0);
    OwnerProvisioner::create('Probe', 'probe@example.test', bin2hex(random_bytes(20)));
    $id = Probe::start(DB::table('brands')->sole()->id);
    $worker = new Process([PHP_BINARY, __FILE__, 'crash'], getcwd(), $env);
    try {
        $worker->run();
    } catch (ProcessSignaledException $error) {
        ensure($error->getSignal() === SIGKILL);
    }
    ensure($worker->hasBeenSignaled() && $worker->getTermSignal() === SIGKILL);
    ensure(DB::table('probe_attempts')->sole()->state === 'running');
    DB::table('workflow_probes')->update(['available_at' => now()->subSecond()]);
    ensure(Probe::sweep() === 1);
    $restart = fn () => (new Process([PHP_BINARY, 'artisan', 'queue:work', '--queue=probes', '--once'], getcwd(), $env))->mustRun();
    $restart();
    DB::table('jobs')->update(['reserved_at' => null]);
    $restart();
    ensure(! Probe::complete($id, 2, hash('sha256', 'probe.v1/'.$id)));
    ensure(DB::table('workflow_probes')->sole()->state === 'completed');
    ensure(DB::table('probe_attempts')->orderBy('generation')->pluck('state')->all() === ['expired', 'accepted']);
    ensure(DB::table('studio_events')->count() === 1 && DB::table('jobs')->count() === 0);
    echo "Worker killed after claim. Sweep, restart and replay produced one accepted result.\n";
} finally {
    unlink($path);
}
