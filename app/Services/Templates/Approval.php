<?php

namespace App\Services\Templates;

use App\Jobs\Rendering\SelectTemplateCover;
use App\Services\PlanAssets;
use App\Services\PlanRenderer;
use App\Services\PlanTemplates;
use App\Services\ReferenceAnalysis;
use App\Services\Rendering\Narration;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;

final class Approval
{
    /** Originality review alone never changes the production pointer. */
    public static function approve(object $brand, int $user, string $id, string $job, string $digest, string $key): array
    {
        return self::confirm($brand, $user, $id, $job, $digest, $key, 'release');
    }

    /**
     * The same full-sample, originality and rights checks for an experiment arm (PLAN2-31). It
     * records the evidence only: the active and approved pointer, stage and cover stay unchanged.
     */
    public static function approveForTest(object $brand, int $user, string $id, string $job, string $digest, string $key): array
    {
        return self::confirm($brand, $user, $id, $job, $digest, $key, 'test');
    }

    private static function confirm(object $brand, int $user, string $id, string $job, string $digest, string $key, string $purpose): array
    {
        return DB::transaction(function () use ($brand, $user, $id, $job, $digest, $key, $purpose) {
            [$revision,$family] = Families::locate($brand, $id, true);
            $source = ReferenceAnalysis::source($brand, $revision->source_id, true);
            $hash = hash('sha256', "$id|$job|$digest");
            $operation = $purpose === 'release' ? 'approve' : 'approve.test';
            if ($previous = Families::replay($brand, $operation, $key, $hash)) {
                return ['id' => $previous, 'replayed' => true];
            }
            abort_unless(! $family->archived_at && $family->working_id === $id && $family->approved_id !== $id, 409, 'Choose the unapproved working revision.');
            $data = PlanTemplates::read($brand, $id);
            abort_unless(hash_equals($data['digest'], $digest) && hash_equals($digest, hash('sha256', json_encode($data['spec'], JSON_THROW_ON_ERROR))), 409, 'Revision changed.');
            $originality = json_decode($revision->originality, true);
            $review = json_decode($revision->review ?? 'null', true);
            abort_unless($revision->status === 'approved' && ($originality['passed'] ?? false) === true && empty($originality['findings']) && ($review['decision'] ?? null) === 'approve' && ($review['permitted_use'] ?? null) === 'new_original_project', 409, 'Clear the originality review first.');
            TemplateContract::validate($data['spec'], Mapper::context($revision));
            $sample = PlanRenderer::sample($brand, $id, $job);
            $report = json_decode(DB::table('plan_render_attempts')->find($job)->report, true, 64, JSON_THROW_ON_ERROR);
            abort_unless(($report['qa'] ?? false) === true && ($report['width'] ?? 0) === 540 && ($report['height'] ?? 0) === 960 && ($report['frames'] ?? 0) > 0, 409, 'The full preview must pass quality checks.');
            $existing = DB::table('template_reviews')->where('revision_id', $id)->first();
            if ($existing) {
                // Only a test approval can precede a release; releasing records the new confirmation.
                abort_unless($purpose === 'release' && $existing->purpose === 'test', 409, 'This version is already approved for testing.');
                DB::table('template_reviews')->where('id', $existing->id)->delete();
            }
            $reviewId = (string) Str::uuid();
            DB::table('template_reviews')->insert(['id' => $reviewId, 'brand_id' => $brand->id, 'workspace_id' => $brand->workspace_id, 'revision_id' => $id, 'user_id' => $user,
                'job_id' => $job, 'revision_digest' => $digest, 'sample_digest' => hash_file('sha256', PlanAssets::path($brand, $sample['asset_id'])),
                'rights' => json_encode(['source' => $source->id, 'expires_on' => $source->expires_on, 'purpose' => $source->purpose, 'permitted_use' => $review['permitted_use']]),
                'qa' => json_encode($report, JSON_THROW_ON_ERROR), 'previous_cover' => $family->cover_id, 'purpose' => $purpose, 'created_at' => now()]);
            if ($purpose === 'release') {
                DB::table('template_families')->where('id', $family->id)->update(['approved_id' => $id, 'stage' => 'ready', 'lock_version' => $family->lock_version + 1, 'updated_at' => now()]);
                SelectTemplateCover::dispatch($reviewId)->afterCommit();
            }
            Families::record($brand, $user, $operation, $key, $hash, $family->id, $id);

            return ['id' => $id, 'replayed' => false];
        });
    }

    public static function samples(object $brand, string $revision): array
    {
        $data = PlanTemplates::read($brand, $revision);
        $rows = DB::table('plan_render_attempts as a')->join('reference_templates as t', 't.id', '=', 'a.revision_id')
            ->where('t.family_id', $data['family_id'])->where('a.brand_id', $brand->id)->where('a.workspace_id', $brand->workspace_id)
            ->whereIn('a.scope', ['scene', 'full'])->orderByDesc('a.created_at')->orderByDesc('a.id')->limit(20)
            ->get(['a.id', 'a.state', 'a.revision_id', 'a.manifest', 'a.scope', 'a.asset_id', 'a.report', 't.version']);
        $feedback = DB::table('template_sample_feedback')->where('brand_id', $brand->id)->whereIn('job_id', $rows->pluck('id'))->orderBy('created_at')->get()->groupBy('job_id');

        return $rows->map(function ($row) use ($feedback) {
            $manifest = json_decode($row->manifest, true);
            $report = json_decode($row->report ?? 'null', true);

            return ['id' => $row->id, 'state' => $row->state, 'scope' => $row->scope, 'version' => $row->version, 'revision_id' => $row->revision_id,
                'topic' => $manifest['topic'] ?? '', 'qa' => ($report['qa'] ?? false) === true, 'asset_id' => $row->state === 'succeeded' ? $row->asset_id : null,
                'feedback' => ($feedback[$row->id] ?? collect())->pluck('message')->all()]
                + Narration::summary($manifest ?? [], $row->state === 'succeeded' ? $report : null, $row->state);
        })->all();
    }

    public static function feedback(object $brand, int $user, string $revision, string $job, string $message, string $key): array
    {
        return DB::transaction(function () use ($brand, $user, $revision, $job, $message, $key) {
            [, $family] = Families::locate($brand, $revision, true);
            PlanTemplates::read($brand, $revision);
            $hash = hash('sha256', "$revision|$job|$message");
            if ($previous = Families::replay($brand, 'feedback', $key, $hash)) {
                return ['id' => $previous];
            }
            abort_unless(DB::table('plan_render_attempts')->where(['brand_id' => $brand->id, 'revision_id' => $revision, 'id' => $job, 'state' => 'succeeded'])->whereIn('scope', ['full', 'scene'])->exists(), 404);
            $id = (string) Str::uuid();
            DB::table('template_sample_feedback')->insert(['id' => $id, 'brand_id' => $brand->id, 'user_id' => $user, 'job_id' => $job, 'message' => $message, 'created_at' => now()]);
            Families::record($brand, $user, 'feedback', $key, $hash, $family->id, $id);

            return ['id' => $id];
        });
    }
}
