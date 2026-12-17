<?php

// PLAN2-28 recovery drill on an isolated PostgreSQL database. Real scheduler processes run
// studio:dispatch-schedules against each other while the drill freezes spending, kills and
// fails a dispatch, disconnects credentials and lets release times pass. Local fixtures only.
use App\Services\Accounts;
use App\Services\OwnerProvisioner;
use App\Services\PlanTemplates;
use App\Services\ReferenceAnalysis;
use App\Services\ReferenceTemplates;
use App\Services\Research;
use App\Services\Scheduling;
use App\Services\Scheduling\Calendar;
use App\Services\Spend;
use App\Services\Topics;
use Illuminate\Contracts\Console\Kernel;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\Artisan;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Symfony\Component\Console\Input\ArgvInput;
use Symfony\Component\Console\Output\ConsoleOutput;
use Symfony\Component\Process\Process;

require __DIR__.'/support.php';
chdir(dirname(__DIR__, 2));

// Child: one scheduler tick at a given clock, started on the shared start signal.
if (($argv[1] ?? null) === 'tick') {
    bootDrill([]);
    Carbon::setTestNow($argv[2]);
    usleep(max(0, (int) getenv('DRILL_AT') - (int) (microtime(true) * 1000)) * 1000);
    // The same entry point as `php artisan`, so failures become a non-zero exit status.
    exit(app(Kernel::class)->handle(new ArgvInput(['artisan', 'studio:dispatch-schedules', '--force']), new ConsoleOutput));
}

$name = drillName();
$config = pgConnection($name);
$env = ['APP_ENV' => 'testing', 'APP_KEY' => 'base64:'.base64_encode(random_bytes(32)),
    'APP_CONFIG_CACHE' => getcwd()."/storage/app/private/$name.config.php", 'CACHE_STORE' => 'array', 'LOG_CHANNEL' => 'stderr',
    'QUEUE_CONNECTION' => 'sync', 'DB_CONNECTION' => 'pgsql', 'DB_URL' => '', 'DB_HOST' => $config['host'],
    'DB_PORT' => (string) $config['port'], 'DB_DATABASE' => $name, 'DB_USERNAME' => $config['username'], 'DB_PASSWORD' => '', 'OUTBOUND_PAUSED' => 'false'];
$admin = pgServer()['admin'];
$admin->exec("CREATE DATABASE $name TEMPLATE template0");
$source = null;
try {
    bootDrill($env);
    checkDrill(Artisan::call('migrate', ['--force' => true]) === 0, Artisan::output());
    OwnerProvisioner::create('Owner', 'owner@example.test', Str::random(32));
    $brand = DB::table('brands')->sole();
    $user = (int) DB::table('workspace_members')->value('user_id');

    $start = function (Carbon $clock) use ($env): Process {
        $p = new Process([PHP_BINARY, __FILE__, 'tick', $clock->toIso8601String()], getcwd(), [...$env, 'DRILL_AT' => (string) ((int) (microtime(true) * 1000) + 1500)]);
        $p->setTimeout(60);
        $p->start();

        return $p;
    };
    // Two schedulers at once; both must finish cleanly.
    $race = function (Carbon $clock) use ($start): array {
        $processes = [$start($clock), $start($clock)];

        return array_map(function (Process $p) {
            checkDrill($p->wait() === 0, 'Scheduler failed: '.$p->getErrorOutput().$p->getOutput());

            return trim($p->getOutput());
        }, $processes);
    };

    $source = Research::record($brand, $user, ['title' => 'Reference clip drill', 'platform' => 'YouTube', 'purpose' => 'analysis', 'method' => 'notes', 'notes' => 'Owner notes',
        'provenance' => 'Owner', 'observed_on' => today()->toDateString(), 'expires_on' => today()->addMonth()->toDateString()]);
    $analysis = ReferenceAnalysis::analyze($brand, $user, $source, ['narrative' => ['premise' => 'A teacher explains density', 'character' => 'teacher',
        'action' => 'drops ice into a jar', 'location' => 'kitchen', 'payoff' => 'the ice floats']]);
    $v1 = ReferenceTemplates::create($brand, $user, $analysis, ['hook' => 'Open on frost patterns', 'audience' => 'Curious adults', 'format' => 'AI Pet Comedy', 'platform' => 'YouTube',
        'beats' => ['Question', 'Demonstrate', 'Answer'], 'parameters' => ['duration_ms' => [30000, 45000], 'shots' => [3, 6], 'hook_ms' => [200, 1600]]]);
    PlanTemplates::register($brand, $v1['id'], ['name' => 'Frost drill']);
    DB::table('reference_templates')->where('id', $v1['id'])->update(['status' => 'approved']);
    DB::table('template_families')->where('id', $v1['family_id'])->update(['approved_id' => $v1['id'], 'stage' => 'ready']);

    $account = (string) Str::uuid();
    DB::table('social_accounts')->insert(['id' => $account, 'workspace_id' => $brand->workspace_id, 'brand_id' => $brand->id, 'platform' => 'youtube', 'external_id' => 'UCdrill', 'title' => 'Drill', 'state' => 'connected', 'user_id' => $user, 'created_at' => now(), 'updated_at' => now()]);
    DB::table('account_connections')->insert(['id' => (string) Str::uuid(), 'workspace_id' => $brand->workspace_id, 'brand_id' => $brand->id, 'account_id' => $account, 'platform' => 'youtube', 'state' => 'active', 'channel_id' => 'UCdrill', 'channel_title' => 'Drill', 'scopes' => '[]', 'key_version' => 1, 'user_id' => $user, 'created_at' => now(), 'updated_at' => now()]);
    $profile = (string) Str::uuid();
    DB::table('studio_connections')->insert(['id' => $profile, 'brand_id' => $brand->id, 'platform' => 'tiktok', 'label' => 'Offline', 'created_at' => now(), 'updated_at' => now()]);
    $schedule = Scheduling::create($brand, $user, $v1['id'], ['name' => 'Recovery', 'timezone' => 'UTC', 'generate_at' => '06:00', 'publish_slots' => ['12:00', '20:00'], 'daily_count' => 2,
        'weekdays' => range(1, 7), 'mode' => 'review', 'targets' => [['account_id' => $account], ['profile_id' => $profile]]]);
    $language = PlanTemplates::read($brand, $v1['id'])['spec']['language'];
    foreach (['Ice and water', 'Why leaves change', 'How magnets pull', 'Why bread rises', 'How rain forms', 'Why the sky is blue', 'How bees dance', 'Why metal rusts'] as $title) {
        Topics::ingest($brand, null, [['title' => $title, 'language' => $language]], 'owner');
    }

    $day = fn (int $n, int $hour) => today()->addDays($n)->setTime($hour, 0);
    $slots = fn (int $n) => DB::table('schedule_occurrences')->where('local_date', today()->addDays($n)->toDateString())->orderBy('publish_at')->get();
    $states = fn (int $n) => $slots($n)->pluck('state')->all();
    $reservedTopics = fn () => DB::table('topic_candidates')->where('state', 'reserved')->count();
    $unique = function () {
        $duplicates = DB::table('schedule_occurrences')->select('schedule_id', 'publish_at')->groupBy('schedule_id', 'publish_at')->havingRaw('count(*) > 1')->get()->count();
        checkDrill($duplicates === 0, 'Duplicate occurrence for a slot');
        $pairs = DB::table('occurrence_deliveries')->select('occurrence_id', 'target_id')->groupBy('occurrence_id', 'target_id')->havingRaw('count(*) > 1')->get()->count();
        checkDrill($pairs === 0, 'Duplicate delivery intent');
    };

    // 1. Two schedulers race the same tick.
    $race($day(1, 7));
    $unique();
    checkDrill(DB::table('schedule_occurrences')->count() === 4 && $states(1) === ['reserved', 'reserved'], 'Expected four slots, two reserved');
    checkDrill(DB::table('occurrence_deliveries')->count() === 4 && DB::table('studio_events')->where('action', 'schedule.reserved')->count() === 2, 'Duplicate dispatch');
    checkDrill($reservedTopics() === 2, 'Each slot reserves one topic');
    echo "1. Two schedulers: 4 occurrences, 2 reservations, 4 delivery intents, no duplicates.\n";

    // 2. Frozen spending holds the next day with a visible reason and reserves nothing.
    DB::transaction(fn () => Spend::setControls($brand->workspace_id, ['spending_frozen' => true]));
    $race($day(2, 7));
    $unique();
    checkDrill($states(2) === ['held', 'held'], 'Frozen spending must hold');
    checkDrill($slots(2)->pluck('reason')->unique()->all() === ['Spending is frozen. Unfreeze to continue.'], 'Freeze reason missing');
    checkDrill($reservedTopics() === 2 && DB::table('occurrence_deliveries')->count() === 4, 'A freeze must reserve nothing');
    $shown = collect(Calendar::read($brand)['slots'])->where('state', 'held');
    checkDrill($shown->count() === 2 && $shown->every(fn ($s) => $s->reason === 'Spending is frozen. Unfreeze to continue.'), 'Calendar must show the freeze reason');
    DB::transaction(fn () => Spend::setControls($brand->workspace_id, ['spending_frozen' => false]));
    echo "2. Spending freeze: 2 slots held, reason visible in Calendar, no topic reserved.\n";

    // 3a. A dispatch that fails halfway rolls back its claim and topic, then replays.
    $untouched = function () use ($states, $reservedTopics) {
        checkDrill($states(2) === ['held', 'held'], 'A failed dispatch must leave the slots untouched');
        checkDrill(DB::table('schedule_occurrences')->whereNotNull('claim')->count() === 0, 'A claim leaked');
        checkDrill($reservedTopics() === 2 && DB::table('occurrence_deliveries')->count() === 4, 'A failed dispatch leaked work');
    };
    DB::unprepared("CREATE FUNCTION drill_fail() RETURNS trigger AS $$ BEGIN RAISE EXCEPTION 'drill interruption'; END $$ LANGUAGE plpgsql;
        CREATE TRIGGER drill_fail BEFORE INSERT ON occurrence_deliveries FOR EACH ROW EXECUTE FUNCTION drill_fail();");
    $failed = $start($day(2, 7));
    checkDrill($failed->wait() !== 0 && str_contains($failed->getErrorOutput().$failed->getOutput(), 'drill interruption'), 'The injected failure did not surface');
    $untouched();
    DB::unprepared('DROP TRIGGER drill_fail ON occurrence_deliveries; DROP FUNCTION drill_fail()');

    // 3b. A scheduler killed while it holds the claim leaves nothing behind.
    DB::unprepared('CREATE FUNCTION drill_stall() RETURNS trigger AS $$ BEGIN PERFORM pg_sleep(3); RETURN NEW; END $$ LANGUAGE plpgsql;
        CREATE TRIGGER drill_stall BEFORE INSERT ON occurrence_deliveries FOR EACH ROW EXECUTE FUNCTION drill_stall();');
    $victim = $start($day(2, 7));
    $stalled = fn () => (int) $admin->query("SELECT count(*) FROM pg_stat_activity WHERE datname = '$name' AND wait_event = 'PgSleep'")->fetchColumn();
    for ($i = 0; $i < 200 && ! $stalled(); $i++) {
        usleep(50_000);
    }
    checkDrill($stalled() === 1, 'The victim never reached the claimed section');
    $victim->signal(9);
    while ($victim->isRunning()) {
        usleep(20_000);
    }
    for ($i = 0; $i < 200 && $stalled(); $i++) {
        usleep(50_000);
    }
    DB::unprepared('DROP TRIGGER drill_stall ON occurrence_deliveries; DROP FUNCTION drill_stall()');
    $untouched();

    // Replay with two schedulers: exactly once.
    $race($day(2, 7));
    $race($day(2, 8));
    $unique();
    checkDrill($states(2) === ['reserved', 'reserved'] && $reservedTopics() === 4 && DB::table('occurrence_deliveries')->count() === 8, 'Replay must reserve once');
    checkDrill(DB::table('studio_events')->where('action', 'schedule.reserved')->count() === 4, 'Replay duplicated a reservation');
    echo "3. Failed and killed dispatches rolled back; replay reserved each slot exactly once.\n";

    // 4. Disconnected credentials block only that destination, with a reason.
    Accounts::disconnect($brand, $account);
    $race($day(3, 7));
    $unique();
    checkDrill($states(3) === ['reserved', 'reserved'], 'Other destinations must continue');
    $third = DB::table('occurrence_deliveries')->whereIn('occurrence_id', $slots(3)->pluck('id'))->get();
    checkDrill($third->where('channel', 'api')->pluck('state')->all() === ['blocked', 'blocked'], 'Disconnected account must block');
    checkDrill($third->where('channel', 'api')->every(fn ($d) => str_contains($d->reason, 'disconnected')), 'Disconnect reason missing');
    checkDrill($third->where('channel', 'export')->pluck('state')->all() === ['export_ready', 'export_ready'], 'Manual export must continue');
    echo "4. Disconnected account: API deliveries blocked with a reason, manual export continues.\n";

    // 5. A paused schedule shows why; releases that pass while paused or offline are never backfilled.
    $version = (int) DB::table('template_schedules')->value('version');
    Scheduling::update($brand, $schedule, ['action' => 'pause', 'version' => $version, 'reason' => 'Drill pause']);
    $race($day(4, 7));
    checkDrill($states(4) === ['held', 'held'] && $slots(4)->pluck('reason')->unique()->all() === ['Drill pause'], 'Paused slots must carry the pause reason');
    checkDrill(Calendar::read($brand)['schedules'][0]->pause_reason === 'Drill pause', 'Calendar must show the pause reason');
    $deliveries = DB::table('occurrence_deliveries')->count();
    $events = DB::table('studio_events')->where('action', 'schedule.reserved')->count();
    Scheduling::update($brand, $schedule, ['action' => 'resume', 'version' => $version + 1]);
    // Offline until day 6 at 21:00: days 4 to 6 have passed.
    $race($day(6, 21));
    $unique();
    checkDrill($states(4) === ['skipped', 'skipped'], 'Passed releases must be skipped');
    checkDrill($slots(4)->every(fn ($s) => str_contains($s->reason, 'not backfilled')), 'Missed reason missing');
    checkDrill($slots(5)->isEmpty() && $slots(6)->isEmpty(), 'No occurrence may be created for a past release');
    checkDrill(DB::table('occurrence_deliveries')->count() === $deliveries && DB::table('studio_events')->where('action', 'schedule.reserved')->count() === $events, 'A missed release was backfilled');
    checkDrill($states(7) === ['pending', 'pending'], 'Future slots continue');
    echo "5. Pause reason visible; missed releases skipped, none backfilled or created late.\n";
} finally {
    if ($source) {
        Research::remove(DB::table('research_sources')->find($source));
    }
    DB::purge('pgsql');
    if (is_file($env['APP_CONFIG_CACHE'])) {
        unlink($env['APP_CONFIG_CACHE']);
    }
    $admin->exec("DROP DATABASE $name WITH (FORCE)");
}
