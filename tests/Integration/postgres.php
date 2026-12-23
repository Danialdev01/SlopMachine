<?php

// Local-only transfer drill. The caller cannot supply a database name.
use App\Console\Commands\TransferDatabase;
use App\Jobs\RunWorkflowStep;
use App\Services\Catalogue;
use App\Services\Cuts;
use App\Services\Films\Films;
use App\Services\Learning;
use App\Services\MediaLibrary;
use App\Services\Metrics;
use App\Services\OwnerProvisioner;
use App\Services\PlanTemplates;
use App\Services\Probe;
use App\Services\Projects;
use App\Services\ProjectScripts;
use App\Services\ReferenceAnalysis;
use App\Services\ReferenceTemplates;
use App\Services\RenderJobs;
use App\Services\Research;
use App\Services\Roles;
use App\Services\Scheduling;
use App\Services\Spend;
use App\Services\Storyboards;
use App\Services\Templates\Families;
use App\Services\Topics;
use App\Services\Workflow;
use Illuminate\Contracts\Console\Kernel;
use Illuminate\Support\Facades\Artisan;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\Crypt;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;

require __DIR__.'/support.php';

['host' => $host, 'port' => $port, 'user' => $user, 'admin' => $admin] = pgServer();
$app = require __DIR__.'/../../bootstrap/app.php';
checkDrill(! $app->configurationIsCached(), 'Use a checkout without cached configuration.');
$app->make(Kernel::class)->bootstrap();
// Let PHP exit nonzero on uncaught exceptions in this standalone drill.
restore_exception_handler();
$test = drillName();
$restore = $test.'_restore';
config([
    'database.default' => 'drill',
    'database.connections.drill' => ['driver' => 'sqlite', 'database' => ':memory:', 'foreign_key_constraints' => true],
    'database.connections.destination' => pgConnection($test),
    'database.connections.restored' => pgConnection($restore),
    'cache.default' => 'database',
    'cache.stores.database.connection' => 'drill',
    'cache.stores.database.lock_connection' => 'drill',
    'queue.default' => 'database',
    'queue.connections.database.connection' => 'drill',
    'studio.workflow.queue_limit' => 1,
]);
$tables = ['users', 'roles', 'workspaces', 'workspace_members', 'brands', 'drafts'];
$rows = fn ($connection, $table) => $connection->table($table)->orderBy('id')
    ->get()->map(fn ($row) => (array) $row)->all();
$created = [];
$dump = storage_path("app/private/$test.dump");
umask(0077);
try {
    foreach ([$test, $restore] as $name) {
        $admin->exec("CREATE DATABASE $name TEMPLATE template0");
        $created[] = $name;
    }
    foreach (['drill', 'destination'] as $db) {
        checkDrill(Artisan::call('migrate', ['--database' => $db, '--force' => true]) === 0, Artisan::output());
    }
    DB::setDefaultConnection('drill');
    foreach (['First', 'Second'] as $name) {
        OwnerProvisioner::create($name, "$name@example.test", Str::random(32));
    }
    $brands = DB::table('brands')->orderBy('id')->get();
    foreach ([$brands[0], $brands[1], null] as $brand) {
        DB::table('drafts')->insert([
            'studio_id' => (string) Str::uuid(), 'title' => 'Oyen', 'platform' => 'YouTube',
            'format' => 'AI Pet Comedy', 'workspace_id' => $brand?->workspace_id, 'brand_id' => $brand?->id,
        ]);
    }
    $promotion = Projects::promote($brands[0], 1, 1, 500, 'no_dialogue');
    Storyboards::save($brands[0], $promotion['project_id'], 1, 0, [[
        'start_ms' => 0, 'end_ms' => 12000, 'transition' => 'cut', 'overlap_ms' => 0,
        'action' => 'Flip roti', 'camera' => 'Wide', 'lighting' => 'Warm', 'sound' => 'Sizzle',
        'character_version' => 'oyen.v1', 'constraints' => ['Green apron'],
    ]]);
    // Populate every remaining application table, including queue and session state.
    DB::table('draft_claims')->insert(['id' => (string) Str::uuid(), 'studio_id' => (string) Str::uuid(), 'expires_at' => now()->addMinutes(15)]);
    DB::table('studio_events')->insert([
        ['trace_id' => (string) Str::uuid(), 'user_id' => 1, 'workspace_id' => $brands[0]->workspace_id, 'brand_id' => $brands[0]->id, 'action' => 'login', 'target' => null, 'result' => 'success'],
        ['trace_id' => (string) Str::uuid(), 'user_id' => null, 'workspace_id' => null, 'brand_id' => null, 'action' => 'login', 'target' => 'email:0123456789abcdef', 'result' => 'failed'],
    ]);
    DB::table('sessions')->insert(['id' => Str::random(40), 'user_id' => 1, 'payload' => base64_encode('a:0:{}'), 'last_activity' => time()]);
    DB::table('password_reset_tokens')->insert(['email' => 'first@example.test', 'token' => hash('sha256', 'x'), 'created_at' => now()]);
    DB::table('job_batches')->insert(['id' => (string) Str::uuid(), 'name' => 'drill', 'total_jobs' => 0, 'pending_jobs' => 0, 'failed_jobs' => 0, 'failed_job_ids' => '[]', 'created_at' => time()]);
    DB::table('failed_jobs')->insert(['uuid' => (string) Str::uuid(), 'connection' => 'database', 'queue' => 'probes', 'payload' => '{}', 'exception' => 'Drill']);
    Probe::claim(Probe::start($brands[0]->id));
    $run = Workflow::start($brands[0]->id, 'studio.check', 'drill-1', [], (string) Str::uuid());
    Workflow::start($brands[1]->id, 'studio.outbound-check', 'drill-2');
    $step = DB::table('workflow_steps')->where('run_id', $run->id)->where('position', 0)->value('id');
    checkDrill(Workflow::complete($step, Workflow::claim($step), Workflow::perform($step)), 'Workflow step not accepted');
    // Phase 2: a paid fixture brief with ceilings, decisions, reservations, ledger and briefs.
    Catalogue::sync();
    DB::transaction(function () use ($brands) {
        Spend::setControls($brands[0]->workspace_id, ['paid_enabled' => true]);
        Spend::setCap($brands[0], 'workspace', 2000, 1, (string) Str::uuid());
    });
    $paid = Workflow::start($brands[0]->id, Roles::WORKFLOW, 'drill-brief',
        [...Roles::freeze($brands[0], 'oyen-roti-canai', 'fixture-priced', null), 'project_id' => $promotion['project_id']], (string) Str::uuid());
    foreach (array_keys(Catalogue::ROLES) as $node) {
        Spend::authorize($paid, $node, 400, 1, (string) Str::uuid());
    }
    while ($next = DB::table('workflow_steps')->where('run_id', $paid->id)->where('state', 'queued')->orderBy('position')->value('id')) {
        (new RunWorkflowStep($next))->handle();
    }
    checkDrill(DB::table('workflow_runs')->where('id', $paid->id)->value('state') === 'completed', 'Paid fixture brief incomplete');
    ProjectScripts::save($brands[0], $promotion['project_id'], [
        'revision' => 1, 'brief_id' => DB::table('briefs')->where('run_id', $paid->id)->sole()->id,
        'hook_id' => 'h1', 'hook_text' => 'Oyen flips roti', 'reason' => 'Immediate action',
    ], 1);
    MediaLibrary::issue($promotion['project_id'], 1, [
        'kind' => 'reference', 'source_ref' => 'transfer-test', 'rights_ref' => 'owned', 'permitted_use' => 'reference', 'cleared' => true,
        'mime' => 'image/png', 'bytes' => 100, 'width' => 16, 'height' => 16, 'digest' => hash('sha256', 'fixture'),
    ]);
    RenderJobs::submit(['schema' => 'render.v1', 'workspace' => $brands[0]->workspace_id, 'project' => $promotion['project_id'],
        'scene' => Storyboards::read($brands[0], $promotion['project_id'])->scenes[0]->id, 'attempt' => (string) Str::uuid(),
        'trace' => (string) Str::uuid(), 'fence' => 1, 'inputs' => [], 'limits' => RenderJobs::MAX]);
    Cuts::authorize($brands[0], $promotion['project_id'], ['script_id' => DB::table('script_versions')->sole()->id], 1, (string) Str::uuid());
    $reference = Research::record($brands[0], 1, ['title' => 'Owned example', 'method' => 'notes', 'platform' => 'Other', 'notes' => 'Opening action', 'purpose' => 'analysis', 'provenance' => 'Owner', 'observed_on' => today()->toDateString(), 'expires_on' => today()->addDays(2)->toDateString()]);
    $analysis = ReferenceAnalysis::analyze($brands[0], 1, $reference, ['narrative' => ['premise' => 'A calm worker meets chaos',
        'character' => 'A dog waiter', 'action' => 'takes an odd order', 'location' => 'a café', 'payoff' => 'serves an empty cup']]);
    $templateRow = ReferenceTemplates::create($brands[0], 1, $analysis, ['hook' => 'Start mid-task', 'audience' => 'Pet comedy viewers',
        'format' => 'AI Pet Comedy', 'platform' => 'TikTok', 'beats' => ['Calm', 'Escalation', 'Payoff'],
        'parameters' => ['duration_ms' => [10000, 15000], 'shots' => [3, 5], 'hook_ms' => [0, 1500]]]);
    // Phase 5: a bound channel with encrypted tokens, a release intent and its single attempt.
    $cut = DB::table('fixture_cuts')->sole()->id;
    $account = (string) Str::uuid();
    DB::table('oauth_states')->insert(['id' => (string) Str::uuid(), 'state_hash' => hash('sha256', 'drill'), 'user_id' => 1, 'workspace_id' => $brands[0]->workspace_id,
        'brand_id' => $brands[0]->id, 'session_hash' => hash('sha256', 'nonce'), 'platform' => 'youtube', 'redirect_uri' => 'https://studio.test/v1/accounts/youtube/callback',
        'verifier' => Crypt::encryptString(Str::random(64)), 'expires_at' => now()->addMinutes(10), 'consumed_at' => now(), 'outcome' => 'pending_confirmation', 'created_at' => now()]);
    DB::table('social_accounts')->insert(['id' => $account, 'workspace_id' => $brands[0]->workspace_id, 'brand_id' => $brands[0]->id, 'platform' => 'youtube',
        'external_id' => 'UCsimOyenStudio000000001', 'title' => 'Oyen Studio (simulated)', 'handle' => '@oyenstudio-sim', 'state' => 'connected', 'user_id' => 1, 'created_at' => now(), 'updated_at' => now()]);
    DB::table('account_connections')->insert(['id' => (string) Str::uuid(), 'workspace_id' => $brands[0]->workspace_id, 'brand_id' => $brands[0]->id, 'account_id' => $account,
        'platform' => 'youtube', 'state' => 'active', 'channel_id' => 'UCsimOyenStudio000000001', 'channel_title' => 'Oyen Studio (simulated)', 'scopes' => json_encode(config('studio.publishing.youtube.scopes')),
        'access_token' => Crypt::encryptString('fake-access'), 'refresh_token' => Crypt::encryptString('fake-refresh'), 'key_version' => 1, 'expires_at' => now()->addHour(), 'user_id' => 1, 'created_at' => now(), 'updated_at' => now()]);
    // Plan 2: template family, private asset, preview attempt, quote, clone request, topic and a scheduled slot with one delivery intent.
    $revision = $templateRow['id'];
    PlanTemplates::register($brands[0], $revision, ['name' => 'Drill format']);
    DB::table('reference_templates')->where('id', $revision)->update(['status' => 'approved']);
    DB::table('template_families')->where('working_id', $revision)->update(['approved_id' => $revision, 'stage' => 'ready']);
    // PLAN2-12: a duplicated family and its Idempotency-Key record.
    Families::duplicate($brands[0], 1, $revision, 'Drill copy', 'drill-duplicate-key');
    $scope = ['workspace_id' => $brands[0]->workspace_id, 'brand_id' => $brands[0]->id];
    DB::table('plan_assets')->insert($scope + ['id' => (string) Str::uuid(), 'revision_id' => $revision, 'mime' => 'image/png', 'digest' => str_repeat('a', 64), 'created_at' => now()]);
    DB::table('plan_render_attempts')->insert($scope + ['id' => (string) Str::uuid(), 'revision_id' => $revision, 'request_key' => str_repeat('b', 64), 'scope' => 'full', 'state' => 'queued', 'manifest' => '{}', 'fence' => (string) Str::uuid(), 'created_at' => now(), 'updated_at' => now()]);
    DB::table('production_quotes')->insert($scope + ['id' => (string) Str::uuid(), 'user_id' => 1, 'revision_id' => $revision, 'revision_digest' => str_repeat('c', 64), 'request_key' => str_repeat('d', 64), 'operation' => 'cover', 'provider' => 'owner_handoff', 'max_minor' => 0, 'currency' => 'MYR', 'expires_at' => now()->addHour(), 'created_at' => now(), 'updated_at' => now()]);
    $clone = (string) Str::uuid();
    $permission = (string) Str::uuid();
    DB::table('source_permissions')->insert($scope + ['id' => $permission, 'user_id' => 1, 'source_id' => $reference, 'basis' => 'licensed', 'mode' => 'reconstruction', 'uses' => '["footage","voice"]', 'evidence_ref' => 'Licence drill-1', 'allow_external_analysis' => false, 'provenance' => 'licensed Licence drill-1', 'expires_on' => today()->addDays(3)->toDateString(), 'created_at' => now(), 'updated_at' => now()]);
    DB::table('clone_requests')->insert($scope + ['id' => $clone, 'user_id' => 1, 'request_key' => 'drill', 'digest' => str_repeat('e', 64), 'source_id' => $reference, 'permission_id' => $permission, 'mode' => 'reconstruction', 'intent' => '{}', 'state' => 'queued', 'stage' => 'retrieve', 'attempt' => 1, 'created_at' => now(), 'updated_at' => now()]);
    DB::table('clone_attempts')->insert(['request_id' => $clone, 'attempt' => 1, 'state' => 'running', 'lease_token' => str_repeat('f', 40), 'lease_expires_at' => now()->addMinute(), 'created_at' => now(), 'updated_at' => now()]);
    $profile = (string) Str::uuid();
    DB::table('studio_connections')->insert(['id' => $profile, 'brand_id' => $brands[0]->id, 'platform' => 'tiktok', 'label' => 'TikTok MY', 'created_at' => now(), 'updated_at' => now()]);
    DB::table('planner_probes')->insert($scope + ['connection_id' => $profile, 'status' => 'unsupported', 'capabilities' => '{"text":false,"vision":false}', 'checked_at' => now(), 'created_at' => now(), 'updated_at' => now()]);
    config(['studio.topics.hosts' => ['news.example']]);
    Topics::source($brands[0], 'rss', 'Drill feed', 'https://news.example/feed');
    Topics::ingest($brands[0], null, [['title' => 'Why ice floats', 'language' => 'en']], 'owner');
    $schedule = Scheduling::create($brands[0], 1, $revision, ['name' => 'Drill schedule', 'timezone' => 'Asia/Kuala_Lumpur', 'generate_at' => '00:01', 'publish_slots' => ['23:59'], 'weekdays' => [1, 2, 3, 4, 5, 6, 7], 'daily_count' => 1, 'mode' => 'review', 'targets' => [['account_id' => $account], ['profile_id' => $profile]]]);
    Scheduling::materialize(DB::table('template_schedules')->find($schedule), now(), 3);
    DB::table('schedule_occurrences')->where('schedule_id', $schedule)->orderBy('due_at')->limit(1)->update(['due_at' => now()->subMinute()]);
    $dispatched = Scheduling::dispatch();
    checkDrill(in_array('reserved', $dispatched, true), 'Scheduled slot was not reserved: '.json_encode($dispatched).' '.json_encode(DB::table('schedule_occurrences')->pluck('reason')));
    $publication = (string) Str::uuid();
    DB::table('publications')->insert(['id' => $publication, 'workspace_id' => $brands[0]->workspace_id, 'brand_id' => $brands[0]->id, 'project_id' => $promotion['project_id'],
        'cut_id' => $cut, 'platform' => 'youtube', 'route' => 'youtube', 'account_id' => $account, 'intent_key' => 'drill-release', 'request_digest' => hash('sha256', 'r'),
        'master_digest' => hash('sha256', 'm'), 'cover_digest' => hash('sha256', 'c'), 'metadata_revision' => 1, 'title' => 'Oyen', 'description' => 'Drill', 'audience' => 'not_made_for_kids',
        'privacy' => 'private', 'disclosure' => 'synthetic', 'disclosure_notes' => 'Animated', 'state' => 'processing', 'external_id' => 'AbCdEfGhIj0', 'user_id' => 1,
        'trace_id' => (string) Str::uuid(), 'created_at' => now(), 'updated_at' => now()]);
    DB::table('publication_attempts')->insert(['id' => (string) Str::uuid(), 'publication_id' => $publication, 'ordinal' => 1, 'state' => 'accepted', 'approval_digest' => hash('sha256', 'a'),
        'upload_session' => Crypt::encryptString('https://upload.youtube.invalid/upload/youtube/v3/videos?upload_id=x'), 'external_id' => 'AbCdEfGhIj0', 'evidence' => 'upload_response',
        'trace_id' => (string) Str::uuid(), 'created_at' => now(), 'updated_at' => now()]);
    // Phases 6 and 7: an owner-reported report with observations and checkpoints, a frozen experiment, one assignment,
    // the first strategy version and a recommendation. Synthetic figures only.
    $confirmed = (string) Str::uuid();
    DB::table('publications')->insert([...(array) DB::table('publications')->find($publication), 'id' => $confirmed, 'intent_key' => 'drill-confirmed', 'state' => 'confirmed',
        'external_id' => 'ZyXwVuTsRq9', 'external_channel' => 'UCsimOyenStudio000000001', 'actual_visibility' => 'private', 'published_at' => now()->subDays(8)->startOfMinute(),
        'verification' => 'owner_checked_studio', 'confirmed_at' => now()]);
    $published = now()->subDays(8)->startOfMinute();
    $report = Metrics::record($brands[0], $confirmed, ['video_id' => 'ZyXwVuTsRq9', 'channel_id' => 'UCsimOyenStudio000000001', 'period_start' => $published->toIso8601String(),
        'period_end' => $published->copy()->addMinutes(10110)->toIso8601String(), 'observed_at' => $published->copy()->addMinutes(10110)->toIso8601String(), 'requested_minutes' => 10080,
        'provenance' => 'Synthetic drill fixture', 'metrics' => ['starts' => 1200, 'shares' => 24, 'qualifying_views' => null]], 'owner_reported', 1, (string) Str::uuid());
    checkDrill(! $report['duplicate'] && DB::table('metric_checkpoints')->where('publication_id', $confirmed)->count() === count(Metrics::CHECKPOINTS), 'Metric report or schedule missing');
    $experiment = Learning::register($brands[0], ['key' => 'E1', 'question' => 'Does an action-first opening raise the share rate?', 'variants' => ['A' => 'Introduction first', 'B' => 'Action first'],
        'primary_metric' => 'share_rate', 'account_id' => $account, 'duration_min_ms' => 10000, 'duration_max_ms' => 15000, 'matching' => ['Same template'], 'observation_minutes' => 10080,
        'min_effect_bp' => 10, 'cost_ceiling_minor' => 5000, 'currency' => 'MYR', 'stop_rules' => ['Rights issue'], 'decision_on' => today()->addDays(30)->toDateString()], 1, (string) Str::uuid());
    checkDrill(json_decode($experiment->baseline, true)['count'] === 1, 'Baseline missing the drill report');
    $draft = DB::table('drafts')->insertGetId(['studio_id' => (string) Str::uuid(), 'title' => 'Fresh drill episode', 'format' => 'AI Pet Comedy', 'platform' => 'YouTube',
        'workspace_id' => $brands[0]->workspace_id, 'brand_id' => $brands[0]->id, 'updated_at' => now()]);
    $fresh = Projects::promote($brands[0], $draft, 1, 0, 'no_dialogue')['project_id'];
    checkDrill(! Learning::assign($brands[0], $experiment->id, $fresh, 1, (string) Str::uuid())['replayed'], 'Assignment replayed');
    $strategy = Learning::current($brands[0], (string) Str::uuid());
    DB::table('recommendations')->insert(['id' => (string) Str::uuid(), 'workspace_id' => $brands[0]->workspace_id, 'brand_id' => $brands[0]->id, 'experiment_id' => $experiment->id,
        'evidence' => json_encode(['experiments' => [$experiment->id], 'assignments' => [], 'reports' => [$report['id']]]), 'effect' => json_encode(['status' => 'exploratory']),
        'proposed_change' => 'Open on the action', 'audience' => 'Drill audience', 'alternative' => 'Posting slot', 'confidence' => 'low', 'review_on' => today()->addDays(14)->toDateString(),
        'rollback_version_id' => $strategy->id, 'state' => 'proposed', 'user_id' => 1, 'trace_id' => (string) Str::uuid(), 'created_at' => now(), 'updated_at' => now()]);
    // Plan 2 refinement, orchestration, delivery evidence and recommendations. One synthetic row each, for the transfer copy.
    $occurrence = DB::table('schedule_occurrences')->where('schedule_id', $schedule)->whereNotNull('topic_id')->first();
    $delivery = DB::table('occurrence_deliveries')->where('occurrence_id', $occurrence->id)->value('id');
    $family = DB::table('reference_templates')->where('id', $revision)->value('family_id');
    $job = DB::table('plan_render_attempts')->value('id');
    $now = ['created_at' => now(), 'updated_at' => now()];
    $once = fn (string $table, array $row) => DB::table($table)->exists() || DB::table($table)->insert($row);
    $once('refinement_sessions', $scope + $now + ['id' => $session = (string) Str::uuid(), 'family_id' => $family, 'user_id' => 1, 'opened_on_id' => $revision, 'base_id' => $revision, 'state' => 'open']);
    $once('refinement_turns', $scope + $now + ['id' => (string) Str::uuid(), 'session_id' => $session, 'client_turn_id' => (string) Str::uuid(), 'user_id' => 1, 'kind' => 'direct',
        'base_id' => $revision, 'base_digest' => str_repeat('a', 64), 'request_digest' => str_repeat('b', 64), 'patch' => '[]', 'patch_digest' => str_repeat('c', 64),
        'spec_digest' => str_repeat('d', 64), 'changes' => '[]', 'scenes' => '[]', 'notes' => '[]', 'state' => 'proposed']);
    $once('template_reviews', $scope + ['id' => (string) Str::uuid(), 'user_id' => 1, 'revision_id' => $revision, 'job_id' => $job, 'revision_digest' => str_repeat('a', 64),
        'sample_digest' => str_repeat('b', 64), 'rights' => '{}', 'qa' => '{}', 'created_at' => now()]);
    $once('template_sample_feedback', ['id' => (string) Str::uuid(), 'brand_id' => $brands[0]->id, 'user_id' => 1, 'job_id' => $job, 'message' => 'Drill feedback', 'created_at' => now()]);
    $once('template_narration_assets', $scope + ['id' => (string) Str::uuid(), 'narration_key' => str_repeat('e', 64), 'sha256' => str_repeat('f', 64), 'bytes' => 1, 'job_id' => $job, 'created_at' => now()]);
    $once('topic_runs', $scope + $now + ['id' => (string) Str::uuid(), 'user_id' => 1, 'kind' => 'ai', 'language' => 'en', 'request_key' => str_repeat('a', 64), 'digest' => str_repeat('b', 64), 'state' => 'queued', 'attempts' => 0]);
    $once('episodes', $scope + $now + ['id' => (string) Str::uuid(), 'occurrence_id' => $occurrence->id, 'topic_id' => $occurrence->topic_id, 'project_id' => $promotion['project_id'],
        'family_id' => $family, 'revision_id' => $revision, 'language' => 'en', 'style' => 'faceless', 'state' => 'draft', 'script' => '{}', 'review' => '{}', 'metadata' => '{}', 'qa' => '{}']);
    $episode = DB::table('episodes')->value('id');
    $once('delivery_callbacks', $scope + ['id' => (string) Str::uuid(), 'delivery_id' => $delivery, 'event_id' => 'drill-event', 'digest' => str_repeat('a', 64), 'status' => 'processing', 'outcome' => 'applied', 'occurred_at' => now(), 'created_at' => now()]);
    $once('delivery_readiness', $scope + ['id' => (string) Str::uuid(), 'platform' => 'youtube', 'mode' => 'simulated', 'state' => 'available', 'checked_at' => now()]);
    $once('delivery_reports', $scope + ['id' => (string) Str::uuid(), 'delivery_id' => $delivery, 'episode_id' => $episode, 'occurrence_id' => $occurrence->id, 'family_id' => $family,
        'revision_id' => $revision, 'topic_id' => $occurrence->topic_id, 'platform' => 'youtube', 'source' => 'simulated', 'simulated' => true, 'provenance' => 'Synthetic drill fixture',
        'published_at' => now()->subDay(), 'observed_at' => now(), 'age_minutes' => 1440, 'metrics' => '{"views":1}', 'payload_digest' => str_repeat('a', 64), 'trace_id' => (string) Str::uuid(), 'created_at' => now()]);
    $once('template_recommendations', $scope + $now + ['id' => $recommendation = (string) Str::uuid(), 'family_id' => $family, 'base_revision_id' => $revision, 'dimension' => 'posting_time',
        'metric' => 'views', 'change' => '{}', 'rationale' => 'Drill rationale', 'evidence' => '{}', 'sample_size' => 2, 'state' => 'proposed', 'seed' => str_repeat('a', 32), 'user_id' => 1, 'trace_id' => (string) Str::uuid()]);
    $once('template_experiment_assignments', $scope + ['id' => (string) Str::uuid(), 'recommendation_id' => $recommendation, 'occurrence_id' => $occurrence->id, 'pair' => 1, 'arm' => 'A',
        'revision_id' => $revision, 'state' => 'assigned', 'assigned_at' => now()]);
    $once('service_usage', $scope + $now + ['id' => (string) Str::uuid(), 'service' => 'elevenlabs', 'unit' => 'characters', 'operation_key' => 'drill', 'reserved' => 10, 'used' => 10, 'state' => 'settled']);
    $once('voice_takes', $scope + ['id' => (string) Str::uuid(), 'take_key' => str_repeat('a', 64), 'sha256' => str_repeat('b', 64), 'voice_id' => 'drill', 'model_id' => 'drill', 'characters' => 10, 'created_at' => now()]);
    DB::table('studio_connections')->update(['settings' => '{"voice_id":"drill","model":"x"}']);
    DB::table('topic_candidates')->update(['invented' => '["A made-up cafe"]']);
    DB::table('plan_render_attempts')->update(['runner' => 'modal']);
    $film = Films::save($brands[0], null, ['title' => 'Roti', 'description' => 'A café', 'language' => 'ms', 'seconds' => 30,
        'writer' => 'manual', 'model' => null, 'links' => [], 'template' => 'animated_3d'], []);
    DB::table('film_jobs')->insert($now + ['id' => (string) Str::uuid(), 'film_id' => $film, 'version' => 0,
        'kind' => 'preview', 'input' => '{}', 'state' => 'cancelled']);
    DB::table('film_timings')->insert(['timing_key' => 'preview', 'seconds' => 15, 'created_at' => now()]);
    Cache::put('drill', 'disposable', 60);
    $source = DB::connection('drill');
    $empty = array_filter(TransferDatabase::TABLES, fn ($t) => ! $source->table($t)->exists());
    checkDrill($empty === [], 'Drill left tables empty: '.implode(', ', $empty));

    $expected = [];
    foreach ($tables as $table) {
        $expected[$table] = $rows($source, $table);
    }
    foreach ($expected['users'] as $index => $userRow) {
        $expected['users'][$index]['is_active'] = (bool) $userRow['is_active'];
    }
    $pg = DB::connection('destination');
    $pg->table('workspaces')->insert(['id' => (string) Str::uuid(), 'name' => 'Occupied']);
    checkDrill(Artisan::call('studio:transfer', ['source' => 'drill', 'target' => 'destination']) === 1
        && str_contains($refused = Artisan::output(), 'Refusing to overwrite'), 'Transfer accepted a non-empty target: '.($refused ?? ''));
    $pg->table('workspaces')->delete();
    checkDrill(Artisan::call('studio:transfer', ['source' => 'drill', 'target' => 'drill']) === 1, 'Transfer accepted the same database');
    $code = Artisan::call('studio:transfer', ['source' => 'drill', 'target' => 'destination']);
    $report = Artisan::output();
    checkDrill($code === 0, $report);
    checkDrill(substr_count($report, ' match ') === 3 * count(TransferDatabase::TABLES), $report);
    checkDrill(! $pg->table('cache')->exists(), 'Disposable cache was copied');

    $verify = function ($db) use ($rows, $expected) {
        foreach ($expected as $table => $records) {
            checkDrill($rows($db, $table) === $records, "Row or ID mismatch in $table");
        }
    };
    $verify($pg);
    try {
        $pg->table('drafts')->where('id', 1)->update(['brand_id' => $brands[1]->id]);
        throw new RuntimeException('Cross-workspace update accepted');
    } catch (PDOException $e) {
        checkDrill($e->getCode() === '23503', 'Unexpected FK failure');
    }
    $second = new PDO("pgsql:host=$host;port=$port;dbname=$test", $user);
    $pg->transaction(function () use ($pg, $second) {
        $pg->table('drafts')->where('id', 1)->lockForUpdate()->sole();
        try {
            $second->query('SELECT id FROM drafts WHERE id = 1 FOR UPDATE NOWAIT');
            throw new RuntimeException('Competing lock accepted');
        } catch (PDOException $e) {
            checkDrill($e->getCode() === '55P03', 'Unexpected lock failure');
        }
    });
    checkDrill($second->query('SELECT id FROM drafts WHERE id = 1 FOR UPDATE NOWAIT')->fetchColumn() === 1, 'Lock did not release');

    pgCopy($test, $restore, $dump);
    $restored = DB::connection('restored');
    $verify($restored);
    checkDrill(Artisan::call('studio:transfer', ['source' => 'drill', 'target' => 'restored', '--compare' => true]) === 0, Artisan::output());
    foreach (['users', 'drafts', 'studio_events', 'jobs', 'failed_jobs', 'workflow_dispatches'] as $table) {
        $max = $restored->table($table)->max('id');
        $next = $restored->table($table)->insertGetId(match ($table) {
            'users' => ['name' => 'Next', 'email' => 'next@example.test', 'password' => 'x'],
            'drafts' => ['studio_id' => (string) Str::uuid(), 'title' => 'Next', 'format' => 'AI Pet Comedy', 'platform' => 'YouTube'],
            'studio_events' => ['trace_id' => (string) Str::uuid(), 'action' => 'drill'],
            'jobs' => ['queue' => 'drill', 'payload' => '{}', 'attempts' => 0, 'available_at' => time(), 'created_at' => time()],
            'failed_jobs' => ['uuid' => (string) Str::uuid(), 'connection' => 'drill', 'queue' => 'drill', 'payload' => '{}', 'exception' => 'Drill'],
            'workflow_dispatches' => ['step_id' => $step, 'queue' => 'drill', 'available_at' => now()],
        });
        checkDrill($next === $max + 1, "Sequence collision in $table");
    }
    // Reverse path for rollback: PostgreSQL into a new, empty SQLite database.
    config(['database.connections.back' => ['driver' => 'sqlite', 'database' => ':memory:', 'foreign_key_constraints' => true]]);
    checkDrill(Artisan::call('migrate', ['--database' => 'back', '--force' => true]) === 0, Artisan::output());
    $code = Artisan::call('studio:transfer', ['source' => 'destination', 'target' => 'back']);
    checkDrill($code === 0, Artisan::output());
    $counts = collect(TransferDatabase::TABLES)->mapWithKeys(fn ($t) => [$t => $source->table($t)->count()]);
    echo 'PASS SQLite → PostgreSQL → restore. '.count($counts).' tables, '.$counts->sum()." rows. IDs, counts, content, FK, competing locks and sequences verified. Reverse transfer into SQLite verified. Non-empty target refused. Cache skipped.\n";
} finally {
    unset($second);
    DB::purge('destination');
    DB::purge('restored');
    if (is_file($dump)) {
        unlink($dump);
    }
    foreach (array_reverse($created) as $name) {
        $admin->exec("DROP DATABASE $name WITH (FORCE)");
    }
}
