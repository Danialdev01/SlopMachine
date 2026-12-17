<?php

namespace Tests\Feature;

use App\Jobs\RunWorkflowStep;
use App\Models\User;
use App\Providers\FakeMedia\FakeProvider;
use App\Providers\FakeMedia\Fixture;
use App\Providers\FakeMedia\Guarded;
use App\Providers\FakeMedia\Provider;
use App\Services\Catalogue;
use App\Services\Gateway;
use App\Services\OwnerProvisioner;
use App\Services\Spend;
use App\Services\Workflow;
use App\Support\StepWait;
use Illuminate\Database\QueryException;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Crypt;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Queue;
use Illuminate\Support\Str;
use Inertia\Testing\AssertableInertia as Assert;
use Tests\TestCase;

/** P2.02–P2.08 against the deterministic fake provider. All money is simulated. */
final class GenerationTest extends TestCase
{
    use RefreshDatabase;

    private object $brand;

    private User $owner;

    protected function setUp(): void
    {
        parent::setUp();
        $this->withoutVite();
        OwnerProvisioner::create('Owner', 'owner@example.test', 'fixture-password');
        $this->brand = DB::table('brands')->sole();
        $this->owner = User::sole();
        $this->actingAs($this->owner);
    }

    private function fixture(Fixture $fixture): FakeProvider
    {
        $fake = new FakeProvider($fixture);
        $this->app->instance(Provider::class, new Guarded($fake));

        return $fake;
    }

    private function start(array $extra = [], int $status = 202): array
    {
        return $this->postJson('/v1/runs', ['request_key' => 'key-'.Str::random(12), 'brief' => 'oyen-roti-canai', ...$extra])
            ->assertStatus($status)->json('run') ?? [];
    }

    private function runState(string $id): array
    {
        return $this->getJson("/v1/runs/$id")->assertOk()->json('run');
    }

    private function brief(string $run): object
    {
        return DB::table('briefs')->where('run_id', $run)->sole();
    }

    /** Run queued notifications in order, as a worker would. */
    private function drain(): void
    {
        while ($step = DB::table('workflow_steps')->where('state', 'queued')->where('ready_at', '<=', now())->orderBy('created_at')->value('id')) {
            (new RunWorkflowStep($step))->handle();
        }
    }

    private function paid(string $cap = '5.00'): void
    {
        $this->patchJson('/v1/controls', ['paid_enabled' => true])->assertOk();
        $this->putJson('/v1/budget', ['cap' => $cap])->assertOk();
    }

    private function approve(string $run, string $node, int $max = 400): void
    {
        $this->postJson("/v1/runs/$run/decisions", ['decision' => 'approve', 'node' => $node, 'max_minor' => $max])->assertOk();
    }

    public function test_fixture_brief_passes_three_roles_with_frozen_revisions_and_full_provenance(): void
    {
        Queue::fake();
        $key = 'key-frozen-001';
        $run = $this->postJson('/v1/runs', ['request_key' => $key, 'brief' => 'oyen-roti-canai', 'project_id' => null])
            ->assertStatus(202)->assertJsonPath('replayed', false)->json('run');
        $this->assertNull($run['project_id']);
        // The same key and payload returns the same run. A changed payload conflicts.
        $this->postJson('/v1/runs', ['request_key' => $key, 'brief' => 'oyen-roti-canai'])
            ->assertStatus(202)->assertJsonPath('run.id', $run['id'])->assertJsonPath('replayed', true);
        $this->postJson('/v1/runs', ['request_key' => $key, 'brief' => 'oyen-roti-canai', 'model' => 'fixture-priced'])
            ->assertStatus(409)->assertJsonPath('code', 'idempotency_conflict');
        $this->postJson('/v1/runs', ['request_key' => 'key-project-1', 'brief' => 'oyen-roti-canai', 'project_id' => (string) Str::uuid()])
            ->assertStatus(422)->assertJsonValidationErrors('project_id');
        $this->assertDatabaseCount('workflow_runs', 1);
        $this->assertSame(['success', 'duplicate', 'conflict', 'invalid'],
            DB::table('studio_events')->where('action', 'run.start')->orderBy('id')->pluck('result')->all());

        // Changes after dispatch do not reach the running roles.
        $this->patch('/brand', ['name' => 'Renamed', 'locale' => 'en', 'timezone' => 'UTC'])->assertRedirect();
        $this->assertSame(2, DB::table('brands')->value('revision'));
        $template = DB::table('prompt_templates')->where('name', 'scriptwriter')->value('id');
        $prompt = (string) Str::uuid();
        DB::table('prompt_versions')->insert(['id' => $prompt, 'template_id' => $template, 'version' => 2, 'body' => 'Changed',
            'schema_key' => 'script.v1', 'digest' => hash('sha256', 'Changed')]);
        DB::table('agent_versions')->insert(['id' => (string) Str::uuid(), 'agent_id' => DB::table('agents')->where('name', 'scriptwriter')->value('id'),
            'version' => 2, 'prompt_version_id' => $prompt, 'tools' => '[]']);
        $this->drain();

        $this->assertSame('completed', $this->runState($run['id'])['state']);
        $brief = $this->brief($run['id']);
        $this->assertSame(['generated', 'accepted'], [$brief->origin, $brief->state]);
        $envelope = json_decode($brief->envelope, true);
        $provenance = json_decode($brief->provenance, true);
        $this->assertSame('brief.v1', $envelope['schema']);
        $this->assertSame(['workspace' => $this->brand->workspace_id, 'project' => null, 'run' => $run['id']],
            array_intersect_key($envelope, array_flip(['workspace', 'project', 'run'])));
        $this->assertSame(1, $envelope['versions']['brand']);
        $this->assertSame(1, $envelope['versions']['template']);
        $this->assertSame('fixture-1', $envelope['versions']['model']);
        $this->assertSame(1, $provenance['roles']['scriptwriter']['prompt_version']);
        $this->assertSame(['market' => 'MY', 'locale' => 'ms', 'timezone' => 'Asia/Kuala_Lumpur', 'revision' => 1], $provenance['audience']);
        $this->assertNull($provenance['experiment']);
        $this->assertTrue($provenance['simulated']);
        $this->assertCount(3, $envelope['payload']['hooks']);
        $this->assertSame('p1', $envelope['payload']['premise']['selected']);
        $this->assertSame(12000, end($envelope['payload']['shots'])['end_ms']);
        $this->assertSame('fixture:oyen-roti-canai', $envelope['source_ids'][0]);
        $this->assertCount(4, $envelope['source_ids']);
        $roles = DB::table('agent_runs as a')->join('workflow_steps as s', 's.id', '=', 'a.step_id')->where('a.selected', true)
            ->where('a.role', '!=', 'brief_assembler')->orderBy('s.position')->pluck('a.id')->map(fn ($id) => "artifact:$id")->all();
        $this->assertSame($roles, array_slice($envelope['source_ids'], 1));
        $this->assertCount(4, $provenance['outputs']);
        // The free fixture route never reserves or posts money.
        $this->assertDatabaseCount('budget_reservations', 0);
        $this->assertSame(0, (int) DB::table('cost_entries')->sum('amount_minor'));

        // Hidden from another workspace.
        OwnerProvisioner::create('Other', 'other@example.test', 'fixture-password');
        $this->flushSession();
        $this->actingAs(User::where('email', 'other@example.test')->sole());
        $this->getJson("/v1/runs/{$run['id']}")->assertNotFound();
        $this->postJson("/v1/runs/{$run['id']}/cancel")->assertNotFound();
        $this->assertDatabaseHas('studio_events', ['action' => 'run.cancel', 'result' => 'denied', 'target' => $run['id']]);
    }

    public function test_job_payloads_carry_identifiers_only_and_connection_secrets_are_encrypted_references(): void
    {
        Queue::fake();
        $this->start();
        Queue::assertPushed(RunWorkflowStep::class, fn ($job) => array_keys(get_object_vars($job)) === ['step', 'job', 'connection', 'queue', 'delay', 'afterCommit', 'middleware', 'chained', 'chainConnection', 'chainQueue', 'chainCatchCallbacks']
            || ! str_contains(serialize($job), 'secret'));
        $serialized = serialize(Queue::pushedJobs()[RunWorkflowStep::class][0]['job']);
        $this->assertStringNotContainsString('vault', $serialized);
        $this->assertStringNotContainsString('fixture-password', $serialized);
        $id = Catalogue::connect($this->brand->workspace_id, 'fake', 'reference-test', 'vault://studio/provider-key');
        $raw = DB::table('provider_connections')->where('id', $id)->value('secret_ref');
        $this->assertStringNotContainsString('vault://', $raw);
        $this->assertSame('vault://studio/provider-key', Crypt::decryptString($raw));
        $this->assertDatabaseMissing('workflow_runs', ['input' => '%vault%']);
        $this->assertStringNotContainsString('vault', DB::table('workflow_runs')->value('input'));
    }

    public function test_invalid_json_invented_tools_and_duplicate_hooks_are_rejected_with_provenance(): void
    {
        foreach ([
            [Fixture::InvalidJson, 'creative_director', 'INVALID_JSON', 2],
            [Fixture::InventedTool, 'creative_director', 'INVENTED_AUTHORITY', 1],
            [Fixture::DuplicateHooks, 'scriptwriter', 'DUPLICATE_HOOK', 2],
        ] as [$fixture, $role, $code, $passes]) {
            $this->fixture($fixture);
            $run = $this->start();
            $state = $this->runState($run['id']);
            $this->assertSame('failed', $state['state'], $code);
            $this->assertSame('Review the rejection and start a new run', $state['next_action']);
            $brief = $this->brief($run['id']);
            $this->assertSame('rejected', $brief->state);
            $this->assertSame($code, json_decode($brief->error, true)['code']);
            $provenance = json_decode($brief->provenance, true);
            $this->assertSame('fixture:oyen-roti-canai', $provenance['brief']);
            $rejected = collect($provenance['outputs'])->where('role', $role)->values();
            // At most one bounded repair, both passes sharing the original input digest.
            $this->assertCount($passes, $rejected, $code);
            $this->assertCount(1, $rejected->pluck('input_digest')->unique());
            $this->assertSame(['rejected'], $rejected->pluck('state')->unique()->values()->all());
            $this->assertDatabaseHas('workflow_step_attempts', ['state' => 'rejected', 'error_code' => $code]);
        }
    }

    public function test_one_bounded_repair_fixes_a_timeline_gap(): void
    {
        $this->fixture(Fixture::TimelineGap);
        $run = $this->start();
        $this->assertSame('completed', $this->runState($run['id'])['state']);
        $outputs = DB::table('agent_runs')->where('role', 'storyboard_artist')->orderBy('pass')->get();
        $this->assertSame(['rejected', 'accepted'], $outputs->pluck('state')->all());
        $this->assertSame('TIMELINE_GAP', json_decode($outputs[0]->error, true)['code']);
        $this->assertSame(['code' => 'TIMELINE_GAP', 'field' => 'payload.shots[1].start_ms', 'expected' => 2000, 'actual' => 2200, 'retry' => 'repair_once'],
            json_decode($outputs[0]->error, true));
        $this->assertSame($outputs[0]->input_digest, $outputs[1]->input_digest);
        $this->assertNotSame($outputs[0]->call_id, $outputs[1]->call_id);
        $this->assertSame([false, true], $outputs->pluck('selected')->map(fn ($v) => (bool) $v)->all());
    }

    public function test_manual_import_is_validated_exactly_like_a_generated_brief(): void
    {
        $run = $this->start();
        $generated = json_decode($this->brief($run['id'])->envelope, true);
        $paste = ['schema' => 'brief.v1', 'source_ids' => ['fixture:oyen-roti-canai'], 'payload' => $generated['payload']];
        $import = fn (array $doc, string $tool = 'claude') => $this->postJson('/v1/briefs', ['document' => json_encode($doc), 'tool' => $tool]);

        $accepted = $import($paste)->assertCreated()->assertJsonPath('brief.state', 'accepted')->json('brief');
        $this->assertSame(['origin' => 'manual', 'tool' => 'claude', 'simulated' => false, 'unattended' => false],
            array_intersect_key($accepted['provenance'], array_flip(['origin', 'tool', 'simulated', 'unattended'])));
        $this->assertSame(['fixture:oyen-roti-canai'], $accepted['provenance']['source_ids']);

        $gap = $paste;
        $gap['payload']['shots'][1]['start_ms'] = 2200;
        $foreign = (array) DB::table('drafts')->insertGetId(['title' => 'x', 'format' => 'AI Pet Comedy', 'platform' => 'YouTube', 'studio_id' => (string) Str::uuid()]);
        $cases = [
            [$gap, 'TIMELINE_GAP'],
            [[...$paste, 'tools' => ['publish']], 'INVENTED_AUTHORITY'],
            [[...$paste, 'source_ids' => ["draft:{$foreign[0]}"]], 'SOURCE_OUT_OF_SCOPE'],
            [[...$paste, 'workspace' => (string) Str::uuid()], 'BINDING_MISMATCH'],
            [[...$paste, 'source_ids' => []], 'MISSING_PROVENANCE'],
            [['schema' => 'brief.v1', 'source_ids' => ['fixture:oyen-roti-canai'], 'payload' => [...$paste['payload'], 'hooks' => array_slice($paste['payload']['hooks'], 0, 2)]], 'INVALID_COUNT'],
        ];
        foreach ($cases as [$doc, $code]) {
            $import($doc)->assertStatus(422)->assertJsonPath('brief.state', 'rejected')->assertJsonPath('brief.error.code', $code);
        }
        $this->postJson('/v1/briefs', ['document' => '{"schema":"brief.v1",', 'tool' => 'codex'])->assertStatus(422)->assertJsonPath('brief.error.code', 'INVALID_JSON');
        $this->postJson('/v1/briefs', ['document' => '{}', 'tool' => 'browser-session'])->assertStatus(422)->assertJsonValidationErrors('tool');
        $this->assertSame(1 + count($cases) + 1, DB::table('briefs')->where('origin', 'manual')->count());
        $this->assertSame(1, DB::table('briefs')->where('origin', 'manual')->where('state', 'accepted')->count());
        // Rejected briefs plus the refused tool name, which stores nothing.
        $this->assertSame(count($cases) + 2, DB::table('studio_events')->where('action', 'brief.import')->where('result', 'invalid')->count());
        // A draft the brand owns may be cited.
        $own = DB::table('drafts')->insertGetId(['title' => 'Mine', 'format' => 'AI Pet Comedy', 'platform' => 'YouTube',
            'studio_id' => (string) Str::uuid(), 'workspace_id' => $this->brand->workspace_id, 'brand_id' => $this->brand->id]);
        $import([...$paste, 'source_ids' => ["draft:$own"]], 'handwritten')->assertCreated();
    }

    public function test_missing_or_stale_pricing_blocks_paid_work(): void
    {
        Catalogue::sync();
        $this->paid('20');
        $model = DB::table('ai_models')->where('model_key', 'fixture-priced')->value('id');
        DB::table('provider_price_versions')->where('model_id', $model)->update(['reviewed_at' => now()->subDays(91)]);
        $run = $this->start(['model' => 'fixture-priced']);
        $this->approve($run['id'], 'creative_director');
        $state = $this->runState($run['id']);
        $this->assertSame(['waiting', 'price_stale'], [$state['state'], $state['wait_reason']]);
        $this->assertDatabaseCount('provider_calls', 0);
        $this->assertDatabaseCount('budget_reservations', 0);
        // A free fixture route is not paid work and still runs on a stale review.
        DB::table('provider_price_versions')->update(['reviewed_at' => now()->subDays(91)]);
        $this->assertSame('completed', $this->runState($this->start()['id'])['state']);
        // A superseded price blocks the frozen route. Expired pricing blocks new dispatch.
        DB::table('provider_price_versions')->insert(['id' => (string) Str::uuid(), 'model_id' => $model, 'currency' => 'MYR',
            'billing_unit' => 'request', 'unit_price_minor' => '350', 'rounding_increment_minor' => 1, 'max_output_units' => 1,
            'effective_at' => now()->subMinute(), 'reviewed_at' => now(), 'source' => 'Simulated revision']);
        DB::table('workflow_steps')->where('wait_reason', 'price_stale')->update(['state' => 'queued', 'ready_at' => now(), 'wait_reason' => null]);
        Workflow::sweep();
        $this->assertSame('price_changed', $this->runState($run['id'])['wait_reason']);
        DB::table('provider_price_versions')->where('model_id', $model)->update(['expires_at' => now()->subSecond()]);
        $this->postJson('/v1/runs', ['request_key' => 'key-expired-1', 'brief' => 'oyen-roti-canai', 'model' => 'fixture-priced'])
            ->assertStatus(422)->assertJsonValidationErrors('model');
        // Exact decimal bound rounded up to the increment.
        $price = (object) ['unit_price_minor' => '0.035000001', 'max_output_units' => 1000, 'rounding_increment_minor' => 5, 'minimum_charge_minor' => 0];
        $this->assertSame(40, Catalogue::bound($price, 1000));
        $this->assertSame(10, Catalogue::bound((object) [...(array) $price, 'minimum_charge_minor' => 10], 1));
    }

    public function test_live_routes_need_a_documented_route_budget_and_connection_and_can_all_be_disabled(): void
    {
        Catalogue::sync();
        $provider = (string) Str::uuid();
        DB::table('ai_providers')->insert(['id' => $provider, 'name' => 'live-example', 'driver' => 'unreviewed', 'live' => true, 'enabled' => false]);
        foreach ([[null, 'Document the supported route'], ['docs/04-ai/model-providers.md', 'explicit workspace budget']] as [$route, $message]) {
            try {
                Catalogue::enable('live-example', $route, $this->brand->workspace_id);
                $this->fail('Enabled without '.$message);
            } catch (\DomainException $e) {
                $this->assertStringContainsString($message, $e->getMessage());
            }
        }
        $this->putJson('/v1/budget', ['cap' => '10'])->assertOk();
        Catalogue::enable('live-example', 'docs/04-ai/model-providers.md', $this->brand->workspace_id);
        $model = (string) Str::uuid();
        DB::table('ai_models')->insert(['id' => $model, 'provider_id' => $provider, 'model_key' => 'live-1', 'capabilities' => '{}']);
        DB::table('provider_price_versions')->insert(['id' => (string) Str::uuid(), 'model_id' => $model, 'currency' => 'MYR', 'billing_unit' => 'request',
            'unit_price_minor' => '100', 'max_output_units' => 1, 'effective_at' => now()->subDay(), 'reviewed_at' => now(), 'source' => 'Test']);
        // No connection with a secret reference: the route waits and nothing is sent.
        $run = $this->start(['model' => 'live-1']);
        $this->assertSame('connection_missing', $this->runState($run['id'])['wait_reason']);
        Catalogue::connect($this->brand->workspace_id, 'live-example', 'primary', 'vault://unused');
        Workflow::resumeWaiting($this->brand->workspace_id, ['connection_missing']);
        $this->assertSame('driver_unavailable', $this->runState($run['id'])['wait_reason']);
        $this->assertDatabaseCount('provider_calls', 0);

        $this->assertSame(1, Catalogue::disableLive());
        $this->assertSame(0, DB::table('ai_providers')->where('live', true)->where('enabled', true)->count());
        $this->assertSame('completed', $this->runState($this->start()['id'])['state']);
    }

    public function test_paid_attempts_need_the_switch_a_ceiling_and_one_approval_each(): void
    {
        $run = $this->start(['model' => 'fixture-priced'])['id'];
        $this->assertSame('paid_disabled', $this->runState($run)['wait_reason']);
        $this->patchJson('/v1/controls', ['paid_enabled' => true])->assertOk();
        $this->assertSame('no_budget', $this->runState($run)['wait_reason']);
        $this->putJson('/v1/budget', ['cap' => '5.00'])->assertOk()->assertJsonPath('budget.cap_minor', 500);
        $this->assertSame('approval_required', $this->runState($run)['wait_reason']);
        $this->approve($run, 'creative_director');
        $state = $this->runState($run);
        // Reserved RM4, settled RM3, RM1 released: RM2 remains of RM5.
        $this->assertSame(['scriptwriter', 'approval_required'], [$state['stage'], $state['wait_reason']]);
        $this->assertSame(['currency' => 'MYR', 'reserved_minor' => 0, 'settled_minor' => 300, 'remaining_minor' => 200], $state['money']);
        $this->assertDatabaseHas('budget_reservations', ['amount_minor' => 400, 'settled_minor' => 300, 'state' => 'settled']);
        // The second paid attempt needs its own decision and then waits for room.
        $this->approve($run, 'scriptwriter');
        $this->assertSame('budget', $this->runState($run)['wait_reason']);
        $this->assertDatabaseHas('spend_authorizations', ['node' => 'scriptwriter', 'state' => 'granted']);
        $this->putJson('/v1/budget', ['cap' => '20'])->assertOk();
        $this->assertSame(2, DB::table('budget_revisions')->count());
        $this->assertSame('approval_required', $this->runState($run)['wait_reason']);
        $this->approve($run, 'storyboard_artist');
        $state = $this->runState($run);
        $this->assertSame('completed', $state['state']);
        $this->assertSame(['currency' => 'MYR', 'reserved_minor' => 0, 'settled_minor' => 900, 'remaining_minor' => 1100], $state['money']);
        $this->assertSame(3, DB::table('spend_authorizations')->where('state', 'consumed')->count());
        $this->assertEqualsCanonicalizing(['spend.approve' => 3, 'budget.set' => 2, 'paid.enable' => 1],
            DB::table('studio_events')->whereIn('action', ['spend.approve', 'budget.set', 'paid.enable'])->get()->countBy('action')->all());

        // A cheaper route is still a different route and needs its own approval.
        $other = $this->start(['model' => 'fixture-priced'])['id'];
        $this->approve($other, 'creative_director', 400);
        DB::table('workflow_steps')->where('run_id', $other)->update(['state' => 'completed']);
        $runRow = DB::table('workflow_runs')->where('id', $other)->sole();
        Spend::authorize($runRow, 'scriptwriter', 400, $this->owner->id, (string) Str::uuid());
        $changed = clone $runRow;
        $input = json_decode($changed->input, true);
        $changed->input = json_encode([...$input, 'brief' => 'changed after quote']);
        try {
            DB::transaction(fn () => Spend::reserve($changed, 'scriptwriter', 'changed/op', $input['route'], 1, $input['route']['price_version_id']));
            $this->fail('Changed job reused a grant');
        } catch (StepWait $wait) {
            $this->assertSame('approval_required', $wait->reason);
        }
        $cheaper = Catalogue::route($this->brand->workspace_id, 'fixture-1');
        try {
            DB::transaction(fn () => Spend::reserve($runRow, 'scriptwriter', 'manual/op', $cheaper, 1, $cheaper['price_version_id']));
            $this->fail('Reserved without an approval for this route');
        } catch (StepWait $wait) {
            $this->assertSame('approval_required', $wait->reason);
        }
        $this->assertSame('MYR', $this->putJson('/v1/budget', ['cap' => '5.5'])->json('budget.currency'));
        $this->putJson('/v1/budget', ['cap' => '5.555'])->assertStatus(422);
        $this->assertSame(550, DB::table('budgets')->value('cap_minor'));
    }

    public function test_ambiguous_charges_stay_reserved_billed_failures_post_once_and_receipts_deduplicate(): void
    {
        $this->paid('20');
        $fake = $this->fixture(Fixture::TimeoutAfterAcceptance);
        $run = $this->start(['model' => 'fixture-priced'])['id'];
        $this->approve($run, 'creative_director');
        $state = $this->runState($run);
        $this->assertSame('provider_pending', $state['wait_reason']);
        $this->assertSame(400, $state['money']['reserved_minor']);
        $this->assertSame(1600, $state['money']['remaining_minor']);
        $this->assertDatabaseHas('provider_calls', ['state' => 'unknown']);
        $this->travel(31)->seconds();
        $this->assertSame(1, Gateway::sweep());
        $this->assertSame(1, Workflow::sweep());
        $state = $this->runState($run);
        $this->assertSame(['scriptwriter', 'approval_required'], [$state['stage'], $state['wait_reason']]);
        $this->assertSame(['reserved_minor' => 0, 'settled_minor' => 300], array_intersect_key($state['money'], array_flip(['reserved_minor', 'settled_minor'])));
        $this->assertSame(1, DB::table('provider_calls')->count(), 'Reconciled instead of resubmitting');

        $call = DB::table('provider_calls')->sole();
        $receipt = $fake->receipt($call->operation_key);
        $this->assertFalse(Spend::settle($call, $receipt));
        $this->assertSame(1, DB::table('cost_entries')->count());

        // A billed failure posts once and a retry needs a fresh approval.
        $this->fixture(Fixture::ChargedFailure);
        $failing = $this->start(['model' => 'fixture-priced'])['id'];
        $this->approve($failing, 'creative_director');
        $this->assertDatabaseHas('workflow_step_attempts', ['state' => 'failed', 'error_code' => 'provider_failed']);
        $this->travel(6)->seconds();
        Workflow::sweep();
        $this->assertSame('approval_required', $this->runState($failing)['wait_reason']);
        $failed = DB::table('provider_calls')->where('state', 'failed')->sole();
        $this->assertSame(400, (int) DB::table('cost_entries')->where('operation_key', $failed->operation_key)->sum('amount_minor'));
        $this->assertFalse(Spend::settle($failed, app(Provider::class)->receipt($failed->operation_key)));
        $this->assertSame(1, DB::table('cost_entries')->where('operation_key', $failed->operation_key)->count());
        $this->assertSame(['settled_minor' => 700, 'reserved_minor' => 0, 'remaining_minor' => 1300],
            array_intersect_key(Spend::summary($this->brand), array_flip(['settled_minor', 'reserved_minor', 'remaining_minor'])));

        // A charge above its hold posts in full, freezes the ceilings and alerts.
        $this->fixture(Fixture::DelayedCallback);
        $pending = $this->start(['model' => 'fixture-priced'])['id'];
        $this->approve($pending, 'creative_director');
        $this->assertSame('provider_pending', $this->runState($pending)['wait_reason']);
        $held = DB::table('budget_reservations')->where('state', 'held')->get();
        $this->assertSame([400], $held->pluck('amount_minor')->map(fn ($v) => (int) $v)->unique()->values()->all());
        $overrun = DB::table('provider_calls')->where('operation_key', $held[0]->operation_key)->sole();
        $this->assertTrue(Spend::settle($overrun, ['id' => 'manual-overrun', 'currency' => 'MYR', 'settled_minor' => 450, 'simulated' => true]));
        $this->assertSame(0, DB::table('budget_reservations')->where('state', 'held')->count());
        $this->assertDatabaseHas('budgets', ['scope' => 'workspace', 'frozen' => true]);
        $this->assertDatabaseHas('studio_events', ['action' => 'budget.overrun', 'target' => $overrun->operation_key]);
        $this->assertSame(['settled_minor' => 1150, 'reserved_minor' => 0, 'remaining_minor' => 850],
            array_intersect_key(Spend::summary($this->brand), array_flip(['settled_minor', 'reserved_minor', 'remaining_minor'])));

        // The ledger is append-only.
        $this->expectException(QueryException::class);
        DB::table('cost_entries')->update(['amount_minor' => 0]);
    }

    public function test_cancel_pause_freeze_and_callbacks(): void
    {
        $this->paid('20');
        $run = $this->start(['model' => 'fixture-priced']);
        $this->postJson("/v1/runs/{$run['id']}/cancel", ['revision' => 9])->assertStatus(409)
            ->assertJsonPath('code', 'stale_revision')->assertJsonPath('current_revision', 1);
        $this->postJson("/v1/runs/{$run['id']}/cancel", ['revision' => 1, 'reason' => 'Changed my mind'])->assertStatus(202)
            ->assertJsonPath('run.state', 'cancelled')->assertJsonPath('run.next_action', 'Nothing further. Settled charges remain on the ledger');
        $this->assertSame(['cancelled'], DB::table('workflow_steps')->where('run_id', $run['id'])->pluck('state')->unique()->values()->all());
        $this->postJson("/v1/runs/{$run['id']}/decisions", ['decision' => 'approve', 'node' => 'creative_director', 'max_minor' => 400])
            ->assertStatus(409)->assertJsonPath('code', 'run_finished');
        $this->assertDatabaseCount('spend_authorizations', 0);

        // Pausing all work holds every step without using an attempt.
        $this->patchJson('/v1/controls', ['work_paused' => true])->assertOk()->assertJsonPath('controls.work_paused', true);
        $free = $this->start()['id'];
        $state = $this->runState($free);
        $this->assertSame(['waiting', 'workspace_paused', 'Resume work to continue'], [$state['state'], $state['wait_reason'], $state['next_action']]);
        $this->assertDatabaseCount('provider_calls', 0);
        $this->patchJson('/v1/controls', ['work_paused' => false])->assertOk();
        $this->assertSame('completed', $this->runState($free)['state']);

        // Freezing spending stops paid submissions even with an approval.
        $this->patchJson('/v1/controls', ['spending_frozen' => true])->assertOk();
        $paid = $this->start(['model' => 'fixture-priced'])['id'];
        $this->assertSame('spending_frozen', $this->runState($paid)['wait_reason']);
        $this->patchJson('/v1/controls', ['spending_frozen' => false])->assertOk();
        $this->assertSame('approval_required', $this->runState($paid)['wait_reason']);
        $events = DB::table('studio_events')->whereIn('action', ['work.pause', 'work.resume', 'spending.freeze', 'spending.unfreeze'])->get();
        $this->assertSame(['work.pause', 'work.resume', 'spending.freeze', 'spending.unfreeze'], $events->pluck('action')->all());
        $this->assertCount(4, $events->pluck('trace_id')->unique());
        $this->assertSame([$this->owner->id], $events->pluck('user_id')->unique()->values()->all());
        $this->assertSame([$this->brand->workspace_id], $events->pluck('workspace_id')->unique()->values()->all());

        // A delayed callback resumes the step. Replays cannot replace the selected artifact.
        $fake = $this->fixture(Fixture::DelayedCallback);
        $late = $this->start()['id'];
        $this->assertSame('provider_pending', $this->runState($late)['wait_reason']);
        $call = DB::table('provider_calls')->where('state', 'pending')->sole();
        $job = $fake->deliverCallback($call->operation_key);
        $this->assertSame('accepted', Gateway::callback($call->operation_key, $job));
        $this->assertSame('scriptwriter', $this->runState($late)['stage']);
        $selected = DB::table('agent_runs')->where('step_id', $call->step_id)->where('selected', true)->sole();
        $this->assertSame('duplicate', Gateway::callback($call->operation_key, $job));
        $forged = [...$job, 'output' => str_replace('Oyen runs', 'Someone else runs', $job['output'])];
        $this->assertSame('quarantined', Gateway::callback($call->operation_key, $forged));
        $this->assertEquals($selected, DB::table('agent_runs')->where('step_id', $call->step_id)->where('selected', true)->sole());
        $this->assertSame(1, DB::table('agent_runs')->where('step_id', $call->step_id)->count());
        $this->assertDatabaseHas('studio_events', ['action' => 'provider.callback', 'result' => 'conflict']);
    }

    public function test_studio_props_show_runs_controls_and_money_separately(): void
    {
        $this->paid('5');
        $run = $this->start(['model' => 'fixture-priced'])['id'];
        $this->get('/')->assertInertia(fn (Assert $page) => $page
            ->where('controls', ['paid_enabled' => true, 'spending_frozen' => false, 'work_paused' => false])
            ->where('budget.cap_minor', 500)->where('budget.reserved_minor', 0)->where('budget.settled_minor', 0)->where('budget.remaining_minor', 500)
            ->has('runs', 1)->where('runs.0.id', $run)->where('runs.0.wait_reason', 'approval_required')
            ->where('runs.0.next_action', 'Approve this paid attempt, or cancel the run')->where('runs.0.attempt', 1)
            ->has('runs.0.latest_event')->has('runs.0.money.reserved_minor')->missing('runs.0.input')
            ->has('briefs'));
        // Studio form posts redirect back with field errors.
        $this->patch('/v1/controls', ['work_paused' => true], ['X-Inertia' => 'true'])->assertRedirect();
        $this->post('/v1/runs', ['request_key' => 'short', 'brief' => 'oyen-roti-canai'], ['X-Inertia' => 'true'])->assertSessionHasErrors('request_key');
    }
}
