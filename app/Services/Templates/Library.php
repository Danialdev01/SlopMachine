<?php

namespace App\Services\Templates;

use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;

/**
 * Read model for the Templates page (PLAN2-09/10): one card per family with view membership,
 * filters, counts and action eligibility. Views follow plan2 section 3:
 * - not_refined: first valid analysis saved, no refinement yet;
 * - refining: a working revision newer than the last approval is open;
 * - ready: an approved revision is usable even if a newer draft exists;
 * - scheduled: ready with at least one enabled schedule;
 * - archived: read-only history;
 * - all: every accessible family. Revocation overrides every active view: a revoked family only
 *   appears in All as a minimal unavailable record without cover, rules or actions.
 */
final class Library
{
    public const VIEWS = ['all', 'not_refined', 'refining', 'ready', 'scheduled', 'archived'];

    public const LIMIT = 200;

    public static function filters(array $query): array
    {
        $view = in_array($query['view'] ?? null, self::VIEWS, true) ? $query['view'] : 'all';
        $style = in_array($query['style'] ?? null, TemplateContract::STYLES, true) ? $query['style'] : '';
        $language = in_array($query['language'] ?? null, ['en', 'ms'], true) ? $query['language'] : '';
        $q = is_string($query['q'] ?? null) ? mb_substr(trim($query['q']), 0, 100) : '';

        return compact('view', 'q', 'style', 'language');
    }

    public static function page(object $brand, array $filters): array
    {
        $families = DB::table('template_families')->where('workspace_id', $brand->workspace_id)->where('brand_id', $brand->id)
            ->orderByDesc('updated_at')->orderBy('id')->limit(self::LIMIT)->get();
        $ids = $families->pluck('id');
        $revisions = DB::table('reference_templates')->whereIn('family_id', $ids)->where('brand_id', $brand->id)
            ->get(['id', 'family_id', 'version', 'status', 'source_id', 'launches'])->groupBy('family_id');
        $specs = DB::table('template_specs')->whereIn('id', $families->pluck('working_id')->merge($families->pluck('approved_id'))->filter())->get()->keyBy('id');
        $sources = DB::table('research_sources')->where('brand_id', $brand->id)->whereIn('id', $families->pluck('source_id')->filter())->get(['id', 'expires_on'])->keyBy('id');
        $schedules = DB::table('template_schedules as s')->join('reference_templates as r', 'r.id', '=', 's.revision_id')
            ->where('s.brand_id', $brand->id)->whereIn('r.family_id', $ids)->get(['s.id', 's.state', 'r.family_id'])->groupBy('family_id');
        $active = $schedules->map(fn ($list) => $list->where('state', 'active')->pluck('id'));
        $targets = DB::table('schedule_targets')->whereIn('schedule_id', $active->flatten())->get(['schedule_id'])->groupBy('schedule_id');
        $next = DB::table('schedule_occurrences')->whereIn('schedule_id', $active->flatten())->where('state', 'pending')->where('publish_at', '>', now())
            ->groupBy('schedule_id')->selectRaw('schedule_id, min(publish_at) as next_at')->pluck('next_at', 'schedule_id');
        $generated = DB::table('schedule_occurrences')->whereIn('schedule_id', $schedules->flatten()->pluck('id'))->whereNotNull('project_id')
            ->groupBy('schedule_id')->selectRaw('schedule_id, count(*) as n')->pluck('n', 'schedule_id');

        $cards = $families->map(function ($f) use ($revisions, $specs, $sources, $schedules, $active, $targets, $next, $generated) {
            $versions = $revisions->get($f->id, collect());
            $working = $versions->firstWhere('id', $f->working_id);
            $approved = $f->approved_id ? $versions->firstWhere('id', $f->approved_id) : null;
            if ($f->revoked_at || ! $working) {
                return ['id' => $f->id, 'name' => $f->name, 'revoked' => true, 'revoked_at' => $f->revoked_at, 'versions' => $versions->count(),
                    'views' => ['all'], 'actions' => [], 'notice' => 'Source permission ended. Reuse, previews and schedules are stopped.'];
            }
            $spec = json_decode($specs->get($f->working_id)?->spec ?? 'null', true) ?? [];
            $source = $sources->get($f->source_id);
            $rights = (bool) $source && $source->expires_on > today()->toDateString();
            $enabled = $active->get($f->id, collect());
            $archived = (bool) $f->archived_at;
            $views = ['all'];
            if ($archived) {
                $views[] = 'archived';
            } else {
                if ($f->stage === 'not_refined' && ! $approved) {
                    $views[] = 'not_refined';
                }
                if ($f->stage === 'refining' && $f->working_id !== $f->approved_id) {
                    $views[] = 'refining';
                }
                if ($approved && $approved->status === 'approved') {
                    $views[] = 'ready';
                    if ($enabled->isNotEmpty()) {
                        $views[] = 'scheduled';
                    }
                }
            }
            $held = $working->status === 'too_similar';
            $nextRun = $enabled->map(fn ($id) => $next->get($id))->filter()->min();
            $card = [
                'id' => $f->id, 'name' => $f->name, 'revoked' => false, 'archived' => $archived, 'archived_at' => $f->archived_at,
                'stage' => $archived ? 'archived' : $f->stage, 'views' => $views,
                'working' => ['id' => $working->id, 'version' => $working->version, 'status' => $working->status],
                'approved' => $approved ? ['id' => $approved->id, 'version' => $approved->version] : null,
                'versions' => $versions->count(), 'lock_version' => $f->lock_version,
                'style' => $spec['style'] ?? null, 'language' => $spec['language'] ?? null, 'duration_ms' => $spec['parameters']['duration_ms'] ?? null,
                'cover' => $approved && $f->cover_id && $rights ? '/v1/plan-assets/'.$f->cover_id : null,
                'held' => $held, 'rights' => ['current' => $rights, 'expires_on' => $source?->expires_on],
                'metrics' => [
                    'generated' => (int) $schedules->get($f->id, collect())->sum(fn ($s) => $generated->get($s->id, 0))
                        + $versions->sum(fn ($v) => count(json_decode($v->launches ?? '[]', true) ?: [])),
                    'destinations' => $enabled->sum(fn ($id) => $targets->get($id, collect())->count()),
                    'next_run' => $nextRun ? Carbon::parse($nextRun)->toIso8601String() : null,
                    // Measured performance arrives with PLAN2-30 attribution; until then it is unknown, never zero.
                    'performance' => null,
                ],
            ];
            $card['actions'] = self::actions($card);

            return $card;
        });

        $matching = $cards->filter(function ($c) use ($filters) {
            return ($filters['q'] === '' || str_contains(mb_strtolower($c['name']), mb_strtolower($filters['q'])))
                && ($filters['style'] === '' || ($c['style'] ?? null) === $filters['style'])
                && ($filters['language'] === '' || ($c['language'] ?? null) === $filters['language']);
        });
        $counts = collect(self::VIEWS)->mapWithKeys(fn ($v) => [$v => $matching->filter(fn ($c) => in_array($v, $c['views'], true))->count()]);

        return ['filters' => $filters, 'counts' => $counts->all(), 'total' => $cards->count(),
            'families' => $matching->filter(fn ($c) => in_array($filters['view'], $c['views'], true))->values()->all()];
    }

    /** Eligible actions for a card, each with a reason when disabled. */
    public static function actions(array $c): array
    {
        $working = $c['working']['id'];
        $blocked = ! $c['rights']['current'] ? 'Source permission expired. Renew it in Research first.' : null;
        $actions = [];
        if ($c['archived']) {
            return [['key' => 'restore', 'label' => 'Restore', 'enabled' => ! $blocked, 'reason' => $blocked]];
        }
        if (in_array('ready', $c['views'], true)) {
            // Production uses the approved revision, whose originality review is settled; a held newer draft does not block it.
            $production = $blocked;
            $actions[] = ['key' => 'generate', 'label' => 'Generate', 'href' => '/templates/'.$c['approved']['id'], 'enabled' => ! $production, 'reason' => $production];
            $actions[] = in_array('scheduled', $c['views'], true)
                ? ['key' => 'schedule', 'label' => 'Manage schedule', 'href' => '/calendar', 'enabled' => true, 'reason' => null]
                : ['key' => 'schedule', 'label' => 'Schedule', 'href' => '/templates/'.$c['approved']['id'], 'enabled' => ! $production, 'reason' => $production];
        }
        if (in_array('refining', $c['views'], true)) {
            $actions[] = ['key' => 'resume', 'label' => 'Resume', 'href' => "/templates/$working/refine", 'enabled' => ! $blocked, 'reason' => $blocked];
            if ($c['versions'] > 1) {
                $actions[] = ['key' => 'compare', 'label' => 'Compare', 'href' => "/templates/$working", 'enabled' => true, 'reason' => null];
            }
        }
        if (in_array('not_refined', $c['views'], true)) {
            $actions[] = ['key' => 'refine', 'label' => 'Inspect and refine', 'href' => "/templates/$working/refine", 'enabled' => ! $blocked, 'reason' => $blocked];
        }
        $actions[] = ['key' => 'duplicate', 'label' => 'Duplicate', 'enabled' => ! $blocked, 'reason' => $blocked];
        $actions[] = ['key' => 'archive', 'label' => 'Archive', 'enabled' => true, 'reason' => null];

        return $actions;
    }

    /** Detail for /templates/{id}: history and a comparison with the requested or previous version. */
    public static function detail(object $brand, string $revisionId, ?string $compare): array
    {
        $history = Families::history($brand, $revisionId);
        $versions = collect($history['versions']);
        $current = $versions->firstWhere('id', $revisionId);
        $against = $compare && $versions->firstWhere('id', $compare) ? $compare
            : ($versions->where('version', '<', $current['version'])->last()['id'] ?? null);
        $spec = json_decode(DB::table('template_specs')->find($revisionId)?->spec ?? 'null', true);

        return [...$history, 'selected' => $revisionId, 'spec' => $spec,
            'diff' => $against && $against !== $revisionId ? Families::diff($brand, $against, $revisionId) : null];
    }
}
