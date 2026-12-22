<?php

namespace App\Services;

use DomainException;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\File;
use Illuminate\Support\Str;
use Symfony\Component\Process\ExecutableFinder;
use Symfony\Component\Process\Process;
use Throwable;

/**
 * One private login folder per saved profile. The vendor's CLI writes, reads and refreshes the sign-in
 * there. The studio only asks the CLI whether it is signed in and never opens the credential file.
 */
trait SubscriptionHome
{
    public static function installed(): bool
    {
        $binary = (string) config('services.'.self::TOOL.'.binary', self::TOOL);

        return str_contains($binary, '/') ? is_file($binary) && is_executable($binary)
            : (new ExecutableFinder)->find($binary, null, ['/usr/local/bin', '/usr/bin', '/bin']) !== null;
    }

    /** Asks the CLI now. */
    public static function connected(string $id): bool
    {
        try {
            return self::signedIn(self::home($id));
        } catch (Throwable) {
            return false;
        }
    }

    /** The same answer, at most 30 seconds old. */
    public static function ready(string $id): bool
    {
        return Cache::remember(self::TOOL.'-connected:'.$id, 30, fn () => self::connected($id) ? 'yes' : 'no') === 'yes';
    }

    /** Replace this profile's login with a finished one. */
    public static function adopt(string $id, string $staged): void
    {
        $home = self::home($id);
        File::ensureDirectoryExists(dirname($home), 0700);
        self::forget($id);
        if (! @rename($staged, $home)) {
            throw new DomainException('Could not save the sign-in.');
        }
    }

    public static function forget(string $id): void
    {
        $home = self::home($id);
        Cache::forget(self::TOOL.'-connected:'.$id);
        if (is_dir($home)) {
            File::deleteDirectory($home);
            if (is_dir($home)) {
                throw new DomainException('Could not remove the saved sign-in.');
            }
        }
    }

    /** Run to the end, telling $tick each new step. $label reads one JSON event. Anything $tick throws ends the CLI. */
    private static function follow(Process $process, ?callable $tick, callable $label): void
    {
        if (! $tick) {
            $process->run();

            return;
        }
        $process->start();
        $rest = '';
        $last = null;
        $searches = 0;
        $chars = 0;
        try {
            while ($process->isRunning()) {
                $lines = explode("\n", $rest.$process->getIncrementalOutput());
                $rest = array_pop($lines);
                $step = null;
                foreach ($lines as $line) {
                    $found = is_array($event = json_decode($line, true)) ? $label($event) : null;
                    // A streamed piece of the reply: count it, it is not a step.
                    if (is_int($found)) {
                        $chars += $found;

                        continue;
                    }
                    $step = $found === 'search' ? 'Checking facts online, search '.++$searches : ($found ?? $step);
                }
                $tick($step === $last ? null : $step, $chars ? ['chars' => $chars] : []);
                $last = $step ?? $last;
                $process->checkTimeout();
                usleep(500_000);
            }
        } finally {
            $process->stop(3);
        }
    }

    private static function home(string $id): string
    {
        $root = storage_path('app/private/'.self::TOOL);
        if (! Str::isUuid($id) || is_link($root) || is_link($root.'/'.$id)) {
            throw new DomainException('Invalid subscription profile.');
        }

        return $root.'/'.$id;
    }
}
