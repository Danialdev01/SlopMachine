<?php

namespace App\Services\Templates;

use App\Http\Requests\SaveDraft;
use App\Services\AI\AnalysisContract;
use App\Services\ReferenceTemplates;
use Illuminate\Validation\ValidationException;

/**
 * Validates template.v1 (contracts/clone/template.v1.json): the reusable working revision.
 *
 * Structure uses the shared JSON Schema subset (AnalysisContract::structure). Semantics:
 * - ranges are ordered; duration within 15000–180000 ms, one to thirty shots, hook within 5000 ms
 *   and before the shortest duration; three to eight beats that fit within the planned shots;
 * - style profiles: the composition matches the style, a faceless or generative piece has no
 *   recurring characters, a flat cartoon has one to four, and only a generative piece may be silent;
 * - exclusions always include source wording, and source artwork and audio unless the rights
 *   snapshot of an authorized reconstruction allows them;
 * - topic slots: include and exclude do not overlap, hook and beats only use the allowlisted slots;
 * - premises are original: different from the reference and from each other in every field;
 * - no reusable text repeats the reference's wording (five-word runs or near duplicates).
 */
final class TemplateContract
{
    public const SCHEMA = 'template.v1';

    public const SLOTS = ['topic', 'audience', 'subject'];

    public const STYLES = ['faceless', 'flat_cartoon', 'generative'];

    /** Always excluded from a reusable template. */
    public const REQUIRED = ['source wording'];

    /** Excluded unless an authorized reconstruction's rights snapshot allows the matching use. */
    public const RIGHTS = ['source artwork' => 'footage', 'source audio' => 'music'];

    private static ?array $schema = null;

    public static function schema(): array
    {
        return self::$schema ??= json_decode(file_get_contents(base_path('contracts/clone/template.v1.json')), true, 64, JSON_THROW_ON_ERROR);
    }

    /**
     * @param  array{source_texts?: string[], narrative?: array, uses?: string[], held?: bool}  $context  private reference material the template must not repeat
     */
    public static function validate(mixed $spec, array $context = []): array
    {
        if (! is_array($spec) || array_is_list($spec)) {
            throw ValidationException::withMessages(['template' => ['Provide one template.v1 object.']]);
        }
        $errors = AnalysisContract::structure($spec, self::schema(), 'template');
        if (! $errors) {
            $errors = self::semantics($spec, $context);
        }
        if ($errors) {
            throw ValidationException::withMessages($errors);
        }

        return $spec;
    }

    private static function semantics(array $t, array $context): array
    {
        $e = [];
        $fail = function (string $path, string $message) use (&$e) {
            $e[$path][] = "$path: $message";
        };
        foreach (['duration_ms', 'shots', 'hook_ms'] as $range) {
            [$low, $high] = $t['parameters'][$range];
            if ($low > $high) {
                $fail("template.parameters.$range", 'must be an ordered range.');
            }
        }
        if ($t['parameters']['hook_ms'][1] < 1) {
            $fail('template.parameters.hook_ms', 'must end after the first frame.');
        }
        if ($t['parameters']['hook_ms'][1] >= $t['parameters']['duration_ms'][0]) {
            $fail('template.parameters.hook_ms', 'must end before the shortest duration.');
        }
        if (count($t['beats']) > $t['parameters']['shots'][1]) {
            $fail('template.beats', 'cannot need more beats than the planned shots. Group observed cuts into beats.');
        }
        if (! in_array($t['format'], SaveDraft::FORMATS, true) || ! in_array($t['platform'], SaveDraft::PLATFORMS, true)) {
            $fail('template.format', 'must use the studio format and platform vocabulary.');
        }

        // Style profiles.
        if ($t['renderer']['composition'] !== $t['style'].'.v1') {
            $fail('template.renderer.composition', 'must match the style.');
        }
        $characters = count($t['design']['characters']);
        if ($t['style'] === 'flat_cartoon' && $characters < 1) {
            $fail('template.design.characters', 'a flat cartoon needs at least one original character.');
        }
        if ($t['style'] !== 'flat_cartoon' && $characters > 0) {
            $fail('template.design.characters', "a {$t['style']} piece has no recurring characters.");
        }
        if ($t['audio']['voice'] === 'silent' && $t['style'] !== 'generative') {
            $fail('template.audio.voice', 'only a generative motion piece may be silent.');
        }
        if ($t['style'] === 'faceless' && ! $t['qa']['require_sources']) {
            $fail('template.qa.require_sources', 'a faceless explainer cites a source for each claim.');
        }

        // Exclusions.
        $exclusions = array_map(fn ($v) => mb_strtolower(trim($v)), $t['exclusions']);
        foreach (self::REQUIRED as $required) {
            if (! in_array($required, $exclusions, true)) {
                $fail('template.exclusions', "must exclude $required.");
            }
        }
        $uses = $t['mode'] === 'reconstruction' ? ($context['uses'] ?? []) : [];
        foreach (self::RIGHTS as $excluded => $use) {
            if (! in_array($use, $uses, true) && ! in_array($excluded, $exclusions, true)) {
                $fail('template.exclusions', "must exclude $excluded unless the rights record allows $use.");
            }
        }

        // Topic slots.
        $lower = fn (array $list) => array_map(fn ($v) => mb_strtolower(trim($v)), $list);
        if (array_intersect($lower($t['topic']['include']), $lower($t['topic']['exclude']))) {
            $fail('template.topic.exclude', 'cannot exclude a topic it includes.');
        }
        foreach (['hook' => [$t['hook']], 'beats' => $t['beats']] as $field => $texts) {
            foreach ($texts as $i => $text) {
                preg_match_all('/\{([^{}]*)\}/', $text, $m);
                $unknown = array_diff($m[1], self::SLOTS);
                if ($unknown || substr_count($text, '{') !== count($m[0]) || substr_count($text, '}') !== count($m[0])) {
                    $fail("template.$field".($field === 'beats' ? ".$i" : ''), 'may only use the slots {'.implode('}, {', self::SLOTS).'}.');
                }
            }
        }

        // Original premises.
        try {
            ReferenceTemplates::distinct($t['premises'], $context['narrative'] ?? null);
        } catch (ValidationException $v) {
            foreach ($v->errors() as $path => $messages) {
                $fail("template.$path", $messages[0]);
            }
        }

        // No reusable text repeats the reference. A version the existing originality review already held as
        // too_similar keeps its findings for owner review instead; production stays blocked on that status.
        $reusable = ['name' => $t['name'], 'hook' => $t['hook'], 'audience' => $t['audience'],
            ...collect($t['beats'])->mapWithKeys(fn ($b, $i) => ["beats.$i" => $b])->all()];
        foreach ($reusable as $path => $text) {
            foreach (($context['held'] ?? false) ? [] : ($context['source_texts'] ?? []) as $source) {
                if (ReferenceTemplates::copies($text, (string) $source)) {
                    $fail("template.$path", 'repeats the reference wording. Describe the technique instead.');
                    break;
                }
            }
        }

        return $e;
    }

    /** Creative rules shared by every script written from this revision, and their digest. */
    public static function rules(array $t): array
    {
        $rules = ['schema' => $t['schema'], 'style' => $t['style'], 'language' => $t['language'], 'beats' => $t['beats'], 'hook' => $t['hook'],
            'parameters' => $t['parameters'], 'design' => $t['design'], 'motion' => $t['motion'], 'captions' => $t['captions'],
            'audio' => $t['audio'], 'exclusions' => $t['exclusions'], 'renderer' => $t['renderer']];
        if (isset($t['story'])) {
            $rules['story'] = $t['story'];
        }

        return ['rules' => $rules, 'digest' => hash('sha256', json_encode($rules, JSON_THROW_ON_ERROR))];
    }
}
