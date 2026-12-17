<?php

namespace App\Services\MediaAnalysis;

use Illuminate\Validation\ValidationException;
use Symfony\Component\Process\Exception\ProcessTimedOutException;
use Symfony\Component\Process\Process;

/**
 * Local media tools only. Input is streamed over stdin with only the pipe protocol allowed, so a
 * crafted container cannot open files or network resources. Memory, CPU, allocation and wall-clock
 * time are bounded. Arguments are fixed arrays: no shell is involved and no source text is ever
 * placed on a command line.
 */
final class Sandbox
{
    public static function failure(): ValidationException
    {
        return ValidationException::withMessages(['clip' => 'The authorized media could not be inspected within limits.']);
    }

    /** @param list<string> $arguments ffmpeg arguments after the input. */
    public static function ffmpeg(string $path, array $arguments, int $cpu = 20, int $timeout = 30, bool $check = true): Process
    {
        return self::run(['ffmpeg', '-hide_banner', '-nostats', '-protocol_whitelist', 'pipe', '-max_alloc', '67108864', '-f', 'mov', '-i', 'pipe:0', ...$arguments], $path, $cpu, $timeout, $check);
    }

    public static function ffprobe(string $path): array
    {
        $process = self::run(['ffprobe', '-v', 'error', '-protocol_whitelist', 'pipe', '-max_alloc', '33554432', '-f', 'mov',
            '-show_entries', 'stream=index,codec_type,codec_name,width,height,duration,nb_frames,r_frame_rate,avg_frame_rate,sample_rate,channels:format=duration',
            '-of', 'json', 'pipe:0'], $path, 6, 10);

        return json_decode($process->getOutput(), true) ?: throw self::failure();
    }

    private static function run(array $command, string $path, int $cpu, int $timeout, bool $check = true): Process
    {
        $process = new Process(['prlimit', '--as=1073741824', '--cpu='.$cpu, '--', ...$command], null, ['LANG' => 'C']);
        $process->setTimeout($timeout)->setInput(fopen($path, 'rb'));
        try {
            $process->run();
        } catch (ProcessTimedOutException) {
            throw self::failure();
        }
        if ($check && ! $process->isSuccessful()) {
            throw self::failure();
        }

        return $process;
    }
}
