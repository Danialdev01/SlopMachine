<?php

namespace App\Services\MediaAnalysis;

use App\Support\UntrustedText;
use Illuminate\Validation\ValidationException;

/**
 * Timestamped speech text, either from a permitted local engine or imported by the owner (JSON
 * segments or WebVTT/SRT). Text is untrusted: markup and control characters are stripped and it is
 * only ever stored and quoted as data. Segments must be ordered, non-overlapping and inside the clip.
 */
final class TranscriptImport
{
    public const LANGUAGES = ['en', 'ms', 'other'];

    public const MAX_SEGMENTS = 400;

    private static function fail(string $message): never
    {
        throw ValidationException::withMessages(['segments' => $message]);
    }

    /** @return list<array{id:string,start_ms:int,end_ms:int,language:string,text:string}> */
    public static function normalize(mixed $segments, int $durationMs): array
    {
        if (! is_array($segments) || ! array_is_list($segments) || ! $segments || count($segments) > self::MAX_SEGMENTS) {
            self::fail('Provide 1 to '.self::MAX_SEGMENTS.' timestamped segments.');
        }
        $out = [];
        $last = 0;
        foreach ($segments as $i => $s) {
            if (! is_array($s) || array_diff(array_keys($s), ['start_ms', 'end_ms', 'language', 'text'])
                || ! is_int($s['start_ms'] ?? null) || ! is_int($s['end_ms'] ?? null) || ! is_string($s['text'] ?? null)
                || ! in_array($s['language'] ?? null, self::LANGUAGES, true)) {
                self::fail('Segment '.($i + 1).' needs integer start_ms and end_ms, language en, ms or other, and text only.');
            }
            if ($s['start_ms'] < $last || $s['end_ms'] <= $s['start_ms'] || $s['end_ms'] > $durationMs) {
                self::fail('Segment '.($i + 1).' is out of order, overlapping or outside the clip.');
            }
            $text = UntrustedText::clean($s['text'], 500);
            if ($text === '') {
                self::fail('Segment '.($i + 1).' has no text.');
            }
            $last = $s['end_ms'];
            $out[] = ['id' => 'speech'.($i + 1), 'start_ms' => $s['start_ms'], 'end_ms' => $s['end_ms'], 'language' => $s['language'], 'text' => $text];
        }

        return $out;
    }

    /** WebVTT or SRT cues in one declared language. */
    public static function parseCues(string $text, string $language): array
    {
        if (! in_array($language, self::LANGUAGES, true) || strlen($text) > 200000) {
            self::fail('Choose en, ms or other and keep the file under 200 kB.');
        }
        $time = '(?:(\d{1,2}):)?(\d{2}):(\d{2})[.,](\d{3})';
        $ms = fn ($m, $o) => ((int) $m[$o] * 3600 + (int) $m[$o + 1] * 60 + (int) $m[$o + 2]) * 1000 + (int) $m[$o + 3];
        $segments = [];
        foreach (preg_split('/\R\R+/', trim(str_replace("\r\n", "\n", $text))) as $block) {
            $lines = explode("\n", trim($block));
            foreach ($lines as $n => $line) {
                if (preg_match("/^$time\s+-->\s+$time/", trim($line), $m)) {
                    $body = trim(implode(' ', array_slice($lines, $n + 1)));
                    if ($body !== '') {
                        $segments[] = ['start_ms' => $ms($m, 1), 'end_ms' => $ms($m, 5), 'language' => $language, 'text' => $body];
                    }
                    break;
                }
            }
        }

        return $segments;
    }

    /**
     * Speech language from transcript segments: en, ms, mixed, unsupported, unknown (speech without a
     * transcript) or none (no speech). Only en and ms are auto-detected outputs.
     */
    public static function language(array $segments, bool $speech): string
    {
        if (! $speech && ! $segments) {
            return 'none';
        }
        $languages = array_values(array_unique(array_column($segments, 'language')));
        if (! $languages) {
            return 'unknown';
        }
        if (in_array('other', $languages, true)) {
            return count($languages) > 1 ? 'mixed' : 'unsupported';
        }

        return count($languages) > 1 ? 'mixed' : $languages[0];
    }

    /** Mixed, unsupported or uncertain speech needs an explicit output-language choice. Silent pieces do not. */
    public static function requiresChoice(string $detected): bool
    {
        return in_array($detected, ['mixed', 'unsupported', 'unknown'], true);
    }
}
