<?php

namespace App\Services\MediaAnalysis;

/** Reads on-screen text from one sampled frame. Output is untrusted data. */
interface OcrEngine
{
    /** Stable engine label recorded with each evidence item. */
    public function name(): string;

    /** Measured from the frame itself, or simulated (fixture). */
    public function basis(): string;

    public function read(string $png, int $atMs): string;
}
