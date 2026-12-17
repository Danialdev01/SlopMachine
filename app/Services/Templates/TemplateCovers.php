<?php

namespace App\Services\Templates;

use App\Services\PlanRenderer;
use App\Services\PlanTemplates;
use Illuminate\Support\Facades\DB;

final class TemplateCovers
{
    public static function select(object $brand, int $user, string $id, ?int $ms, string $key, bool $automatic = false): array
    {
        return DB::transaction(function () use ($brand, $user, $id, $ms, $key, $automatic) {
            [, $family] = Families::locate($brand, $id, true);
            PlanTemplates::approved($brand, $id);
            $hash = hash('sha256', "$id|$ms");
            if ($previous = Families::replay($brand, 'cover', $key, $hash)) {
                return ['id' => $previous];
            }
            $review = DB::table('template_reviews')->where('brand_id', $brand->id)->where('revision_id', $id)->first();
            abort_unless($review, 409, 'No approved full sample.');
            // A delayed worker must not overwrite an owner-selected cover.
            if ($automatic && $family->cover_id !== $review->previous_cover) {
                return ['id' => $family->cover_id];
            }
            $asset = $ms === null ? PlanRenderer::sample($brand, $id, $review->job_id)['cover_id'] : PlanRenderer::frame($brand, $id, $review->job_id, $ms);
            DB::table('template_families')->where('id', $family->id)->update(['cover_id' => $asset, 'updated_at' => now()]);
            Families::record($brand, $user, 'cover', $key, $hash, $family->id, $asset);

            return ['id' => $asset];
        });
    }
}
