<?php

namespace App\Services;

use App\Services\Scheduling\Notices;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Illuminate\Validation\ValidationException;
use Throwable;

/**
 * Template schedules, occurrences and delivery intents (Plan 2 sections 4 and 8).
 *
 * A schedule is pinned to one approved revision. Wall times expand into UTC
 * occurrences with an immutable settings snapshot. Dispatch rechecks
 * freezes, approval, account and topic availability at each boundary,
 * never backfills a missed release and gives every occurrence one claim.
 */
class Scheduling
{
    public const MODES = ['draft', 'review', 'automatic'];

    /** The deterministic local script writer, or a brand planner profile (held until scheduled planning supports it). */
    public const PLANNERS = ['local_script', 'codex', 'claude-code', 'openai', 'anthropic', 'openrouter'];

    public static function create(object $brand, int $userId, string $revision, array $data): string
    {
        $template = PlanTemplates::approved($brand, $revision);
        $data = validator($data, [
            'name' => 'required|string|max:120', 'timezone' => 'required|timezone:all', 'generate_at' => 'required|date_format:H:i',
            'publish_slots' => 'required|array|min:1|max:6', 'publish_slots.*' => 'date_format:H:i|distinct', 'weekdays' => 'required|array|min:1|max:7', 'weekdays.*' => 'integer|between:1,7|distinct',
            'daily_count' => 'required|integer|between:1,6', 'mode' => 'required|in:'.implode(',', self::MODES), 'budget_minor' => 'integer|min:0', 'currency' => 'string|size:3',
            'topic_policy' => 'array', 'topic_policy.manual_first' => 'boolean', 'topic_policy.kinds' => 'array', 'topic_policy.kinds.*' => 'in:'.implode(',', Topics::KINDS),
            'targets' => 'required|array|min:1|max:12', 'targets.*.account_id' => 'nullable|uuid', 'targets.*.profile_id' => 'nullable|uuid',
            'weekly_count' => 'nullable|integer|between:1,42', 'planner' => 'array', 'planner.kind' => 'in:'.implode(',', self::PLANNERS), 'planner.profile_id' => 'nullable|uuid',
        ] + Notices::RULES)->validate();
        $planner = $data['planner']['kind'] ?? 'local_script';
        $plannerProfile = $planner === 'local_script' ? null : (AI\Planners::profile($brand, $planner, $data['planner']['profile_id'] ?? null)?->id);
        if ($data['daily_count'] > count($data['publish_slots'])) {
            throw ValidationException::withMessages(['daily_count' => 'Add a publishing slot for each daily video.']);
        }
        foreach ($data['publish_slots'] as $slot) {
            if ($slot <= $data['generate_at']) {
                throw ValidationException::withMessages(['generate_at' => 'Generation must start before every publishing slot on the same day.']);
            }
        }
        $targets = self::targets($brand, $data['targets']);

        return DB::transaction(function () use ($brand, $userId, $revision, $template, $data, $targets, $planner, $plannerProfile) {
            $id = (string) Str::uuid();
            DB::table('template_schedules')->insert([
                'id' => $id, 'workspace_id' => $brand->workspace_id, 'brand_id' => $brand->id, 'revision_id' => $revision, 'user_id' => $userId,
                'name' => Topics::text($data['name'], 120), 'timezone' => $data['timezone'], 'generate_at' => $data['generate_at'],
                'publish_slots' => json_encode(array_values($data['publish_slots'])), 'weekdays' => json_encode(array_values(array_map('intval', $data['weekdays']))),
                'daily_count' => $data['daily_count'], 'mode' => $data['mode'], 'budget_minor' => $data['budget_minor'] ?? 0, 'currency' => strtoupper($data['currency'] ?? 'MYR'),
                'topic_policy' => json_encode(['manual_first' => (bool) ($data['topic_policy']['manual_first'] ?? true), 'kinds' => $data['topic_policy']['kinds'] ?? Topics::KINDS, 'language' => $template['spec']['language'] ?? null]),
                'weekly_count' => $data['weekly_count'] ?? null, 'notifications' => json_encode(Notices::normalize($data['notifications'] ?? [])), 'planner_kind' => $planner, 'planner_profile_id' => $plannerProfile,
                'state' => 'active', 'created_at' => now(), 'updated_at' => now(),
            ]);
            foreach ($targets as $t) {
                DB::table('schedule_targets')->insert(['id' => (string) Str::uuid(), 'schedule_id' => $id, 'created_at' => now(), 'updated_at' => now()] + $t);
            }

            return $id;
        });
    }

    /** Each target references exactly one authorized account or manual profile of the brand. */
    private static function targets(object $brand, array $targets): array
    {
        $out = [];
        foreach ($targets as $i => $t) {
            $account = $t['account_id'] ?? null;
            $profile = $t['profile_id'] ?? null;
            if (($account === null) === ($profile === null)) {
                throw ValidationException::withMessages(["targets.$i" => 'Choose one account or one manual profile.']);
            }
            if ($account) {
                $row = DB::table('social_accounts')->where('workspace_id', $brand->workspace_id)->where('brand_id', $brand->id)->find($account);
                abort_unless($row, 404);
                $out[] = ['account_id' => $account, 'profile_id' => null, 'platform' => $row->platform];
            } else {
                $row = DB::table('studio_connections')->where('brand_id', $brand->id)->find($profile);
                abort_unless($row && in_array($row->platform, ['youtube', 'tiktok', 'instagram', 'facebook'], true), 404);
                $out[] = ['account_id' => null, 'profile_id' => $profile, 'platform' => $row->platform];
            }
        }
        if (count(array_unique(array_map(fn ($t) => ($t['account_id'] ?? '').'|'.($t['profile_id'] ?? ''), $out))) !== count($out)) {
            throw ValidationException::withMessages(['targets' => 'Each destination can be added once.']);
        }

        return $out;
    }

    /**
     * Expands wall times into UTC slots for local dates [from, from + days).
     * Nonexistent local times are skipped with a notice; a repeated local
     * time resolves to its first instant only. A weekly limit counts releases
     * from Monday of each local ISO week, so every window agrees on which
     * slots exceed it.
     */
    public static function expand(object $schedule, string $fromLocalDate, int $days): array
    {
        $tz = $schedule->timezone;
        $weekdays = json_decode($schedule->weekdays, true);
        $slots = array_slice(json_decode($schedule->publish_slots, true), 0, $schedule->daily_count);
        $weekly = isset($schedule->weekly_count) ? (int) $schedule->weekly_count : null;
        $out = [];
        $from = Carbon::parse($fromLocalDate, $tz)->startOfDay();
        $date = $weekly ? $from->copy()->startOfWeek(Carbon::MONDAY) : $from->copy();
        $end = $from->copy()->addDays($days);
        $week = null;
        $used = 0;
        for (; $date->lt($end); $date = $date->copy()->addDay()) {
            $local = $date->toDateString();
            if ($date->isoFormat('GGGG-WW') !== $week) {
                [$week, $used] = [$date->isoFormat('GGGG-WW'), 0];
            }
            if (! in_array($date->dayOfWeekIso, $weekdays, true)) {
                continue;
            }
            $visible = $date->gte($from);
            [$due, $dueNotice] = self::wall($local, $schedule->generate_at, $tz);
            foreach ($slots as $i => $time) {
                [$publish, $notice] = self::wall($local, $time, $tz);
                if ($publish !== null && $weekly !== null && $used >= $weekly) {
                    [$publish, $notice] = [null, "Weekly limit of $weekly releases reached."];
                }
                if ($publish === null) {
                    if ($visible) {
                        $out[] = ['local_date' => $local, 'slot' => $i, 'local' => $time, 'skipped' => true, 'notice' => $notice];
                    }

                    continue;
                }
                $used++;
                if ($visible) {
                    $out[] = ['local_date' => $local, 'slot' => $i, 'local' => $time, 'skipped' => false, 'publish_at' => $publish, 'due_at' => $due ?? $publish->copy()->subHour(), 'notice' => $notice ?? $dueNotice];
                }
            }
        }

        return $out;
    }

    /** @return array{0: ?Carbon, 1: ?string} */
    private static function wall(string $date, string $time, string $tz): array
    {
        $at = Carbon::createFromFormat('Y-m-d H:i', "$date $time", $tz);
        if ($at->format('H:i') !== $time) {
            return [null, "$time does not exist on $date in $tz (clock change)."];
        }
        $utc = $at->copy()->utc();
        $local = fn (Carbon $at) => $at->copy()->setTimezone($tz)->format('Y-m-d H:i');
        $earlier = $local($utc->copy()->subHour()) === "$date $time";
        $later = $local($utc->copy()->addHour()) === "$date $time";
        $notice = $earlier || $later ? "$time repeats on $date in $tz; the first one is used." : null;
        if ($earlier) {
            $utc = $utc->subHour();
        }

        return [$utc, $notice];
    }

    public static function snapshot(object $schedule): array
    {
        $revision = DB::table('template_specs')->find($schedule->revision_id);

        return [
            'schedule_version' => $schedule->version, 'revision_id' => $schedule->revision_id, 'digest' => $revision?->digest,
            'mode' => $schedule->mode, 'timezone' => $schedule->timezone, 'budget_minor' => (int) $schedule->budget_minor, 'currency' => $schedule->currency,
            'topic_policy' => json_decode($schedule->topic_policy, true), 'weekly_count' => $schedule->weekly_count ?? null,
            'planner' => ['kind' => $schedule->planner_kind ?? 'local_script', 'profile_id' => $schedule->planner_profile_id ?? null],
            'targets' => DB::table('schedule_targets')->where('schedule_id', $schedule->id)->orderBy('id')->get(['id', 'account_id', 'profile_id', 'platform'])->map(fn ($t) => (array) $t)->all(),
        ];
    }

    /** Inserts missing future occurrences. Idempotent per (schedule, instant, slot). */
    public static function materialize(object $schedule, ?Carbon $now = null, int $days = 2): int
    {
        $now ??= now();
        if ($schedule->state !== 'active') {
            return 0;
        }
        $snapshot = json_encode(self::snapshot($schedule), JSON_THROW_ON_ERROR);
        $rows = [];
        foreach (self::expand($schedule, $now->copy()->setTimezone($schedule->timezone)->toDateString(), $days) as $slot) {
            if ($slot['skipped'] || $slot['publish_at']->lte($now)) {
                continue;
            }
            $rows[] = ['id' => (string) Str::uuid(), 'workspace_id' => $schedule->workspace_id, 'brand_id' => $schedule->brand_id, 'schedule_id' => $schedule->id,
                'slot' => $slot['slot'], 'local_date' => $slot['local_date'], 'due_at' => $slot['due_at'], 'publish_at' => $slot['publish_at'],
                'snapshot' => $snapshot, 'notice' => $slot['notice'], 'state' => 'pending', 'created_at' => now(), 'updated_at' => now()];
        }

        return $rows ? DB::table('schedule_occurrences')->insertOrIgnore($rows) : 0;
    }

    /**
     * Claims and advances due occurrences. Two schedulers may run at once; the
     * conditional claim lets exactly one of them process each occurrence.
     */
    public static function dispatch(?Carbon $now = null): array
    {
        $now ??= now();
        $done = [];
        $failure = null;
        $due = DB::table('schedule_occurrences')->whereIn('state', ['pending', 'held'])->where('due_at', '<=', $now)->orderBy('due_at')->orderBy('id')->limit(100)->pluck('id');
        foreach ($due as $id) {
            // The claim rolls back with the reservation if a process dies.
            // One failing slot must not starve the others; the first failure is still raised.
            try {
                $result = DB::transaction(function () use ($id, $now) {
                    $claim = (string) Str::uuid();
                    $won = DB::table('schedule_occurrences')->where('id', $id)->whereIn('state', ['pending', 'held'])
                        ->where('due_at', '<=', $now)->update(['state' => 'claimed', 'claim' => $claim, 'updated_at' => now()]);

                    return $won ? self::advance($id, $claim, $now) : null;
                }, 3);
            } catch (Throwable $e) {
                $failure ??= $e;

                continue;
            }
            if ($result !== null) {
                $done[$id] = $result;
            }
        }
        if ($failure) {
            throw $failure;
        }

        return $done;
    }

    private static function advance(string $id, string $claim, Carbon $now): string
    {
        $o = DB::table('schedule_occurrences')->where('id', $id)->where('claim', $claim)->lockForUpdate()->first();
        if (! $o) {
            return 'lost';
        }
        $schedule = DB::table('template_schedules')->find($o->schedule_id);
        $brand = DB::table('brands')->find($o->brand_id);
        $snapshot = json_decode($o->snapshot, true);
        // A held slot is rechecked every tick; an unchanged hold keeps its version, so an open
        // Calendar can still skip or move it.
        $unchanged = fn (string $state, ?string $reason) => $state === 'held' && $o->reason === $reason;
        $set = function (string $state, ?string $reason = null) use ($o, $id, $brand, $unchanged) {
            DB::table('schedule_occurrences')->where('id', $id)->update(['state' => $state, 'reason' => $reason, 'claim' => null,
                'version' => $o->version + ($unchanged($state, $reason) ? 0 : 1), 'updated_at' => now()]);
            if (in_array($state, ['held', 'skipped', 'cancelled'], true)) {
                Notices::record($brand, $o->schedule_id, $state === 'skipped' ? 'missed' : $state, $id, $reason);
            }

            return $state;
        };

        if (Carbon::parse($o->publish_at)->lte($now)) {
            Topics::release($id);

            return self::event($brand, 'schedule.missed', $id, $set('skipped', 'Release time passed before generation could start. Missed releases are not backfilled.'));
        }
        if ($schedule->state !== 'active') {
            return self::event($brand, 'schedule.held', $id, $set('held', $schedule->pause_reason ?? 'Schedule is paused.'));
        }
        if (! self::approved($brand, $snapshot['revision_id'])) {
            Topics::release($id);

            return self::event($brand, 'schedule.cancelled', $id, $set('cancelled', 'The pinned template revision is no longer approved or its source permission ended.'));
        }
        if (($snapshot['planner']['kind'] ?? 'local_script') !== 'local_script') {
            return self::event($brand, 'schedule.held', $id, $set('held', 'The selected planner cannot write scheduled episodes yet. Switch this schedule to the local script writer.'));
        }
        $controls = Spend::controls($brand->workspace_id);
        if ($controls->work_paused) {
            return self::event($brand, 'schedule.held', $id, $set('held', 'All work is paused.'));
        }
        if ($controls->spending_frozen) {
            return self::event($brand, 'schedule.held', $id, $set('held', 'Spending is frozen. Unfreeze to continue.'));
        }
        $topic = Topics::reserve($brand, $id, ['revision_id' => $snapshot['revision_id']] + ($snapshot['topic_policy'] ?? []));
        if (! $topic) {
            return self::event($brand, 'schedule.held', $id, $set('held', 'Topic queue is empty. Add or approve a topic.'));
        }
        DB::table('schedule_occurrences')->where('id', $id)->update(['topic_id' => $topic->id]);
        foreach ($snapshot['targets'] as $target) {
            [$channel, $state, $reason] = self::deliveryGate($brand, $snapshot['mode'], $target);
            DB::table('occurrence_deliveries')->insertOrIgnore(['id' => (string) Str::uuid(), 'occurrence_id' => $id, 'target_id' => $target['id'], 'channel' => $channel, 'state' => $state, 'reason' => $reason, 'created_at' => now(), 'updated_at' => now()]);
            if ($state === 'blocked') {
                Notices::record($brand, $o->schedule_id, 'blocked', $id, $reason);
            }
        }

        return self::event($brand, 'schedule.reserved', $id, $set('reserved'));
    }

    /** @return array{0: string, 1: string, 2: ?string} channel, state and reason for one destination */
    public static function deliveryGate(object $brand, string $mode, array $target): array
    {
        return Publications::scheduledGate($brand, $mode, $target);
    }

    public static function approved(object $brand, string $revision): bool
    {
        $r = DB::table('reference_templates as r')->join('research_sources as s', 's.id', '=', 'r.source_id')
            ->join('template_families as f', 'f.id', '=', 'r.family_id')
            ->where('r.brand_id', $brand->id)->where('r.id', $revision)->whereNull('r.revoked_at')->whereNull('f.revoked_at')->whereNull('f.archived_at')
            ->where('s.expires_on', '>', today()->toDateString())->select('r.status', 'f.stage')->first();

        return $r && $r->status === 'approved' && $r->stage !== 'archived';
    }

    /** Pause, resume or revise future occurrences with optimistic locking. */
    public static function update(object $brand, string $id, array $data): object
    {
        return DB::transaction(function () use ($brand, $id, $data) {
            $s = DB::table('template_schedules')->where('workspace_id', $brand->workspace_id)->where('brand_id', $brand->id)->lockForUpdate()->find($id);
            abort_unless($s, 404);
            abort_unless((int) ($data['version'] ?? 0) === (int) $s->version, 409, 'The schedule changed. Refresh before continuing.');
            $changes = ['version' => $s->version + 1, 'updated_at' => now()];
            match ($data['action'] ?? null) {
                'pause' => $changes += ['state' => 'paused', 'pause_reason' => Topics::text((string) ($data['reason'] ?? 'Paused by owner.'), 200)],
                'resume' => $changes += self::resumable($brand, $s),
                'revise' => $changes += self::revise($s, $data),
                // Notification changes never rebuild occurrences.
                'notify' => $changes += ['notifications' => json_encode(Notices::normalize(validator($data, ['notifications' => 'required'] + Notices::RULES)->validate()['notifications']))],
                default => abort(422, 'Unknown schedule action.'),
            };
            DB::table('template_schedules')->where('id', $id)->update($changes);
            if (($data['action'] ?? null) === 'pause') {
                Notices::record($brand, $id, 'paused', $id, $changes['pause_reason'], $id.'|'.$changes['version']);
            }

            return DB::table('template_schedules')->find($id);
        });
    }

    private static function resumable(object $brand, object $s): array
    {
        abort_unless(self::approved($brand, $s->revision_id), 409, 'Approve a revision before resuming.');

        return ['state' => 'active', 'pause_reason' => null];
    }

    /** Future, untouched occurrences are rebuilt; history and started work stay as they are. */
    private static function revise(object $s, array $data): array
    {
        $changes = array_intersect_key($data, array_flip(['mode', 'daily_count', 'generate_at', 'weekly_count']));
        if (array_key_exists('weekly_count', $changes)) {
            abort_unless($changes['weekly_count'] === null || (is_int($changes['weekly_count']) && $changes['weekly_count'] >= 1 && $changes['weekly_count'] <= 42), 422);
        }
        if (isset($changes['mode'])) {
            abort_unless(in_array($changes['mode'], self::MODES, true), 422);
        }
        if (isset($data['publish_slots'])) {
            $changes['publish_slots'] = json_encode(array_values($data['publish_slots']));
        }
        DB::table('schedule_occurrences')->where('schedule_id', $s->id)->where('state', 'pending')->whereNull('topic_id')->where('due_at', '>', now())->delete();

        return $changes;
    }

    /** Skip, cancel or reschedule one future slot. The original row is kept. */
    public static function occurrence(object $brand, string $id, array $data): object
    {
        return DB::transaction(function () use ($brand, $id, $data) {
            $o = DB::table('schedule_occurrences')->where('workspace_id', $brand->workspace_id)->where('brand_id', $brand->id)->lockForUpdate()->find($id);
            abort_unless($o, 404);
            abort_unless((int) ($data['version'] ?? 0) === (int) $o->version, 409, 'This slot changed. Refresh before continuing.');
            abort_unless(in_array($o->state, ['pending', 'held', 'reserved'], true) && Carbon::parse($o->publish_at)->isFuture(), 409, 'Only future slots that have not started can change.');
            $action = $data['action'] ?? null;
            if ($action === 'reschedule') {
                $schedule = DB::table('template_schedules')->find($o->schedule_id);
                if (isset($data['publish_local'])) {
                    // A wall time in the schedule's zone, resolved with the same clock-change rules as expansion.
                    $local = validator($data, ['publish_local' => 'required|date_format:Y-m-d\\TH:i'])->validate()['publish_local'];
                    [$publish, $notice] = self::wall(substr($local, 0, 10), substr($local, 11, 5), $schedule->timezone);
                    if ($publish === null) {
                        throw ValidationException::withMessages(['publish_local' => $notice]);
                    }
                } else {
                    $publish = Carbon::parse(validator($data, ['publish_at' => 'required|date'])->validate()['publish_at'])->utc();
                }
                abort_if(DB::table('schedule_occurrences')->where('schedule_id', $o->schedule_id)->where('publish_at', $publish)->exists(), 409, 'A slot already exists at this time.');
                abort_unless($publish->isFuture(), 422, 'Pick a future time.');
                $newId = (string) Str::uuid();
                DB::table('schedule_occurrences')->insert(['id' => $newId, 'workspace_id' => $o->workspace_id, 'brand_id' => $o->brand_id, 'schedule_id' => $o->schedule_id, 'slot' => $o->slot,
                    'local_date' => $publish->copy()->setTimezone($schedule->timezone)->toDateString(), 'due_at' => Carbon::parse($o->due_at)->max(now())->min($publish->copy()->subHour()),
                    'publish_at' => $publish, 'snapshot' => $o->snapshot, 'notice' => 'Rescheduled from '.Carbon::parse($o->publish_at)->toIso8601String(), 'state' => 'pending', 'created_at' => now(), 'updated_at' => now()]);
            } else {
                abort_unless(in_array($action, ['skip', 'cancel'], true), 422);
            }
            Topics::release($id);
            DB::table('occurrence_deliveries')->where('occurrence_id', $id)->update(['state' => 'cancelled', 'updated_at' => now()]);
            DB::table('schedule_occurrences')->where('id', $id)->update(['state' => match ($action) {
                'skip' => 'skipped', 'cancel' => 'cancelled', default => 'rescheduled'
            },
                'reason' => 'Changed by owner.', 'version' => $o->version + 1, 'updated_at' => now()]);

            return DB::table('schedule_occurrences')->find($newId ?? $id);
        });
    }

    /** Called by revocation: pause dependent schedules and cancel pending work. */
    public static function revoke(array $revisions): void
    {
        if (! $revisions) {
            return;
        }
        $schedules = DB::table('template_schedules')->whereIn('revision_id', $revisions)->pluck('id');
        DB::table('template_schedules')->whereIn('id', $schedules)->update(['state' => 'paused', 'pause_reason' => 'Source permission was revoked or expired.', 'updated_at' => now()]);
        foreach (DB::table('template_schedules')->whereIn('id', $schedules)->get(['id', 'brand_id']) as $schedule) {
            Notices::record(DB::table('brands')->find($schedule->brand_id), $schedule->id, 'paused', $schedule->id, 'Source permission was revoked or expired.');
        }
        $pending = DB::table('schedule_occurrences')->whereIn('schedule_id', $schedules)->whereIn('state', ['pending', 'held', 'reserved'])->pluck('id');
        foreach ($pending as $id) {
            Topics::release($id);
        }
        DB::table('occurrence_deliveries')->whereIn('occurrence_id', $pending)->update(['state' => 'cancelled', 'reason' => 'Source permission ended.', 'updated_at' => now()]);
        DB::table('schedule_occurrences')->whereIn('id', $pending)->update(['state' => 'cancelled', 'reason' => 'Source permission was revoked or expired.', 'updated_at' => now()]);
    }

    private static function event(?object $brand, string $action, string $target, string $result): string
    {
        DB::table('studio_events')->insert(['trace_id' => (string) Str::uuid(), 'user_id' => null, 'workspace_id' => $brand?->workspace_id, 'brand_id' => $brand?->id,
            'action' => $action, 'target' => $target, 'revision' => null, 'affected' => 1, 'result' => $result]);

        return $result;
    }
}
