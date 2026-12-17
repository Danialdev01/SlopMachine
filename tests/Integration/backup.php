<?php

// Local-only backup and restore drill on a disposable PostgreSQL cluster.
// The restore runs with outbound actions paused and must not perform them.
use App\Services\OwnerProvisioner;
use App\Services\Workflow;
use Illuminate\Support\Facades\Artisan;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Queue;
use Illuminate\Support\Str;

require __DIR__.'/support.php';
chdir(dirname(__DIR__, 2));

$name = drillName();
$restore = $name.'_restore';
$config = pgConnection($name);
$dir = getcwd()."/storage/app/private/$name";
$env = ['APP_ENV' => 'testing', 'APP_KEY' => 'base64:'.base64_encode(random_bytes(32)),
    'APP_CONFIG_CACHE' => "$dir.config.php", 'CACHE_STORE' => 'array', 'QUEUE_CONNECTION' => 'database',
    'DB_CONNECTION' => 'pgsql', 'DB_URL' => '', 'DB_HOST' => $config['host'], 'DB_PORT' => (string) $config['port'],
    'DB_DATABASE' => $name, 'DB_USERNAME' => $config['username'], 'DB_PASSWORD' => '', 'BACKUP_PATH' => $dir,
    'PG_BINDIR' => dirname(pgTool('pg_dump')), 'OUTBOUND_PAUSED' => 'false'];
$admin = pgServer()['admin'];
$created = [];
try {
    foreach ([$name, $restore] as $database) {
        $admin->exec("CREATE DATABASE $database TEMPLATE template0");
        $created[] = $database;
    }
    bootDrill($env);
    config(['database.connections.restored' => pgConnection($restore)]);
    checkDrill(Artisan::call('migrate', ['--force' => true]) === 0, Artisan::output());
    OwnerProvisioner::create('Owner', 'owner@example.test', Str::random(32));
    $brand = DB::table('brands')->sole();
    DB::table('drafts')->insert(['studio_id' => (string) Str::uuid(), 'title' => 'Oyen', 'format' => 'AI Pet Comedy',
        'platform' => 'YouTube', 'workspace_id' => $brand->workspace_id, 'brand_id' => $brand->id]);
    // Committed outbound work waiting for a worker at backup time.
    $run = Workflow::start($brand->id, 'studio.outbound-check', 'restore-drill');

    checkDrill(Artisan::call('studio:backup') === 0, Artisan::output());
    $file = glob("$dir/*.dump")[0] ?? throw new RuntimeException('No backup written');
    checkDrill(substr(sprintf('%o', fileperms($file)), -4) === '0600', 'Backup is not private');
    checkDrill(Artisan::call('studio:restore', ['file' => $file, 'target' => 'restored']) === 1, 'Restore ran with outbound enabled');
    checkDrill(DB::connection('restored')->getSchemaBuilder()->getTables() === [], 'Refused restore wrote data');

    config(['studio.outbound_paused' => true]);
    checkDrill(Artisan::call('studio:restore', ['file' => $file, 'target' => 'pgsql']) === 1, 'Restore accepted the live connection');
    $code = Artisan::call('studio:restore', ['file' => $file, 'target' => 'restored']);
    $verified = trim(Artisan::output());
    checkDrill($code === 0, $verified);
    checkDrill(Artisan::call('studio:restore', ['file' => $file, 'target' => 'restored']) === 1, 'Restore overwrote a non-empty target');

    // Recover restored work with outbound paused. The outbound step must wait without an attempt.
    Queue::fake();
    DB::setDefaultConnection('restored');
    DB::table('workflow_dispatches')->update(['sent_at' => now()->subHour()]);
    Workflow::sweep();
    $step = DB::table('workflow_steps')->where('run_id', $run->id)->value('id');
    checkDrill(Workflow::claim($step) === null, 'Outbound step claimed while paused');
    $held = DB::table('workflow_steps')->where('id', $step)->first();
    checkDrill($held->state === 'waiting' && $held->wait_reason === 'outbound_paused' && DB::table('workflow_step_attempts')->doesntExist(), 'Outbound step not held');
    checkDrill(DB::table('drafts')->value('title') === 'Oyen', 'Draft lost');
    echo "PASS PostgreSQL backup and isolated restore. $verified Outbound step held as waiting with no attempt. Restore refused with outbound enabled, into the live connection and into a non-empty target.\n";
} finally {
    DB::purge('restored');
    DB::purge('pgsql');
    exec('rm -rf '.escapeshellarg($dir).' '.escapeshellarg("$dir.config.php"));
    foreach (array_reverse($created) as $database) {
        $admin->exec("DROP DATABASE $database WITH (FORCE)");
    }
}
