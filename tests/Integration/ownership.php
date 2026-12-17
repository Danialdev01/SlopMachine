<?php

// Local-only ownership drills on a disposable PostgreSQL cluster.
// 1. Separate processes race to import the same unowned drafts.
// 2. A pre-ownership backup is restored in isolation and later writes are preserved.
use App\Services\OwnerProvisioner;
use App\Services\Studio;
use Illuminate\Support\Facades\Artisan;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Symfony\Component\Process\Process;

require __DIR__.'/support.php';
chdir(dirname(__DIR__, 2));

if (($argv[1] ?? '') === 'claim') {
    // Child worker: import with one claim token, optionally holding the transaction open.
    bootDrill([]);
    $brand = DB::table('brands')->where('id', getenv('DRILL_BRAND'))->sole();
    $started = microtime(true);
    DB::beginTransaction();
    $count = Studio::import($brand, $argv[2]);
    echo 'imported '.($count ?? 'none')."\n";
    usleep((int) $argv[3] * 1000);
    DB::commit();
    echo 'elapsed '.(int) ((microtime(true) - $started) * 1000)."\n";
    exit(0);
}

$name = drillName();
$live = $name.'_live';
$rollback = $name.'_rollback';
$config = pgConnection($name);
$env = ['APP_ENV' => 'testing', 'APP_KEY' => 'base64:'.base64_encode(random_bytes(32)),
    'APP_CONFIG_CACHE' => getcwd()."/storage/app/private/$name.config.php", 'CACHE_STORE' => 'array', 'QUEUE_CONNECTION' => 'sync',
    'DB_CONNECTION' => 'pgsql', 'DB_URL' => '', 'DB_HOST' => $config['host'], 'DB_PORT' => (string) $config['port'],
    'DB_DATABASE' => $name, 'DB_USERNAME' => $config['username'], 'DB_PASSWORD' => ''];
$admin = pgServer()['admin'];
$created = [];
$dump = getcwd()."/storage/app/private/$name.dump";
umask(0077);
try {
    foreach ([$name, $live, $rollback] as $database) {
        $admin->exec("CREATE DATABASE $database TEMPLATE template0");
        $created[] = $database;
    }
    bootDrill($env);
    config(['database.connections.live' => pgConnection($live), 'database.connections.rollback' => pgConnection($rollback)]);
    checkDrill(Artisan::call('migrate', ['--force' => true]) === 0, Artisan::output());
    OwnerProvisioner::create('Owner', 'owner@example.test', Str::random(32));
    $brand = DB::table('brands')->sole();

    // Two claims for the same legacy session, and one row from an unrelated session.
    $legacy = (string) Str::uuid();
    $draft = fn (string $studio) => DB::table('drafts')->insert(['studio_id' => $studio, 'title' => 'Oyen', 'format' => 'AI Pet Comedy', 'platform' => 'YouTube']);
    array_map($draft, [$legacy, $legacy, $legacy, (string) Str::uuid()]);
    $claim = function (string $studio) {
        $token = (string) Str::uuid();
        DB::table('draft_claims')->insert(['id' => $token, 'studio_id' => $studio, 'expires_at' => now()->addMinutes(15)]);

        return $token;
    };
    $worker = fn (string $token, int $hold) => new Process([PHP_BINARY, __FILE__, 'claim', $token, (string) $hold], getcwd(), [...$env, 'DRILL_BRAND' => $brand->id]);
    $result = fn (Process $p) => preg_match('/imported (\w+)\nelapsed (\d+)/', $p->getOutput(), $m) ? [$m[1], (int) $m[2]] : throw new RuntimeException($p->getErrorOutput());

    // Deterministic race: A imports and holds its transaction. B starts on the same rows and must wait.
    [$first, $second] = [$worker($claim($legacy), 1500), $worker($claim($legacy), 0)];
    $first->start();
    $deadline = microtime(true) + 20;
    while (! str_contains($first->getOutput(), 'imported') && $first->isRunning() && microtime(true) < $deadline) {
        usleep(20000);
    }
    checkDrill(str_contains($first->getOutput(), 'imported 3'), 'First claim did not import: '.$first->getErrorOutput());
    $second->start();
    $first->wait();
    $second->wait();
    [$a] = $result($first);
    [$b, $waited] = $result($second);
    checkDrill($a === '3' && $b === '0', "Blocked race imported $a and $b");
    checkDrill($waited >= 500, "Second claim did not wait for the first ($waited ms)");

    // Free race: five processes start together, two of them with the same token.
    $other = (string) Str::uuid();
    array_map($draft, [$other, $other]);
    $tokens = [$claim($other), $claim($other), $claim($other), $claim($other)];
    $racers = array_map(fn ($t) => $worker($t, 200), [...$tokens, $tokens[0]]);
    array_map(fn (Process $p) => $p->start(), $racers);
    $imports = array_map(fn (Process $p) => $p->wait() === 0 ? $result($p)[0] : throw new RuntimeException($p->getErrorOutput()), $racers);
    sort($imports);
    checkDrill($imports === ['0', '0', '0', '2', 'none'], 'Free race imported '.implode(',', $imports));
    checkDrill(DB::table('drafts')->where('brand_id', $brand->id)->count() === 5, 'Owned count changed');
    checkDrill(DB::table('drafts')->whereNull('brand_id')->count() === 1, 'Unrelated draft was claimed');
    checkDrill(DB::table('draft_claims')->count() === 0, 'A claim survived');
    echo "PASS simultaneous claims. Blocked race imported 3 then 0 after waiting {$waited} ms. Free race of 5 imported 2 once.\n";

    // Rollback drill. Back up the pre-ownership schema with legacy rows.
    config(['database.default' => 'live']);
    DB::setDefaultConnection('live');
    $before = array_map(fn ($f) => 'database/migrations/'.basename($f), [...glob('database/migrations/0001_*.php'), 'database/migrations/2026_12_12_000000_create_drafts_table.php']);
    checkDrill(Artisan::call('migrate', ['--force' => true, '--path' => $before]) === 0, Artisan::output());
    $session = (string) Str::uuid();
    foreach (['Teh tarik', 'Roti', 'Kopi'] as $title) {
        DB::table('drafts')->insert(['studio_id' => $session, 'title' => $title, 'format' => 'AI Pet Comedy', 'platform' => 'YouTube']);
    }
    DB::table('drafts')->insert(['studio_id' => (string) Str::uuid(), 'title' => 'Orphan', 'format' => 'Retired', 'platform' => 'Unknown']);
    $snapshot = DB::table('drafts')->orderBy('id')->get()->map(fn ($r) => (array) $r)->all();
    $snapshotMax = max(array_column($snapshot, 'id'));
    $pg = pgServer();
    $args = ['-h', $pg['host'], '-U', $pg['user'], '-p', (string) $pg['port'], '-w'];
    (new Process([pgTool('pg_dump'), ...$args, '-Fc', '-f', $dump, $live]))->mustRun();

    // Ownership migration and new writes after the backup.
    checkDrill(Artisan::call('migrate', ['--force' => true]) === 0, Artisan::output());
    OwnerProvisioner::create('Owner', 'owner@example.test', Str::random(32));
    $owned = DB::table('brands')->sole();
    DB::transaction(fn () => Studio::import($owned, $claim($session)));
    DB::table('drafts')->where('title', 'Roti')->update(['title' => 'Roti canai', 'revision' => 2, 'updated_at' => now()]);
    foreach (['New after cutover', 'Second new'] as $title) {
        DB::table('drafts')->insert(['studio_id' => (string) Str::uuid(), 'title' => $title, 'format' => 'AI Pet Comedy',
            'platform' => 'TikTok', 'workspace_id' => $owned->workspace_id, 'brand_id' => $owned->id, 'updated_at' => now()]);
    }
    $liveRows = fn () => DB::connection('live')->table('drafts')->orderBy('id')->get()->map(fn ($r) => (array) $r)->all();
    $liveBefore = $liveRows();

    // Restore the backup into a separate database. The live database is not touched.
    (new Process([pgTool('pg_restore'), ...$args, '--exit-on-error', '-d', $rollback, $dump]))->mustRun();
    $restored = DB::connection('rollback');
    $columns = ['id', 'studio_id', 'title', 'format', 'platform', 'created_at'];
    checkDrill($restored->table('drafts')->orderBy('id')->get()->map(fn ($r) => (array) $r)->all() === $snapshot, 'Restored drafts differ from the backup');
    checkDrill(! $restored->getSchemaBuilder()->hasTable('workspaces') && ! $restored->getSchemaBuilder()->hasColumn('drafts', 'brand_id'), 'Restore is not the pre-ownership schema');
    checkDrill($liveRows() === $liveBefore, 'Restore changed the live database');

    // Count-only report of writes the backup lacks, then carry them into the rollback copy.
    $new = array_filter($liveBefore, fn ($r) => $r['id'] > $snapshotMax);
    $changed = array_filter($liveBefore, fn ($r) => $r['id'] <= $snapshotMax && $r['revision'] > 1);
    $assigned = array_filter($liveBefore, fn ($r) => $r['brand_id'] !== null);
    $restored->transaction(function () use ($restored, $new, $changed, $columns) {
        foreach ($new as $row) {
            $restored->table('drafts')->insert(array_intersect_key($row, array_flip($columns)));
        }
        foreach ($changed as $row) {
            $restored->table('drafts')->where('id', $row['id'])->update(['title' => $row['title'], 'format' => $row['format'], 'platform' => $row['platform']]);
        }
        $restored->select("SELECT setval(pg_get_serial_sequence('drafts','id'), (SELECT MAX(id) FROM drafts))");
    });
    $project = fn ($rows) => array_map(fn ($r) => array_intersect_key((array) $r, array_flip($columns)), $rows);
    checkDrill($project($restored->table('drafts')->orderBy('id')->get()->all()) === $project($liveBefore), 'Rollback copy lost a later write');
    checkDrill($restored->table('drafts')->insertGetId(['studio_id' => (string) Str::uuid(), 'title' => 'x', 'format' => 'x', 'platform' => 'x']) === max(array_column($liveBefore, 'id')) + 1, 'Rollback sequence collision');
    printf("PASS rollback from backup in isolation. Backup %d drafts, restored %d. Later writes: %d new, %d edited, %d ownership assignments reported. Rollback copy holds all %d live drafts. Live database unchanged.\n",
        count($snapshot), count($snapshot), count($new), count($changed), count($assigned), count($liveBefore));
} finally {
    DB::purge('live');
    DB::purge('rollback');
    DB::purge('pgsql');
    foreach ([$dump, $env['APP_CONFIG_CACHE']] as $file) {
        if (is_file($file)) {
            unlink($file);
        }
    }
    foreach (array_reverse($created) as $database) {
        $admin->exec("DROP DATABASE $database WITH (FORCE)");
    }
}
