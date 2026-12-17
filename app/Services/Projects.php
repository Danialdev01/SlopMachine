<?php

namespace App\Services;

use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;

final class Projects
{
    /** The legacy Oyen promotion below remains a fixed twelve seconds. */
    public static function templateDuration(array $spec, ?int $actual = null): int
    {
        $range = $spec['parameters']['duration_ms'] ?? null;
        abort_unless(is_array($range) && array_is_list($range) && count($range) === 2
            && is_int($range[0]) && is_int($range[1]) && $range[0] >= 15000
            && $range[0] <= $range[1] && $range[1] <= 180000, 422, 'Choose a duration of 15–180 seconds.');
        $actual ??= $range[0];
        abort_unless($actual >= $range[0] && $actual <= $range[1], 422, 'Outside the template duration.');

        return $actual;
    }

    /** Lock the source before checking for a replay. The caller also audits in this transaction. */
    public static function promote(object $brand, int $id, int $revision, int $limit, string $audio): array
    {
        return DB::transaction(function () use ($brand, $id, $revision, $limit, $audio) {
            $draft = Studio::drafts($brand)->whereNull('archived_at')->lockForUpdate()->find($id);
            abort_unless($draft, 404);
            if ($revision !== (int) $draft->revision) {
                return ['conflict' => 'stale_revision', 'current_revision' => $draft->revision];
            }
            $scope = ['workspace_id' => $brand->workspace_id, 'brand_id' => $brand->id];
            $source = [...$scope, 'source_draft_id' => $id, 'source_revision' => $revision];
            $idea = DB::table('content_ideas')->where($source)->value('id');
            if ($idea) {
                $project = DB::table('content_projects')->where($scope)->where('idea_id', $idea)->sole();
                if ($limit !== (int) $project->budget_limit_minor || $audio !== $project->audio) {
                    return ['conflict' => 'promotion_conflict'];
                }

                return ['project_id' => $project->id, 'idea_id' => $idea, 'revision' => $project->revision, 'replayed' => true];
            }
            $idea = (string) Str::uuid();
            $project = (string) Str::uuid();
            $timestamps = ['created_at' => now(), 'updated_at' => now()];
            DB::table('content_ideas')->insert([...$source, ...$timestamps, 'id' => $idea, 'premise' => $draft->title]);
            $row = DB::table('brands')->find($brand->id);
            DB::table('content_projects')->insert([...$scope, ...$timestamps, 'id' => $project, 'idea_id' => $idea,
                'template' => $draft->format, 'template_version' => Roles::TEMPLATE_VERSION,
                'audience' => $row->market, 'locale' => $row->locale, 'timezone' => $row->timezone, 'brand_revision' => $row->revision,
                'duration_ms' => 12000, 'aspect_ratio' => '9:16', 'audio' => $audio, 'budget_limit_minor' => $limit]);

            return ['project_id' => $project, 'idea_id' => $idea, 'revision' => 1, 'replayed' => false];
        });
    }
}
