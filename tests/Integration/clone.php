<?php

// PLAN2-04 PostgreSQL drill for clone_requests, clone_attempts and source_permissions on a disposable
// local cluster. Separate processes race to insert one Idempotency-Key, claim one attempt lease and
// recover one expired attempt. A real queue worker then runs an attempt to needs_input, a stale worker
// is fenced out, and deleting the source keeps the request for audit.
use App\Jobs\References\AnalyzeClone;
use App\Services\OwnerProvisioner;
use App\Services\RemoteReference;
use App\Services\Research;
use Illuminate\Database\UniqueConstraintViolationException;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Artisan;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Symfony\Component\Process\Process;

require __DIR__.'/support.php';
chdir(dirname(__DIR__, 2));

/** Records a request the way CloneController::store does: permission, request, attempt and job in one transaction. */
function cloneRequest(object $brand, string $key, ?string $source): string
{
    return DB::transaction(function () use ($brand, $key, $source) {
        $permission = (string) Str::uuid();
        $user = DB::table('workspace_members')->where('workspace_id', $brand->workspace_id)->value('user_id');
        DB::table('source_permissions')->insert(['id' => $permission, 'workspace_id' => $brand->workspace_id, 'brand_id' => $brand->id, 'user_id' => $user,
            'source_id' => $source, 'basis' => 'owner', 'mode' => 'formula', 'uses' => '[]', 'allow_external_analysis' => false, 'provenance' => 'owner',
            'expires_on' => today()->addDays(3)->toDateString(), 'created_at' => now(), 'updated_at' => now()]);
        $id = (string) Str::uuid();
        DB::table('clone_requests')->insert(['id' => $id, 'workspace_id' => $brand->workspace_id, 'brand_id' => $brand->id, 'user_id' => $user,
            'request_key' => $key, 'digest' => str_repeat('a', 64), 'source_id' => $source, 'permission_id' => $permission,
            'intent' => json_encode(['title' => 'Drill', 'kind' => 'Local MP4', 'platform' => 'Other', 'expires_on' => today()->addDays(3)->toDateString(), 'permission' => ['allow_external_analysis' => false]]),
            'state' => 'queued', 'stage' => 'retrieve', 'attempt' => 1, 'next_attempt_at' => now()->addSeconds(AnalyzeClone::QUEUED_SECONDS), 'created_at' => now(), 'updated_at' => now()]);
        AnalyzeClone::enqueue($id, 1);

        return $id;
    });
}

if (in_array($argv[1] ?? '', ['insert', 'claim', 'recover'], true)) {
    bootDrill([]);
    usleep(max(0, (int) getenv('DRILL_AT') - (int) (microtime(true) * 1000)) * 1000);
    echo match ($argv[1]) {
        'insert' => (function () {
            try {
                cloneRequest(DB::table('brands')->first(), 'same-key', null);

                return 'inserted';
            } catch (UniqueConstraintViolationException) {
                return 'duplicate';
            }
        })(),
        'claim' => (new AnalyzeClone($argv[2], (int) $argv[3]))->claim() ? 'claimed' : 'refused',
        'recover' => 'recovered '.AnalyzeClone::recover(),
    };
    exit(0);
}

$name = drillName();
$config = pgConnection($name);
$env = ['APP_ENV' => 'testing', 'APP_KEY' => 'base64:'.base64_encode(random_bytes(32)),
    'APP_CONFIG_CACHE' => getcwd()."/storage/app/private/$name.config.php", 'CACHE_STORE' => 'array',
    'QUEUE_CONNECTION' => 'database', 'DB_CONNECTION' => 'pgsql', 'DB_URL' => '', 'DB_HOST' => $config['host'],
    'DB_PORT' => (string) $config['port'], 'DB_DATABASE' => $name, 'DB_USERNAME' => $config['username'], 'DB_PASSWORD' => '', 'OUTBOUND_PAUSED' => 'false'];
$admin = pgServer()['admin'];
$admin->exec("CREATE DATABASE $name TEMPLATE template0");
$clip = null;
$source = null;
try {
    bootDrill($env);
    checkDrill(Artisan::call('migrate', ['--force' => true]) === 0, Artisan::output());
    OwnerProvisioner::create('Owner', 'owner@example.test', Str::random(32));
    $brand = DB::table('brands')->sole();
    $spawn = function (array $commands) use ($env) {
        $at = (string) ((int) (microtime(true) * 1000) + 1500);
        $processes = array_map(fn ($args) => new Process([PHP_BINARY, __FILE__, ...$args], getcwd(), [...$env, 'DRILL_AT' => $at]), $commands);
        array_map(fn (Process $p) => $p->start(), $processes);
        $out = array_map(fn (Process $p) => $p->wait() === 0 ? trim($p->getOutput()) : throw new RuntimeException($p->getErrorOutput()), $processes);
        sort($out);

        return $out;
    };

    // 1. Schema: unique keys and indexes from plan2 section 4 exist in PostgreSQL.
    $indexes = DB::table('pg_indexes')->whereIn('tablename', ['clone_requests', 'clone_attempts', 'research_sources', 'source_permissions'])->pluck('indexdef')->implode("\n");
    foreach (['UNIQUE INDEX clone_intent ON public.clone_requests USING btree (brand_id, user_id, request_key)', 'clone_attempts_pkey ON public.clone_attempts USING btree (request_id, attempt)',
        'ON public.clone_requests USING btree (state, next_attempt_at)', 'ON public.research_sources USING btree (brand_id, digest)'] as $expected) {
        checkDrill(str_contains($indexes, $expected), "Missing index: $expected");
    }
    $onDelete = DB::selectOne("SELECT confdeltype FROM pg_constraint WHERE conrelid = 'clone_requests'::regclass AND conname = 'clone_requests_source_id_foreign'")->confdeltype;
    checkDrill($onDelete === 'n', 'clone_requests.source_id must be ON DELETE SET NULL');

    // 2. Six processes submit the same Idempotency-Key at once: one request, one attempt, one job.
    DB::table('jobs')->delete();
    $inserts = $spawn(array_fill(0, 6, ['insert']));
    checkDrill($inserts === ['duplicate', 'duplicate', 'duplicate', 'duplicate', 'duplicate', 'inserted'], 'Inserts: '.implode(',', $inserts));
    checkDrill(DB::table('clone_requests')->count() === 1 && DB::table('clone_attempts')->count() === 1 && DB::table('jobs')->count() === 1 && DB::table('source_permissions')->count() === 1, 'Duplicate rows after the race');
    $raced = DB::table('clone_requests')->value('id');

    // 3. Five workers claim the same attempt at once: one lease.
    $claims = $spawn(array_fill(0, 5, ['claim', $raced, '1']));
    checkDrill($claims === ['claimed', 'refused', 'refused', 'refused', 'refused'], 'Claims: '.implode(',', $claims));

    // 4. The lease expires. Four recovery sweeps race: exactly one new attempt.
    DB::table('clone_requests')->where('id', $raced)->update(['next_attempt_at' => now()->subSecond()]);
    DB::table('clone_attempts')->where('request_id', $raced)->update(['lease_expires_at' => now()->subSecond()]);
    $sweeps = $spawn(array_fill(0, 4, ['recover']));
    checkDrill($sweeps === ['recovered 0', 'recovered 0', 'recovered 0', 'recovered 1'], 'Sweeps: '.implode(',', $sweeps));
    checkDrill(DB::table('clone_requests')->where('id', $raced)->value('attempt') == 2
        && DB::table('clone_attempts')->where('request_id', $raced)->orderBy('attempt')->pluck('state')->all() === ['abandoned', 'queued'], 'Recovery did not start attempt 2');
    checkDrill(! (new AnalyzeClone($raced, 1))->claim(), 'A stale attempt was claimed after recovery');
    DB::table('clone_requests')->where('id', $raced)->update(['state' => 'cancelled', 'next_attempt_at' => null]);

    // 5. A real queue worker runs an uploaded reference to needs_input. The stale worker cannot attach evidence.
    $clip = getcwd().'/storage/app/private/'.$name.'.mp4';
    (new Process(['ffmpeg', '-loglevel', 'error', '-f', 'lavfi', '-i', 'color=s=48x64:r=10:d=2', '-c:v', 'libx264', '-movflags', '+faststart', $clip]))->mustRun();
    $user = DB::table('workspace_members')->value('user_id');
    $source = Research::record($brand, $user, ['title' => 'Drill', 'platform' => 'Other', 'method' => 'upload', 'purpose' => 'analysis', 'provenance' => 'owner',
        'observed_on' => today()->toDateString(), 'expires_on' => today()->addDays(3)->toDateString(), 'authorized' => true, 'clip' => new UploadedFile($clip, 'drill.mp4', 'video/mp4', null, true)]);
    DB::table('jobs')->delete();
    $flow = cloneRequest($brand, 'flow-key', $source);
    $stale = new AnalyzeClone($flow, 1);
    checkDrill($stale->claim(), 'First claim failed');
    DB::table('clone_requests')->where('id', $flow)->update(['next_attempt_at' => now()->subSecond()]);
    checkDrill(AnalyzeClone::recover() === 1, 'Expired lease not recovered');
    DB::table('jobs')->where('payload', 'like', '%"attempt";i:1;%')->delete();
    (new Process([PHP_BINARY, 'artisan', 'queue:work', '--queue=analysis', '--stop-when-empty'], getcwd(), $env))->setTimeout(120)->mustRun();
    $row = DB::table('clone_requests')->find($flow);
    checkDrill($row->state === 'needs_input' && (int) $row->attempt === 2 && (json_decode((string) $row->evidence, true)['audio']['status'] ?? null) === 'absent', "Worker left state $row->state attempt $row->attempt");
    checkDrill(! $stale->transition('needs_input', 'analyze', ['evidence' => '{"forged":true}']), 'Stale attempt attached evidence');
    $stale->handle(new RemoteReference);
    checkDrill(! str_contains(DB::table('clone_requests')->where('id', $flow)->value('evidence'), 'forged'), 'Stale evidence stored');
    checkDrill(DB::table('research_sources')->count() === 1, 'Duplicate source');

    // 6. Deleting the source (revocation) cancels pending work and keeps the request, its attempts and audit link.
    Research::remove(DB::table('research_sources')->find($source));
    $source = null;
    $row = DB::table('clone_requests')->find($flow);
    checkDrill($row && $row->state === 'cancelled' && $row->error_code === 'rights_revoked' && $row->source_id === null
        && DB::table('clone_attempts')->where('request_id', $flow)->count() === 2 && DB::table('source_permissions')->where('id', $row->permission_id)->whereNotNull('revoked_at')->exists(), 'Revocation lost the request');

    echo "PASS PostgreSQL clone. Unique (brand, owner, request key), (request, attempt), (state, next_attempt_at) and (brand, digest) present; source FK sets null. 6 simultaneous submits with one key stored 1 request, 1 attempt, 1 job. 5 simultaneous claims issued 1 lease. 4 racing sweeps recovered 1 expired attempt; stale attempt refused. Queue worker finished attempt 2 at needs_input; stale worker fenced out; one source. Revocation cancelled the request and kept it for audit.\n";
} finally {
    if ($source) {
        Research::remove(DB::table('research_sources')->find($source));
    }
    if ($clip && is_file($clip)) {
        unlink($clip);
    }
    DB::purge('pgsql');
    if (is_file($env['APP_CONFIG_CACHE'])) {
        unlink($env['APP_CONFIG_CACHE']);
    }
    $admin->exec("DROP DATABASE $name WITH (FORCE)");
}
