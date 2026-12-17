<?php

namespace App\Services\Scheduling;

use App\Services\Publishing\Destinations;
use App\Services\Publishing\EpisodeDelivery;
use App\Services\Scheduling;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;
use Throwable;

/**
 * Calendar page props (PLAN2-27): real occurrences with their immutable
 * snapshots, generation state from the occurrence and episode, and each
 * destination's delivery state. A review digest is offered only for a ready
 * episode whose delivery still needs the owner's decision.
 */
final class Calendar
{
    private const REVIEWABLE = ['awaiting_review', 'export_ready', 'missed'];

    public static function read(object $brand): array
    {
        $scope = fn ($table) => DB::table($table)->where('brand_id', $brand->id)->where('workspace_id', $brand->workspace_id);
        $schedules = $scope('template_schedules')->orderBy('name')
            ->get(['id', 'name', 'state', 'pause_reason', 'mode', 'timezone', 'version', 'revision_id', 'generate_at', 'publish_slots', 'daily_count', 'weekly_count', 'notifications']);
        foreach ($schedules as $s) {
            $s->notifications = Notices::settings($s->notifications);
            $s->publish_slots = array_slice(json_decode($s->publish_slots, true), 0, $s->daily_count);
        }
        $slots = $scope('schedule_occurrences')->orderByRaw('case when publish_at >= ? then 0 else 1 end', [now()])
            ->orderByRaw('case when publish_at >= ? then publish_at end asc', [now()])->orderByDesc('publish_at')->limit(300)
            ->get(['id', 'schedule_id', 'state', 'reason', 'notice', 'snapshot', 'local_date', 'due_at', 'publish_at', 'version', 'topic_id']);
        $ids = $slots->pluck('id');
        $deliveries = DB::table('occurrence_deliveries as d')->join('schedule_targets as t', 't.id', '=', 'd.target_id')
            ->leftJoin('publications as p', function ($join) use ($brand) {
                $join->on('p.id', '=', 'd.publication_id')->where('p.brand_id', $brand->id);
            })
            ->whereIn('d.occurrence_id', $ids)->orderBy('t.platform')->orderBy('d.id')
            ->get(['d.id', 'd.occurrence_id', 'd.state', 'd.reason', 'd.channel', 'd.simulated', 't.id as target_id', 't.platform', 't.account_id', 't.profile_id', 'p.state as publication'])
            ->groupBy('occurrence_id');
        $episodes = $scope('episodes')->whereIn('occurrence_id', $ids)->get()->keyBy('occurrence_id');
        $topics = $scope('topic_candidates')->whereIn('id', $slots->pluck('topic_id'))->pluck('title', 'id');
        foreach ($slots as $slot) {
            $slot->snapshot = json_decode($slot->snapshot, true, flags: JSON_THROW_ON_ERROR);
            $slot->topic = $topics->get($slot->topic_id);
            $episode = $episodes->get($slot->id);
            $review = $episode ? json_decode($episode->review, true) : [];
            $slot->episode = $episode ? ['state' => $episode->state, 'master' => $episode->master_id !== null, 'qa' => (bool) (json_decode($episode->qa, true)['qa'] ?? false),
                'honesty' => $review['honesty'] ?? null, 'checks' => $review['checks'] ?? []] : null;
            $slot->deliveries = collect($deliveries->get($slot->id, []))->map(fn ($d) => [
                'id' => $d->id, 'state' => $d->state, 'reason' => $d->reason, 'channel' => $d->channel, 'platform' => $d->platform, 'simulated' => (bool) $d->simulated,
                'publication' => $d->publication, 'digest' => self::digest($episode, $d),
            ])->values()->all();
            $slot->late = Carbon::parse($slot->publish_at)->addMinutes(Deliveries::WINDOW_MINUTES)->isPast();
            $slot->publish_at = Carbon::parse($slot->publish_at)->toIso8601ZuluString();
            $slot->due_at = Carbon::parse($slot->due_at)->toIso8601ZuluString();
        }
        $revisions = $scope('template_families')->whereNull('revoked_at')->whereNotNull('approved_id')->where('stage', '!=', 'archived')
            ->get(['approved_id as id', 'name'])->filter(fn ($r) => Scheduling::approved($brand, $r->id))->values();
        $accounts = $scope('social_accounts')->where('state', 'connected')->get(['id', 'platform', 'title as label']);
        $profiles = DB::table('studio_connections')->where('brand_id', $brand->id)->whereIn('platform', ['youtube', 'tiktok', 'instagram', 'facebook'])->get(['id', 'platform', 'label']);

        $activity = Notices::feed($brand);
        $emailEnabled = (bool) config('studio.scheduling.failure_email');

        return compact('schedules', 'slots', 'revisions', 'accounts', 'profiles', 'activity', 'emailEnabled');
    }

    /** The exact binding the owner approves; null when there is nothing to review. */
    private static function digest(?object $episode, object $delivery): ?string
    {
        if (! $episode || $episode->state !== 'ready' || ! in_array($delivery->state, self::REVIEWABLE, true)) {
            return null;
        }
        try {
            $target = (object) ['id' => $delivery->target_id, 'account_id' => $delivery->account_id, 'profile_id' => $delivery->profile_id];

            return EpisodeDelivery::binding($episode, $target, Destinations::metadata($delivery->platform, json_decode($episode->metadata, true)[$delivery->target_id] ?? []));
        } catch (Throwable) {
            return null;
        }
    }
}
