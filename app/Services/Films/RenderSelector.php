<?php

namespace App\Services\Films;

use App\Services\External\Modal;
use App\Services\External\ModalBudget;
use Illuminate\Support\Facades\DB;

final class RenderSelector
{
    private static function videos()
    {
        return DB::table('service_usage')->where('service', 'modal')->where('workload', 'like', 'video:%')
            ->where('state', 'settled')->whereNotNull('elapsed_ms')->orderByDesc('updated_at');
    }

    /** Sample each accelerator once per comparable workload, then prefer observed wall time. */
    public static function choose(string $workload): string
    {
        if (! config('external.modal.gpu_enabled') || ! str_starts_with($workload, 'video:')) {
            return 'cpu';
        }
        $remaining = ModalBudget::totals()['remaining'];
        $samples = self::videos()->where('workload', $workload)->limit(60)->get()->groupBy('hardware');
        // Avoid repeatedly selecting an unsampled GPU while its last call is unresolved.
        $unavailable = DB::table('service_usage')->where('service', 'modal')->where('state', 'unknown')
            ->whereIn('hardware', ['L4', 'T4'])->where('updated_at', '>=', now()->subMinutes(30))->pluck('hardware');
        $scores = [];
        foreach (['L4', 'T4', 'cpu'] as $hardware) {
            if ($unavailable->contains($hardware) || ModalBudget::RATE[$hardware] * ($hardware === 'cpu' ? Modal::FILM_SECONDS['video'] : Modal::GPU_SECONDS) > $remaining) {
                continue;
            }
            if (! isset($samples[$hardware])) {
                return $hardware;
            }
            $scores[$hardware] = $samples[$hardware]->take(5)->median('elapsed_ms');
        }
        asort($scores);

        return array_key_first($scores) ?? 'cpu';
    }

    public static function summary(): array
    {
        $totals = ModalBudget::totals();
        $videos = self::videos()->limit(30)->get();
        $average = $videos->avg('used_micro');
        $estimate = $average === null ? null : (int) ceil($average);

        return array_map(fn ($v) => $v / 1000000, $totals) + [
            'average_video_cost' => $average === null ? null : $average / 1000000,
            'estimated_video_cost' => $estimate === null ? null : $estimate / 1000000,
            'videos_remaining' => $estimate ? intdiv($totals['remaining'], $estimate) : null,
            'last_render_seconds' => $videos->isEmpty() ? null : (int) ceil($videos->first()->elapsed_ms / 1000),
            'last_fallback' => $videos->first()?->fallback_reason,
            'last_hardware' => $videos->first()?->hardware,
        ];
    }
}
