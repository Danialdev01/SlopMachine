<?php

namespace App\Console\Commands;

use App\Services\External\ModalBudget;
use Illuminate\Console\Command;
use Illuminate\Support\Facades\DB;

/**
 * Cancelled or unanswered Modal renders keep their full reservation, because the studio cannot know what they
 * cost. The operator reads the real time on the Modal dashboard and records it here.
 */
final class ModalHolds extends Command
{
    /** A held render may still be running until its two-hour limit and start allowance have passed. */
    private const RUNNING_HOURS = 3;

    protected $signature = 'studio:modal-holds {id? : Reservation to settle} {--seconds= : Container seconds Modal reports for it, 0 when nothing ran}';

    protected $description = 'List unresolved Modal reservations, or settle one with the time shown on the Modal dashboard';

    public function handle(): int
    {
        $id = $this->argument('id');
        $seconds = $this->option('seconds');
        if ($id === null) {
            $rows = $this->open()->orderBy('created_at')->get();
            $this->table(['Reservation', 'Render', 'State', 'Started (UTC)', 'Seconds', 'USD'], $rows->map(fn ($r) => [
                $r->id, $r->operation_key, $r->state, $r->created_at, $r->reserved, number_format($r->reserved_micro / 1000000, 2),
            ])->all());
            $this->line('Remaining budget: $'.number_format(ModalBudget::totals()['remaining'] / 1000000, 2));

            return self::SUCCESS;
        }
        if (! is_string($seconds) || ! preg_match('/^\d{1,6}$/D', $seconds)) {
            $this->error('Pass --seconds with the whole container seconds Modal reports.');

            return self::FAILURE;
        }
        $row = $this->open()->where('id', $id)->first();
        if (! $row) {
            $this->error('No unresolved Modal reservation has this ID.');

            return self::FAILURE;
        }
        if ($row->state === 'held' && $row->created_at > now()->subHours(self::RUNNING_HOURS)->toDateTimeString()) {
            $this->error('This render may still be running. Try again '.self::RUNNING_HOURS.' hours after it started.');

            return self::FAILURE;
        }
        $settled = $this->open()->where('id', $id)->where('state', $row->state)->update([
            'state' => 'settled', 'used' => (int) $seconds, 'used_micro' => DB::raw('rate_micro * '.(int) $seconds), 'updated_at' => now(),
        ]);
        if (! $settled) {
            $this->error('The reservation changed. List them again.');

            return self::FAILURE;
        }
        $this->info('Settled. Remaining budget: $'.number_format(ModalBudget::totals()['remaining'] / 1000000, 2));

        return self::SUCCESS;
    }

    private function open()
    {
        return DB::table('service_usage')->where('service', 'modal')->whereIn('state', ['held', 'unknown']);
    }
}
