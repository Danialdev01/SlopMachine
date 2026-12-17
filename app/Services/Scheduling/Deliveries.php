<?php

namespace App\Services\Scheduling;

use App\Services\Publications;
use App\Services\Publishing\Destinations;
use App\Services\Publishing\EpisodeDelivery;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Symfony\Component\HttpKernel\Exception\HttpExceptionInterface;

/**
 * Release-time delivery (Plan 2 section 8). API destinations queued under
 * automatic mode, or approved by the owner, are sent once at their release time
 * and only inside a short window. Every boundary is rechecked through
 * Publications::scheduledBlock, plus passed QA and the delivery switch.
 * Manual destinations are never selected here; they keep export packages.
 * A missed window is recorded, never backfilled.
 */
final class Deliveries
{
    public const WINDOW_MINUTES = 15;

    /**
     * Sends due releases: automatic-mode intents that are queued, and intents the owner approved.
     *
     * @return array<string, string> delivery id => outcome
     */
    public static function automatic(?Carbon $now = null): array
    {
        $now ??= now();
        $ids = DB::table('occurrence_deliveries as d')->join('schedule_occurrences as o', 'o.id', '=', 'd.occurrence_id')
            ->whereIn('d.state', ['queued', 'approved'])->where('d.channel', 'api')->where('o.state', 'ready')->where('o.publish_at', '<=', $now)
            // Approved after its window: the owner sends it, the scheduler does not backfill it.
            ->orderByRaw("case when d.state = 'queued' then 0 else 1 end")->orderByDesc('o.publish_at')->orderBy('d.id')->limit(100)->pluck('d.id');
        $out = [];
        foreach ($ids as $id) {
            if (($outcome = self::send($id, $now)) !== null) {
                $out[$id] = $outcome;
            }
        }

        return $out;
    }

    private static function send(string $id, Carbon $now): ?string
    {
        $row = DB::table('occurrence_deliveries as d')->join('schedule_occurrences as o', 'o.id', '=', 'd.occurrence_id')
            ->join('schedule_targets as t', 't.id', '=', 'd.target_id')->where('d.id', $id)
            ->first(['d.id', 'd.state', 'd.approved_at', 'd.approval_digest', 'd.occurrence_id', 'o.schedule_id', 'o.brand_id', 'o.publish_at', 'o.snapshot', 't.id as target_id', 't.account_id', 't.profile_id', 't.platform']);
        $brand = DB::table('brands')->find($row->brand_id);
        $approved = $row->state === 'approved';
        $ends = Carbon::parse($row->publish_at)->addMinutes(self::WINDOW_MINUTES);

        if ($ends->lt($now)) {
            return $approved && Carbon::parse($row->approved_at)->gt($ends) ? null
                : self::mark($brand, $row, 'missed', 'The release window passed before delivery. Missed releases are not backfilled; review it to release it yourself.');
        }
        if ($row->profile_id || ! $row->account_id) {
            return self::mark($brand, $row, 'export_ready', 'Manual destination: download the export package and post it yourself.');
        }
        $snapshot = json_decode($row->snapshot, true, flags: JSON_THROW_ON_ERROR);
        // An owner approval is the release decision; only unattended sends need the mode and switch.
        if (! $approved && (($snapshot['mode'] ?? null) !== 'automatic' || ! config('studio.scheduling.automatic_delivery'))) {
            return self::mark($brand, $row, 'awaiting_review', 'Automatic delivery is switched off; review before upload.');
        }
        $episode = DB::table('episodes')->where('brand_id', $brand->id)->where('occurrence_id', $row->occurrence_id)->where('state', 'ready')->first();
        if (! $episode || ! (json_decode($episode->qa, true)['qa'] ?? false)) {
            return self::mark($brand, $row, 'awaiting_review', 'Quality checks have not passed; review before upload.');
        }
        $target = DB::table('schedule_targets')->find($row->target_id);
        try {
            $metadata = Destinations::metadata($target->platform, json_decode($episode->metadata, true)[$target->id] ?? []);
            $digest = EpisodeDelivery::binding($episode, $target, $metadata);
            $block = Publications::scheduledBlock($brand, $target, $metadata, $approved ? $row->approval_digest : $digest, $digest);
            if ($block) {
                return match ($block[0]) {
                    'paused' => self::wait($brand, $row, $block[1]),
                    'stale' => self::mark($brand, $row, 'awaiting_review', $block[1]),
                    default => self::mark($brand, $row, 'blocked', $block[1]),
                };
            }
            DB::transaction(function () use ($brand, $id, $digest, $approved) {
                if (! $approved) {
                    EpisodeDelivery::approve($brand, $id, $digest);
                }
                EpisodeDelivery::simulate($brand, $id);
            });
        } catch (HttpExceptionInterface $e) {
            return $e->getStatusCode() === 403
                ? self::wait($brand, $row, 'Live delivery is not available for this destination. Nothing was sent.')
                : self::mark($brand, $row, 'blocked', 'Release checks failed: '.($e->getMessage() ?: 'the reviewed output, rights or topic changed.').' Review the slot.');
        }
        self::event($brand, $approved ? 'delivery.approved_release' : 'delivery.automatic', $id, 'simulated');

        return 'simulated';
    }

    /** Move an unsent intent out of the queue. A changed state withdraws any earlier approval. */
    private static function mark(object $brand, object $row, string $state, string $reason): string
    {
        $changed = DB::table('occurrence_deliveries')->where('id', $row->id)->where('state', $row->state)
            ->update(['state' => $state, 'reason' => $reason, 'approval_digest' => null, 'approved_at' => null, 'updated_at' => now()]);
        if ($changed) {
            self::event($brand, 'delivery.'.$state, $row->id, $state);
            if ($state !== 'export_ready') {
                Notices::record($brand, $row->schedule_id, $state === 'awaiting_review' ? 'review' : $state, $row->occurrence_id, $reason);
            }
        }

        return $state;
    }

    private static function wait(object $brand, object $row, string $reason): string
    {
        DB::table('occurrence_deliveries')->where('id', $row->id)->where('state', $row->state)->update(['reason' => $reason, 'updated_at' => now()]);
        Notices::record($brand, $row->schedule_id, 'waiting', $row->occurrence_id, $reason);

        return 'waiting';
    }

    private static function event(object $brand, string $action, string $target, string $result): void
    {
        DB::table('studio_events')->insert(['trace_id' => (string) Str::uuid(), 'user_id' => null, 'workspace_id' => $brand->workspace_id, 'brand_id' => $brand->id,
            'action' => $action, 'target' => $target, 'revision' => null, 'affected' => 1, 'result' => $result]);
    }
}
