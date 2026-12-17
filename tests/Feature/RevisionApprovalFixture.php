<?php

namespace Tests\Feature;

use App\Services\PlanAssets;
use App\Services\PlanTemplates;
use App\Services\Templates\Families;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Symfony\Component\Process\Process;

/**
 * Takes a revision through the real review and approval endpoints. Only the HyperFrames render is
 * replaced: a small ffmpeg clip stands in for the full sample, recorded as a passed QA attempt.
 */
trait RevisionApprovalFixture
{
    protected function newerRevision(object $brand, int $userId, string $revision, string $hook): string
    {
        [$base, $family] = Families::locate($brand, $revision, true);
        $spec = ['hook' => $hook] + PlanTemplates::read($brand, $revision)['spec'];

        return Families::append($brand, $userId, $family, $base, $spec, 'refinement');
    }

    protected function clearOriginality(object $brand, string $revision): void
    {
        $this->postJson("/v1/templates/$revision/review", ['brand_id' => $brand->id, 'decision' => 'approve',
            'differences' => 'Original motion, wording and illustrations', 'permitted_use' => 'new_original_project'])->assertOk();
    }

    /** The confirmation payload for a passed full sample of this exact revision. */
    protected function fullSample(object $brand, string $revision): array
    {
        $dir = sys_get_temp_dir().'/sample-'.Str::uuid();
        mkdir($dir);
        (new Process(['ffmpeg', '-nostdin', '-v', 'error', '-f', 'lavfi', '-i', 'testsrc2=size=540x960:rate=30', '-t', '1', '-threads', '1', '-pix_fmt', 'yuv420p',
            "$dir/video.mp4", '-frames:v', '1', '-threads', '1', "$dir/cover.png"]))->mustRun();
        $job = (string) Str::uuid();
        $digest = PlanTemplates::read($brand, $revision)['digest'];
        $report = ['qa' => true, 'width' => 540, 'height' => 960, 'frames' => 30, 'digest' => $digest, 'fence' => (string) Str::uuid(),
            'video' => hash_file('sha256', "$dir/video.mp4"), 'cover' => hash_file('sha256', "$dir/cover.png")];
        DB::table('plan_render_attempts')->insert(['id' => $job, 'revision_id' => $revision, 'workspace_id' => $brand->workspace_id, 'brand_id' => $brand->id,
            'scope' => 'full', 'state' => 'succeeded', 'manifest' => json_encode(['topic' => 'Ice clouds', 'digest' => $digest]), 'request_key' => hash('sha256', $job),
            'fence' => $report['fence'], 'asset_id' => PlanAssets::store($brand, $revision, "$dir/video.mp4"), 'cover_id' => PlanAssets::store($brand, $revision, "$dir/cover.png"),
            'report' => json_encode($report), 'created_at' => now(), 'updated_at' => now()]);
        array_map('unlink', glob("$dir/*"));
        rmdir($dir);

        return ['brand_id' => $brand->id, 'digest' => $digest, 'job_id' => $job, 'confirm' => true, 'playback_reviewed' => true];
    }

    /** Explicit owner approval: the revision becomes the family's active version. */
    protected function approveForProduction(object $brand, string $revision): void
    {
        $this->clearOriginality($brand, $revision);
        $this->postJson("/v1/templates/$revision/approve", $this->fullSample($brand, $revision), ['Idempotency-Key' => (string) Str::uuid()])->assertOk();
    }
}
