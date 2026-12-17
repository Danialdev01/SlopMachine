<?php

namespace App\Services\Scheduling;

use App\Mail\ScheduleFailureNotice;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Mail;
use Illuminate\Support\Str;
use Throwable;

/**
 * Failure and pause notices for schedules (Plan 2 section 8). Each notice is one studio_events
 * row, unique per subject (occurrence, or schedule version) and reason, so a slot that is
 * rechecked every minute announces a problem once. The schedule's current setting decides the
 * channels; email also needs the studio switch, which is off by default.
 */
final class Notices
{
    public const DEFAULTS = ['in_app' => true, 'email' => null];

    public const RULES = ['notifications' => 'array:in_app,email', 'notifications.in_app' => 'boolean', 'notifications.email' => 'nullable|email|max:254'];

    /** @return array{in_app: bool, email: ?string} */
    public static function settings(?string $stored): array
    {
        return array_replace(self::DEFAULTS, json_decode($stored ?? '', true) ?: []);
    }

    /** @return array{in_app: bool, email: ?string} */
    public static function normalize(array $input): array
    {
        return ['in_app' => (bool) ($input['in_app'] ?? true), 'email' => ($input['email'] ?? null) ?: null];
    }

    /** Record one notice. $target is the occurrence (or schedule) the feed links to. */
    public static function record(object $brand, string $scheduleId, string $kind, string $target, string $reason, ?string $subject = null): void
    {
        $schedule = DB::table('template_schedules')->where('brand_id', $brand->id)->find($scheduleId);
        if (! $schedule) {
            return;
        }
        $settings = self::settings($schedule->notifications);
        if (! $settings['in_app'] && ! $settings['email']) {
            return;
        }
        $reason = Str::limit($reason, 497);
        $new = DB::table('studio_events')->insertOrIgnore(['trace_id' => (string) Str::uuid(), 'user_id' => null, 'workspace_id' => $brand->workspace_id,
            'brand_id' => $brand->id, 'action' => 'notice.'.$kind, 'target' => $target, 'revision' => null, 'affected' => 1,
            'result' => $settings['in_app'] ? 'in_app' : 'email_only', 'detail' => $reason,
            'dedupe_key' => hash('sha256', ($subject ?? $target).'|'.$reason), 'created_at' => now()]);

        if (! $new || ! $settings['email'] || ! config('studio.scheduling.failure_email') || config('studio.outbound_paused')) {
            return;
        }
        DB::afterCommit(function () use ($settings, $schedule, $reason) {
            try {
                Mail::to($settings['email'])->send(new ScheduleFailureNotice($schedule->name, $reason));
            } catch (Throwable $e) {
                report($e); // A mail outage must never stop scheduling.
            }
        });
    }

    /** Newest in-app notices for the studio activity feed. */
    public static function feed(object $brand, int $limit = 30): array
    {
        $events = DB::table('studio_events')->where('workspace_id', $brand->workspace_id)->where('brand_id', $brand->id)
            ->where('action', 'like', 'notice.%')->where('result', 'in_app')->orderByDesc('id')->limit($limit)->get(['id', 'action', 'target', 'detail', 'created_at']);
        $slots = DB::table('schedule_occurrences')->where('brand_id', $brand->id)->whereIn('id', $events->pluck('target'))->pluck('schedule_id', 'id');
        $names = DB::table('template_schedules')->where('brand_id', $brand->id)->pluck('name', 'id');

        return $events->map(fn ($e) => [
            'id' => $e->id, 'kind' => Str::after($e->action, 'notice.'), 'reason' => $e->detail,
            'at' => now()->parse($e->created_at)->toIso8601ZuluString(),
            'schedule' => $names->get($slots->get($e->target) ?? $e->target),
            'occurrence' => $slots->has($e->target) ? $e->target : null,
        ])->all();
    }
}
