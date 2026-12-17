<?php

namespace Tests\Feature;

use App\Services\MediaLibrary;
use App\Services\OwnerProvisioner;
use App\Services\PlanAssets;
use App\Services\PlanRenderer;
use App\Services\PlanTemplates;
use App\Services\Projects;
use App\Services\ReferenceAnalysis;
use App\Services\ReferenceTemplates;
use App\Services\Rendering\HyperFrames;
use App\Services\RenderJobs;
use App\Services\Research;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Queue;
use Illuminate\Support\Facades\Storage;
use Symfony\Component\HttpKernel\Exception\HttpException;
use Tests\TestCase;

class HyperFramesContractTest extends TestCase
{
    use RefreshDatabase;

    private function setupTemplate(): array
    {
        $disk = Storage::fake('hyperframes-'.getmypid());
        Storage::set('local', $disk);
        $this->beforeApplicationDestroyed(fn () => $disk->deleteDirectory(''));
        Queue::fake();
        $user = OwnerProvisioner::create('Artist', 'artist@example.test', 'testing-password');
        $this->actingAs($user);
        $brand = DB::table('brands')->sole();
        $source = Research::record($brand, $user->id, ['title' => 'Tree study', 'platform' => 'Other', 'method' => 'notes', 'notes' => 'A bird finds its nest.', 'purpose' => 'analysis', 'provenance' => 'Original notes', 'observed_on' => today()->toDateString(), 'expires_on' => today()->addWeek()->toDateString()]);
        $analysis = ReferenceAnalysis::analyze($brand, $user->id, $source, ['narrative' => ['premise' => 'Finding a new home', 'character' => 'bird', 'action' => 'returns at night', 'location' => 'forest', 'payoff' => 'new nest']]);
        $id = ReferenceTemplates::create($brand, $user->id, $analysis, ['hook' => 'Follow the trail', 'audience' => 'students', 'format' => 'AI Pet Comedy', 'platform' => 'TikTok', 'beats' => ['Pick a leaf.', 'Find the veins.', 'Trace one to its stem.'], 'parameters' => ['duration_ms' => [15000, 180000], 'shots' => [3, 5], 'hook_ms' => [0, 1500]]])['id'];
        PlanTemplates::register($brand, $id);

        return [$brand, $id];
    }

    public function test_durations(): void
    {
        $spec = ['parameters' => ['duration_ms' => [15000, 180000]]];
        foreach ([15000, 60000, 61000, 180000] as $duration) {
            $this->assertSame($duration, Projects::templateDuration($spec, $duration));
        }
        $this->expectException(HttpException::class);
        Projects::templateDuration($spec, 12000);
    }

    public function test_preview_scope_replay_conflict_and_cancellation(): void
    {
        [$brand,$id] = $this->setupTemplate();
        $url = "/v1/templates/$id/preview";
        $data = ['brand_id' => $brand->id, 'topic' => 'Leaf shapes', 'scope' => 'scene', 'scene' => 1];
        $headers = ['Idempotency-Key' => 'key'];
        config(['hyperframes.enabled' => false]);
        $this->postJson($url, $data, $headers)->assertStatus(503);
        config(['hyperframes.enabled' => true]);
        $this->postJson($url, $data)->assertUnprocessable();
        $job = $this->postJson($url, $data, $headers)->assertAccepted()->json('id');
        $this->postJson($url, $data, $headers)->assertJsonPath('id', $job);
        $original = DB::table('plan_render_attempts')->where('id', $job);
        $legacy = json_decode($original->value('manifest'), true, flags: JSON_THROW_ON_ERROR);
        $legacy['build'] = HyperFrames::LEGACY_BUILD;
        $original->update(['manifest' => json_encode($legacy, JSON_THROW_ON_ERROR)]);
        $this->postJson($url, $data, $headers)->assertJsonPath('id', $job);
        $this->postJson($url, ['topic' => 'Other'] + $data, $headers)->assertConflict();
        $this->getJson("/v1/template-jobs/$job?brand_id=wrong")->assertNotFound();
        $this->postJson("/v1/template-jobs/$job/cancel", $data)->assertJsonPath('state', 'cancelled');
        PlanRenderer::run($job);
        $this->assertDatabaseCount('plan_assets', 0);
        $this->expectException(HttpException::class);
        PlanRenderer::sample($brand, $id, $job);
    }

    public function test_signed_report_rejects_stale_fence_bad_signatures_and_invalid_mp4(): void
    {
        [$brand, $id] = $this->setupTemplate();
        $disk = Storage::disk('local');
        $disk->put('out.mp4', "\x00\x00\x00\x18ftypmp42".str_repeat("\0", 20));
        $disk->put('cover.png', 'invalid');
        $dir = $disk->path('');
        $identity = ['job' => 'test', 'build' => 'hf-0.10.40-v1', 'attempt' => 1, 'fence' => 'current', 'version' => 1, 'profile' => 'preview', 'digest' => str_repeat('a', 64)];
        $manifest = $identity + ['schema' => 'hyperframes.v1', 'duration_ms' => 15000, 'silent' => false];
        $report = $identity + ['frames' => 450, 'width' => 540, 'height' => 960, 'qa' => true, 'audio' => true, 'coverFrame' => 1, 'video' => hash_file('sha256', $dir.'/out.mp4'), 'cover' => hash_file('sha256', $dir.'/cover.png')];
        $result = json_encode($report);
        $signed = ['result' => $result, 'signature' => hash_hmac('sha256', $result, 'key')];
        foreach ([[['fence' => 'expired'] + $manifest, 'key', 409], [$manifest, 'other', 422]] as [$job,$secret,$expected]) {
            try {
                RenderJobs::verifyComposition($job, $signed, $secret, $dir);
                $this->fail('Invalid completion accepted.');
            } catch (HttpException $e) {
                $this->assertSame($expected, $e->getStatusCode());
            }
        }
        $verified = RenderJobs::verifyComposition($manifest, $signed, 'key', $dir);
        $this->assertSame($report, $verified);
        try {
            MediaLibrary::ingestComposition($brand, $id, $dir, $verified);
            $this->fail('Invalid MP4 accepted.');
        } catch (HttpException $e) {
            $this->assertSame(422, $e->getStatusCode());
        }
        $this->assertDatabaseCount('plan_assets', 0);
    }

    public function test_signed_caption_track_must_match_the_shot_script(): void
    {
        $identity = ['job' => 'test', 'build' => HyperFrames::BUILD, 'attempt' => 1, 'fence' => 'current', 'version' => 1, 'profile' => 'preview', 'digest' => str_repeat('a', 64)];
        $manifest = $identity + [
            'schema' => 'hyperframes.v1', 'duration_ms' => 15000, 'silent' => false,
            'scenes' => [['duration_ms' => 15000, 'text' => 'Original narration']],
            'captions' => ['highlight' => 'keyword'],
        ];
        $disk = Storage::fake('caption-contract');
        $disk->put('out.mp4', 'video');
        $disk->put('cover.png', 'cover');
        $report = $identity + [
            'frames' => 450, 'width' => 540, 'height' => 960, 'qa' => true, 'audio' => true, 'coverFrame' => 1,
            'video' => hash('sha256', 'video'), 'cover' => hash('sha256', 'cover'),
            'loudness' => ['lufs' => -14.3, 'true_peak' => -2.1, 'range' => 5.0, 'music_gap' => null],
        ];
        $cue = ['scene' => 0, 'group' => 0, 'start' => 0, 'end' => 450, 'text' => 'Original narration'];
        foreach ([[$cue], [['start' => 1] + $cue], [['text' => 'Different narration'] + $cue]] as $i => $captions) {
            $result = json_encode($report + ['captions' => $captions], JSON_THROW_ON_ERROR);
            $envelope = ['result' => $result, 'signature' => hash_hmac('sha256', $result, 'key')];
            try {
                $verified = RenderJobs::verifyComposition($manifest, $envelope, 'key', $disk->path(''));
                $this->assertSame(0, $i);
                $this->assertSame($captions, $verified['captions']);
            } catch (HttpException $e) {
                $this->assertNotSame(0, $i);
                $this->assertSame(422, $e->getStatusCode());
            }
        }
    }

    public function test_offline_master_requires_approval_and_replays_private_ingestion(): void
    {
        if (! getenv('HYPERFRAMES_MATRIX')) {
            $this->markTestSkipped('Run HYPERFRAMES_MATRIX=1 with the worker installed.');
        }
        config(['hyperframes.enabled' => true]);
        [$brand, $id] = $this->setupTemplate();
        $template = PlanTemplates::read($brand, $id);
        $scenes = array_map(fn ($text) => ['text' => $text, 'duration_ms' => 5000], ['Pick a leaf.', 'Look closely at its veins.', 'Trace one to its stem.']);
        $render = fn () => PlanRenderer::produce($brand, $id, 'Leaf shapes', $scenes, 'production');
        try {
            $render();
            $this->fail('Unapproved master accepted.');
        } catch (HttpException $e) {
            $this->assertSame(409, $e->getStatusCode());
        }
        $this->assertDatabaseCount('plan_render_attempts', 0);
        DB::table('reference_templates')->where('id', $id)->update(['status' => 'approved']);
        DB::table('template_families')->where('id', $template['family_id'])->update(['approved_id' => $id, 'stage' => 'ready']);
        $master = $render();
        $this->assertSame($master, $render());
        $this->assertDatabaseCount('plan_assets', 2);
        $this->assertDatabaseCount('plan_render_attempts', 1);
        $this->assertSame([1080, 1920, 450, true], array_map(fn ($field) => $master['report'][$field], ['width', 'height', 'frames', 'qa']));
        $this->assertSame('video/mp4', mime_content_type(PlanAssets::path($brand, $master['asset_id'])));
        $this->assertSame('image/png', mime_content_type(PlanAssets::path($brand, $master['cover_id'])));
    }

    public function test_offline_bridge_ingests_once_and_checks_integrity(): void
    {
        if (! getenv('HYPERFRAMES_MATRIX')) {
            $this->markTestSkipped('Run HYPERFRAMES_MATRIX=1 with the worker installed.');
        }
        config(['hyperframes.enabled' => true]);
        [$brand,$id] = $this->setupTemplate();
        $job = PlanRenderer::preview($brand, $id, ['topic' => 'Leaf shapes', 'scope' => 'full'], 'test')->id;
        PlanRenderer::run($job);
        $this->assertSame('succeeded', PlanRenderer::status($brand, $job)['state']);
        PlanRenderer::run($job);
        $this->assertDatabaseCount('plan_assets', 2);
        $assets = PlanRenderer::sample($brand, $id, $job);
        $frame = PlanRenderer::frame($brand, $id, $job, 1200);
        $this->assertSame('image/png', mime_content_type(PlanAssets::path($brand, $frame)));
        file_put_contents(PlanAssets::path($brand, $assets['asset_id']), 'corrupted');
        $this->expectException(HttpException::class);
        PlanRenderer::sample($brand, $id, $job);
    }
}
