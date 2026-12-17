<?php

namespace App\Support;

use Illuminate\Support\Facades\Process;
use Symfony\Component\Process\PhpExecutableFinder;

/** Work that outlives the request that asked for it. */
final class Detached
{
    /** Starts an artisan command with nothing of the web server's kept open, and returns at once. */
    public static function artisan(string ...$arguments): void
    {
        $command = implode(' ', array_map('escapeshellarg', [(new PhpExecutableFinder)->find(false) ?: PHP_BINARY, base_path('artisan'), ...$arguments]));
        Process::path(base_path())->timeout(10)->run("setsid -f $command </dev/null >/dev/null 2>&1 3>&- 4>&- 5>&- 6>&- 7>&- 8>&- 9>&-")->throw();
    }
}
