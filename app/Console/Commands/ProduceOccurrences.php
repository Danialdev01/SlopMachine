<?php

namespace App\Console\Commands;

use App\Services\Production\Episodes;
use App\Services\Scheduling\Notices;
use App\Services\Topics;
use App\Support\ServiceFailed;
use Illuminate\Console\Command;
use Illuminate\Support\Facades\DB;
use Throwable;

class ProduceOccurrences extends Command
{
    protected $signature = 'studio:produce-occurrences';

    protected $description = 'Prepare reserved drafts and private episodes without publishing';

    public function handle(): int
    {
        if (! config('studio.scheduling.enabled')) {
            return self::SUCCESS;
        }
        $failed = 0;
        foreach (DB::table('schedule_occurrences')->where('state', 'reserved')->orderBy('publish_at')->limit(20)->get() as $slot) {
            try {
                if (now()->gte($slot->publish_at)) {
                    DB::transaction(function () use ($slot) {
                        if (DB::table('schedule_occurrences')->where('id', $slot->id)->where('state', 'reserved')->update(['state' => 'skipped', 'reason' => 'Release window closed. No backfill.', 'updated_at' => now(), 'version' => DB::raw('version + 1')])) {
                            Topics::release($slot->id);
                            DB::table('occurrence_deliveries')->where('occurrence_id', $slot->id)->update(['state' => 'cancelled', 'updated_at' => now()]);
                            Notices::record(DB::table('brands')->find($slot->brand_id), $slot->schedule_id, 'missed', $slot->id, 'Release window closed. No backfill.');
                        }
                    });

                    continue;
                }
                Episodes::produce(DB::table('brands')->find($slot->brand_id), $slot->id);
            } catch (Throwable $e) {
                report($e);
                $failed++;
                $reason = $e instanceof ServiceFailed ? $e->getMessage() : 'Production interrupted. Check permissions, spending controls and worker availability before the next retry.';
                if (DB::table('schedule_occurrences')->where('id', $slot->id)->where('state', 'reserved')->update(['reason' => $reason, 'updated_at' => now()])) {
                    Notices::record(DB::table('brands')->find($slot->brand_id), $slot->schedule_id, 'production', $slot->id, $reason);
                }
            }
        }

        return $failed ? self::FAILURE : self::SUCCESS;
    }
}
