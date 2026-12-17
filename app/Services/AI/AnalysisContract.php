<?php

namespace App\Services\AI;

use Illuminate\Validation\ValidationException;
use JsonException;

/**
 * Validates analysis.v1 (contracts/clone/analysis.v1.json) against the server's measured evidence.v1.
 *
 * Structure: the JSON Schema keywords used by the contract (type, const, enum, oneOf, required,
 * additionalProperties false, properties, items, min/maxItems, uniqueItems, min/maxLength, pattern,
 * minimum, maximum) are enforced here, so unknown fields, wrong types and out-of-range values fail.
 *
 * Semantics: measured fields must equal the measurements; cited evidence must exist exactly as
 * measured; scenes must be ordered, non-overlapping and start at measured cuts; inferences must not
 * be presented as measurements (no tempo, track identity, licence or actual viral result); planners
 * without frame access cannot describe visuals; text is plain data with no markup, links, code or
 * shell syntax. Output that fails may be repaired once within the original authorization, after
 * which the owner must correct it manually.
 */
final class AnalysisContract
{
    public const SCHEMA = 'analysis.v1';

    public const MAX_BYTES = 200000;

    /** Fields a planner without frame access must leave null (or empty) and list in unknown. */
    public const VISUAL = ['hook.visual', 'visual.type', 'visual.layout', 'captions.placement', 'captions.emphasis', 'captions.animation',
        'scenes.*.visual', 'scenes.*.background', 'scenes.*.motion', 'scenes.*.camera', 'scenes.*.captions'];

    public const VISUAL_LISTS = ['visual.palette', 'scenes.*.objects', 'scenes.*.characters'];

    private const UNSAFE = '~[<>`\x00-\x08\x0b\x0c\x0e-\x1f\x7f]|&#?\w+;|\b(?:https?|ftp|file|data|javascript|vbscript|blob):|www\.|\$\(|\$\{|\{\{|\b(?:on\w+)\s*=|\b(?:sudo|curl|wget|eval|exec|rm\s+-|chmod|base64)\b|[a-z0-9-]+\.(?:com|net|org|io|my|ai|dev|app|xyz|invalid)\b~i';

    /** Viral results, counts and ranks are outcomes, never something a planner can measure from a clip. */
    private const OUTCOME = '~\b\d[\d.,]*\s*(?:k|m|b|million|thousand|billion|juta|ribu)?\s*(?:views?|likes?|shares?|followers?|subscribers?|tontonan|plays?)\b|\b(?:went|gone|is|was|has been)\s+viral\b|\btrending\s+(?:now|#?\d|number)|\b#\s*\d+\b|\btop\s+\d+\b|\bguaranteed\b|\bproven\b~i';

    /** Music identity or licensing cannot be inferred from how a track sounds. */
    private const MUSIC_IDENTITY = '~licen[cs]|copyright|royalt|©|℗|isrc|\bofficial\b|\btrack\s*id\b|\bby\s+\p{Lu}|\bfeat\b|\bremix\b|\bsong\s+(?:called|titled|named)\b|"|\'~iu';

    private static ?array $schema = null;

    private array $errors = [];

    private function __construct(private readonly array $evidence, private readonly array $capabilities) {}

    public static function schema(): array
    {
        return self::$schema ??= json_decode(file_get_contents(base_path('contracts/clone/analysis.v1.json')), true, 64, JSON_THROW_ON_ERROR);
    }

    /** Planner output or an import. Arrays pass through; strings must be one strict JSON object. */
    public static function decode(mixed $raw): array
    {
        if (is_array($raw)) {
            return $raw;
        }
        if (! is_string($raw) || strlen($raw) > self::MAX_BYTES) {
            throw self::invalid(['analysis' => 'Provide one analysis.v1 JSON object under 200 kB.']);
        }
        $text = trim($raw);
        // Tolerate a single fenced block around the object, nothing else.
        if (preg_match('/^```(?:json)?\s*(\{.*\})\s*```$/s', $text, $m)) {
            $text = $m[1];
        }
        try {
            $value = json_decode($text, true, 32, JSON_THROW_ON_ERROR | JSON_BIGINT_AS_STRING);
        } catch (JsonException) {
            throw self::invalid(['analysis' => 'Malformed JSON. Return a single analysis.v1 object.']);
        }
        if (! is_array($value) || array_is_list($value)) {
            throw self::invalid(['analysis' => 'Malformed JSON. Return a single analysis.v1 object.']);
        }

        return $value;
    }

    /**
     * @param  array  $evidence  evidence.v1 document measured by the server
     * @param  array{vision?:bool}  $capabilities  what the planner could actually see
     */
    public static function validate(mixed $analysis, array $evidence, array $capabilities = ['vision' => true]): array
    {
        $analysis = self::decode($analysis);
        $check = new self($evidence, $capabilities);
        $check->node($analysis, self::schema(), 'analysis');
        if (! $check->errors) {
            $check->semantics($analysis);
        }
        if ($check->errors) {
            throw self::invalid($check->errors);
        }

        return $analysis;
    }

    /**
     * Ask a planner, validate, and permit exactly one schema repair within the same authorization.
     *
     * @param  callable(?array $errors): string  $propose  receives null first, then the validation errors for the repair
     * @return array{analysis: array, repairs: int}
     *
     * @throws ManualCorrectionRequired after the repair also fails
     */
    public static function accept(callable $propose, array $evidence, array $capabilities): array
    {
        try {
            return ['analysis' => self::validate($propose(null), $evidence, $capabilities), 'repairs' => 0];
        } catch (ValidationException $first) {
            try {
                return ['analysis' => self::validate($propose(self::flatten($first)), $evidence, $capabilities), 'repairs' => 1];
            } catch (ValidationException $second) {
                throw new ManualCorrectionRequired(self::flatten($second));
            }
        }
    }

    /**
     * Structural check of any contract under contracts/ with the same JSON Schema subset and plain-text
     * rules. Returns field errors keyed by path; used by template.v1 (App\Services\Templates\TemplateContract).
     */
    public static function structure(array $value, array $schema, string $root): array
    {
        $check = new self([], []);
        $check->node($value, $schema, $root);

        return $check->errors;
    }

    public static function flatten(ValidationException $e): array
    {
        return array_slice(array_values(array_unique(array_merge(...array_values($e->errors())))), 0, 20);
    }

    private static function invalid(array $errors): ValidationException
    {
        return ValidationException::withMessages(array_map(fn ($m) => (array) $m, $errors));
    }

    private function fail(string $path, string $message): void
    {
        if (count($this->errors) < 20) {
            $this->errors[$path][] = "$path: $message";
        }
    }

    private static function type(mixed $value): string
    {
        return match (true) {
            is_array($value) => array_is_list($value) ? 'array' : 'object',
            is_int($value) => 'integer',
            is_float($value) => 'number',
            is_string($value) => 'string',
            is_bool($value) => 'boolean',
            is_null($value) => 'null',
            default => 'invalid',
        };
    }

    /** Structural JSON Schema subset. */
    private function node(mixed $value, array $rule, string $path): void
    {
        if (isset($rule['oneOf'])) {
            $matches = 0;
            foreach ($rule['oneOf'] as $option) {
                $probe = new self($this->evidence, $this->capabilities);
                $probe->node($value, $option, $path);
                $matches += $probe->errors ? 0 : 1;
            }
            if ($matches !== 1) {
                $this->fail($path, 'does not match the allowed shapes.');
            }

            return;
        }
        $type = self::type($value);
        // An empty JSON object decodes to an empty PHP array; accept it where an object is expected so the missing fields are reported.
        if ($value === [] && ($rule['type'] ?? null) === 'object') {
            $type = 'object';
        }
        $allowed = (array) ($rule['type'] ?? []);
        if ($allowed && ! in_array($type, $allowed, true) && ! ($type === 'integer' && in_array('number', $allowed, true))) {
            $this->fail($path, 'must be '.implode(' or ', $allowed).'.');

            return;
        }
        if (array_key_exists('const', $rule) && $value !== $rule['const']) {
            $this->fail($path, 'must be '.json_encode($rule['const']).'.');
        }
        if (isset($rule['enum']) && ! in_array($value, $rule['enum'], true)) {
            $this->fail($path, 'is not an allowed value.');
        }
        switch ($type) {
            case 'object':
                $unknown = array_diff(array_keys($value), array_keys($rule['properties'] ?? []));
                if ($unknown && ($rule['additionalProperties'] ?? true) === false) {
                    $this->fail($path, 'has unknown fields: '.implode(', ', array_slice($unknown, 0, 5)).'.');
                }
                foreach ($rule['required'] ?? [] as $key) {
                    if (! array_key_exists($key, $value)) {
                        $this->fail("$path.$key", 'is required.');
                    }
                }
                foreach ($rule['properties'] ?? [] as $key => $child) {
                    if (array_key_exists($key, $value)) {
                        $this->node($value[$key], $child, "$path.$key");
                    }
                }
                break;
            case 'array':
                if (count($value) < ($rule['minItems'] ?? 0) || count($value) > ($rule['maxItems'] ?? PHP_INT_MAX)) {
                    $this->fail($path, 'must have '.($rule['minItems'] ?? 0).' to '.($rule['maxItems'] ?? 'any').' items.');
                }
                if (! empty($rule['uniqueItems']) && count(array_unique(array_map('json_encode', $value))) !== count($value)) {
                    $this->fail($path, 'must not repeat items.');
                }
                foreach ($value as $i => $item) {
                    $this->node($item, $rule['items'] ?? [], "$path.$i");
                }
                break;
            case 'string':
                $length = mb_strlen($value);
                if ($length < ($rule['minLength'] ?? 0) || $length > ($rule['maxLength'] ?? PHP_INT_MAX) || trim($value) === '') {
                    $this->fail($path, 'must be 1 to '.($rule['maxLength'] ?? 'any').' characters.');
                }
                if (isset($rule['pattern']) && ! preg_match('~'.str_replace('~', '\~', $rule['pattern']).'~u', $value)) {
                    $this->fail($path, 'has an invalid format.');
                }
                if (! isset($rule['enum']) && ! isset($rule['const']) && ! isset($rule['pattern']) && preg_match(self::UNSAFE, $value)) {
                    $this->fail($path, 'must be plain text without markup, links, code or shell syntax.');
                }
                break;
            case 'integer':
            case 'number':
                if (is_float($value) && ! is_finite($value)) {
                    $this->fail($path, 'must be finite.');
                } elseif ($value < ($rule['minimum'] ?? -INF) || $value > ($rule['maximum'] ?? INF)) {
                    $this->fail($path, 'must be between '.($rule['minimum'] ?? '-∞').' and '.($rule['maximum'] ?? '∞').'.');
                }
                break;
        }
    }

    /** Values at a dotted path with * for list items. */
    private static function at(array $a, string $path): array
    {
        $values = [[$a, []]];
        foreach (explode('.', $path) as $key) {
            $next = [];
            foreach ($values as [$value, $trail]) {
                if ($key === '*') {
                    foreach (is_array($value) ? $value : [] as $i => $item) {
                        $next[] = [$item, [...$trail, $i]];
                    }
                } elseif (is_array($value) && array_key_exists($key, $value)) {
                    $next[] = [$value[$key], [...$trail, $key]];
                }
            }
            $values = $next;
        }

        return array_map(fn ($v) => [$v[0], 'analysis.'.implode('.', $v[1])], $values);
    }

    private function semantics(array $a): void
    {
        $e = $this->evidence;
        $end = $e['media']['duration_ms'];
        $frame = $e['media']['fps'] > 0 ? (int) ceil(1000 / $e['media']['fps']) : 34;

        // Nullable fields identify missing evidence: every null must be listed in unknown.
        $this->nulls($a, 'analysis', $a['unknown']);

        // Measured media and shot count are copied, never reinterpreted.
        foreach (['duration_ms', 'width', 'height'] as $key) {
            if ($a['media'][$key] !== $e['media'][$key]) {
                $this->fail("analysis.media.$key", 'must equal the measured value '.$e['media'][$key].'.');
            }
        }
        if (abs($a['media']['fps'] - $e['media']['fps']) > 0.01) {
            $this->fail('analysis.media.fps', 'must equal the measured value '.$e['media']['fps'].'.');
        }
        if ($a['media']['language'] !== ($e['language']['detected'] ?? 'unknown')) {
            $this->fail('analysis.media.language', 'must equal the detected speech language '.($e['language']['detected'] ?? 'unknown').'.');
        }
        if ($a['editing']['shots'] !== count($e['scenes'])) {
            $this->fail('analysis.editing.shots', 'must equal the '.count($e['scenes']).' measured shots.');
        }

        // Cited evidence must equal a measured, imported or fixture record. Nothing may be invented or relabelled.
        $measured = [];
        foreach ($e['evidence'] as $item) {
            $measured[$item['id']] = $item;
        }
        $refs = [];
        foreach ($a['evidence'] as $i => $item) {
            $known = $measured[$item['id']] ?? null;
            if (isset($refs[$item['id']])) {
                $this->fail("analysis.evidence.$i", 'repeats '.$item['id'].'.');
            } elseif (! $known) {
                $this->fail("analysis.evidence.$i", 'cites '.$item['id'].', which was not measured.');
            } elseif ($known['kind'] !== $item['kind'] || $known['at_ms'] !== $item['at_ms'] || $known['basis'] !== $item['basis']) {
                $this->fail("analysis.evidence.$i", 'misstates '.$item['id'].' (kind, time or basis differ from the measurement).');
            }
            $refs[$item['id']] = $item;
        }
        $resolve = function (string $id, string $path) use ($refs) {
            if (! isset($refs[$id])) {
                $this->fail($path, "references $id, which is not in evidence.");

                return null;
            }

            return $refs[$id];
        };

        // Hook.
        if ($a['hook']['end_ms'] > $end) {
            $this->fail('analysis.hook.end_ms', 'is after the end of the clip.');
        }
        $hookKinds = [];
        foreach ($a['hook']['evidence'] as $i => $id) {
            $ref = $resolve($id, "analysis.hook.evidence.$i");
            if ($ref && $ref['at_ms'] >= $a['hook']['end_ms']) {
                $this->fail("analysis.hook.evidence.$i", 'is after the hook ends.');
            }
            $hookKinds[] = $ref['kind'] ?? null;
        }
        if ($a['hook']['statement'] !== null && ! array_intersect($hookKinds, ['transcript', 'ocr'])) {
            $this->fail('analysis.hook.statement', 'quotes words without citing a transcript or OCR item.');
        }

        // Scenes: ordered, non-overlapping, inside the clip, starting at measured cuts.
        $cuts = [0, ...array_column($e['cuts'], 'at_ms'), $end];
        $onsets = $e['audio']['onsets_ms'];
        $last = 0;
        $ids = [];
        foreach ($a['scenes'] as $n => $scene) {
            $path = "analysis.scenes.$n";
            if (isset($ids[$scene['id']])) {
                $this->fail("$path.id", 'repeats a scene ID.');
            }
            $ids[$scene['id']] = true;
            if ($scene['start_ms'] >= $scene['end_ms'] || $scene['end_ms'] > $end) {
                $this->fail($path, 'must end after it starts and within the clip.');
            }
            if ($scene['start_ms'] < $last) {
                $this->fail($path, 'overlaps or is out of order with the previous scene.');
            }
            $last = max($last, $scene['end_ms']);
            foreach (['start_ms', 'end_ms'] as $edge) {
                $near = array_filter($cuts, fn ($c) => abs($c - $scene[$edge]) <= $frame);
                if (! $near) {
                    $this->fail("$path.$edge", 'is not at a measured cut.');
                }
            }
            $kinds = [];
            foreach ($scene['evidence'] as $i => $id) {
                $ref = $resolve($id, "$path.evidence.$i");
                if ($ref && ($ref['at_ms'] < $scene['start_ms'] - $frame || $ref['at_ms'] >= $scene['end_ms'])) {
                    $this->fail("$path.evidence.$i", 'is outside the scene.');
                }
                $kinds[] = $ref['kind'] ?? null;
            }
            if ($scene['visual'] !== null && ! in_array('frame', $kinds, true)) {
                $this->fail("$path.visual", 'describes the picture without citing a sampled frame.');
            }
            if ($scene['transcript'] !== null) {
                $ref = $resolve($scene['transcript'], "$path.transcript");
                if ($ref && ($ref['kind'] !== 'transcript' || ! in_array($scene['transcript'], $scene['evidence'], true))) {
                    $this->fail("$path.transcript", 'must cite a transcript segment also listed in the scene evidence.');
                }
            }
            foreach ($scene['audio_cues_ms'] as $i => $cue) {
                if ($cue < $scene['start_ms'] || $cue >= $scene['end_ms'] || ! in_array($cue, $onsets, true)) {
                    $this->fail("$path.audio_cues_ms.$i", 'is not a measured sound onset inside the scene.');
                }
            }
        }

        // Inferences are not measurements.
        if (preg_match(self::OUTCOME, $a['trend']['viral_hypothesis'].' '.$a['overview']['purpose'])) {
            $this->fail('analysis.trend.viral_hypothesis', 'states an actual result (views, virality or rank). Keep it a hypothesis.');
        }
        if ($a['audio']['rhythm_bpm'] !== null) {
            $this->fail('analysis.audio.rhythm_bpm', 'no tempo was measured. Leave it null and list it in unknown.');
        }
        $audio = $e['audio']['status'];
        if ($a['audio']['music'] !== null) {
            if ($audio !== 'measured') {
                $this->fail('analysis.audio.music', 'describes music in a clip without audible sound.');
            } elseif (preg_match(self::MUSIC_IDENTITY, $a['audio']['music']['character'])) {
                $this->fail('analysis.audio.music.character', 'names a track, artist or licence. Only describe its character.');
            }
        }
        if ($a['audio']['voice'] !== null && ! $e['audio']['voice']) {
            $this->fail('analysis.audio.voice', 'describes a voice where no voice activity was measured.');
        }
        if ($audio === 'absent' && $a['audio']['effects'] !== []) {
            $this->fail('analysis.audio.effects', 'the clip has no audio stream.');
        }

        // No frame access means no visual claims.
        if (! ($this->capabilities['vision'] ?? false)) {
            foreach (self::VISUAL as $field) {
                foreach (self::at($a, $field) as [$value, $path]) {
                    if ($value !== null) {
                        $this->fail($path, 'this planner had no frame access, so visual descriptions cannot be verified. Use null and list it in unknown.');
                    }
                }
            }
            foreach (self::VISUAL_LISTS as $field) {
                foreach (self::at($a, $field) as [$value, $path]) {
                    if ($value !== []) {
                        $this->fail($path, 'this planner had no frame access. Leave it empty.');
                    }
                }
            }
        }
    }

    private function nulls(array $value, string $path, array $unknown): void
    {
        foreach ($value as $key => $item) {
            if ($item === null && ! in_array((string) $key, $unknown, true)) {
                $this->fail("$path.$key", 'is null; list '.$key.' in unknown.');
            } elseif (is_array($item) && $key !== 'unknown') {
                $this->nulls($item, "$path.$key", $unknown);
            }
        }
    }
}
