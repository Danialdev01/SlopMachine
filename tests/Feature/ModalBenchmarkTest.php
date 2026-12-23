<?php

namespace Tests\Feature;

use App\Services\OwnerProvisioner;
use App\Services\Spend;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\Client\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\File;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Str;
use Tests\TestCase;

class ModalBenchmarkTest extends TestCase
{
    use RefreshDatabase;

    private const ENDPOINT = 'https://studio--slopmachine-render-web.us-east.modal.run';

    private string $root;

    private string $film;

    protected function setUp(): void
    {
        parent::setUp();
        Http::preventStrayRequests();
        $this->root = sys_get_temp_dir().'/modal-bench-'.Str::uuid();
        $this->app->useStoragePath("$this->root/storage");
        File::makeDirectory("$this->root/storage/framework/views", 0700, true);
        config(['studio.modal.enabled' => true]);
        $this->actingAs(OwnerProvisioner::create('Owner', 'bench@example.test', 'example-password'));
        $brand = DB::table('brands')->sole();
        Spend::setControls($brand->workspace_id, ['paid_enabled' => true]);
        $this->postJson('/studio-connections', ['brand_id' => $brand->id, 'platform' => 'modal', 'label' => 'Main', 'secret' => 'ws-private-secret',
            'settings' => ['endpoint' => self::ENDPOINT, 'token_id' => 'wk-public-id']])->assertRedirect();
        $shots = array_map(fn ($i) => ['line' => str_repeat('a', 150), 'speaker' => 'narrator'], range(0, 9));
        $this->film = (string) Str::uuid();
        DB::table('films')->insert(['id' => $this->film, 'workspace_id' => $brand->workspace_id, 'brand_id' => $brand->id, 'title' => 'T', 'description' => 'D',
            'language' => 'en', 'seconds' => 60, 'images' => '[]', 'links' => '[]', 'previews' => '{}', 'template' => 'animated_3d',
            'plan' => json_encode(['cast' => [], 'shots' => $shots]), 'version' => 1]);
    }

    protected function tearDown(): void
    {
        File::deleteDirectory($this->root);
        parent::tearDown();
    }

    private function ledger(): array
    {
        return json_decode(file_get_contents("$this->root/storage/app/private/modal-benchmark.json"), true);
    }

    private function fake(array $final, int $running = 1): void
    {
        $polls = 0;
        Http::fake([self::ENDPOINT.'/films' => Http::response(['id' => 'x'], 202),
            self::ENDPOINT.'/films/*/files/*' => Http::response('mp4-bytes'),
            self::ENDPOINT.'/films/*' => function (Request $r) use (&$polls, $final, $running) {
                if ($r->method() === 'DELETE') {
                    return Http::response(['ok' => true]);
                }

                return $polls++ < $running ? Http::response(['state' => 'running', 'progress' => ['done' => 3, 'total' => 900, 'step' => 'frames']], 202)
                    : Http::response($final);
            }]);
    }

    public function test_t4_can_be_requested_directly(): void
    {
        $this->fake(['state' => 'succeeded', 'hardware' => 'T4', 'seconds' => 10, 'files' => ['film.mp4']]);
        $this->artisan('studio:modal-benchmark', ['film' => $this->film, '--hardware' => 'T4', '--poll' => 0])->assertSuccessful();
        Http::assertSent(fn (Request $r) => $r->method() === 'POST' && $r['hardware'] === 'T4' && ! isset($r['parts']));
    }

    public function test_cpu_split_sends_parts_cuts_the_film_and_records_the_run(): void
    {
        $this->fake(['state' => 'succeeded', 'hardware' => 'cpu', 'seconds' => 1000, 'files' => ['film.mp4'], 'output' => ['frames' => 900, 'duration_ms' => 30000]]);
        $this->artisan('studio:modal-benchmark', ['film' => $this->film, '--parts' => 8, '--cut' => 30, '--wall' => 600, '--poll' => 0])->assertSuccessful();

        Http::assertSent(function (Request $r) {
            return $r->url() === self::ENDPOINT.'/films' && $r['parts'] === 8 && ! isset($r['hardware'])
                && count($r['request']['film']['shots']) === 3 && $r['request']['width'] === 1080;
        });
        $run = $this->ledger()[0];
        $this->assertSame(['succeeded', 1000, 141000], [$run['state'], (int) $run['container_seconds'], $run['est_micro']]);
        $this->assertFileExists($run['mp4']);
        $this->assertDatabaseHas('service_usage', ['operation_key' => 'modal-bench:'.$run['job'], 'state' => 'settled', 'used' => 1000]);
    }

    public function test_l4_sends_hardware_without_parts_and_a_failure_is_not_rerun_on_cpu(): void
    {
        $this->fake(['state' => 'failed', 'hardware' => 'L4', 'seconds' => 40, 'error' => 'Expected NVIDIA WebGL2']);
        $this->artisan('studio:modal-benchmark', ['film' => $this->film, '--hardware' => 'L4', '--wall' => 1200, '--poll' => 0])->assertFailed();

        Http::assertSent(fn (Request $r) => $r->url() === self::ENDPOINT.'/films' && $r->method() === 'POST' && $r['hardware'] === 'L4' && ! isset($r['parts']));
        $this->assertCount(1, Http::recorded(fn (Request $r) => $r->method() === 'POST'));
        $this->assertSame(['failed', 40 * 347], [$this->ledger()[0]['state'], $this->ledger()[0]['est_micro']]);
    }

    public function test_a_run_that_could_pass_the_cap_is_refused_before_submission(): void
    {
        File::makeDirectory("$this->root/storage/app/private", 0700, true);
        file_put_contents("$this->root/storage/app/private/modal-benchmark.json", json_encode([['est_micro' => 1_500_000]]));
        Http::fake();
        // 8 parts + join x 600 s x 141 µ$ = $0.76; with $1.50 spent that passes $2.
        $this->artisan('studio:modal-benchmark', ['film' => $this->film, '--parts' => 8, '--wall' => 600])->assertFailed();
        Http::assertNothingSent();
        $this->assertDatabaseMissing('service_usage', ['service' => 'modal']);
    }

    public function test_a_job_past_its_wall_limit_is_cancelled_and_counted_at_worst_case(): void
    {
        $this->fake([], PHP_INT_MAX);
        $this->artisan('studio:modal-benchmark', ['film' => $this->film, '--hardware' => 'L4', '--wall' => 1, '--poll' => 0])->assertFailed();
        $run = $this->ledger()[0];
        $this->assertSame(['timeout', 347], [$run['state'], $run['est_micro']]);
        Http::assertSent(fn (Request $r) => $r->method() === 'DELETE');
        $this->assertDatabaseHas('service_usage', ['operation_key' => 'modal-bench:'.$run['job'], 'state' => 'unknown']);
    }
}
