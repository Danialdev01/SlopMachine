<?php

namespace Tests\Feature;

use App\Services\External\Modal;
use App\Services\External\Services;
use App\Services\Films\RenderSelector;
use App\Services\OwnerProvisioner;
use App\Services\Spend;
use App\Support\ServiceFailed;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Http;
use Symfony\Component\Process\Process;
use Tests\TestCase;

class ModalBudgetTest extends TestCase
{
    use RefreshDatabase;

    private object $brand;

    protected function setUp(): void
    {
        parent::setUp();
        Http::preventStrayRequests();
        $this->actingAs(OwnerProvisioner::create('Owner', 'budget@example.test', 'example-password'));
        $this->brand = DB::table('brands')->sole();
        config(['external.modal.gpu_enabled' => true, 'external.modal.paid_limit' => 50, 'external.modal.cycle_day' => 1, 'studio.modal.monthly_seconds' => 100000]);
    }

    public function test_cycle_and_unresolved_holds(): void
    {
        $this->travelTo(now()->setDate(2026, 5, 15));
        config(['external.modal.credit_cycle' => '2026-05-01', 'external.modal.verified_credits' => '1.25']);
        $this->assertEquals(21.25, RenderSelector::summary()['remaining']);
        $id = Services::hold($this->brand, 'modal', 'one', 1000);
        Services::unknown($id);
        Services::release($id);
        $this->travel(1)->month();
        $this->assertEquals(19.859, RenderSelector::summary()['remaining']);
        config(['external.modal.paid_limit' => '0.141']);
        $this->expectException(ServiceFailed::class);
        $this->expectExceptionMessage('budget');
        Services::hold($this->brand, 'modal', 'two', 1);
    }

    public function test_operator_settles_unresolved_holds(): void
    {
        $id = Services::hold($this->brand, 'modal', 'lost', 16200);
        $this->artisan('studio:modal-holds')->expectsOutputToContain($id)->assertSuccessful();
        $this->artisan('studio:modal-holds', ['id' => $id])->assertFailed();
        // Still within the time a render can take.
        $this->artisan('studio:modal-holds', ['id' => $id, '--seconds' => '10'])->assertFailed();
        Services::unknown($id);
        $before = RenderSelector::summary()['remaining'];
        $this->artisan('studio:modal-holds', ['id' => $id, '--seconds' => '100'])->assertSuccessful();
        $this->assertEquals($before + 16100 * 0.000141, RenderSelector::summary()['remaining']);
        $row = DB::table('service_usage')->find($id);
        $this->assertSame(['settled', 100, 14100], [$row->state, (int) $row->used, (int) $row->used_micro]);
        $this->artisan('studio:modal-holds', ['id' => $id, '--seconds' => '1'])->assertFailed();

        $held = Services::hold($this->brand, 'modal', 'crashed', 1200);
        $this->travel(4)->hours();
        $this->artisan('studio:modal-holds', ['id' => $held, '--seconds' => '0'])->assertSuccessful();
        $this->assertEquals(0, RenderSelector::summary()['reserved']);
    }

    public function test_unresolved_gpu_calls_temporarily_shift_new_jobs_to_other_hardware(): void
    {
        $work = 'video:3d:short';
        foreach (['L4', 'T4'] as $hw) {
            $this->assertSame($hw, RenderSelector::choose($work));
            Services::unknown(Services::hold($this->brand, 'modal', $hw, 1200, $hw, $work));
        }
        $this->assertSame('cpu', RenderSelector::choose($work));
        $this->travel(31)->minutes();
        $this->assertSame('L4', RenderSelector::choose($work));
    }

    public function test_measured_speed_and_settlement(): void
    {
        $work = 'video:3d:short';
        foreach (['L4' => 130, 'T4' => 110, 'cpu' => 260] as $hw => $time) {
            $this->assertSame($hw, RenderSelector::choose($work));
            $id = Services::hold($this->brand, 'modal', $hw, 7200, $hw, $work);
            Services::settle($id, 100, $hw, $time);
            Services::settle($id, 200, $hw, $time);
        }
        $this->assertSame('T4', RenderSelector::choose($work));
        $this->assertEquals(.0779, RenderSelector::summary()['used']);
        $this->assertEquals(0, RenderSelector::summary()['reserved']);
        $this->assertSame('cpu', RenderSelector::choose('stills:3d:short'));
    }

    public function test_refusal_retries_with_new_cpu_reservation(): void
    {
        $this->connect();
        Http::fake(['*/films' => Http::sequence()->push([], 429)->push([], 202), '*/films/*' => Http::response(['state' => 'succeeded', 'seconds' => 2.1, 'output' => ['ok' => true]])]);
        Modal::film($this->brand, ['mode' => 'video', 'film' => ['shots' => [[], []]]], [], storage_path(), fn () => true, fn () => null);
        Http::assertSent(fn ($r) => $r->method() === 'POST' && ($r['hardware'] ?? null) === 'L4' && $r['parts'] === 1);
        Http::assertSent(fn ($r) => $r->method() === 'POST' && ! array_key_exists('hardware', $r->data()));
        $this->assertEquals(['L4' => 'released', 'cpu' => 'settled'], DB::table('service_usage')->pluck('state', 'hardware')->all());
        $this->assertSame('Modal declined the L4 request.', RenderSelector::summary()['last_fallback']);
        $this->assertGreaterThanOrEqual(1, RenderSelector::summary()['last_render_seconds']);
        $this->assertEquals(.000423, RenderSelector::summary()['used']);
    }

    public function test_two_processes_cannot_reserve_the_same_balance(): void
    {
        if (DB::getDriverName() !== 'sqlite') {
            $this->markTestSkipped('SQLite subprocess fixture');
        }
        $file = tempnam(storage_path(), 'race');
        try {
            $db = new \PDO('sqlite:'.$file);
            foreach (['workspaces', 'modal_budget_lock', 'service_usage'] as $table) {
                $db->exec(DB::table('sqlite_master')->where('name', $table)->value('sql'));
            }
            $db->exec('INSERT INTO modal_budget_lock VALUES (1)');
            $script = <<<'PHP'
            require 'vendor/autoload.php';
            $app=require 'bootstrap/app.php';
            $app->make(Illuminate\Contracts\Console\Kernel::class)->bootstrap();
            config(['database.default'=>'sqlite','database.connections.sqlite.database'=>$argv[1],'database.connections.sqlite.foreign_key_constraints'=>false,'database.connections.sqlite.url'=>null,'external.modal.paid_limit'=>'0.141','external.modal.verified_credits'=>0,'studio.modal.monthly_seconds'=>36000]);
            try {
                App\Services\External\Services::hold((object)['id'=>$argv[2],'workspace_id'=>$argv[2]],'modal',$argv[2],1000);
                echo 'held';
            } catch (App\Support\ServiceFailed $e) {
                echo $e->reason;
            }
            PHP;
            $db->exec('BEGIN IMMEDIATE');
            foreach (['a', 'b'] as $key) {
                $processes[] = $process = new Process([PHP_BINARY, '-r', $script, $file, $key], base_path());
                $process->start();
            }
            usleep(300000);
            $db->exec('COMMIT');
            foreach ($processes as $process) {
                $this->assertSame(0, $process->wait(), $process->getErrorOutput());
                $results[] = $process->getOutput();
            }
            $this->assertEqualsCanonicalizing(['held', 'modal_budget'], $results);
        } finally {
            unlink($file);
        }
    }

    private function connect(): void
    {
        config(['studio.modal.enabled' => true, 'studio.modal.poll_seconds' => 0]);
        Spend::setControls($this->brand->workspace_id, ['paid_enabled' => true]);
        $this->postJson('/studio-connections', ['brand_id' => $this->brand->id, 'platform' => 'modal', 'label' => 'Main', 'secret' => 'ws-private-secret', 'settings' => ['endpoint' => 'https://studio--test.modal.run', 'token_id' => 'wk-public-id']])->assertRedirect();
    }

    public function test_confirmed_graphics_failure_is_charged_before_cpu_retry(): void
    {
        $this->connect();
        Http::fake(['*/films' => Http::response([], 202), '*/films/*' => Http::sequence()
            ->push(['state' => 'failed', 'hardware' => 'L4', 'seconds' => 2, 'error' => 'Expected NVIDIA WebGL2, got SwiftShader'])
            ->push([], 200) // cleanup
            ->push(['state' => 'succeeded', 'hardware' => 'cpu', 'seconds' => 3, 'output' => ['ok' => true]])
            ->push([], 200)]);
        Modal::film($this->brand, ['mode' => 'video', 'film' => ['shots' => [[]]]], [], storage_path(), fn () => true, fn () => null);
        $this->assertEquals(.001117, RenderSelector::summary()['used']);
        $this->assertSame('L4 graphics verification failed.', RenderSelector::summary()['last_fallback']);
    }

    public function test_uncertain_gpu_job_is_never_resubmitted(): void
    {
        $this->connect();
        Http::fake(['*/films' => Http::response([], 202), '*/films/*' => Http::response(['state' => 'failed', 'seconds' => 2, 'uncertain' => true])]);
        try {
            Modal::film($this->brand, ['mode' => 'video', 'film' => ['shots' => [[], []]]], [], storage_path(), fn () => true, fn () => null);
            $this->fail('Expected an uncertain job');
        } catch (ServiceFailed $e) {
            $this->assertSame('modal_unknown', $e->reason);
        }
        $this->assertSame('unknown', DB::table('service_usage')->sole()->state);
        $this->assertEquals(0.45804, RenderSelector::summary()['reserved']);
        $this->assertCount(1, Http::recorded(fn ($request) => $request->method() === 'POST'));
    }
}
