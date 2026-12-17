<?php

namespace Tests\Feature;

use App\Jobs\RunWorkflowStep;
use App\Models\User;
use App\Services\OwnerProvisioner;
use App\Services\Workflow;
use App\Support\OutboundPaused;
use DomainException;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Queue;
use Illuminate\Support\Str;
use Inertia\Testing\AssertableInertia as Assert;
use Tests\TestCase;

final class WorkflowTest extends TestCase
{
    use RefreshDatabase;

    private string $brand;

    protected function setUp(): void
    {
        parent::setUp();
        $this->withoutVite();
        OwnerProvisioner::create('Owner', 'owner@example.test', 'fixture-password');
        $this->brand = DB::table('brands')->sole()->id;
    }

    private function steps(string $run): array
    {
        return DB::table('workflow_steps')->where('run_id', $run)->orderBy('position')->get()->all();
    }

    private function dispatches(string $state): int
    {
        return DB::table('workflow_dispatches')->where('state', $state)->count();
    }

    public function test_run_advances_through_the_outbox_and_accepts_one_result_per_fence(): void
    {
        Queue::fake();
        $trace = (string) Str::uuid();
        $run = Workflow::start($this->brand, 'studio.check', 'request-1', [], $trace);
        $this->assertSame($run->id, Workflow::start($this->brand, 'studio.check', 'request-1')->id);
        try {
            Workflow::start($this->brand, 'studio.check', 'request-1', ['changed' => true]);
            $this->fail('Changed payload accepted under the same key');
        } catch (DomainException) {
        }
        $this->assertDatabaseCount('workflow_runs', 1);
        $this->assertDatabaseCount('workflow_versions', 1);
        [$first, $second] = $this->steps($run->id);
        $this->assertSame(['queued', 'pending'], [$first->state, $second->state]);
        $this->assertSame(1, $this->dispatches('sent'));
        Queue::assertPushedOn('workflows', RunWorkflowStep::class, fn ($job) => $job->step === $first->id);

        $this->assertSame(1, Workflow::claim($first->id));
        $this->assertNull(Workflow::claim($first->id));
        $this->assertSame(0, $this->dispatches('sent'));
        $this->assertFalse(Workflow::complete($first->id, 1, str_repeat('0', 64)));
        $this->assertTrue(Workflow::complete($first->id, 1, Workflow::perform($first->id)));
        $this->assertFalse(Workflow::complete($first->id, 1, Workflow::perform($first->id)));
        $this->assertSame('queued', $this->steps($run->id)[1]->state);
        Queue::assertPushed(RunWorkflowStep::class, fn ($job) => $job->step === $second->id);

        $this->assertSame(1, Workflow::claim($second->id));
        $this->assertTrue(Workflow::complete($second->id, 1, Workflow::perform($second->id)));
        $this->assertDatabaseHas('workflow_runs', ['id' => $run->id, 'state' => 'completed']);
        $this->assertSame(['accepted', 'accepted'], DB::table('workflow_step_attempts')->pluck('state')->all());
        $this->assertDatabaseHas('studio_events', ['action' => 'workflow.completed', 'trace_id' => $trace, 'target' => $run->id]);
        $this->assertSame(0, Workflow::sweep());
    }

    public function test_expired_lease_fences_out_the_old_worker_and_retries_are_bounded(): void
    {
        Queue::fake();
        $step = $this->steps(Workflow::start($this->brand, 'studio.check', 'request-1')->id)[0]->id;
        $this->assertSame(1, Workflow::claim($step));
        $digest = Workflow::perform($step);
        $this->travel(61)->seconds();
        $this->assertSame(2, Workflow::claim($step));
        $this->assertFalse(Workflow::complete($step, 1, $digest));
        $this->assertTrue(Workflow::fail($step, 2, 'Timeout'));
        $this->assertNull(Workflow::claim($step));
        $this->travel(31)->seconds();
        $this->assertSame(3, Workflow::claim($step));
        $this->assertTrue(Workflow::fail($step, 3, 'Timeout'));
        $this->travel(5)->minutes();
        $this->assertNull(Workflow::claim($step));
        $this->assertSame(['expired', 'failed', 'failed'],
            DB::table('workflow_step_attempts')->orderBy('ordinal')->pluck('state')->all());
        $this->assertDatabaseHas('workflow_steps', ['id' => $step, 'state' => 'failed', 'wait_reason' => 'attempts_exhausted']);
        $this->assertDatabaseHas('workflow_runs', ['state' => 'failed']);
        $this->assertDatabaseHas('studio_events', ['action' => 'workflow.failed', 'result' => 'failed']);
        $this->assertSame(0, Workflow::sweep());
    }

    public function test_bounded_queue_and_sweep_recover_lost_notifications(): void
    {
        Queue::fake();
        config(['studio.workflow.queue_limit' => 2]);
        $runs = array_map(fn ($n) => Workflow::start($this->brand, 'studio.check', "request-$n")->id, [1, 2, 3]);
        $this->assertSame([2, 1], [$this->dispatches('sent'), $this->dispatches('pending')]);
        Queue::assertPushed(RunWorkflowStep::class, 2);

        // Workers never received the two notifications.
        $this->travel(121)->seconds();
        $this->assertSame(2, Workflow::sweep());
        $this->assertSame([2, 2, 1], [$this->dispatches('lost'), $this->dispatches('sent'), $this->dispatches('pending')]);
        $this->assertSame(1, Workflow::claim($this->steps($runs[0])[0]->id));
        $this->assertSame(1, Workflow::relay());
        $this->assertSame([2, 0], [$this->dispatches('sent'), $this->dispatches('pending')]);
        Queue::assertPushed(RunWorkflowStep::class, 5);
    }

    public function test_outbound_pause_holds_outbound_steps_without_using_attempts(): void
    {
        Queue::fake();
        config(['studio.outbound_paused' => true]);
        $held = $this->steps(Workflow::start($this->brand, 'studio.outbound-check', 'notify-1')->id)[0]->id;
        $local = $this->steps(Workflow::start($this->brand, 'studio.check', 'check-1')->id)[0]->id;
        $this->assertNull(Workflow::claim($held));
        $this->assertDatabaseHas('workflow_steps', ['id' => $held, 'state' => 'waiting', 'wait_reason' => 'outbound_paused', 'fence' => 0]);
        $this->assertSame(1, Workflow::claim($local));
        $this->assertSame(0, Workflow::sweep());
        $this->assertDatabaseHas('workflow_steps', ['id' => $held, 'state' => 'waiting']);

        config(['studio.outbound_paused' => false]);
        $this->assertSame(1, Workflow::sweep());
        $this->assertSame(1, Workflow::claim($held));
        config(['studio.outbound_paused' => true]);
        try {
            Workflow::perform($held);
            $this->fail('Outbound step ran while paused');
        } catch (OutboundPaused) {
        }
        $this->assertTrue(Workflow::fail($held, 1, 'OutboundPaused'));
        $this->assertDatabaseHas('workflow_steps', ['id' => $held, 'state' => 'queued', 'fence' => 1]);
    }

    public function test_revoked_access_blocks_the_run(): void
    {
        Queue::fake();
        $step = $this->steps(Workflow::start($this->brand, 'studio.check', 'request-1')->id)[0]->id;
        $this->assertSame(1, Workflow::claim($step));
        DB::table('workspace_members')->delete();
        $this->assertFalse(Workflow::complete($step, 1, Workflow::perform($step)));
        $this->travel(61)->seconds();
        $this->assertNull(Workflow::claim($step));
        $this->assertDatabaseHas('workflow_runs', ['state' => 'blocked']);
        $this->assertDatabaseHas('workflow_steps', ['id' => $step, 'output_digest' => null, 'wait_reason' => 'access_revoked']);
    }

    public function test_ui_action_and_worker_result_share_one_trace(): void
    {
        $this->post('/checks', ['brand_id' => $this->brand, 'key' => (string) Str::uuid()])->assertRedirect('/login');
        $this->assertDatabaseCount('workflow_runs', 0);
        $user = User::sole();
        $key = (string) Str::uuid();
        // The sync queue runs the worker in-process after commit.
        $this->actingAs($user)->post('/checks', ['brand_id' => $this->brand, 'key' => $key])->assertRedirect();
        $run = DB::table('workflow_runs')->sole();
        $this->assertSame('completed', $run->state);
        $events = DB::table('studio_events')->where('target', $run->id)->orderBy('id')->get();
        $this->assertSame(['workflow.start', 'workflow.completed'], $events->pluck('action')->all());
        $this->assertSame([$run->trace_id], $events->pluck('trace_id')->unique()->values()->all());

        $this->post('/checks', ['brand_id' => $this->brand, 'key' => $key])->assertRedirect();
        $this->assertDatabaseCount('workflow_runs', 1);
        $this->assertDatabaseHas('studio_events', ['action' => 'workflow.start', 'result' => 'duplicate', 'affected' => 0]);
        $this->post('/checks', ['brand_id' => (string) Str::uuid(), 'key' => (string) Str::uuid()])->assertSessionHasErrors('brand_id');
        $this->assertDatabaseHas('studio_events', ['action' => 'workflow.start', 'result' => 'conflict']);
        $this->assertDatabaseCount('workflow_runs', 1);
        $this->get('/')->assertInertia(fn (Assert $page) => $page
            ->has('checks', 1)->where('checks.0.state', 'completed')->where('checks.0.trace_id', $run->trace_id)
            ->missing('checks.0.input'));
    }
}
