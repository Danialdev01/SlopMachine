<?php

namespace Tests\Feature;

use Symfony\Component\Process\Process;

/**
 * Deterministic reference clips built with local ffmpeg lavfi sources. Speech is synthesized with
 * ffmpeg's built-in flite voice (English phonetics, also used to read the Malay lines), trimmed of
 * leading and trailing silence so each line starts exactly where it is placed. The known timings
 * returned here come from the generator itself (placement offsets and the trimmed line duration
 * from ffprobe), independently of the analyzer under test. Transcript text lives in
 * tests/Fixtures/clone/*.json and is served only by the test-only fixture transcriber.
 */
final class MediaFixtures
{
    private const FONT = '/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf';

    private static function dir(): string
    {
        $dir = sys_get_temp_dir().'/slop-media-fixtures-v3';
        is_dir($dir) || mkdir($dir, 0700, true);

        return $dir;
    }

    private static function run(array $command): void
    {
        (new Process($command, null, null, null, 60))->mustRun();
    }

    /** A trimmed flite line; returns [wav path, duration_ms]. */
    private static function line(string $name, string $text): array
    {
        $wav = self::dir()."/$name.wav";
        if (! is_file($wav)) {
            $escaped = str_replace(["'", ':'], ['', '\\:'], $text);
            self::run(['ffmpeg', '-hide_banner', '-loglevel', 'error', '-y', '-f', 'lavfi', '-i',
                "flite=text='$escaped':voice=slt,aresample=16000,silenceremove=start_periods=1:start_threshold=-45dB,areverse,silenceremove=start_periods=1:start_threshold=-45dB,areverse", $wav]);
        }
        $probe = new Process(['ffprobe', '-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', $wav]);
        $probe->mustRun();

        return [$wav, (int) round(1000 * (float) trim($probe->getOutput()))];
    }

    /**
     * @param  list<array{0:string,1:float}>  $shots  lavfi video source and duration in seconds
     * @param  list<array{0:string,1:int}>  $sounds  wav path and placement in ms
     * @param  string  $audio  'sound' | 'silent' | 'none'
     */
    private static function build(string $name, array $shots, array $sounds, string $audio): string
    {
        $out = self::dir()."/$name.mp4";
        if (is_file($out)) {
            return $out;
        }
        $total = array_sum(array_column($shots, 1));
        $inputs = [];
        $filters = [];
        foreach ($shots as $i => $shot) {
            [$source, $seconds] = $shot;
            $extra = isset($shot[2]) ? $shot[2].',' : '';
            $inputs = [...$inputs, '-f', 'lavfi', '-i', $source.(str_contains($source, '=') ? ':' : '=')."s=360x640:r=30:d=$seconds"];
            $filters[] = "[$i:v]{$extra}format=yuv420p,setsar=1[v$i]";
        }
        $filters[] = implode('', array_map(fn ($i) => "[v$i]", array_keys($shots))).'concat=n='.count($shots).':v=1:a=0[v]';
        $maps = ['-map', '[v]'];
        $next = count($shots);
        if ($audio === 'silent') {
            $inputs = [...$inputs, '-f', 'lavfi', '-i', "anullsrc=r=16000:cl=mono:d=$total"];
            $filters[] = "[$next:a]anull[a]";
            $maps = [...$maps, '-map', '[a]'];
        } elseif ($audio === 'sound') {
            $labels = '';
            foreach ($sounds as $j => [$wav, $at]) {
                $inputs = [...$inputs, '-i', $wav];
                $filters[] = '['.($next + $j)."]aresample=16000,adelay=$at|$at,apad=whole_dur=$total"."[s$j]";
                $labels .= "[s$j]";
            }
            $filters[] = $labels.'amix=inputs='.count($sounds).':normalize=0:duration=longest[a]';
            $maps = [...$maps, '-map', '[a]'];
        }
        self::run(['ffmpeg', '-hide_banner', '-loglevel', 'error', '-y', ...$inputs, '-filter_complex', implode(';', $filters), ...$maps,
            '-c:v', 'libx264', '-preset', 'veryfast', '-threads', '1', '-pix_fmt', 'yuv420p',
            ...($audio === 'none' ? [] : ['-c:a', 'aac', '-ar', '16000', '-ac', '1']), '-t', (string) $total, '-movflags', '+faststart', $out]);

        return $out;
    }

    private static function tone(): string
    {
        $wav = self::dir().'/tone.wav';
        if (! is_file($wav)) {
            // A 6 kHz effect: an audible onset outside the 200 to 3500 Hz voice band.
            self::run(['ffmpeg', '-hide_banner', '-loglevel', 'error', '-y', '-f', 'lavfi', '-i', 'sine=frequency=6000:sample_rate=16000:duration=0.15', '-af', 'volume=0.5', $wav]);
        }

        return $wav;
    }

    /** A flat colour shot with one large word drawn on it. */
    private static function text(string $color, string $word, float $seconds): array
    {
        return ["color=c=$color", $seconds, 'drawtext=fontfile='.self::FONT.":text=$word:fontsize=72:fontcolor=white:x=(w-tw)/2:y=(h-th)/2"];
    }

    /** English narration over three shots. */
    public static function english(): array
    {
        [$a, $da] = self::line('en-1', 'Why does ice float on water');
        [$b, $db] = self::line('en-2', 'Because it is less dense');
        $path = self::build('english', [['testsrc2', 2.0], self::text('0x183642', 'DENSITY', 2.5), ['smptebars', 1.5]],
            [[$a, 500], [$b, 3000], [self::tone(), 5200]], 'sound');

        return ['path' => $path, 'duration_ms' => 6000, 'cuts' => [2000, 4500], 'speech' => [[500, 500 + $da], [3000, 3000 + $db]],
            'effects' => [5200], 'transcript' => base_path('tests/Fixtures/clone/english.json'), 'language' => 'en', 'text_at' => [2000, 4500, 'DENSITY']];
    }

    /** Malay narration over three shots, different timings. */
    public static function malay(): array
    {
        [$a, $da] = self::line('ms-1', 'Mengapa ais terapung di atas air');
        [$b, $db] = self::line('ms-2', 'Kerana ais kurang tumpat');
        $path = self::build('malay', [['color=c=0x8a1c1c', 1.5], ['testsrc2', 2.0], self::text('0x1c5a2e', 'AIS', 2.5)],
            [[$a, 800], [$b, 3800]], 'sound');

        return ['path' => $path, 'duration_ms' => 6000, 'cuts' => [1500, 3500], 'speech' => [[800, 800 + $da], [3800, 3800 + $db]],
            'effects' => [], 'transcript' => base_path('tests/Fixtures/clone/malay.json'), 'language' => 'ms'];
    }

    /** English then Malay in one clip. */
    public static function mixed(): array
    {
        [$a, $da] = self::line('en-1', 'Why does ice float on water');
        [$b, $db] = self::line('ms-2', 'Kerana ais kurang tumpat');
        $path = self::build('mixed', [['testsrc2', 2.5], ['smptebars', 2.5]], [[$a, 300], [$b, 2900]], 'sound');

        return ['path' => $path, 'duration_ms' => 5000, 'cuts' => [2500], 'speech' => [[300, 300 + $da], [2900, 2900 + $db]],
            'transcript' => base_path('tests/Fixtures/clone/mixed.json'), 'language' => 'mixed'];
    }

    /** A silent audio track (digital silence) over three shots. */
    public static function silent(): array
    {
        $path = self::build('silent', [['testsrc2', 2.0], ['smptebars', 2.0], ['color=c=0x30307a', 1.0]], [], 'silent');

        return ['path' => $path, 'duration_ms' => 5000, 'cuts' => [2000, 4000], 'speech' => [], 'language' => 'none'];
    }

    /** No audio stream at all, four shots. */
    public static function mute(): array
    {
        $path = self::build('mute', [['color=c=0x204060', 1.0], ['testsrc2', 1.5], ['smptebars', 1.5], self::text('0x603020', 'END', 1.0)], [], 'none');

        return ['path' => $path, 'duration_ms' => 5000, 'cuts' => [1000, 2500, 4000], 'speech' => [], 'language' => 'none'];
    }
}
