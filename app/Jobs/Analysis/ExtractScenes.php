<?php

namespace App\Jobs\Analysis;

use App\Services\ReferenceAnalysis;
use Illuminate\Validation\ValidationException;

/**
 * Extract frames and audio, then Transcribe (PLAN2-07). Runs inside a clone attempt on the analysis
 * queue, so the attempt's lease fences its result: AnalyzeClone only attaches the returned evidence
 * if it still holds the current attempt. Scenes are bounded by measured scene cuts; each scene cites
 * its sampled frame and the cut that opens it. Mixed, unsupported or uncertain speech is flagged so
 * the owner must choose the output language explicitly. A clip without an audio stream is measured
 * normally with audio, speech and transcript marked as not applicable.
 */
class ExtractScenes
{
    public const MAX_SCENES = 120;

    public function __construct(public readonly object $source) {}

    public function handle(): array
    {
        $evidence = ReferenceAnalysis::measure($this->source);
        if (count($evidence['scenes']) > self::MAX_SCENES || $evidence['media']['duration_ms'] < 1) {
            throw ValidationException::withMessages(['clip' => 'Clip exceeds scene limits.']);
        }

        return $evidence;
    }

    /** Notices a client shows next to the evidence. */
    public static function notices(array $evidence, string $chosenLanguage): array
    {
        $notices = [];
        if ($evidence['audio']['status'] === 'absent') {
            $notices[] = 'no_audio';
        } elseif ($evidence['audio']['status'] === 'silent') {
            $notices[] = 'silent_audio';
        }
        if ($evidence['transcript']['status'] === 'unavailable') {
            $notices[] = 'transcript_unavailable';
        }
        if ($evidence['language']['requires_choice'] && $chosenLanguage === 'auto') {
            $notices[] = 'output_language_required';
        }

        return $notices;
    }
}
