<?php

namespace App\Services\Topics;

use App\Services\Topics;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;

final class Scorer
{
    public const CRITERIA = ['relevance', 'audience_fit', 'novelty', 'timeliness', 'credibility', 'template_fit', 'simplicity', 'affordability'];

    public static function score(object $brand, object $topic, array $spec, ?string $revision): array
    {
        $words = Topics::words($topic->title);
        $include = Topics::words(implode(' ', $spec['topic']['include'] ?? []));
        $hits = array_intersect($include, $words);
        $excluded = collect($spec['topic']['exclude'] ?? [])->contains(fn ($phrase) => str_contains(mb_strtolower($topic->title), mb_strtolower($phrase)));
        $language = $spec['language'] ?? $topic->language;
        $similarity = DB::table('topic_candidates')->where('brand_id', $brand->id)->where('state', 'consumed')->latest('consumed_at')->limit(100)->pluck('title')
            ->map(fn ($title) => Topics::overlap($words, Topics::words($title)))->max() ?? 0;
        $age = max(0, (int) Carbon::parse($topic->published_at ?? $topic->retrieved_at)->diffInMinutes(now(), false));
        $ttl = $topic->expires_at ? max(1, (int) Carbon::parse($topic->published_at ?? $topic->retrieved_at)->diffInMinutes(Carbon::parse($topic->expires_at))) : null;
        $sources = count(json_decode($topic->citations, true));
        $claims = count(json_decode($topic->claims, true));
        $count = count($words);
        $seconds = intdiv($spec['parameters']['duration_ms'][1] ?? 60000, 1000);
        $criterion = fn (int $points, string $why) => ['points' => max(0, min(1000, $points)), 'why' => $why];
        $criteria = [
            'relevance' => $criterion($excluded ? 0 : ($hits ? 1000 : 400), $excluded ? 'Matches an excluded topic.' : ($hits ? 'Matches '.implode(', ', $hits).'.' : 'No preferred keyword matches.')),
            'audience_fit' => $criterion($language === $topic->language ? 1000 : 0, "Topic language $topic->language, audience language $language."),
            'novelty' => $criterion(1000 - (int) round(1000 * $similarity), round(100 * $similarity).'% maximum word overlap with recent episodes.'),
            'timeliness' => $criterion($ttl ? 1000 - intdiv(1000 * $age, $ttl) : 1000, $ttl ? "$age minutes into a $ttl minute window." : 'Evergreen topic.'),
            'credibility' => $criterion($topic->unresolved || $topic->flagged || $topic->simulated ? 0 : ($sources ? 1000 : ($topic->kind === 'owner' ? 800 : 400)), "$sources citations, $claims claims, source $topic->kind."),
            'template_fit' => $criterion($excluded ? 0 : ($count <= $seconds ? 1000 : 300), "$count subject words for up to $seconds seconds."),
            'simplicity' => $criterion(1000 - max(0, $count - 6) * 70, "$count distinct words."),
            'affordability' => $criterion(1000 - 100 * $claims - 50 * max(0, $sources - 1), "Research effort estimate for $claims claims and $sources sources."),
        ];

        return ['total' => intdiv(array_sum(array_column($criteria, 'points')), count($criteria)), 'criteria' => $criteria, 'revision_id' => $revision];
    }

    public static function persist(object $topic, array $score): array
    {
        DB::table('topic_candidates')->where('id', $topic->id)->where('state', 'available')->update(['score' => json_encode($score['criteria'], JSON_THROW_ON_ERROR), 'total' => $score['total'], 'scored_at' => now(), 'scored_revision_id' => $score['revision_id']]);

        return $score;
    }
}
