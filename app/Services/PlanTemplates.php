<?php

namespace App\Services;

use App\Services\Templates\Mapper;
use App\Services\Templates\TemplateContract;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;

final class PlanTemplates
{
    private static function revision(object $brand, string $id): object
    {
        $row = DB::table('reference_templates')->where('brand_id', $brand->id)->where('workspace_id', $brand->workspace_id)->whereNull('revoked_at')->find($id);
        abort_unless($row, 404);

        return $row;
    }

    /**
     * Store the template.v1 spec for a reference template version and point its family at it.
     * A full template.v1 document (from Templates\Mapper::fromAnalysis) is stored as given; otherwise
     * the version is mapped with the given overrides. Either way it is validated against the
     * private reference material first. Registering an already registered version is a no-op.
     */
    public static function register(object $brand, string $revision, array $spec = []): void
    {
        DB::transaction(function () use ($brand, $revision, $spec) {
            $row = self::revision($brand, $revision);
            ReferenceAnalysis::source($brand, $row->source_id, true);
            $family = DB::table('template_families')->lockForUpdate()->find($row->family_id);
            if ($family) {
                abort_unless($family->brand_id === $brand->id && $family->workspace_id === $brand->workspace_id && ! $family->revoked_at, 404);
            }
            if (DB::table('template_specs')->find($revision)) {
                return;
            }
            $spec = TemplateContract::validate(isset($spec['schema']) ? $spec : Mapper::fromRevision($row, $spec), Mapper::context($row));
            $json = json_encode($spec, JSON_THROW_ON_ERROR);
            DB::table('template_specs')->insert(['id' => $revision, 'spec' => $json, 'digest' => hash('sha256', $json), 'schema' => TemplateContract::SCHEMA, 'created_at' => now()]);
            $fields = ['working_id' => $revision, 'name' => Str::limit((string) $spec['name'], 200, ''), 'updated_at' => now()];
            if (! $family) {
                DB::table('template_families')->insert($fields + ['id' => $row->family_id, 'brand_id' => $brand->id, 'workspace_id' => $brand->workspace_id,
                    'source_id' => $row->source_id, 'stage' => 'not_refined', 'lock_version' => 1, 'created_at' => now()]);
            } elseif (self::revision($brand, $family->working_id)->version < $row->version) {
                abort_if($family->archived_at || $family->stage === 'archived', 409, 'Restore this family before editing.');
                DB::table('template_families')->where('id', $row->family_id)->update($fields + ['stage' => 'refining', 'lock_version' => $family->lock_version + 1]);
            }
        });
    }

    public static function read(object $brand, string $revision): array
    {
        $r = self::revision($brand, $revision);
        ReferenceAnalysis::source($brand, $r->source_id);
        $family = DB::table('template_families')->where('workspace_id', $brand->workspace_id)->where('brand_id', $brand->id)->whereNull('revoked_at')->find($r->family_id);
        $spec = DB::table('template_specs')->find($revision);
        abort_unless($spec && $family, 404);

        return ['id' => $revision, 'family_id' => $r->family_id, 'version' => $r->version, 'source_id' => $r->source_id, 'analysis_id' => $r->analysis_id, 'status' => $r->status, 'spec' => json_decode($spec->spec, true, 512, JSON_THROW_ON_ERROR), 'digest' => $spec->digest, 'name' => $family->name, 'approved_id' => $family->approved_id, 'working_id' => $family->working_id, 'cover_id' => $family->cover_id, 'stage' => $family->archived_at ? 'archived' : $family->stage, 'lock_version' => $family->lock_version];
    }

    public static function approved(object $brand, string $revision): array
    {
        $row = self::read($brand, $revision);
        abort_unless($row['stage'] !== 'archived' && $row['approved_id'] === $revision && $row['status'] === 'approved', 409, 'Choose a tested and approved revision.');

        return $row;
    }

    /**
     * Whether production may render this revision now: the active version, a version the owner
     * released earlier (a schedule stays pinned to it, PLAN2-15), or an experiment arm approved for
     * testing while it is assigned. Review evidence, rights and archive state are checked every time.
     */
    public static function producible(object $brand, string $revision): array
    {
        $row = self::read($brand, $revision);
        ReferenceAnalysis::source($brand, $row['source_id'], true);
        $review = DB::table('template_reviews')->where('brand_id', $brand->id)->where('revision_id', $revision)->first();
        $reviewed = $review && hash_equals($review->revision_digest, $row['digest']);
        $released = $row['approved_id'] === $revision || ($reviewed && $review->purpose === 'release');
        $testing = $reviewed && $review->purpose === 'test' && DB::table('template_experiment_assignments as a')
            ->join('template_recommendations as t', 't.id', '=', 'a.recommendation_id')->join('experiments as e', 'e.id', '=', 't.experiment_id')
            ->where('a.brand_id', $brand->id)->where('a.revision_id', $revision)->where('a.state', 'assigned')->where('e.state', 'registered')->exists();
        abort_unless($row['stage'] !== 'archived' && $row['status'] === 'approved' && ($released || $testing), 409, 'Choose a tested and approved revision.');

        return $row;
    }

    /** Revocation or expiry: every family derived from the source loses access, pointers and private artifacts. Rows stay for audit. */
    public static function revoke(string $source): void
    {
        $revisions = DB::table('reference_templates')->where('source_id', $source)->pluck('id');
        if ($revisions->isEmpty()) {
            return;
        }
        $families = DB::table('reference_templates')->where('source_id', $source)->distinct()->pluck('family_id');
        DB::table('template_families')->whereIn('id', $families)->whereNull('revoked_at')
            ->update(['revoked_at' => now(), 'approved_id' => null, 'cover_id' => null, 'updated_at' => now()]);
        Scheduling::revoke($revisions->all());
        DB::table('template_specs')->whereIn('id', $revisions)->delete();
        PlanAssets::purge($revisions->all());
    }
}
