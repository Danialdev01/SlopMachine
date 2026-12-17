<?php

// Local-only workflow drill on a disposable PostgreSQL cluster. Separate
// processes race to claim one step and to relay notifications under a bound.
// A real queue worker then finishes every run, and a lost notification is swept.
use App\Services\OwnerProvisioner;
use App\Services\Workflow;
use Illuminate\Support\Facades\Artisan;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Symfony\Component\Process\Process;

require __DIR__.'/support.php';
chdir(dirname(__DIR__, 2));

if (in_array($argv[1] ?? '', ['claim', 'relay'], true)) {
    bootDrill([]);
    config(['studio.workflow.queue_limit' => 3]);
    usleep(max(0, (int) getenv('DRILL_AT') - (int) (microtime(true) * 1000)) * 1000);
    echo $argv[1] === 'claim' ? 'fence '.(Workflow::claim($argv[2]) ?? 'none') : 'sent '.Workflow::relay();
    exit(0);
}

$name = drillName();
$config = pgConnection($name);
$env = ['APP_ENV' => 'testing', 'APP_KEY' => 'base64:'.base64_encode(random_bytes(32)),
    'APP_CONFIG_CACHE' => getcwd()."/storage/app/private/$name.config.php", 'CACHE_STORE' => 'array',
    'QUEUE_CONNECTION' => 'database', 'DB_CONNECTION' => 'pgsql', 'DB_URL' => '', 'DB_HOST' => $config['host'],
    'DB_PORT' => (string) $config['port'], 'DB_DATABASE' => $name, 'DB_USERNAME' => $config['username'], 'DB_PASSWORD' => '',
    'WORKFLOW_QUEUE_LIMIT' => '3', 'OUTBOUND_PAUSED' => 'false'];
$admin = pgServer()['admin'];
$admin->exec("CREATE DATABASE $name TEMPLATE template0");
try {
    bootDrill($env);
    checkDrill(Artisan::call('migrate', ['--force' => true]) === 0, Artisan::output());
    OwnerProvisioner::create('Owner', 'owner@example.test', Str::random(32));
    $brand = DB::table('brands')->sole()->id;
    $spawn = function (array $commands) use ($env) {
        $at = (string) ((int) (microtime(true) * 1000) + 1500);
        $processes = array_map(fn ($args) => new Process([PHP_BINARY, __FILE__, ...$args], getcwd(), [...$env, 'DRILL_AT' => $at]), $commands);
        array_map(fn (Process $p) => $p->start(), $processes);

        return array_map(fn (Process $p) => $p->wait() === 0 ? trim($p->getOutput()) : throw new RuntimeException($p->getErrorOutput()), $processes);
    };

    // 1. Five workers claim the same step at the same instant. One fence is issued.
    $run = Workflow::start($brand, 'studio.check', 'race', [], (string) Str::uuid());
    $step = DB::table('workflow_steps')->where('run_id', $run->id)->where('position', 0)->value('id');
    DB::table('jobs')->delete();
    DB::table('workflow_dispatches')->update(['state' => 'done']);
    $claims = $spawn(array_fill(0, 5, ['claim', $step]));
    sort($claims);
    checkDrill($claims === ['fence 1', 'fence none', 'fence none', 'fence none', 'fence none'], 'Claims: '.implode(',', $claims));
    // An expired lease lets a replacement claim fence 2. The old fence cannot complete.
    $digest = Workflow::perform($step);
    DB::table('workflow_steps')->where('id', $step)->update(['lease_until' => now()->subSecond()]);
    checkDrill(Workflow::claim($step) === 2 && ! Workflow::complete($step, 1, $digest) && Workflow::complete($step, 2, $digest), 'Fencing failed');
    DB::table('jobs')->delete();
    DB::table('workflow_dispatches')->where('state', 'sent')->update(['state' => 'pending']);

    // 2. Ten runs wait in the outbox. Four relays race. The bound of three holds.
    foreach (range(1, 10) as $n) {
        DB::transaction(fn () => Workflow::start($brand, 'studio.check', "bulk-$n"));
    }
    DB::table('jobs')->delete();
    DB::table('workflow_dispatches')->where('state', 'sent')->update(['state' => 'pending', 'sent_at' => null]);
    $sent = array_sum(array_map(fn ($line) => (int) substr($line, 5), $spawn(array_fill(0, 4, ['relay']))));
    checkDrill($sent === 3 && DB::table('jobs')->count() === 3 && DB::table('workflow_dispatches')->where('state', 'sent')->count() === 3, "Relays sent $sent");

    // 3. A real worker drains the queue. Each completion relays the next notification.
    (new Process([PHP_BINARY, 'artisan', 'queue:work', '--queue=workflows', '--stop-when-empty'], getcwd(), $env))->setTimeout(120)->mustRun();
    checkDrill(DB::table('workflow_runs')->where('state', 'completed')->count() === 11, 'Runs left incomplete');

    // 4. A committed run whose notification was lost is recovered by the sweep.
    $lost = Workflow::start($brand, 'studio.check', 'lost', [], (string) Str::uuid());
    DB::table('jobs')->delete();
    checkDrill(Workflow::sweep() === 0, 'Sweep requeued work still in flight');
    DB::table('workflow_dispatches')->where('state', 'sent')->update(['sent_at' => now()->subMinutes(5)]);
    checkDrill(Workflow::sweep() === 1, 'Lost notification not recovered');
    (new Process([PHP_BINARY, 'artisan', 'queue:work', '--queue=workflows', '--stop-when-empty'], getcwd(), $env))->setTimeout(120)->mustRun();
    checkDrill(DB::table('workflow_runs')->where('id', $lost->id)->value('state') === 'completed', 'Swept run incomplete');

    $accepted = DB::table('workflow_step_attempts')->where('state', 'accepted')->count();
    $steps = DB::table('workflow_steps')->count();
    checkDrill($accepted === $steps && DB::table('workflow_steps')->where('state', '!=', 'completed')->doesntExist(), 'Not one accepted attempt per step');
    $traces = DB::table('studio_events')->where('action', 'workflow.completed')->where('target', $lost->id)->pluck('trace_id')->all();
    checkDrill($traces === [$lost->trace_id], 'Worker result lost its trace');
    echo "PASS PostgreSQL workflow. 5 simultaneous claims issued one fence; stale fence rejected. 4 racing relays sent 3 of 10 under a bound of 3. Worker completed 12 runs, $steps steps, one accepted attempt each. Lost notification swept and completed with its original trace.\n";
} finally {
    DB::purge('pgsql');
    if (is_file($env['APP_CONFIG_CACHE'])) {
        unlink($env['APP_CONFIG_CACHE']);
    }
    $admin->exec("DROP DATABASE $name WITH (FORCE)");
}
