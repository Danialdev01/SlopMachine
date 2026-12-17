<?php

namespace App\Services\AI;

use App\Services\Creative\Craft;
use App\Support\UntrustedText;

/**
 * Deterministic local refinement planner (PLAN2-13). No model, no network and no cost: a fixed
 * English and Bahasa Melayu phrase grammar turns an owner's chat message into proposed set
 * operations on template.v1 fields. Its output is untrusted like any planner's: the refinement
 * service normalizes it through the same allowlist as a direct edit and validates the result.
 * Clauses it cannot map are returned as ignored, never guessed. A model-backed refinement planner
 * would replace the phrase rules behind the same {ops, understood, ignored} contract.
 */
final class LocalRefinementPlanner
{
    public const KIND = 'local_rules';

    public const EXAMPLES = [
        'Make the first two seconds faster',
        'Captions at the top, one line',
        'Use a fade transition and no music',
        'Use the problem chain story',
        'Use the ElevenLabs voice',
        'Rename scene 2 to "Show the cause"',
        'Make it 30 to 45 seconds',
        'Use palette #F9F4DF #171717 #2F80ED',
    ];

    private const NUMBERS = ['one' => 1, 'two' => 2, 'three' => 3, 'four' => 4, 'five' => 5, 'six' => 6, 'seven' => 7, 'eight' => 8,
        'satu' => 1, 'dua' => 2, 'tiga' => 3, 'empat' => 4, 'lima' => 5, 'enam' => 6, 'tujuh' => 7, 'lapan' => 8];

    private const OPENING = '(first|opening|hook|intro|start|beginning|pembukaan|awal)';

    private const STORIES = [
        'overlooked' => 'overlooked(?: idea)?|idea diabaikan', 'inside' => 'inside the system|dalam sistem',
        'method' => 'strange method|kaedah pelik', 'scheme' => 'escalating scheme|rancangan besar', 'chain' => 'problem chain|rantaian masalah',
    ];

    /**
     * @return array{ops: list<array{op: string, path: string, value: mixed}>, understood: list<array{clause: string, summary: string}>, ignored: list<string>}
     */
    public static function propose(array $spec, string $message): array
    {
        $ops = [];
        $understood = [];
        $ignored = [];
        foreach (self::clauses(UntrustedText::clean($message, 500)) as $clause) {
            $found = self::rule($spec, $clause);
            if ($found === null) {
                $ignored[] = $clause;

                continue;
            }
            [$clauseOps, $summary] = $found;
            foreach ($clauseOps as [$path, $value]) {
                $ops[] = ['op' => 'set', 'path' => $path, 'value' => $value];
                // Later clauses see earlier proposals (e.g. faster opening then a shorter video).
                data_set($spec, $path, $value);
            }
            $understood[] = ['clause' => $clause, 'summary' => $summary];
        }

        return ['ops' => $ops, 'understood' => $understood, 'ignored' => $ignored];
    }

    /** Sentences and "and"/"then" clauses, keeping quoted text and numeric ranges whole. */
    public static function clauses(string $message): array
    {
        $quotes = [];
        $text = preg_replace_callback('/["“”\'‘’]([^"“”\'‘’]{1,120})["“”\'‘’]/u', function ($m) use (&$quotes) {
            $quotes[] = $m[1];

            return '§'.(count($quotes) - 1).'§';
        }, $message) ?? '';
        $text = preg_replace('/(\d+)\s*(?:and|to|-|–|hingga|dan)\s*(\d+)\s*(s|sec|secs|seconds|saat)\b/iu', '$1~$2 $3', $text) ?? '';
        $parts = preg_split('/(?<=[.!?;])\s+|\s*[.!?;]+\s*$|\s+(?:and then|and|then|also|dan|kemudian|serta)\s+/iu', $text) ?: [];

        return array_values(array_filter(array_map(function ($p) use ($quotes) {
            $p = preg_replace_callback('/§(\d+)§/u', fn ($m) => '"'.$quotes[(int) $m[1]].'"', trim($p, " \t\n,.!?;")) ?? '';

            return trim($p);
        }, $parts), fn ($p) => $p !== ''));
    }

    private static function seconds(string $clause): ?int
    {
        if (preg_match('/\b(\d{1,3}|'.implode('|', array_keys(self::NUMBERS)).')\s*(?:s|sec|secs|seconds?|saat)\b/iu', $clause, $m)) {
            return is_numeric($m[1]) ? (int) $m[1] : self::NUMBERS[mb_strtolower($m[1])];
        }

        return null;
    }

    /** @return array{0: list<array{0: string, 1: mixed}>, 1: string}|null */
    private static function rule(array $spec, string $clause): ?array
    {
        $c = mb_strtolower($clause);
        $hook = $spec['parameters']['hook_ms'];
        $duration = $spec['parameters']['duration_ms'];

        // Scene label: "rename scene 2 to …", "scene 2: …", "babak 2 …".
        if (preg_match('/\b(?:scene|beat|babak)\s+(\d)\b\s*(?:to|:|=|should be|becomes?|kepada|jadi)\s*"?([^"]{1,80})"?$/iu', $clause, $m)) {
            $index = (int) $m[1] - 1;
            if (! isset($spec['beats'][$index])) {
                return null;
            }

            return [[["beats.$index", trim($m[2])]], 'Scene '.($index + 1).' label becomes “'.trim($m[2]).'”'];
        }
        if (preg_match('/\bhook\b\s*(?:to|:|=|should be|kepada)\s*"([^"]{1,200})"/iu', $clause, $m)) {
            return [[['hook', trim($m[1])]], 'Opening instruction replaced'];
        }
        if (preg_match('/\baudience\b\s*(?:to|:|=|is|should be|kepada)\s*"?([^"]{2,120})"?$/iu', $clause, $m)) {
            return [[['audience', trim($m[1])]], 'Audience becomes “'.trim($m[1]).'”'];
        }

        // Story structure: sets the structure, its opening formula and a label for every existing scene.
        if (preg_match('/\b(story|structure|cerita|struktur)\b/u', $c)) {
            foreach (self::STORIES as $id => $names) {
                if (preg_match('/\b(?:'.$names.')\b/u', $c)) {
                    $ops = [['story', $id], ['hook', Craft::HOOKS[Craft::STORIES[$id]['hook']]]];
                    foreach (Craft::beats($id, count($spec['beats']), $spec['language']) as $i => $beat) {
                        $ops[] = ["beats.$i", $beat];
                    }

                    return [$ops, Craft::STORIES[$id]['label'].' story structure'];
                }
            }
        }
        if (preg_match('/\b(voice|narrat(?:or|ion)|suara)\b/u', $c)) {
            if (preg_match('/\b(eleven ?labs|licensed)\b/u', $c)) {
                return [[['audio.voice', 'licensed_voice']], 'ElevenLabs narration'];
            }
            if (preg_match('/\b(local|free|offline|tempatan)\b/u', $c)) {
                return [[['audio.voice', 'owner_narration']], 'Local narration'];
            }
        }

        // Opening pace: a shorter or longer hook window.
        $opening = preg_match('/\b'.self::OPENING.'\b/u', $c);
        if ($opening && preg_match('/\b(faster|quicker|snappier|shorter|tighter|punchier|lebih laju|lebih cepat|lebih pendek)\b/u', $c)) {
            $limit = self::seconds($c);
            $high = $limit ? min($hook[1], $limit * 1000) : $hook[1];
            $high = max(500, intdiv((int) round($high * 0.6), 100) * 100);
            if ($high >= $hook[1]) {
                $high = max(1, $hook[1] - 100);
            }

            return [[['parameters.hook_ms', [min($hook[0], $high), $high]]], "Opening hook window shortened to {$high} ms"];
        }
        if ($opening && preg_match('/\b(slower|longer|more time|breathe|lebih perlahan|lebih panjang)\b/u', $c)) {
            $high = min(5000, $duration[0] - 100, (int) ceil($hook[1] * 1.5 / 100) * 100);

            return [[['parameters.hook_ms', [min($hook[0], $high), $high]]], "Opening hook window lengthened to {$high} ms"];
        }

        // Overall duration: "30 to 45 seconds", "make it 40 seconds".
        if (preg_match('/\b(\d{2,3})~(\d{2,3})\s*(?:s|sec|secs|seconds|saat)\b/u', $c, $m)) {
            $range = [(int) $m[1] * 1000, (int) $m[2] * 1000];

            return [[['parameters.duration_ms', $range]], 'Duration '.$m[1].'–'.$m[2].' s'];
        }
        if (preg_match('/\b(video|long|length|duration|make it|panjang|tempoh)\b/u', $c) && ($s = self::seconds($c)) && $s >= 15) {
            return [[['parameters.duration_ms', [$s * 1000, $s * 1000]]], "Duration $s s"];
        }

        // Palette: explicit hex colours only.
        if (preg_match_all('/#[0-9a-f]{6}\b/iu', $clause, $m) && preg_match('/\b(palette|colou?rs?|warna)\b/u', $c)) {
            $palette = array_values(array_unique(array_map('strtoupper', array_slice($m[0], 0, 6))));

            return [[['design.palette', $palette]], 'Palette '.implode(' ', $palette)];
        }

        // Captions.
        if (preg_match('/\b(captions?|subtitles?|sari kata|kapsyen)\b/u', $c)) {
            $ops = [];
            $said = [];
            if (preg_match('/\b(top|upper|atas)\b/u', $c)) {
                [$ops[], $said[]] = [['captions.position', 'upper_safe'], 'at the top'];
            } elseif (preg_match('/\b(centre|center|middle|tengah)\b/u', $c)) {
                [$ops[], $said[]] = [['captions.position', 'center_safe'], 'in the centre'];
            } elseif (preg_match('/\b(bottom|lower|bawah)\b/u', $c)) {
                [$ops[], $said[]] = [['captions.position', 'lower_safe'], 'at the bottom'];
            }
            if (preg_match('/\b(one|1|single|satu)[ -]line\b|\bbaris (tunggal|satu)\b/u', $c)) {
                [$ops[], $said[]] = [['captions.max_lines', 1], 'one line'];
            } elseif (preg_match('/\b(two|2|dua)[ -]lines?\b/u', $c)) {
                [$ops[], $said[]] = [['captions.max_lines', 2], 'two lines'];
            } elseif (preg_match('/\b(three|3|tiga)[ -]lines?\b/u', $c)) {
                [$ops[], $said[]] = [['captions.max_lines', 3], 'three lines'];
            }
            if (preg_match('/\b(each|every) word\b|\bword by word\b|\bsetiap perkataan\b/u', $c)) {
                [$ops[], $said[]] = [['captions.highlight', 'word'], 'highlight each word'];
            } elseif (preg_match('/\bkey ?words?\b|\bkata kunci\b/u', $c)) {
                [$ops[], $said[]] = [['captions.highlight', 'keyword'], 'highlight keywords'];
            } elseif (preg_match('/\bno highlight|without highlight|tanpa sorotan\b/u', $c)) {
                [$ops[], $said[]] = [['captions.highlight', 'none'], 'no highlight'];
            }

            return $ops ? [$ops, 'Captions '.implode(', ', $said)] : null;
        }

        // Motion.
        if (preg_match('/\b(transitions?|peralihan)\b/u', $c) && preg_match('/\b(cut|fade|slide|scale|wipe)s?\b/u', $c, $m)) {
            return [[['motion.transition', $m[1]]], ucfirst($m[1]).' transitions'];
        }
        if (preg_match('/\b(entrances?|enter|appear|masuk)\b/u', $c) && preg_match('/\b(fade|slide|pop|draw|grow)s?\b/u', $c, $m)) {
            return [[['motion.entrance', $m[1]]], ucfirst($m[1]).' entrances'];
        }
        if (preg_match('/\b(ease in and out|ease-in-out|easeinout)\b/u', $c)) {
            return [[['motion.easing', 'easeInOut']], 'Ease in and out'];
        }
        if (preg_match('/\blinear\b/u', $c) && preg_match('/\b(motion|easing|movement)\b/u', $c)) {
            return [[['motion.easing', 'linear']], 'Linear motion'];
        }

        // Sound.
        if (preg_match('/\b(no|without|remove|drop) (background )?music\b|\btanpa muzik\b/u', $c)) {
            return [[['audio.music', 'none']], 'No music'];
        }
        if (preg_match('/\b(add|with|optional|include) (licensed )?(background )?music\b|\btambah muzik\b/u', $c)) {
            return [[['audio.music', 'licensed_optional']], 'Optional licensed music'];
        }
        if (preg_match('/\bduck(ing)?\b/u', $c)) {
            $off = (bool) preg_match('/\b(no|stop|without|disable|off)\b/u', $c);

            return [[['audio.duck_under_speech', ! $off]], $off ? 'Music not ducked under speech' : 'Music ducked under speech'];
        }

        // Output language: only an explicit switch, never a mention of a language.
        if (preg_match('/\b(switch|change|translate|write|narrate|output|tukar)\b.*\b(to|in|into|ke|kepada)\s+(bahasa melayu|malay|bm)\b/u', $c)) {
            return [[['language', 'ms']], 'Output language Bahasa Melayu'];
        }
        if (preg_match('/\b(switch|change|translate|write|narrate|output|tukar)\b.*\b(to|in|into|ke|kepada)\s+(english|bahasa inggeris)\b/u', $c)) {
            return [[['language', 'en']], 'Output language English'];
        }

        return null;
    }
}
