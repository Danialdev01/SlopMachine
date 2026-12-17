<?php

// P2.09 money drill on a disposable PostgreSQL cluster. Separate processes race
// RM4 paid attempts against an RM5 ceiling, replay one receipt concurrently,
// replay a billed failure and then a callback against a selected artifact.
// The provider is the deterministic fake. All money is simulated.
use App\Jobs\RunWorkflowStep;
use App\Providers\FakeMedia\FakeProvider;
use App\Providers\FakeMedia\Fixture;
use App\Providers\FakeMedia\Guarded;
use App\Providers\FakeMedia\Provider;
use App\Services\Catalogue;
use App\Services\Gateway;
use App\Services\OwnerProvisioner;
use App\Services\Roles;
use App\Services\Spend;
use App\Services\Workflow;
use Illuminate\Database\QueryException;
use Illuminate\Support\Facades\Artisan;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Symfony\Component\Process\Process;

require __DIR__.'/support.php';
chdir(dirname(__DIR__, 2));

function useFixture(string $name): FakeProvider
{
    $fake = new FakeProvider(constant(Fixture::class.'::'.$name));
    app()->instance(Provider::class, new Guarded($fake));

    return $fake;
}

if (in_array($argv[1] ?? '', ['handle', 'settle'], true)) {
    bootDrill([]);
    useFixture($argv[3]);
    usleep(max(0, (int) getenv('DRILL_AT') - (int) (microtime(true) * 1000)) * 1000);
    if ($argv[1] === 'handle') {
        (new RunWorkflowStep($argv[2]))->handle();
        echo 'handled';
    } else {
        $call = DB::table('provider_calls')->where('id', $argv[2])->sole();
        echo Spend::settle($call, json_decode($argv[4], true)) ? 'posted' : 'duplicate';
    }
    exit(0);
}

$name = drillName();
$config = pgConnection($name);
$env = ['APP_ENV' => 'testing', 'APP_KEY' => 'base64:'.base64_encode(random_bytes(32)),
    'APP_CONFIG_CACHE' => getcwd()."/storage/app/private/$name.config.php", 'CACHE_STORE' => 'array',
    'QUEUE_CONNECTION' => 'database', 'DB_CONNECTION' => 'pgsql', 'DB_URL' => '', 'DB_HOST' => $config['host'],
    'DB_PORT' => (string) $config['port'], 'DB_DATABASE' => $name, 'DB_USERNAME' => $config['username'], 'DB_PASSWORD' => '',
    'OUTBOUND_PAUSED' => 'false'];
$admin = pgServer()['admin'];
$admin->exec("CREATE DATABASE $name TEMPLATE template0");
try {
    bootDrill($env);
    checkDrill(Artisan::call('migrate', ['--force' => true]) === 0, Artisan::output());
    OwnerProvisioner::create('Owner', 'owner@example.test', Str::random(32));
    $brand = DB::table('brands')->sole();
    $user = DB::table('users')->value('id');
    Catalogue::sync();
    DB::transaction(function () use ($brand, $user) {
        Spend::setControls($brand->workspace_id, ['paid_enabled' => true]);
        Spend::setCap($brand, 'workspace', 500, $user, (string) Str::uuid());
        Spend::setCap($brand, 'brand', 1000, $user, (string) Str::uuid());
    });
    $spawn = function (array $commands) use ($env) {
        $at = (string) ((int) (microtime(true) * 1000) + 1500);
        $processes = array_map(fn ($args) => new Process([PHP_BINARY, __FILE__, ...$args], getcwd(), [...$env, 'DRILL_AT' => $at]), $commands);
        array_map(fn (Process $p) => $p->start(), $processes);

        return array_map(fn (Process $p) => $p->wait() === 0 ? trim($p->getOutput()) : throw new RuntimeException($p->getErrorOutput()), $processes);
    };
    $firstStep = function (string $key, string $model = 'fixture-priced') use ($brand) {
        $run = Workflow::start($brand->id, Roles::WORKFLOW, $key, Roles::freeze($brand, 'oyen-roti-canai', $model, null), (string) Str::uuid());

        return [$run, DB::table('workflow_steps')->where('run_id', $run->id)->where('position', 0)->sole()];
    };
    $available = fn (string $scope) => Spend::position(DB::table('budgets')->where('scope', $scope)->sole())['available'];

    // 1. Four approved RM4 attempts race against RM5. Exactly one reserves and RM1 remains.
    $racers = [];
    foreach (range(1, 4) as $n) {
        [$run, $step] = $firstStep("race-$n");
        Spend::authorize($run, 'creative_director', 400, $user, (string) Str::uuid());
        $racers[] = $step->id;
    }
    // Delayed callback keeps the winner's charge unknown, so its hold stays outstanding.
    $spawn(array_map(fn ($id) => ['handle', $id, 'DelayedCallback'], $racers));
    $calls = DB::table('provider_calls')->get();
    $waits = DB::table('workflow_steps')->whereIn('id', $racers)->pluck('wait_reason')->countBy()->all();
    ksort($waits);
    checkDrill($calls->count() === 1 && $waits === ['budget' => 3, 'provider_pending' => 1], 'Race outcome '.json_encode($waits).' calls '.$calls->count());
    checkDrill(DB::table('budget_reservations')->where('state', 'held')->count() === 2, 'Expected one hold on each ceiling');
    checkDrill($available('workspace') === 100 && $available('brand') === 600, 'Available '.$available('workspace').' / '.$available('brand'));
    checkDrill(DB::table('spend_authorizations')->where('state', 'consumed')->count() === 1, 'Losers consumed decisions');
    $winner = $calls->sole();

    // 2. Three processes post the same receipt at once. It posts once and releases RM1.
    $receipt = json_encode(['id' => 'drill-receipt-1', 'currency' => 'MYR', 'settled_minor' => 300, 'simulated' => true]);
    $posted = $spawn(array_fill(0, 3, ['settle', $winner->id, 'Success', $receipt]));
    sort($posted);
    checkDrill($posted === ['duplicate', 'duplicate', 'posted'], 'Receipt race '.implode(',', $posted));
    checkDrill(DB::table('cost_entries')->count() === 1 && $available('workspace') === 200, 'Ledger after receipt '.$available('workspace'));
    checkDrill(DB::table('budget_reservations')->where('state', 'settled')->where('settled_minor', 300)->count() === 2, 'Holds not settled at 300');

    // 3. A billed failure posts once, even when its receipt is replayed concurrently.
    DB::transaction(fn () => Spend::setCap($brand, 'workspace', 1000, $user, (string) Str::uuid()));
    Workflow::resumeWaiting($brand->workspace_id, ['budget']);
    $loser = $racers[array_search(false, array_map(fn ($id) => $id === $winner->step_id, $racers), true)];
    $spawn([['handle', $loser, 'ChargedFailure']]);
    $failed = DB::table('provider_calls')->where('step_id', $loser)->sole();
    checkDrill($failed->state === 'failed', 'Expected a billed failure, got '.$failed->state);
    $replay = json_encode(['id' => 'receipt-fake-'.substr(hash('sha256', $failed->operation_key), 0, 40), 'currency' => 'MYR', 'settled_minor' => 400, 'simulated' => true]);
    $again = $spawn(array_fill(0, 2, ['settle', $failed->id, 'ChargedFailure', $replay]));
    checkDrill($again === ['duplicate', 'duplicate'], 'Failure receipt replay '.implode(',', $again));
    checkDrill((int) DB::table('cost_entries')->where('operation_key', $failed->operation_key)->sum('amount_minor') === 400
        && DB::table('cost_entries')->where('operation_key', $failed->operation_key)->count() === 1, 'Billed failure not posted exactly once');
    $budget = DB::table('budgets')->where('scope', 'workspace')->sole();
    $position = Spend::position($budget);
    checkDrill($position === ['cap' => 1000, 'posted' => 700, 'reserved' => 0, 'available' => 300], 'Position '.json_encode($position));

    try {
        DB::table('cost_entries')->update(['amount_minor' => 0]);
        checkDrill(false, 'Ledger accepted an update');
    } catch (QueryException $e) {
        checkDrill(str_contains($e->getMessage(), 'append-only'), 'Unexpected ledger error');
    }

    // 4. A delayed callback completes a step. Replays cannot replace the selected artifact.
    $fake = useFixture('DelayedCallback');
    [$late, $lateStep] = $firstStep('late-callback', 'fixture-1');
    (new RunWorkflowStep($lateStep->id))->handle();
    $call = DB::table('provider_calls')->where('step_id', $lateStep->id)->sole();
    checkDrill($call->state === 'pending', 'Callback call not pending');
    $job = $fake->deliverCallback($call->operation_key);
    checkDrill(Gateway::callback($call->operation_key, $job) === 'accepted', 'Callback not accepted');
    (new RunWorkflowStep($lateStep->id))->handle();
    $selected = DB::table('agent_runs')->where('step_id', $lateStep->id)->where('selected', true)->sole();
    $forged = [...$job, 'output' => str_replace('Oyen runs', 'A stranger runs', $job['output'])];
    checkDrill(Gateway::callback($call->operation_key, $job) === 'duplicate', 'Replay not a duplicate');
    checkDrill(Gateway::callback($call->operation_key, $forged) === 'quarantined', 'Forged callback not quarantined');
    $after = DB::table('agent_runs')->where('step_id', $lateStep->id)->where('selected', true)->sole();
    checkDrill($after == $selected && DB::table('workflow_steps')->where('id', $lateStep->id)->value('output_digest') === $selected->output_digest,
        'Selected artifact replaced');

    echo "PASS PostgreSQL money drill (simulated). 4 simultaneous RM4 attempts against RM5: 1 reserved, 3 wait for budget, RM1 remains (brand ceiling RM6). 3 concurrent posts of one receipt: 1 posted, RM1 released. Billed RM4 failure posted once; 2 concurrent replays ignored. Ledger RM7 posted of RM10, nothing held, UPDATE refused by trigger. Delayed callback accepted once; duplicate ignored, forged replay quarantined, selected artifact unchanged.\n";
} finally {
    DB::purge('pgsql');
    if (is_file($env['APP_CONFIG_CACHE'])) {
        unlink($env['APP_CONFIG_CACHE']);
    }
    $admin->exec("DROP DATABASE $name WITH (FORCE)");
}
