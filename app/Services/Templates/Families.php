<?php

namespace App\Services\Templates;

use App\Services\ReferenceAnalysis;
use App\Services\ReferenceTemplates;
use Illuminate\Support\Arr;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;

/**
 * Template families (PLAN2-12): one brand, immutable versions, a working and an approved pointer.
 *
 * Every change takes the family row lock and checks the caller's base revision against the current
 * working pointer, so of two concurrent edits from the same base exactly one appends a version and
 * the other gets a conflict with a comparison link. Versions are never mutated: restoring appends a
 * copy, duplicating starts a new unscheduled family that keeps the source restrictions, archiving
 * pauses schedules. A revoked family is inaccessible (404) while its rows and audit events remain.
 */
final class Families
{
    /** [revision, family]. Foreign, unknown or revoked records are not found. */
    public static function locate(object $brand, string $revisionId, bool $lock = false): array
    {
        $revision = ReferenceTemplates::scoped($brand)->find($revisionId);
        abort_unless($revision && ! $revision->revoked_at, 404);
        $query = DB::table('template_families')->where('workspace_id', $brand->workspace_id)->where('brand_id', $brand->id);
        $family = ($lock ? $query->lockForUpdate() : $query)->find($revision->family_id);
        abort_unless($family && ! $family->revoked_at, 404);

        return [$revision, $family];
    }

    private static function spec(string $revisionId): array
    {
        $row = DB::table('template_specs')->find($revisionId);
        abort_unless($row, 409, 'This version has no production spec.');

        return json_decode($row->spec, true, 512, JSON_THROW_ON_ERROR);
    }

    /** Version history, oldest first, with pointers. */
    public static function history(object $brand, string $revisionId): array
    {
        [, $family] = self::locate($brand, $revisionId);
        $versions = DB::table('reference_templates as r')->where('r.workspace_id', $brand->workspace_id)->where('r.brand_id', $brand->id)
            ->where('r.family_id', $family->id)->leftJoin('template_specs as s', 's.id', '=', 'r.id')->orderBy('r.version')
            ->get(['r.id', 'r.version', 'r.origin', 'r.based_on_id', 'r.status', 'r.created_at', 's.digest'])
            ->map(fn ($v) => [...(array) $v, 'working' => $v->id === $family->working_id, 'approved' => $v->id === $family->approved_id])->all();

        return ['family' => ['id' => $family->id, 'name' => $family->name, 'stage' => $family->archived_at ? 'archived' : $family->stage,
            'working_id' => $family->working_id, 'approved_id' => $family->approved_id, 'lock_version' => $family->lock_version,
            'archived_at' => $family->archived_at, 'duplicated_from_id' => $family->duplicated_from_id], 'versions' => $versions];
    }

    /** Field-level comparison of two versions in one family. */
    public static function diff(object $brand, string $from, string $to): array
    {
        [$a, $family] = self::locate($brand, $from);
        [$b] = self::locate($brand, $to);
        abort_unless($a->family_id === $b->family_id, 404);
        $before = Arr::dot(self::spec($a->id));
        $after = Arr::dot(self::spec($b->id));
        $changes = [];
        foreach (array_unique([...array_keys($before), ...array_keys($after)]) as $path) {
            if (($before[$path] ?? null) !== ($after[$path] ?? null)) {
                $changes[] = ['path' => $path, 'before' => $before[$path] ?? null, 'after' => $after[$path] ?? null];
            }
        }
        $beatsA = self::spec($a->id)['beats'];
        $beatsB = self::spec($b->id)['beats'];

        return ['family_id' => $family->id, 'from' => ['id' => $a->id, 'version' => $a->version], 'to' => ['id' => $b->id, 'version' => $b->version],
            'changes' => $changes, 'beats' => ['added' => array_values(array_diff($beatsB, $beatsA)), 'removed' => array_values(array_diff($beatsA, $beatsB))]];
    }

    /**
     * Append one immutable version to a family. The caller holds the family lock and has checked its base.
     * Returns the new revision ID. Batch D refinements accept through this method.
     */
    public static function append(object $brand, int $user, object $family, object $base, array $spec, string $origin): string
    {
        $context = Mapper::context($base);
        $spec = TemplateContract::validate($spec, $context);
        $id = (string) Str::uuid();
        $version = (int) ReferenceTemplates::scoped($brand)->where('family_id', $family->id)->max('version') + 1;
        self::copy($base, $id, $family->id, $version, $origin, $spec, $user);
        $updated = DB::table('template_families')->where('id', $family->id)->where('lock_version', $family->lock_version)->update([
            'working_id' => $id, 'name' => $spec['name'], 'stage' => 'refining', 'archived_at' => null,
            'lock_version' => $family->lock_version + 1, 'updated_at' => now()]);
        // The row lock makes this unreachable; the version check also protects callers that forgot the lock.
        abort_unless($updated === 1, 409, 'This template changed. Reload and compare.');

        return $id;
    }

    private static function copy(object $base, string $id, string $familyId, int $version, string $origin, array $spec, int $user): void
    {
        $json = json_encode($spec, JSON_THROW_ON_ERROR);
        DB::table('reference_templates')->insert([
            'id' => $id, 'workspace_id' => $base->workspace_id, 'brand_id' => $base->brand_id, 'family_id' => $familyId, 'version' => $version,
            'source_id' => $base->source_id, 'analysis_id' => $base->analysis_id, 'format' => $spec['format'], 'platform' => $spec['platform'],
            'hook' => $spec['hook'], 'beats' => json_encode($spec['beats']), 'parameters' => json_encode($spec['parameters']),
            'exclusions' => $base->exclusions, 'audience' => $spec['audience'], 'premises' => json_encode($spec['premises']),
            // Originality findings carry over; a held version stays held until an owner review clears a new one.
            'originality' => $base->originality, 'status' => $base->status === 'too_similar' ? 'too_similar' : 'pending_review',
            'review' => null, 'launches' => '[]', 'user_id' => $user, 'origin' => $origin, 'based_on_id' => $base->id,
            'created_at' => now(), 'updated_at' => now()]);
        DB::table('template_specs')->insert(['id' => $id, 'spec' => $json, 'digest' => hash('sha256', $json), 'schema' => TemplateContract::SCHEMA, 'created_at' => now()]);
    }

    /** Same Idempotency-Key and payload returns the first result; a changed payload is a conflict. */
    public static function replay(object $brand, string $operation, string $key, string $digest): ?string
    {
        $previous = DB::table('template_operations')->where('brand_id', $brand->id)->where('request_key', hash('sha256', $key))->first();
        if (! $previous) {
            return null;
        }
        abort_unless($previous->operation === $operation && hash_equals($previous->digest, $digest), 409, 'This Idempotency-Key was used with a different request.');

        return $previous->result_id;
    }

    public static function record(object $brand, int $user, string $operation, string $key, string $digest, string $family, string $result): void
    {
        DB::table('template_operations')->insert(['id' => (string) Str::uuid(), 'workspace_id' => $brand->workspace_id, 'brand_id' => $brand->id,
            'user_id' => $user, 'operation' => $operation, 'request_key' => hash('sha256', $key), 'digest' => $digest,
            'family_id' => $family, 'result_id' => $result, 'created_at' => now()]);
    }

    /** Conflict payload: the caller's base is outdated. */
    private static function conflict(object $family, string $base): array
    {
        return ['conflict' => ['code' => 'stale_base', 'message' => 'This template changed since you opened it. Compare the versions before trying again.',
            'working_id' => $family->working_id, 'base_id' => $base, 'compare' => "/templates/$family->working_id?compare=$base"]];
    }

    /**
     * Append a copy of an earlier version as the new working revision, after rechecking source rights.
     * Restoring an archived family also takes it out of the archive. Never mutates the restored version.
     *
     * @return array{id?: string, version?: int, replayed?: bool, conflict?: array}
     */
    public static function restore(object $brand, int $user, string $revisionId, string $base, string $key): array
    {
        return DB::transaction(function () use ($brand, $user, $revisionId, $base, $key) {
            [$revision, $family] = self::locate($brand, $revisionId, true);
            $digest = hash('sha256', "restore|$revisionId|$base");
            if ($previous = self::replay($brand, 'restore', $key, $digest)) {
                return ['id' => $previous, 'version' => (int) DB::table('reference_templates')->where('id', $previous)->value('version'), 'replayed' => true];
            }
            ReferenceAnalysis::source($brand, $revision->source_id, true);
            if ($base !== $family->working_id) {
                return self::conflict($family, $base);
            }
            abort_if(! $family->archived_at && $revision->id === $family->working_id, 409, 'This version is already the working revision.');
            $id = self::append($brand, $user, $family, $revision, self::spec($revision->id), 'restore');
            self::record($brand, $user, 'restore', $key, $digest, $family->id, $id);

            return ['id' => $id, 'version' => (int) DB::table('reference_templates')->where('id', $id)->value('version'), 'replayed' => false];
        });
    }

    /** A new unscheduled family from one version. It keeps the same source, analysis and rights restrictions. */
    public static function duplicate(object $brand, int $user, string $revisionId, ?string $name, string $key): array
    {
        return DB::transaction(function () use ($brand, $user, $revisionId, $name, $key) {
            [$revision, $family] = self::locate($brand, $revisionId, true);
            $digest = hash('sha256', "duplicate|$revisionId|".($name ?? ''));
            if ($previous = self::replay($brand, 'duplicate', $key, $digest)) {
                return ['id' => $previous, 'family_id' => DB::table('reference_templates')->where('id', $previous)->value('family_id'), 'replayed' => true];
            }
            ReferenceAnalysis::source($brand, $revision->source_id, true);
            $spec = self::spec($revision->id);
            $spec['name'] = Str::limit($name ?? 'Copy of '.$spec['name'], 120, '');
            $spec = TemplateContract::validate($spec, Mapper::context($revision));
            $newFamily = (string) Str::uuid();
            $id = (string) Str::uuid();
            self::copy($revision, $id, $newFamily, 1, 'duplicate', $spec, $user);
            DB::table('template_families')->insert(['id' => $newFamily, 'workspace_id' => $brand->workspace_id, 'brand_id' => $brand->id,
                'name' => $spec['name'], 'working_id' => $id, 'stage' => 'not_refined', 'source_id' => $family->source_id ?? $revision->source_id,
                'lock_version' => 1, 'duplicated_from_id' => $revision->id, 'created_at' => now(), 'updated_at' => now()]);
            self::record($brand, $user, 'duplicate', $key, $digest, $newFamily, $id);

            return ['id' => $id, 'family_id' => $newFamily, 'replayed' => false];
        });
    }

    /** Pause schedules and move the family to Archived. Repeated requests converge. */
    public static function archive(object $brand, string $revisionId): array
    {
        return DB::transaction(function () use ($brand, $revisionId) {
            [, $family] = self::locate($brand, $revisionId, true);
            if ($family->archived_at) {
                return ['family_id' => $family->id, 'paused' => 0, 'replayed' => true];
            }
            DB::table('template_families')->where('id', $family->id)->update(['archived_at' => now(), 'stage' => 'archived',
                'lock_version' => $family->lock_version + 1, 'updated_at' => now()]);
            $paused = DB::table('template_schedules')->where('workspace_id', $brand->workspace_id)->where('brand_id', $brand->id)
                ->whereIn('revision_id', DB::table('reference_templates')->where('family_id', $family->id)->select('id'))
                ->where('state', 'active')->update(['state' => 'paused', 'pause_reason' => 'Template archived.', 'updated_at' => now()]);

            return ['family_id' => $family->id, 'paused' => $paused, 'replayed' => false];
        });
    }
}
