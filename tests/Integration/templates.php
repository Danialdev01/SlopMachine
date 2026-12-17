<?php

// PLAN2-12 PostgreSQL drill for template families on a disposable local cluster. Separate processes
// race to restore from one base revision (exactly one appends, the rest get a stale-base conflict),
// replay one Idempotency-Key (one version), duplicate with one key (one family) and archive (one
// pause). Revoking the source then removes access while version rows, operations and audit stay.
use App\Services\OwnerProvisioner;
use App\Services\PlanTemplates;
use App\Services\ReferenceAnalysis;
use App\Services\ReferenceTemplates;
use App\Services\Research;
use App\Services\Templates\Families;
use App\Services\Templates\Library;
use Illuminate\Support\Facades\Artisan;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Symfony\Component\HttpKernel\Exception\HttpException;
use Symfony\Component\Process\Process;

require __DIR__.'/support.php';
chdir(dirname(__DIR__, 2));

if (in_array($argv[1] ?? '', ['restore', 'duplicate', 'archive'], true)) {
    bootDrill([]);
    $brand = DB::table('brands')->first();
    $user = (int) DB::table('workspace_members')->value('user_id');
    usleep(max(0, (int) getenv('DRILL_AT') - (int) (microtime(true) * 1000)) * 1000);
    try {
        echo match ($argv[1]) {
            'restore' => (function () use ($brand, $user, $argv) {
                $result = Families::restore($brand, $user, $argv[2], $argv[3], $argv[4]);

                return isset($result['conflict']) ? 'conflict' : ($result['replayed'] ? 'replayed '.$result['id'] : 'restored '.$result['id']);
            })(),
            'duplicate' => (function () use ($brand, $user, $argv) {
                $result = Families::duplicate($brand, $user, $argv[2], null, $argv[3]);

                return ($result['replayed'] ? 'replayed ' : 'duplicated ').$result['family_id'];
            })(),
            'archive' => Families::archive($brand, $argv[2])['replayed'] ? 'converged' : 'archived',
        };
    } catch (HttpException $e) {
        echo 'http '.$e->getStatusCode();
    }
    exit(0);
}

$name = drillName();
$config = pgConnection($name);
$env = ['APP_ENV' => 'testing', 'APP_KEY' => 'base64:'.base64_encode(random_bytes(32)),
    'APP_CONFIG_CACHE' => getcwd()."/storage/app/private/$name.config.php", 'CACHE_STORE' => 'array',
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
    $spawn = function (array $commands) use ($env) {
        $at = (string) ((int) (microtime(true) * 1000) + 1500);
        $processes = array_map(fn ($args) => new Process([PHP_BINARY, __FILE__, ...$args], getcwd(), [...$env, 'DRILL_AT' => $at]), $commands);
        array_map(fn (Process $p) => $p->start(), $processes);
        $out = array_map(fn (Process $p) => $p->wait() === 0 ? trim($p->getOutput()) : throw new RuntimeException($p->getErrorOutput()), $processes);
        sort($out);

        return $out;
    };
    $versions = fn (string $family) => DB::table('reference_templates')->where('family_id', $family)->count();

    // 1. Schema: unique (brand, family, version) and the operation key exist in PostgreSQL.
    $indexes = DB::table('pg_indexes')->whereIn('tablename', ['reference_templates', 'template_operations', 'template_families'])->pluck('indexdef')->implode("\n");
    foreach (['UNIQUE INDEX template_version_scope ON public.reference_templates USING btree (brand_id, family_id, version)',
        'UNIQUE INDEX template_operation_key ON public.template_operations USING btree (brand_id, request_key)',
        'ON public.template_families USING btree (brand_id, source_id)'] as $expected) {
        checkDrill(str_contains($indexes, $expected), "Missing index: $expected");
    }

    // A family with v1 (analysis) and v2 (second authored version), working on v2.
    $source = Research::record($brand, $user, ['title' => 'Reference clip drill', 'platform' => 'YouTube', 'purpose' => 'analysis', 'method' => 'notes', 'notes' => 'Owner notes',
        'provenance' => 'Owner', 'observed_on' => today()->toDateString(), 'expires_on' => today()->addMonth()->toDateString()]);
    $analysis = ReferenceAnalysis::analyze($brand, $user, $source, ['narrative' => ['premise' => 'A teacher explains density', 'character' => 'teacher',
        'action' => 'drops ice into a jar', 'location' => 'kitchen', 'payoff' => 'the ice floats']]);
    $input = ['hook' => 'Open on frost patterns', 'audience' => 'Curious adults', 'format' => 'AI Pet Comedy', 'platform' => 'YouTube',
        'beats' => ['Question', 'Demonstrate', 'Answer'], 'parameters' => ['duration_ms' => [30000, 45000], 'shots' => [3, 6], 'hook_ms' => [200, 1600]]];
    $v1 = ReferenceTemplates::create($brand, $user, $analysis, $input);
    PlanTemplates::register($brand, $v1['id'], ['name' => 'Frost drill']);
    $v2 = ReferenceTemplates::create($brand, $user, $analysis, [...$input, 'family_id' => $v1['family_id'], 'hook' => 'Open on a frosted window close-up']);
    PlanTemplates::register($brand, $v2['id'], ['name' => 'Frost drill']);
    $family = $v1['family_id'];
    checkDrill($versions($family) === 2 && DB::table('template_families')->find($family)->working_id === $v2['id'], 'Fixture family not at v2');

    // 2. Six processes restore v1 from the same base v2 with different keys: one version, five conflicts.
    $restores = $spawn(array_map(fn ($i) => ['restore', $v1['id'], $v2['id'], "edit-$i"], range(1, 6)));
    $won = array_values(array_filter($restores, fn ($r) => str_starts_with($r, 'restored ')));
    checkDrill(count($won) === 1 && count(array_filter($restores, fn ($r) => $r === 'conflict')) === 5, 'Restores: '.implode(',', $restores));
    $v3 = substr($won[0], 9);
    checkDrill($versions($family) === 3 && DB::table('template_families')->find($family)->working_id === $v3, 'Concurrent edits appended more than one version');
    checkDrill(DB::table('template_specs')->find($v3)->digest === DB::table('template_specs')->find($v1['id'])->digest, 'Restored spec differs from v1');

    // 3. Four processes replay one Idempotency-Key from the new base: one version, three replays of it.
    $replays = $spawn(array_fill(0, 4, ['restore', $v2['id'], $v3, 'same-key']));
    $ids = array_unique(array_map(fn ($r) => substr($r, strpos($r, ' ') + 1), $replays));
    checkDrill(count(array_filter($replays, fn ($r) => str_starts_with($r, 'restored '))) === 1 && count($ids) === 1 && $versions($family) === 4, 'Replays: '.implode(',', $replays));

    // 4. Three processes duplicate with one key: one new family.
    $copies = $spawn(array_fill(0, 3, ['duplicate', $v1['id'], 'copy-key']));
    checkDrill(count(array_unique(array_map(fn ($r) => substr($r, strpos($r, ' ') + 1), $copies))) === 1
        && count(array_filter($copies, fn ($r) => str_starts_with($r, 'duplicated '))) === 1 && DB::table('template_families')->count() === 2, 'Duplicates: '.implode(',', $copies));

    // 5. An approved revision with an active schedule. Four processes archive: one archive, one pause.
    DB::table('reference_templates')->where('id', $v2['id'])->update(['status' => 'approved']);
    DB::table('template_families')->where('id', $family)->update(['approved_id' => $v2['id']]);
    $schedule = (string) Str::uuid();
    DB::table('template_schedules')->insert(['id' => $schedule, 'workspace_id' => $brand->workspace_id, 'brand_id' => $brand->id, 'revision_id' => $v2['id'], 'user_id' => $user,
        'name' => 'Drill', 'timezone' => 'Asia/Kuala_Lumpur', 'generate_at' => '06:00', 'publish_slots' => '["12:00"]', 'weekdays' => '[1]', 'daily_count' => 1,
        'topic_policy' => '{}', 'mode' => 'review', 'state' => 'active', 'created_at' => now(), 'updated_at' => now()]);
    checkDrill(in_array('scheduled', collect(Library::page($brand, Library::filters([]))['families'])->firstWhere('id', $family)['views'], true), 'Family not in Scheduled');
    $archives = $spawn(array_fill(0, 4, ['archive', $v2['id']]));
    checkDrill($archives === ['archived', 'converged', 'converged', 'converged'], 'Archives: '.implode(',', $archives));
    checkDrill(DB::table('template_schedules')->find($schedule)->state === 'paused', 'Schedule not paused');
    checkDrill(Library::page($brand, Library::filters(['view' => 'archived']))['counts']['archived'] === 1, 'Archived view count');

    // 6. Revocation removes access for both families; version rows, operations and audit remain.
    DB::table('studio_events')->insert(['trace_id' => (string) Str::uuid(), 'user_id' => $user, 'workspace_id' => $brand->workspace_id, 'brand_id' => $brand->id,
        'action' => 'template.restore', 'target' => $v3, 'revision' => 3, 'affected' => 1, 'result' => 'success']);
    $rows = DB::table('reference_templates')->count();
    Research::remove(DB::table('research_sources')->find($source));
    $source = null;
    $denied = 0;
    foreach ([$v1['id'], $v3] as $id) {
        try {
            Families::history($brand, $id);
        } catch (HttpException $e) {
            $denied += $e->getStatusCode() === 404 ? 1 : 0;
        }
    }
    checkDrill($denied === 2 && DB::table('template_families')->whereNull('revoked_at')->count() === 0, 'Revoked families still reachable');
    checkDrill(DB::table('reference_templates')->count() === $rows && DB::table('reference_templates')->where('status', '!=', 'revoked')->count() === 0
        && DB::table('template_operations')->count() === 3 && DB::table('studio_events')->where('target', $v3)->exists() && DB::table('reference_templates')->where('id', $v3)->exists(), 'Audit history lost');
    $all = Library::page($brand, Library::filters([]));
    checkDrill($all['counts']['all'] === 2 && collect($all['families'])->every(fn ($c) => $c['revoked'] && $c['actions'] === []), 'Library still offers revoked families');

    echo "PASS PostgreSQL templates. Unique (brand, family, version), (brand, operation key) and (brand, source) present. 6 simultaneous restores from one base appended 1 version and returned 5 stale-base conflicts; the restored spec equals v1. 4 simultaneous replays of one Idempotency-Key appended 1 version. 3 simultaneous duplicates with one key created 1 family. 4 simultaneous archives archived once and paused 1 schedule. Revocation made both families unreachable while version rows, operations and audit events remained.\n";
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
