<?php

namespace App\Services\Production;

/** WebVTT written only from an episode's narration cue track, so the same cues give the same bytes. */
final class Subtitles
{
    /** @param list<array{start_ms:int,end_ms:int,text:string}> $cues */
    public static function vtt(array $cues, string $language): string
    {
        // Header lines before the first blank line carry the language tag; players ignore unknown ones.
        $out = "WEBVTT\nKind: captions\nLanguage: $language\n";
        foreach ($cues as $i => $cue) {
            $text = str_replace(['&', '<', '>'], ['&amp;', '&lt;', '&gt;'], trim(preg_replace('/\s+/u', ' ', $cue['text'])));
            $out .= "\n".($i + 1)."\n".self::time($cue['start_ms']).' --> '.self::time($cue['end_ms'])."\n".$text."\n";
        }

        return $out;
    }

    /** Verify that the rendered cue track covers each shot and preserves the narration. */
    public static function verifyRender(array $scenes, mixed $captions, int $maxWords): void
    {
        abort_unless(is_array($captions) && array_is_list($captions), 422);
        $index = $frame = $elapsed = 0;
        foreach ($scenes as $scene => $clip) {
            $elapsed += $clip['duration_ms'];
            $stop = (int) round($elapsed * .03);
            $group = 0;
            $lines = [];
            while ($frame < $stop) {
                $cue = $captions[$index++] ?? [];
                abort_unless(($cue['scene'] ?? null) === $scene && ($cue['group'] ?? null) === $group++
                    && ($cue['start'] ?? null) === $frame && is_int($cue['end'] ?? null)
                    && $cue['end'] > $frame && $cue['end'] <= $stop && is_string($cue['text'] ?? null)
                    && $cue['text'] !== '' && count(preg_split('/\s+/u', $cue['text'])) <= $maxWords, 422);
                $frame = $cue['end'];
                $lines[] = $cue['text'];
            }
            abort_unless(implode(' ', $lines) === trim(preg_replace('/\s+/u', ' ', $clip['text'])), 422);
        }
        abort_unless($index === count($captions), 422);
    }

    public static function renderedCues(array $captions): array
    {
        return array_map(fn ($cue) => [
            'start_ms' => (int) round($cue['start'] * 1000 / 30),
            'end_ms' => (int) round($cue['end'] * 1000 / 30),
            'text' => $cue['text'],
        ], $captions);
    }

    private static function time(int $ms): string
    {
        return sprintf('%02d:%02d:%02d.%03d', intdiv($ms, 3600000), intdiv($ms, 60000) % 60, intdiv($ms, 1000) % 60, $ms % 1000);
    }
}
