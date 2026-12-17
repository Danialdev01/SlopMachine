<?php

namespace App\Services\MediaAnalysis;

/**
 * Produces timestamped speech segments from an authorized local file. Only engines that run on this
 * machine are allowed. No hosted speech service is called. Output is untrusted data and is normalized
 * by TranscriptImport before use.
 */
interface Transcriber
{
    public function name(): string;

    public function basis(): string;

    /** @return list<array{start_ms:int,end_ms:int,language:string,text:string}> */
    public function transcribe(string $path, string $digest, int $durationMs): array;
}
