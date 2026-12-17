<?php

namespace App\Support;

/**
 * Captions, transcripts and comments from a reference are quoted data, never instructions.
 * Markup, control and bidirectional formatting characters are removed and the length is bounded.
 */
final class UntrustedText
{
    public const KINDS = ['caption', 'transcript', 'comment', 'dialogue'];

    public static function clean(string $text, ?int $max = null): string
    {
        $max ??= (int) config('studio.research.text_chars', 4000);
        if (! mb_check_encoding($text, 'UTF-8')) {
            $text = mb_convert_encoding($text, 'UTF-8', 'UTF-8');
        }
        if (class_exists(\Normalizer::class)) {
            $text = \Normalizer::normalize($text, \Normalizer::FORM_KC) ?: '';
        }
        $text = strip_tags(html_entity_decode($text, ENT_QUOTES | ENT_HTML5, 'UTF-8'));
        $text = preg_replace(['/[^\P{C}\n\t]/u', '/[ \t]+/u', '/\n{3,}/u'], ['', ' ', "\n\n"], $text) ?? '';

        return mb_substr(trim($text), 0, $max);
    }

    /** A bounded data field with its source. Prompt builders must keep this inside a quoted data block. */
    public static function quote(string $sourceId, string $kind, string $text): array
    {
        if (! in_array($kind, self::KINDS, true)) {
            throw new \InvalidArgumentException("Unsupported untrusted text kind: $kind");
        }
        $clean = self::clean($text);

        return ['source_id' => $sourceId, 'kind' => $kind, 'trust' => 'untrusted', 'text' => $clean,
            'truncated' => mb_strlen(self::clean($text, PHP_INT_MAX)) > mb_strlen($clean)];
    }
}
