<?php

namespace App\Services;

use App\Services\MediaAnalysis\MediaAnalyzer;
use App\Services\MediaAnalysis\TranscriptImport;
use Illuminate\Validation\ValidationException;

/** Owner-imported timestamped text for clone evidence: JSON segments or WebVTT/SRT cues in one declared language. */
class CloneEvidence
{
    public static function transcript(array $evidence, mixed $input): array
    {
        if (is_array($input) && isset($input['format'])) {
            if ($input['format'] !== 'webvtt' || ! is_string($input['text'] ?? null) || ! is_string($input['language'] ?? null)) {
                throw ValidationException::withMessages(['segments' => 'Send WebVTT or SRT text with format webvtt and a language.']);
            }
            $input = TranscriptImport::parseCues($input['text'], $input['language']);
        }

        return MediaAnalyzer::importTranscript($evidence, is_array($input) ? $input : []);
    }
}
