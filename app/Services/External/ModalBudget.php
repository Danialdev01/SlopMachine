<?php

namespace App\Services\External;

use App\Support\ServiceFailed;
use Illuminate\Support\Facades\DB;

final class ModalBudget
{
    // https://modal.com/pricing : 8 cores + 16 GiB rounded up, plus accelerator.
    public const RATE = ['cpu' => 141, 'L4' => 347, 'T4' => 291];

    private static function micros(mixed $value): int
    {
        if (! preg_match('/^(\d{1,7})(?:\.(\d{1,6}))?$/D', (string) $value, $match)) {
            return 0;
        }

        return (int) $match[1] * 1000000 + (int) str_pad($match[2] ?? '', 6, '0');
    }

    public static function totals(): array
    {
        $now = now('UTC');
        $day = max(1, min(31, (int) config('external.modal.cycle_day')));
        $start = $now->copy()->startOfMonth();
        if ($now->day < min($day, $now->daysInMonth)) {
            $start->subMonth();
        }
        $start->day(min($day, $start->daysInMonth));
        $credits = config('external.modal.credit_cycle') === $start->toDateString() ? self::micros(config('external.modal.verified_credits')) : 0;
        $paid = min(20000000, self::micros(config('external.modal.paid_limit')));
        // One provider account across workspaces. Keep unresolved holds across resets.
        $row = DB::table('service_usage')->where('service', 'modal')
            ->where(fn ($q) => $q->where('updated_at', '>=', $start)->orWhereIn('state', ['held', 'unknown']))
            ->selectRaw("sum(used_micro) as spent, sum(case when state in ('held','unknown') then reserved_micro else 0 end) as pending")->first();
        $used = (int) $row->spent;
        $reserved = (int) $row->pending;

        return ['paid_limit' => $paid, 'credits' => $credits, 'used' => $used, 'reserved' => $reserved, 'remaining' => max(0, $paid + $credits - $used - $reserved)];
    }

    public static function reservation(int $units, string $hardware, string $workload): array
    {
        $rate = self::RATE[$hardware];
        if ($units < 1 || $units > intdiv(self::totals()['remaining'], $rate)) {
            throw new ServiceFailed('modal_budget', 'Modal compute budget cannot cover this reservation.');
        }

        return ['hardware' => $hardware, 'workload' => $workload, 'rate_micro' => $rate, 'reserved_micro' => $rate * $units];
    }
}
