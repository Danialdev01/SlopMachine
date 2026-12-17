<?php

namespace App\Services\Topics;

use App\Services\Topics;
use App\Services\YouTube;
use Illuminate\Support\Facades\DB;

final class Discovery
{
    /** Offline planner fixtures. No prompts or provider permissions are needed. */
    public static function suggestions(object $brand, string $language): array
    {
        $ideas = $language === 'ms'
            ? ['Kesan hujan pada bunyi bandar', 'Bayang pokok pada waktu petang', 'Perjalanan setitik air']
            : ['How rain changes city sounds', 'Tree shadows in the afternoon', 'A single drop of water'];

        return Topics::collect($brand, null, array_map(fn ($title) => ['title' => $title, 'language' => $language], $ideas), 'ai');
    }

    /** Only reports still owned by the brand and inside their retention window can supply ideas. */
    public static function history(object $brand, string $language): array
    {
        $reports = DB::table('metric_reports as r')->join('publications as p', 'p.id', '=', 'r.publication_id')
            ->where('r.brand_id', $brand->id)->where('p.brand_id', $brand->id)->where('r.workspace_id', $brand->workspace_id)
            ->where(fn ($q) => $q->whereNull('r.expires_at')->orWhere('r.expires_at', '>', now()))
            ->orderByDesc('r.observed_at')->limit(50)->get(['r.id', 'r.source', 'r.observed_at', 'p.title', 'r.publication_id']);
        $items = $reports->unique('publication_id')->map(fn ($r) => [
            'title' => ($language === 'ms' ? 'Sudut baharu untuk ' : 'Another angle on ').$r->title,
            'language' => $language, 'simulated' => $r->source !== 'owner_reported' && YouTube::fake(),
            'citations' => [['kind' => 'report', 'n' => 1, 'report_id' => $r->id, 'title' => $r->title, 'retrieved_at' => now()->toIso8601ZuluString(), 'observed_at' => $r->observed_at]],
        ])->all();

        return Topics::collect($brand, null, $items, 'analytics', ['internal' => true]);
    }
}
