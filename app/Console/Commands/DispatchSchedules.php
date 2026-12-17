<?php

namespace App\Console\Commands;

use App\Services\Scheduling;
use App\Services\Scheduling\Deliveries;
use Illuminate\Console\Command;
use Illuminate\Support\Facades\DB;

/**
 * Scheduler dispatch (PLAN2-28). Expands active schedules into occurrences,
 * claims each due occurrence exactly once and sends automatic-mode
 * deliveries inside their release window. Safe to run from several
 * schedulers at once: inserts are idempotent per (schedule, instant, slot)
 * and every claim is a conditional update.
 */
class DispatchSchedules extends Command
{
    protected $signature = 'studio:dispatch-schedules {--force : Run even when SCHEDULED_GENERATION is off (local drills)}';

    protected $description = 'Expand schedules into occurrences and advance due slots once each';

    public function handle(): int
    {
        if (! config('studio.scheduling.enabled') && ! $this->option('force')) {
            $this->info('Scheduled generation is switched off.');

            return self::SUCCESS;
        }
        $added = 0;
        DB::table('template_schedules')->where('state', 'active')->eachById(function ($schedule) use (&$added) {
            $added += Scheduling::materialize($schedule);
        });
        // Releases already due go first, so a failing reservation cannot delay them.
        $sent = Deliveries::automatic();
        $results = Scheduling::dispatch();
        $this->info('Occurrences added '.$added.', advanced '.count($results).self::counts($results).'. Automatic deliveries '.count($sent).self::counts($sent).'.');

        return self::SUCCESS;
    }

    private static function counts(array $results): string
    {
        $counts = array_count_values($results);
        ksort($counts);

        return $counts ? ' ('.implode(', ', array_map(fn ($k, $v) => "$k $v", array_keys($counts), $counts)).')' : '';
    }
}
