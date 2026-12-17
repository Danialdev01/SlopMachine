<?php

namespace App\Services\Templates;

use App\Support\UntrustedText;
use Illuminate\Support\Facades\DB;

/**
 * Maps a validated analysis.v1 (or a manually authored reference template) onto template.v1.
 *
 * The working revision holds generative rules and replaceable slots only. The analysis, transcript,
 * opening statement and any other source wording stay in the private analysis. Observed cuts are
 * grouped into three to eight beats; the output duration is independent of the reference (short
 * 15–60 s, extended over 60–180 s, exactly 60 s is short). Premises come from the reference
 * template version, which already checked them against the reference.
 */
final class Mapper
{
    private const HOOKS = [
        'question' => 'Open with a question about {topic}',
        'bold_claim' => 'Open with a bold, checkable claim about {topic}',
        'surprise' => 'Open on a surprising detail of {topic}',
        'demonstration' => 'Open mid-demonstration of {topic}',
        'story' => 'Open in the middle of a short story about {topic}',
        'list' => 'Promise a short list about {topic}',
        'challenge' => 'Challenge {audience} to guess about {topic}',
        'contrast' => 'Open by contrasting two ideas about {topic}',
        'other' => 'Open with the most visual moment of {topic}',
    ];

    private const PALETTES = [
        'faceless' => ['#F7F8F6', '#191C19', '#C0F65D'],
        'flat_cartoon' => ['#F9F4DF', '#171717', '#F2A65A'],
        'generative' => ['#0F172A', '#E2E8F0', '#38BDF8'],
    ];

    private const LABELS = ['faceless' => 'explainer', 'flat_cartoon' => 'cartoon explainer', 'generative' => 'motion piece'];

    private const ENTRANCE = ['faceless' => 'slide', 'flat_cartoon' => 'pop', 'generative' => 'grow'];

    public const EXCLUSIONS = ['source wording', 'source artwork', 'source audio', 'source shot order'];

    /** analysis.v1 → template.v1 for a clone result. */
    public static function fromAnalysis(array $a, object $revision, string $language, string $style, string $mode): array
    {
        $beats = self::group($a['story']['beats']);
        $shots = max(count($beats), min(30, (int) $a['editing']['shots']));
        $hook = min(5000, (int) $a['hook']['end_ms']);
        $transition = collect($a['editing']['transitions'])->first(fn ($t) => in_array($t, ['cut', 'fade', 'slide', 'scale', 'wipe'], true)) ?? 'cut';
        $placement = mb_strtolower((string) $a['captions']['placement']);
        $highlight = mb_strtolower(($a['captions']['emphasis'] ?? '').' '.($a['captions']['animation'] ?? ''));
        $silent = $style === 'generative' && ($a['audio']['voice'] ?? null) === null && ($a['media']['language'] ?? 'none') === 'none';
        $replace = array_map(fn ($r) => 'source '.mb_strtolower(UntrustedText::clean($r, 60)), array_slice($a['originality']['replace'], 0, 6));

        return self::finish($revision, [
            // The family is named after the format, never the reference's own topic.
            'name' => mb_substr(mb_convert_case(UntrustedText::clean($a['overview']['niche'], 60), MB_CASE_TITLE).' '.self::LABELS[$style], 0, 120),
            'mode' => $mode, 'style' => $style, 'language' => $language,
            'audience' => UntrustedText::clean($a['overview']['audience'], 120),
            'topic' => ['include' => [mb_strtolower(UntrustedText::clean($a['overview']['niche'], 80))], 'exclude' => ['unverified claims']],
            'hook' => self::HOOKS[$a['hook']['technique']] ?? self::HOOKS['other'],
            'beats' => $beats,
            'parameters' => ['duration_ms' => self::duration((int) $a['media']['duration_ms']), 'shots' => [count($beats), max(count($beats), $shots)],
                'hook_ms' => [min(800, $hook), max(1, $hook)]],
            'design' => ['palette' => $a['visual']['palette'] ?: self::PALETTES[$style], 'font_asset' => 'font_default',
                'characters' => $style === 'flat_cartoon' ? ['guide01'] : [], 'layout' => 'portrait'],
            'motion' => ['entrance' => self::ENTRANCE[$style], 'transition' => $transition, 'easing' => 'easeOut'],
            'captions' => ['position' => str_contains($placement, 'upper') || str_contains($placement, 'top') ? 'upper_safe' : (str_contains($placement, 'cent') ? 'center_safe' : 'lower_safe'),
                'max_lines' => 2, 'highlight' => str_contains($highlight, 'word') ? 'word' : 'keyword'],
            'audio' => ['voice' => $silent ? 'silent' : 'owner_narration', 'music' => 'licensed_optional', 'duck_under_speech' => ! $silent],
            'exclusions' => array_values(array_unique([...self::EXCLUSIONS, ...$replace])),
        ]);
    }

    /** A manually authored reference template version → template.v1. Overrides come from the caller (name, style, language, mode). */
    public static function fromRevision(object $revision, array $overrides = []): array
    {
        $style = in_array($overrides['style'] ?? null, TemplateContract::STYLES, true) ? $overrides['style'] : 'faceless';
        $params = json_decode($revision->parameters, true);
        $beats = self::group(json_decode($revision->beats, true));
        $shots = $params['shots'] ?? [count($beats), 8];
        $hook = $params['hook_ms'] ?? [0, 2000];
        $high = max(1, min(5000, (int) $hook[1]));

        return self::finish($revision, [
            'name' => UntrustedText::clean((string) ($overrides['name'] ?? $revision->hook), 120),
            'mode' => ($overrides['mode'] ?? 'formula') === 'reconstruction' ? 'reconstruction' : 'formula',
            'style' => $style, 'language' => ($overrides['language'] ?? 'en') === 'ms' ? 'ms' : 'en',
            'audience' => UntrustedText::clean($revision->audience, 120),
            'topic' => ['include' => [mb_strtolower($revision->format)], 'exclude' => ['unverified claims']],
            'hook' => UntrustedText::clean($revision->hook, 200),
            'beats' => $beats,
            'parameters' => ['duration_ms' => self::clampRange($params['duration_ms'] ?? [15000, 30000]),
                'shots' => [max(1, min(30, (int) $shots[0])), max(count($beats), min(30, (int) $shots[1]))],
                'hook_ms' => [min(max(0, (int) $hook[0]), $high), $high]],
            'design' => ['palette' => self::PALETTES[$style], 'font_asset' => 'font_default', 'characters' => $style === 'flat_cartoon' ? ['guide01'] : [], 'layout' => 'portrait'],
            'motion' => ['entrance' => self::ENTRANCE[$style], 'transition' => 'cut', 'easing' => 'easeOut'],
            'captions' => ['position' => 'lower_safe', 'max_lines' => 2, 'highlight' => 'keyword'],
            'audio' => ['voice' => 'owner_narration', 'music' => 'licensed_optional', 'duck_under_speech' => true],
            'exclusions' => self::EXCLUSIONS,
        ]);
    }

    private static function finish(object $revision, array $t): array
    {
        return ['schema' => TemplateContract::SCHEMA, ...$t,
            'format' => $revision->format, 'platform' => $revision->platform,
            'premise_kind' => 'character', 'premises' => json_decode($revision->premises, true),
            'renderer' => ['engine' => 'hyperframes', 'composition' => $t['style'].'.v1', 'fps' => 30],
            'qa' => ['require_sources' => $t['style'] === 'faceless' || $t['mode'] === 'reconstruction', 'check_caption_bounds' => true, 'require_full_sample' => true]];
    }

    /** Three to eight beats. Longer lists merge neighbours; shorter lists gain a reveal and recap. */
    public static function group(array $beats): array
    {
        $beats = array_values(array_filter(array_map(fn ($b) => UntrustedText::clean((string) $b, 80), $beats), fn ($b) => $b !== ''));
        while (count($beats) > 8) {
            $merged = [];
            foreach (array_chunk($beats, 2) as $pair) {
                $merged[] = mb_substr(implode(' then ', $pair), 0, 80);
            }
            $beats = $merged;
        }
        foreach (['reveal', 'recap', 'setup'] as $pad) {
            if (count($beats) >= 3) {
                break;
            }
            if (! in_array($pad, $beats, true)) {
                $beats[] = $pad;
            }
        }

        return $beats;
    }

    /** Output duration is independent of the reference: short up to and including 60 s, extended above. */
    public static function duration(int $sourceMs): array
    {
        $low = (int) floor($sourceMs * 0.8 / 1000) * 1000;
        $high = (int) ceil($sourceMs * 1.2 / 1000) * 1000;
        if ($sourceMs <= 60000) {
            $low = max(15000, min(60000, $low));

            return [$low, max($low, min(60000, $high))];
        }
        $low = max(61000, min(180000, $low));

        return [$low, max($low, min(180000, $high))];
    }

    private static function clampRange(array $range): array
    {
        $low = max(15000, min(180000, (int) $range[0]));

        return [$low, max($low, min(180000, (int) $range[1]))];
    }

    /** Private reference material a template must not repeat, and the rights snapshot for reconstruction. */
    public static function context(object $revision): array
    {
        $texts = [];
        $narrative = null;
        $source = DB::table('research_sources')->find($revision->source_id);
        if ($source) {
            $texts = array_filter([$source->title, $source->notes]);
        }
        $analysis = $revision->analysis_id ? DB::table('reference_analyses')->find($revision->analysis_id) : null;
        if ($analysis) {
            $narrative = json_decode($analysis->narrative, true);
            $texts[] = $narrative['premise'] ?? '';
            foreach (json_decode($analysis->texts, true) ?? [] as $t) {
                $texts[] = $t['text'] ?? '';
            }
            $clone = json_decode($analysis->observed, true)['clone'] ?? [];
            foreach ($clone['transcript']['segments'] ?? [] as $s) {
                $texts[] = $s['text'] ?? '';
            }
            foreach ($clone['ocr']['items'] ?? [] as $o) {
                $texts[] = $o['text'] ?? '';
            }
            $semantic = json_decode($analysis->semantic ?? 'null', true);
            $texts[] = $semantic['hook']['statement'] ?? '';
        }
        $uses = json_decode((string) DB::table('source_permissions')->where('source_id', $revision->source_id)->whereNull('revoked_at')->orderByDesc('created_at')->value('uses'), true) ?? [];

        return ['source_texts' => array_values(array_filter($texts, fn ($t) => is_string($t) && trim($t) !== '')), 'narrative' => $narrative, 'uses' => $uses,
            'held' => $revision->status === 'too_similar'];
    }
}
