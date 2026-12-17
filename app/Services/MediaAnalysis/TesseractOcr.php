<?php

namespace App\Services\MediaAnalysis;

use RuntimeException;
use Symfony\Component\Process\ExecutableFinder;
use Symfony\Component\Process\Process;

/** Local Tesseract (English data only) with memory, CPU, thread and time limits. Opt in with CLONE_OCR_ENGINE=tesseract. */
final class TesseractOcr implements OcrEngine
{
    public static function available(): bool
    {
        return (new ExecutableFinder)->find('tesseract') !== null;
    }

    public function name(): string
    {
        return 'tesseract-eng';
    }

    public function basis(): string
    {
        return 'measured';
    }

    public function read(string $png, int $atMs): string
    {
        $process = new Process(['prlimit', '--as=536870912', '--cpu=4', '--', 'tesseract', 'stdin', 'stdout', '-l', 'eng', '--psm', '6'], null,
            ['OMP_THREAD_LIMIT' => '1', 'LANG' => 'C']);
        $process->setTimeout(6)->setInput($png)->run();
        if (! $process->isSuccessful()) {
            throw new RuntimeException('OCR failed');
        }

        return trim($process->getOutput());
    }
}
