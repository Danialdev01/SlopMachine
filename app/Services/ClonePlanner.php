<?php

namespace App\Services;

use App\Http\Requests\SaveDraft;
use App\Services\AI\AnalysisContract;
use App\Services\AI\AnalysisPrompt;
use App\Services\AI\Planners;
use App\Services\AI\PlannerStatus;
use App\Services\Templates\Mapper;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;

/**
 * Clone planning glue: profile status for the modal, submission checks, analysis.v1 validation
 * against the measured evidence and registration of the analysis and its template version.
 */
class ClonePlanner
{
    public static function profiles(object $brand): array
    {
        return Planners::profiles($brand);
    }

    public static function check(object $brand, array $intent): PlannerStatus
    {
        return Planners::check($brand, $intent);
    }

    /** What the analysis author could see: owner-written imports saw the player; text-only planners did not. */
    public static function capabilities(object $brand, object $row): array
    {
        $profile = Planners::profile($brand, $row->planner_kind, $row->planner_profile_id);

        return Planners::for($row->planner_kind)->status($brand, $profile, Planners::TASK)->capabilities;
    }

    public static function validate(mixed $analysis, array $evidence, array $capabilities = ['vision' => true]): array
    {
        return AnalysisContract::validate($analysis, $evidence, $capabilities);
    }

    /** Explicit output language: mixed, unsupported or uncertain speech needs the owner's choice; silent pieces fall back to the brand. */
    public static function outputLanguage(object $brand, object $row, array $evidence): string
    {
        if ($row->language !== 'auto') {
            return $row->language;
        }
        $detected = $evidence['language']['detected'];
        if (in_array($detected, ['en', 'ms'], true)) {
            return $detected;
        }
        if ($evidence['language']['requires_choice']) {
            throw ValidationException::withMessages(['language' => 'The speech is '.$detected.'. Choose English or Bahasa Melayu for the new video before building the template.']);
        }

        return str_starts_with((string) $brand->locale, 'ms') ? 'ms' : 'en';
    }

    /** Validate and create one analysis and one template version. Callers fence this with the request lock. */
    public static function register(object $brand, object $row, mixed $raw, ?array $evidence = null, ?array $capabilities = null, ?string $model = null): string
    {
        // Replaying completion returns the existing revision.
        if ($row->revision_id) {
            return $row->revision_id;
        }
        $intent = json_decode($row->intent, true);
        $e = $evidence ?? json_decode((string) $row->evidence, true);
        if (! $e || ($e['schema'] ?? null) !== 'evidence.v1') {
            throw ValidationException::withMessages(['analysis' => 'Measured evidence is missing. Retry extraction.']);
        }
        $language = self::outputLanguage($brand, $row, $e);
        $a = self::validate($raw, $e, $capabilities ?? self::capabilities($brand, $row));
        $scene = $a['scenes'][0];
        $analysis = ReferenceAnalysis::analyze($brand, $row->user_id, $row->source_id, ['narrative' => [
            'premise' => $a['overview']['topic'], 'character' => mb_substr($scene['characters'][0] ?? $scene['objects'][0] ?? $a['overview']['niche'], 0, 80),
            'action' => mb_substr($scene['motion'] ?? $scene['purpose'], 0, 120), 'location' => mb_substr($scene['background'] ?? $a['overview']['niche'], 0, 80),
            'payoff' => $a['story']['ending']]], $e);
        $measured = DB::table('reference_analyses')->where('id', $analysis);
        $measured->update(['observed' => json_encode([...json_decode($measured->value('observed'), true), 'clone' => $e]),
            'semantic' => json_encode($a), 'schema_version' => AnalysisContract::SCHEMA, 'planner_kind' => $row->planner_kind,
            'model_version' => $model, 'prompt_version' => AnalysisPrompt::VERSION]);
        $range = fn ($n) => [$n, $n];
        $template = ReferenceTemplates::create($brand, $row->user_id, $analysis, ['hook' => $a['hook']['technique'], 'audience' => mb_substr($a['overview']['audience'], 0, 120),
            'format' => SaveDraft::FORMATS[0], 'platform' => in_array($intent['platform'], ['Instagram', 'TikTok'], true) ? $intent['platform'] : 'YouTube', 'beats' => $a['story']['beats'],
            'parameters' => ['duration_ms' => $range($a['media']['duration_ms']), 'shots' => $range(min(30, $a['editing']['shots'])), 'hook_ms' => $range(min(5000, $a['hook']['end_ms']))]]);
        // Analysis completion → template.v1 working revision, family version 1 in Not refined. The analysis itself stays private.
        PlanTemplates::register($brand, $template['id'], Mapper::fromAnalysis($a, DB::table('reference_templates')->find($template['id']), $language,
            $intent['style'] === 'auto' ? $a['production']['fit'] : $intent['style'], $intent['mode']));

        return $template['id'];
    }
}
