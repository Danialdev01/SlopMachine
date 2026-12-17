<?php

namespace Tests\Feature;

use App\Jobs\Rendering\RenderTemplatePreview;
use App\Services\OwnerProvisioner;
use App\Services\PlanAssets;
use App\Services\PlanRenderer;
use App\Services\Rendering\Narration;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Queue;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Str;
use Symfony\Component\Process\Process;
use Tests\TestCase;

/** PLAN2-14: template test samples, narration reuse after a scene edit, cost, cancellation, comparison and feedback. */
class RefinementSampleTest extends TestCase
{
    use RefreshDatabase;
    use TemplateFixtures;

    private object $brand;

    private object $owner;

    private array $scope;

    protected function setUp(): void
    {
        parent::setUp();
        $this->withoutVite();
        $disk = Storage::fake('samples-'.getmypid());
        Storage::set('local', $disk);
        $this->beforeApplicationDestroyed(fn () => $disk->deleteDirectory(''));
        config(['hyperframes.enabled' => true]);
        $this->owner = OwnerProvisioner::create('Owner', 'owner@example.test', 'fixture-password');
        $this->actingAs($this->owner);
        $this->brand = DB::table('brands')->sole();
        $this->scope = ['brand_id' => $this->brand->id];
    }

    private function send(string $id, string $path, array $body = [], ?string $key = null)
    {
        return $this->withHeader('Idempotency-Key', $key ?? (string) Str::uuid())->postJson("/v1/templates/$id/$path", $this->scope + $body);
    }

    private function manifest(string $job): array
    {
        return json_decode(DB::table('plan_render_attempts')->find($job)->manifest, true);
    }

    /** Edit scene 2 of a three-scene template through chat and accept it as the next revision. */
    private function editSceneTwo(string $id): string
    {
        $digest = $this->send($id, 'studio')->assertOk()->json('revision.digest');
        $turn = $this->send($id, 'refinements', ['message' => 'Rename scene 2 to "Show the cause"', 'base_digest' => $digest, 'client_turn_id' => (string) Str::uuid()])
            ->assertCreated()->assertJsonPath('turn.scenes.0.status', 'unchanged')->assertJsonPath('turn.scenes.1.status', 'changed')
            ->assertJsonPath('turn.scenes.2.status', 'unchanged')->json('turn.id');

        return $this->send($id, "refinements/$turn/accept")->assertCreated()->json('id');
    }

    public function test_scene_edit_plans_reuse_of_unchanged_narration_and_shows_cost(): void
    {
        Queue::fake();
        $id = $this->family($this->brand, $this->owner->id, 'Frost on windows')['revision'];
        $request = ['scope' => 'full', 'topic' => 'Water vapour'];
        $first = $this->send($id, 'preview', $request)->assertAccepted()->json('id');
        Queue::assertPushed(RenderTemplatePreview::class, 1);
        $before = $this->manifest($first);
        $this->assertArrayNotHasKey('reuse', $before, 'Nothing is cached before the first test.');
        $this->getJson("/v1/template-jobs/$first")->assertOk()->assertJsonPath('reuse.narration_reused', [])
            ->assertJsonPath('reuse.narration_generated', [1, 2, 3])->assertJsonPath('cost.currency', 'MYR')
            ->assertJsonPath('cost.expected_minor', 0)->assertJsonPath('cost.actual_minor', null);

        // The first test's narration is stored per scene (as PlanRenderer::run does after a passing render).
        $keys = Narration::keys($before);
        $this->assertCount(3, array_unique($keys));
        foreach ($keys as $i => $key) {
            $bytes = str_repeat(chr(65 + $i), 3200);
            Storage::disk('local')->put("narration-cache/{$this->brand->id}/$key.pcm", $bytes);
            DB::table('template_narration_assets')->insert(['id' => (string) Str::uuid(), 'workspace_id' => $this->brand->workspace_id, 'brand_id' => $this->brand->id,
                'narration_key' => $key, 'sha256' => hash('sha256', $bytes), 'bytes' => 3200, 'job_id' => $first, 'created_at' => now()]);
        }

        $next = $this->editSceneTwo($id);
        $second = $this->send($next, 'preview', $request, 'same-sample-key')->assertAccepted()->json('id');
        $after = $this->manifest($second);
        // Unchanged scenes keep their narration, timing and registry assets; only scene 2 is regenerated.
        $this->assertSame($before['assets'], $after['assets']);
        $this->assertSame([$before['scenes'][0], $before['scenes'][2]], [$after['scenes'][0], $after['scenes'][2]]);
        $this->assertNotSame($before['scenes'][1], $after['scenes'][1]);
        $this->assertSame([0, 2], array_column($after['reuse'], 'i'));
        $this->assertSame([$keys[0], $keys[2]], array_column($after['reuse'], 'key'));
        $this->assertNotSame($keys[1], Narration::keys($after)[1]);
        // The worker receives exactly the reused clips' bytes.
        $this->assertSame(['0', '2'], array_map('strval', array_keys(Narration::payload($this->brand, $after))));
        $this->getJson("/v1/template-jobs/$second")->assertOk()->assertJsonPath('reuse.narration_reused', [1, 3])
            ->assertJsonPath('reuse.narration_generated', [2])->assertJsonPath('reuse.final', false)
            ->assertJsonPath('cost.expected_minor', 0)->assertJsonPath('reuse.registry_assets', array_column($before['assets'], 'id'));
        // Replaying the same key returns the same test even though the cache could change meanwhile.
        $this->send($next, 'preview', $request, 'same-sample-key')->assertAccepted()->assertJsonPath('id', $second);
        $this->send($next, 'preview', ['topic' => 'Other topic'] + $request, 'same-sample-key')->assertConflict();

        // A scene-only test of an unchanged scene reuses its narration; the edited scene needs new narration.
        $scene1 = $this->manifest($this->send($next, 'preview', ['scope' => 'scene', 'scene' => 0, 'topic' => 'Water vapour'])->assertAccepted()->json('id'));
        $scene2 = $this->manifest($this->send($next, 'preview', ['scope' => 'scene', 'scene' => 1, 'topic' => 'Water vapour'])->assertAccepted()->json('id'));
        $this->assertSame([$keys[0]], array_column($scene1['reuse'], 'key'));
        $this->assertArrayNotHasKey('reuse', $scene2);

        // Comparison: the newer revision lists both revisions' tests with version, scope, reuse and cost.
        $samples = collect($this->getJson("/v1/templates/$next/samples")->assertOk()->json())->keyBy('id');
        $this->assertCount(4, $samples);
        $this->assertSame([1, 'full'], [$samples[$first]['version'], $samples[$first]['scope']]);
        $this->assertSame([2, 'full'], [$samples[$second]['version'], $samples[$second]['scope']]);
        $this->assertSame(['scene', 'scene'], $samples->where('version', 2)->where('id', '!=', $second)->pluck('scope')->values()->all());
        $this->assertSame([1, 3], $samples[$second]['reuse']['narration_reused']);
        $this->assertSame(0, $samples[$first]['cost']['expected_minor']);

        // Another brand's job is not visible.
        $this->getJson('/v1/template-jobs/'.Str::uuid())->assertNotFound();
    }

    public function test_cancellation_stops_a_test_without_a_result_and_chat_never_cancels_it(): void
    {
        Queue::fake();
        $id = $this->family($this->brand, $this->owner->id, 'Frost on windows')['revision'];
        $queued = $this->send($id, 'preview', ['scope' => 'full', 'topic' => 'Water vapour'])->assertAccepted()->json('id');
        $running = $this->send($id, 'preview', ['scope' => 'scene', 'scene' => 1, 'topic' => 'Water vapour'])->assertAccepted()->json('id');
        DB::table('plan_render_attempts')->where('id', $running)->update(['state' => 'running', 'lease_until' => now()->addMinutes(10)]);
        $fence = DB::table('plan_render_attempts')->find($running)->fence;

        // Discarding a chat proposal leaves submitted tests alone.
        $digest = $this->send($id, 'studio')->assertOk()->json('revision.digest');
        $turn = $this->send($id, 'refinements', ['message' => 'Use a fade transition', 'base_digest' => $digest, 'client_turn_id' => (string) Str::uuid()])->assertCreated()->json('turn.id');
        $this->send($id, "refinements/$turn/discard")->assertOk();
        $this->assertSame(['queued', 'running'], [DB::table('plan_render_attempts')->find($queued)->state, DB::table('plan_render_attempts')->find($running)->state]);

        $this->postJson("/v1/template-jobs/$queued/cancel", $this->scope)->assertOk()->assertJsonPath('state', 'cancelled')->assertJsonPath('cost.actual_minor', null);
        $this->postJson("/v1/template-jobs/$queued/cancel", $this->scope)->assertOk()->assertJsonPath('state', 'cancelled');
        // A worker that picks up the cancelled job does nothing.
        (new RenderTemplatePreview($queued))->handle();
        $row = DB::table('plan_render_attempts')->find($queued);
        $this->assertSame(['cancelled', null, null], [$row->state, $row->asset_id, $row->report]);

        // Cancelling a running test rotates its fence, so the running worker can no longer attach a result.
        $this->postJson("/v1/template-jobs/$running/cancel", $this->scope)->assertOk()->assertJsonPath('state', 'cancelled');
        $this->assertNotSame($fence, DB::table('plan_render_attempts')->find($running)->fence);
        $this->assertSame(0, DB::table('plan_render_attempts')->where('id', $running)->where('state', 'running')->where('fence', $fence)->count());
        $this->assertDatabaseCount('plan_assets', 0);
        $this->assertDatabaseCount('template_narration_assets', 0);

        // Feedback is only accepted on a finished test.
        $this->send($id, 'feedback', ['job_id' => $queued, 'message' => 'Too slow'])->assertNotFound();
        $this->postJson('/v1/template-jobs/'.$queued.'/cancel', ['brand_id' => (string) Str::uuid()])->assertNotFound();
    }

    /** Real HyperFrames renders (about 70 s each). Run with HYPERFRAMES_MATRIX=1. */
    public function test_scene_edit_renders_a_complete_playable_test_reusing_unchanged_narration(): void
    {
        if (! getenv('HYPERFRAMES_MATRIX')) {
            $this->markTestSkipped('Set HYPERFRAMES_MATRIX=1 to render with the HyperFrames worker.');
        }
        Queue::fake();
        $id = $this->family($this->brand, $this->owner->id, 'Frost on windows')['revision'];
        $request = ['scope' => 'full', 'topic' => 'Water vapour'];
        $first = $this->send($id, 'preview', $request)->assertAccepted()->json('id');
        (new RenderTemplatePreview($first))->handle();
        $this->getJson("/v1/template-jobs/$first")->assertOk()->assertJsonPath('state', 'succeeded')->assertJsonPath('qa', true)
            ->assertJsonPath('reuse.final', true)->assertJsonPath('reuse.narration_generated', [1, 2, 3])->assertJsonPath('cost.actual_minor', 0);
        $this->assertDatabaseCount('template_narration_assets', 3);
        $firstReport = json_decode(DB::table('plan_render_attempts')->find($first)->report, true);

        $next = $this->editSceneTwo($id);
        $second = $this->send($next, 'preview', $request)->assertAccepted()->json('id');
        (new RenderTemplatePreview($second))->handle();
        $status = $this->getJson("/v1/template-jobs/$second")->assertOk()->assertJsonPath('state', 'succeeded')->assertJsonPath('qa', true)
            ->assertJsonPath('reuse.final', true)->assertJsonPath('reuse.narration_reused', [1, 3])->assertJsonPath('reuse.narration_generated', [2])
            ->assertJsonPath('cost.currency', 'MYR')->assertJsonPath('cost.expected_minor', 0)->assertJsonPath('cost.actual_minor', 0)->json();
        $report = json_decode(DB::table('plan_render_attempts')->find($second)->report, true);
        // The reused scenes carry byte-identical narration; the edited scene's narration is new.
        $this->assertSame($firstReport['narration'][0]['sha256'], $report['narration'][0]['sha256']);
        $this->assertSame($firstReport['narration'][2]['sha256'], $report['narration'][2]['sha256']);
        $this->assertNotSame($firstReport['narration'][1]['sha256'], $report['narration'][1]['sha256']);
        $this->assertDatabaseCount('template_narration_assets', 4);

        // The complete timeline is a playable 540 x 960 test with sound for the whole duration.
        $result = PlanRenderer::sample($this->brand, $next, $second);
        $manifest = $this->manifest($second);
        $this->assertSame((int) round($manifest['duration_ms'] * .03), $report['frames']);
        $path = PlanAssets::path($this->brand, $result['asset_id']);
        $probe = new Process(['ffprobe', '-v', 'error', '-show_entries', 'stream=codec_type,codec_name,width,height,duration', '-of', 'json', $path]);
        $probe->mustRun();
        $streams = collect(json_decode($probe->getOutput(), true)['streams'])->keyBy('codec_type');
        $this->assertSame(['h264', 540, 960], [$streams['video']['codec_name'], $streams['video']['width'], $streams['video']['height']]);
        $this->assertSame('aac', $streams['audio']['codec_name']);
        $this->assertEqualsWithDelta($manifest['duration_ms'] / 1000, (float) $streams['audio']['duration'], 1 / 30 + 0.03);
        $decode = new Process(['ffmpeg', '-nostdin', '-v', 'error', '-xerror', '-threads', '1', '-i', $path, '-f', 'null', '-']);
        $decode->mustRun();
        $this->assertSame('', $decode->getErrorOutput());
        $this->assertSame($result['asset_id'], $status['asset_id']);
    }
}
