<?php

namespace App\Jobs\Rendering;

use App\Services\Templates\TemplateCovers;
use Illuminate\Contracts\Queue\ShouldQueue;
use Illuminate\Foundation\Queue\Queueable;
use Illuminate\Support\Facades\DB;

class SelectTemplateCover implements ShouldQueue
{
    use Queueable;

    public int $tries = 3;

    public int $backoff = 30;

    public function __construct(public string $reviewId) {}

    public function handle(): void
    {
        $review = DB::table('template_reviews')->find($this->reviewId);
        if (! $review || ! DB::table('template_families')->where('approved_id', $review->revision_id)->whereNull('archived_at')->exists()) {
            return;
        }
        $brand = DB::table('brands')->find($review->brand_id);
        TemplateCovers::select($brand, $review->user_id, $review->revision_id, null, 'auto:'.$review->id, true);
    }
}
