<?php

// PLAN2-13/15 PostgreSQL drill on a disposable local cluster. Separate processes race to propose one
// client turn (one turn), accept competing proposals from one base (one revision, the rest stale-base
// conflicts) and approve the tested revision with different and identical Idempotency-Keys (one
// approval, one review row, one pointer move). An older revision's active schedule stays pinned.
use App\Services\OwnerProvisioner;
use App\Services\PlanAssets;
use App\Services\PlanTemplates;
use App\Services\ReferenceAnalysis;
use App\Services\ReferenceTemplates;
use App\Services\Research;
use App\Services\Templates\Approval;
use App\Services\Templates\TemplateRefinement;
use Illuminate\Support\Facades\Artisan;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\File;
use Illuminate\Support\Str;
use Symfony\Component\HttpKernel\Exception\HttpException;
use Symfony\Component\Process\Process;

require __DIR__.'/support.php';
chdir(dirname(__DIR__, 2));

if (in_array($argv[1] ?? '', ['propose', 'accept', 'approve'], true)) {
    bootDrill([]);
    config(['filesystems.disks.local.root' => getenv('DRILL_STORAGE')]);
    $brand = DB::table('brands')->first();
    $user = (int) DB::table('workspace_members')->value('user_id');
    usleep(max(0, (int) getenv('DRILL_AT') - (int) (microtime(true) * 1000)) * 1000);
    try {
        echo match ($argv[1]) {
            'propose' => (function () use ($brand, $user, $argv) {
                $r = TemplateRefinement::propose($brand, $user, $argv[2], ['client_turn_id' => $argv[3], 'base_digest' => $argv[4], 'message' => $argv[5]]);

                return ($r['replayed'] ? 'replayed ' : 'proposed ').$r['turn']['id'];
            })(),
            'accept' => (function () use ($brand, $user, $argv) {
                $r = TemplateRefinement::accept($brand, $user, $argv[2], $argv[3], $argv[4]);

                return isset($r['conflict']) ? 'conflict' : ($r['replayed'] ? 'replayed ' : 'accepted ').$r['id'];
            })(),
            'approve' => (function () use ($brand, $user, $argv) {
                $r = Approval::approve($brand, $user, $argv[2], $argv[3], $argv[4], $argv[5]);

                return ($r['replayed'] ? 'replayed ' : 'approved ').$r['id'];
            })(),
        };
    } catch (HttpException $e) {
        echo 'http '.$e->getStatusCode();
    }
    exit(0);
}

$name = drillName();
$config = pgConnection($name);
$storage = getcwd()."/storage/app/private/$name-files";
mkdir($storage, 0700, true);
$env = ['APP_ENV' => 'testing', 'APP_KEY' => 'base64:'.base64_encode(random_bytes(32)),
    'APP_CONFIG_CACHE' => getcwd()."/storage/app/private/$name.config.php", 'CACHE_STORE' => 'array',
    'QUEUE_CONNECTION' => 'sync', 'DB_CONNECTION' => 'pgsql', 'DB_URL' => '', 'DB_HOST' => $config['host'],
    'DB_PORT' => (string) $config['port'], 'DB_DATABASE' => $name, 'DB_USERNAME' => $config['username'], 'DB_PASSWORD' => '',
    'OUTBOUND_PAUSED' => 'false', 'DRILL_STORAGE' => $storage];
$admin = pgServer()['admin'];
$admin->exec("CREATE DATABASE $name TEMPLATE template0");
try {
    bootDrill($env);
    config(['filesystems.disks.local.root' => $storage]);
    checkDrill(Artisan::call('migrate', ['--force' => true]) === 0, Artisan::output());
    OwnerProvisioner::create('Owner', 'owner@example.test', Str::random(32));
    $brand = DB::table('brands')->sole();
    $user = (int) DB::table('workspace_members')->value('user_id');
    $spawn = function (array $commands) use ($env) {
        $at = (string) ((int) (microtime(true) * 1000) + 1500);
        $processes = array_map(fn ($args) => new Process([PHP_BINARY, __FILE__, ...$args], getcwd(), [...$env, 'DRILL_AT' => $at]), $commands);
        array_map(fn (Process $p) => $p->start(), $processes);
        $out = array_map(fn (Process $p) => $p->wait() === 0 ? trim($p->getOutput()) : throw new RuntimeException($p->getErrorOutput()), $processes);
        sort($out);

        return $out;
    };
    $indexes = DB::table('pg_indexes')->whereIn('tablename', ['refinement_turns', 'template_reviews', 'template_narration_assets'])->pluck('indexdef')->implode("\n");
    foreach (['UNIQUE INDEX refinement_turn_client ON public.refinement_turns USING btree (session_id, client_turn_id)',
        'UNIQUE INDEX template_reviews_revision_id_unique ON public.template_reviews USING btree (revision_id)',
        'UNIQUE INDEX template_narration_key ON public.template_narration_assets USING btree (brand_id, narration_key)'] as $expected) {
        checkDrill(str_contains($indexes, $expected), "Missing index: $expected");
    }

    // Family at v1, approved, with an active schedule pinned to it.
    $source = Research::record($brand, $user, ['title' => 'Reference clip drill', 'platform' => 'YouTube', 'purpose' => 'analysis', 'method' => 'notes', 'notes' => 'Owner notes',
        'provenance' => 'Owner', 'observed_on' => today()->toDateString(), 'expires_on' => today()->addMonth()->toDateString()]);
    $analysis = ReferenceAnalysis::analyze($brand, $user, $source, ['narrative' => ['premise' => 'A teacher explains density', 'character' => 'teacher',
        'action' => 'drops ice into a jar', 'location' => 'kitchen', 'payoff' => 'the ice floats']]);
    $v1 = ReferenceTemplates::create($brand, $user, $analysis, ['hook' => 'Open on frost patterns', 'audience' => 'Curious adults', 'format' => 'AI Pet Comedy', 'platform' => 'YouTube',
        'beats' => ['Question', 'Demonstrate', 'Answer'], 'parameters' => ['duration_ms' => [30000, 45000], 'shots' => [3, 6], 'hook_ms' => [200, 1600]]]);
    PlanTemplates::register($brand, $v1['id'], ['name' => 'Frost drill']);
    $family = $v1['family_id'];
    DB::table('reference_templates')->where('id', $v1['id'])->update(['status' => 'approved']);
    DB::table('template_families')->where('id', $family)->update(['approved_id' => $v1['id'], 'stage' => 'ready']);
    $schedule = (string) Str::uuid();
    DB::table('template_schedules')->insert(['id' => $schedule, 'workspace_id' => $brand->workspace_id, 'brand_id' => $brand->id, 'revision_id' => $v1['id'], 'user_id' => $user,
        'name' => 'Drill', 'timezone' => 'Asia/Kuala_Lumpur', 'generate_at' => '06:00', 'publish_slots' => '["12:00"]', 'weekdays' => '[1]', 'daily_count' => 1,
        'topic_policy' => '{}', 'mode' => 'review', 'state' => 'active', 'created_at' => now(), 'updated_at' => now()]);
    $digest = PlanTemplates::read($brand, $v1['id'])['digest'];

    // 1. Five processes send the same client turn: one turn is recorded, four replay it.
    $turnId = (string) Str::uuid();
    $proposals = $spawn(array_fill(0, 5, ['propose', $v1['id'], $turnId, $digest, 'Rename scene 2 to "Show the cause"']));
    $ids = array_unique(array_map(fn ($r) => substr($r, strpos($r, ' ') + 1), $proposals));
    checkDrill(count($ids) === 1 && count(array_filter($proposals, fn ($r) => str_starts_with($r, 'proposed '))) === 1
        && DB::table('refinement_turns')->count() === 1 && DB::table('refinement_sessions')->count() === 1, 'Proposals: '.implode(',', $proposals));

    // 2. Four competing proposals from v1, accepted at once: one revision, three stale-base conflicts.
    $turns = [reset($ids)];
    foreach (['Use a fade transition', 'Captions at the top, one line', 'Make it 30 to 45 seconds and no music'] as $message) {
        $turns[] = TemplateRefinement::propose($brand, $user, $v1['id'], ['client_turn_id' => (string) Str::uuid(), 'base_digest' => $digest, 'message' => $message])['turn']['id'];
    }
    $accepts = $spawn(array_map(fn ($t, $i) => ['accept', $v1['id'], $t, "accept-key-$i"], $turns, array_keys($turns)));
    $won = array_values(array_filter($accepts, fn ($r) => str_starts_with($r, 'accepted ')));
    checkDrill(count($won) === 1 && count(array_filter($accepts, fn ($r) => $r === 'conflict' || $r === 'http 409')) === 3, 'Accepts: '.implode(',', $accepts));
    $v2 = substr($won[0], 9);
    checkDrill(DB::table('reference_templates')->where('family_id', $family)->count() === 2 && DB::table('template_families')->find($family)->working_id === $v2, 'Concurrent accepts appended more than one revision');
    checkDrill(DB::table('refinement_turns')->where('state', 'accepted')->count() === 1 && DB::table('refinement_turns')->where('state', 'proposed')->count() === 0, 'Turn states not settled');

    // 3. v2 passes originality review and has a complete QA sample.
    DB::table('reference_templates')->where('id', $v2)->update(['status' => 'approved', 'originality' => json_encode(['passed' => true, 'findings' => []]),
        'review' => json_encode(['decision' => 'approve', 'permitted_use' => 'new_original_project'])]);
    $tmp = "$storage/fixture";
    File::makeDirectory($tmp, 0700, true);
    (new Process(['ffmpeg', '-nostdin', '-v', 'error', '-f', 'lavfi', '-i', 'testsrc2=size=540x960:rate=30', '-t', '1', '-threads', '1', '-pix_fmt', 'yuv420p', "$tmp/s.mp4", '-frames:v', '1', '-threads', '1', "$tmp/c.png"]))->mustRun();
    $v2Digest = PlanTemplates::read($brand, $v2)['digest'];
    $job = (string) Str::uuid();
    $fence = (string) Str::uuid();
    DB::table('plan_render_attempts')->insert(['id' => $job, 'revision_id' => $v2, 'workspace_id' => $brand->workspace_id, 'brand_id' => $brand->id, 'scope' => 'full', 'state' => 'succeeded',
        'manifest' => json_encode(['topic' => 'Ice clouds', 'digest' => $v2Digest]), 'request_key' => hash('sha256', $job), 'fence' => $fence,
        'asset_id' => PlanAssets::store($brand, $v2, "$tmp/s.mp4"), 'cover_id' => PlanAssets::store($brand, $v2, "$tmp/c.png"),
        'report' => json_encode(['qa' => true, 'width' => 540, 'height' => 960, 'frames' => 30, 'digest' => $v2Digest, 'fence' => $fence,
            'video' => hash_file('sha256', "$tmp/s.mp4"), 'cover' => hash_file('sha256', "$tmp/c.png")]), 'created_at' => now(), 'updated_at' => now()]);

    // 4. Five processes approve with different keys and three with one shared key: one approval.
    $approvals = $spawn([...array_map(fn ($i) => ['approve', $v2, $job, $v2Digest, "approve-key-$i"], range(1, 5)), ...array_fill(0, 3, ['approve', $v2, $job, $v2Digest, 'approve-shared'])]);
    $approved = array_filter($approvals, fn ($r) => str_starts_with($r, 'approved '));
    checkDrill(count($approved) === 1 && count(array_filter($approvals, fn ($r) => $r === 'http 409' || $r === "replayed $v2")) === 7, 'Approvals: '.implode(',', $approvals));
    $row = DB::table('template_families')->find($family);
    checkDrill($row->approved_id === $v2 && DB::table('template_reviews')->count() === 1 && DB::table('template_operations')->where('operation', 'approve')->count() === 1, 'Approval not committed exactly once');
    checkDrill(DB::table('template_schedules')->find($schedule)->revision_id === $v1['id'] && DB::table('template_schedules')->find($schedule)->state === 'active', 'Older schedule was migrated');
    // The cover job ran after commit in the winning process; the sample stayed byte-identical.
    $review = DB::table('template_reviews')->sole();
    checkDrill($row->cover_id !== null && $review->sample_digest === hash_file('sha256', "$tmp/s.mp4"), 'Cover or sample changed');

    echo 'PASS PostgreSQL refinement. Unique (session, client_turn_id), template_reviews(revision_id) and (brand, narration_key) present. 5 simultaneous sends of one client turn recorded 1 turn; '
        .'4 simultaneous accepts of competing proposals from one base appended 1 revision with 3 stale-base conflicts; 8 simultaneous approvals (5 keys + 1 shared key x3) committed 1 approval, '
        ."1 review row and 1 pointer move, the older revision's active schedule stayed pinned and active, and the automatic cover ran once after commit.\n";
} finally {
    DB::purge('pgsql');
    if (is_file($env['APP_CONFIG_CACHE'])) {
        unlink($env['APP_CONFIG_CACHE']);
    }
    $admin->exec("DROP DATABASE $name WITH (FORCE)");
    (new Process(['rm', '-rf', '--', $storage]))->run();
}
