<?php

use App\Services\FixtureRenderer;
use Illuminate\Contracts\Console\Kernel;
use Symfony\Component\Process\Process;

require __DIR__.'/../../vendor/autoload.php';
$app = require __DIR__.'/../../bootstrap/app.php';
$app->make(Kernel::class)->bootstrap();
// Let PHP exit nonzero on uncaught exceptions in this standalone drill.
restore_exception_handler();
// Inject a worker failure while a real FFmpeg shot is still being written.
$partial = null;
try {
    FixtureRenderer::render(true, function ($type, $output) use (&$partial) {
        if ($type === Process::OUT && preg_match('/frame=(\d+)/', $output, $match) && $match[1] >= 12 && $match[1] < 55) {
            $partial = $match[1];
            throw new RuntimeException('Injected encoder loss');
        }
    });
    throw new RuntimeException('Encoder loss was not injected');
} catch (RuntimeException $error) {
    if ($error->getMessage() !== 'Injected encoder loss' || ! $partial) {
        throw $error;
    }
}
echo "PASS actual encoder interrupted at frame $partial. No verified result returned.\n";
