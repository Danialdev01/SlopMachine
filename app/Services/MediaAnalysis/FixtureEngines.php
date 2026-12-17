<?php

namespace App\Services\MediaAnalysis;

use RuntimeException;

/**
 * Deterministic test engines. Their output is labelled basis "fixture" (simulated), never "measured".
 * They refuse to run outside the testing environment.
 */
final class FixtureEngines
{
    public static function allowed(): bool
    {
        return app()->environment('testing');
    }

    /** On-screen text by time range, from config studio.analysis.fixture_ocr. */
    public static function ocr(): OcrEngine
    {
        return new class implements OcrEngine
        {
            public function name(): string
            {
                return 'fixture-ocr';
            }

            public function basis(): string
            {
                return 'fixture';
            }

            public function read(string $png, int $atMs): string
            {
                FixtureEngines::allowed() || throw new RuntimeException('Fixture OCR is test-only.');
                foreach (config('studio.analysis.fixture_ocr', []) as $item) {
                    if ($atMs >= $item['from_ms'] && $atMs < $item['to_ms']) {
                        return $item['text'];
                    }
                }

                return '';
            }
        };
    }

    /** Transcripts keyed by media SHA-256, from config studio.analysis.fixture_transcripts (digest => JSON file). */
    public static function transcriber(): Transcriber
    {
        return new class implements Transcriber
        {
            public function name(): string
            {
                return 'fixture-transcript';
            }

            public function basis(): string
            {
                return 'fixture';
            }

            public function transcribe(string $path, string $digest, int $durationMs): array
            {
                FixtureEngines::allowed() || throw new RuntimeException('Fixture transcription is test-only.');
                $file = config('studio.analysis.fixture_transcripts', [])[$digest] ?? null;
                if (! $file || ! is_file($file)) {
                    throw new RuntimeException('No fixture transcript for this media.');
                }

                return json_decode(file_get_contents($file), true, 8, JSON_THROW_ON_ERROR)['segments'];
            }
        };
    }
}
