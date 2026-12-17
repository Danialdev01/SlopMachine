<?php

namespace Tests\Feature;

use App\Jobs\Rendering\SelectTemplateCover;
use App\Services\OwnerProvisioner;
use App\Services\PlanAssets;
use App\Services\PlanTemplates;
use App\Services\Templates\Families;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Queue;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Str;
use Symfony\Component\HttpKernel\Exception\HttpException;
use Symfony\Component\Process\Process;
use Tests\TestCase;

class TemplateApprovalTest extends TestCase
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
        // A per-process disk: parallel test runs in this checkout would otherwise empty each other's fake.
        $disk = Storage::fake('approval-'.getmypid());
        Storage::set('local', $disk);
        $this->beforeApplicationDestroyed(fn () => $disk->deleteDirectory(''));
        $this->owner = OwnerProvisioner::create('Owner', 'owner@example.test', 'fixture-password');
        $this->actingAs($this->owner);
        $this->brand = DB::table('brands')->sole();
        $this->scope = ['brand_id' => $this->brand->id];
    }

    private function newer(string $id): string
    {
        [$base,$family] = Families::locate($this->brand, $id, true);

        return Families::append($this->brand, $this->owner->id, $family, $base, PlanTemplates::read($this->brand, $id)['spec'], 'refinement');
    }

    private function sample(string $id): array
    {
        $disk = Storage::disk('local');
        $video = $disk->path('sample.mp4');
        $cover = $disk->path('cover.png');
        (new Process(['ffmpeg', '-nostdin', '-v', 'error', '-f', 'lavfi', '-i', 'testsrc2=size=540x960:rate=30', '-t', '1', '-threads', '1', '-pix_fmt', 'yuv420p', $video, '-frames:v', '1', '-threads', '1', $cover]))->mustRun();
        $job = (string) Str::uuid();
        $digest = PlanTemplates::read($this->brand, $id)['digest'];
        $report = ['qa' => true, 'width' => 540, 'height' => 960, 'frames' => 30, 'digest' => $digest, 'fence' => (string) Str::uuid(), 'video' => hash_file('sha256', $video), 'cover' => hash_file('sha256', $cover)];
        DB::table('plan_render_attempts')->insert(['id' => $job, 'revision_id' => $id, 'workspace_id' => $this->brand->workspace_id, 'brand_id' => $this->brand->id, 'scope' => 'full', 'state' => 'succeeded', 'manifest' => json_encode(['topic' => 'Ice clouds', 'digest' => $digest]), 'request_key' => hash('sha256', $job), 'fence' => $report['fence'], 'asset_id' => PlanAssets::store($this->brand, $id, $video), 'cover_id' => PlanAssets::store($this->brand, $id, $cover), 'report' => json_encode($report), 'created_at' => now(), 'updated_at' => now()]);

        return $this->scope + ['digest' => $digest, 'job_id' => $job, 'confirm' => true, 'playback_reviewed' => true];
    }

    private function review(string $id): void
    {
        $this->postJson("/v1/templates/$id/review", $this->scope + ['decision' => 'approve', 'differences' => 'Original motion, wording and illustrations', 'permitted_use' => 'new_original_project'])->assertOk();
    }

    public function test_requires_current_cleared_revision_and_complete_qa_sample(): void
    {
        $f = $this->family($this->brand, $this->owner->id, 'Ice crystals');
        $id = $f['revision'];
        $payload = $this->sample($id);
        $url = "/v1/templates/$id/approve";
        $this->withHeader('Idempotency-Key', (string) Str::uuid());
        $this->postJson($url, $payload)->assertConflict();
        $this->review($id);
        $this->postJson($url, ['playback_reviewed' => false] + $payload)->assertUnprocessable();
        $job = DB::table('plan_render_attempts')->where('id', $payload['job_id']);
        $job->update(['scope' => 'scene']);
        $this->postJson($url, $payload)->assertConflict();
        $report = json_decode($job->value('report'), true);
        $job->update(['scope' => 'full', 'report' => json_encode(['qa' => false] + $report)]);
        $this->postJson($url, $payload)->assertConflict();
        $job->update(['report' => json_encode($report)]);
        $this->postJson($url, ['digest' => str_repeat('0', 64)] + $payload)->assertConflict();
        $reference = DB::table('reference_templates')->where('id', $id);
        $old = $reference->value('originality');
        $reference->update(['originality' => '{"passed":false,"findings":["source"]}']);
        $this->postJson($url, $payload)->assertConflict();
        $reference->update(['originality' => $old]);
        $this->newer($id);
        $this->postJson($url, $payload)->assertConflict();
        DB::table('research_sources')->where('id', $f['source'])->update(['expires_on' => today()->toDateString()]);
        $this->postJson($url, $payload)->assertUnprocessable();
        $this->assertDatabaseCount('template_reviews', 0);
    }

    public function test_approval_once_keeps_schedule_pinned_and_cover_retries_preserve_master(): void
    {
        Queue::fake();
        $f = $this->family($this->brand, $this->owner->id, 'Cloud types');
        $first = $f['revision'];
        $this->review($first);
        $schedule = $this->schedule($this->brand, $this->owner->id, $first);
        $id = $this->newer($first);
        $this->review($id);
        $payload = $this->sample($id);
        $url = "/v1/templates/$id";
        $this->withHeader('Idempotency-Key', (string) Str::uuid());
        $this->postJson("$url/approve", $payload)->assertOk()->assertJsonPath('replayed', false);
        $this->postJson("$url/approve", $payload)->assertOk()->assertJsonPath('replayed', true);
        Queue::assertPushed(SelectTemplateCover::class, 1);
        $this->assertDatabaseHas('template_schedules', ['id' => $schedule, 'revision_id' => $first, 'state' => 'active']);
        $review = DB::table('template_reviews')->sole();
        $job = DB::table('plan_render_attempts')->sole();
        $auto = new SelectTemplateCover($review->id);
        $auto->handle();
        $this->assertSame($job->cover_id, PlanTemplates::approved($this->brand, $id)['cover_id']);
        $this->withHeader('Idempotency-Key', (string) Str::uuid());
        $this->postJson("$url/cover", $this->scope + ['timestamp_ms' => 1000])->assertUnprocessable();
        $this->assertSame($job->cover_id, PlanTemplates::approved($this->brand, $id)['cover_id']);
        $frame = $this->postJson("$url/cover", $this->scope + ['timestamp_ms' => 400])->assertOk()->json('id');
        $this->postJson("$url/cover", $this->scope + ['timestamp_ms' => 400])->assertJsonPath('id', $frame);
        $this->postJson("$url/cover", $this->scope + ['timestamp_ms' => 500])->assertConflict();
        $auto->handle();
        $this->assertNotSame($job->cover_id, $frame);
        $this->withHeader('Idempotency-Key', (string) Str::uuid());
        $quote = $this->postJson("$url/cover-quote", $this->scope)->assertOk()->json();
        $this->postJson("/v1/production-quotes/{$quote['id']}/cancel", $this->scope)->assertOk();
        $this->postJson("/v1/production-quotes/{$quote['id']}/confirm", $this->scope + ['digest' => $quote['digest'], 'max_minor' => 0, 'provider' => 'owner_handoff'])->assertConflict();
        $this->assertSame($frame, PlanTemplates::approved($this->brand, $id)['cover_id']);
        $this->assertSame($review->sample_digest, hash_file('sha256', PlanAssets::path($this->brand, $job->asset_id)));
        $this->assertDatabaseCount('template_reviews', 1);
        $this->withHeader('Idempotency-Key', (string) Str::uuid());
        $this->postJson("$url/feedback", $this->scope + ['job_id' => $job->id, 'message' => 'Shorter hook'])->assertOk();
        $this->getJson("$url/samples")->assertJsonPath('0.feedback.0', 'Shorter hook');
    }

    public function test_cover_options_and_retry_leave_master_and_approval_unchanged(): void
    {
        Queue::fake();
        $f = $this->family($this->brand, $this->owner->id, 'Snow crystals');
        $id = $f['revision'];
        $this->review($id);
        $payload = $this->sample($id);
        $this->withHeader('Idempotency-Key', (string) Str::uuid())->postJson("/v1/templates/$id/approve", $payload)->assertOk()->assertJsonPath('replayed', false);
        $job = DB::table('plan_render_attempts')->sole();
        $snapshot = fn () => [DB::table('template_families')->find($f['family'])->approved_id, PlanTemplates::read($this->brand, $id)['digest'],
            (array) DB::table('template_reviews')->sole(), DB::table('plan_render_attempts')->count(), hash_file('sha256', PlanAssets::path($this->brand, $job->asset_id))];
        $before = $snapshot();
        $this->assertSame([$id, $payload['digest']], [$before[0], $before[1]]);
        $this->assertNull(PlanTemplates::approved($this->brand, $id)['cover_id'], 'A neutral placeholder is kept until a cover succeeds.');
        $this->postJson("/v1/templates/$id/studio", $this->scope)->assertOk()->assertJsonPath('approval.job_id', $job->id)
            ->assertJsonPath('approval.sample_id', $job->asset_id)->assertJsonPath('approval.duration_ms', 1000);

        // Automatic frame: the first attempt fails (sample cover unreadable), the queued retry succeeds.
        $review = DB::table('template_reviews')->sole();
        $auto = new SelectTemplateCover($review->id);
        $this->assertSame(3, $auto->tries);
        $file = Storage::disk('local')->path('plan-assets/'.$job->cover_id);
        rename($file, "$file.away");
        try {
            $auto->handle();
            $this->fail('The cover attempt should fail while the frame is unavailable.');
        } catch (HttpException $e) {
            $this->assertContains($e->getStatusCode(), [404, 409]);
        }
        $this->assertNull(PlanTemplates::approved($this->brand, $id)['cover_id']);
        $this->assertEquals($before, $snapshot());
        rename("$file.away", $file);
        $auto->handle();
        $this->assertSame($job->cover_id, PlanTemplates::approved($this->brand, $id)['cover_id']);
        $this->assertEquals($before, $snapshot());

        // Manual timestamp: a frame at 0.5 s becomes the cover; an out-of-range time keeps the prior cover.
        $this->withHeader('Idempotency-Key', (string) Str::uuid())->postJson("/v1/templates/$id/cover", $this->scope + ['timestamp_ms' => 5000])->assertUnprocessable();
        $this->assertSame($job->cover_id, PlanTemplates::approved($this->brand, $id)['cover_id']);
        $frame = $this->withHeader('Idempotency-Key', (string) Str::uuid())->postJson("/v1/templates/$id/cover", $this->scope + ['timestamp_ms' => 500])->assertOk()->json('id');
        $this->assertNotSame($job->cover_id, $frame);
        $this->assertSame($frame, PlanTemplates::approved($this->brand, $id)['cover_id']);
        $this->assertSame('image/png', mime_content_type(PlanAssets::path($this->brand, $frame)));
        $this->assertEquals($before, $snapshot());

        // Optional quoted image, cancelled: the request cannot be confirmed or used and the cover stays.
        $quote = $this->withHeader('Idempotency-Key', (string) Str::uuid())->postJson("/v1/templates/$id/cover-quote", $this->scope)->assertOk()
            ->assertJsonPath('max_minor', 0)->assertJsonPath('currency', 'MYR')->json();
        $this->postJson("/v1/production-quotes/{$quote['id']}/cancel", $this->scope)->assertOk()->assertJsonPath('cancelled', true);
        $this->postJson("/v1/production-quotes/{$quote['id']}/confirm", $this->scope + ['digest' => $quote['digest'], 'max_minor' => 0, 'provider' => 'owner_handoff'])->assertConflict();
        $image = fn () => UploadedFile::fake()->image('cover.png', 600, 1000);
        $this->post("/v1/production-quotes/{$quote['id']}/image", $this->scope + ['rights' => '1', 'image' => $image()], ['Accept' => 'application/json'])->assertConflict();
        $this->assertSame($frame, PlanTemplates::approved($this->brand, $id)['cover_id']);

        // Optional quoted image, completed: confirm returns an owner prompt (no provider call), the import replaces only the cover.
        $quote = $this->withHeader('Idempotency-Key', (string) Str::uuid())->postJson("/v1/templates/$id/cover-quote", $this->scope)->assertOk()->json();
        $this->post("/v1/production-quotes/{$quote['id']}/image", $this->scope + ['rights' => '1', 'image' => $image()], ['Accept' => 'application/json'])->assertConflict();
        $prompt = $this->postJson("/v1/production-quotes/{$quote['id']}/confirm", $this->scope + ['digest' => $quote['digest'], 'max_minor' => 0, 'provider' => 'owner_handoff'])->assertOk()->json('prompt');
        $this->assertStringContainsString('9:16', $prompt);
        $this->post("/v1/production-quotes/{$quote['id']}/image", $this->scope + ['image' => $image()], ['Accept' => 'application/json'])->assertUnprocessable();
        $upload = $image();
        $custom = $this->post("/v1/production-quotes/{$quote['id']}/image", $this->scope + ['rights' => '1', 'image' => $upload], ['Accept' => 'application/json'])->assertOk()->json('id');
        $this->post("/v1/production-quotes/{$quote['id']}/image", $this->scope + ['rights' => '1', 'image' => $upload], ['Accept' => 'application/json'])->assertOk()->assertJsonPath('id', $custom);
        $this->postJson("/v1/production-quotes/{$quote['id']}/cancel", $this->scope)->assertConflict();
        $this->assertSame($custom, PlanTemplates::approved($this->brand, $id)['cover_id']);
        $this->assertSame([540, 960], array_slice(getimagesize(PlanAssets::path($this->brand, $custom)), 0, 2));
        $this->assertEquals($before, $snapshot());
        $this->assertDatabaseCount('template_reviews', 1);
        $this->assertSame(1, DB::table('template_operations')->where('operation', 'approve')->count());
    }
}
