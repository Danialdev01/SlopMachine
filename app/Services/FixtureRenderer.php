<?php

namespace App\Services;

use Illuminate\Support\Facades\File;
use Illuminate\Support\Str;
use RuntimeException;
use Symfony\Component\Process\Process;

final class FixtureRenderer
{
    private const BEATS = [[0, 60, 'Roti, sekali flip!'], [60, 90, 'Tambah satu… lagi…'], [150, 90, 'Dua belas?!'], [240, 60, 'Nah, ambil menu.'], [300, 60, 'Satu lagi flip!']];

    private static function run(string $dir, array $args, ?callable $monitor = null): string
    {
        // Only forward the renderer runtime, never application or provider secrets.
        $env = array_fill_keys(array_keys([...getenv(), ...$_ENV, ...$_SERVER]), false);
        foreach (['PATH', 'HOME', 'LANG', 'TMPDIR', 'PUPPETEER_MODULE', 'CHROMIUM_PATH', 'CHROMIUM_NO_SANDBOX'] as $key) {
            $env[$key] = getenv($key);
        }
        $process = new Process($args, $dir, $env);
        $process->setTimeout(180);
        try {
            $process->mustRun($monitor);

            return $process->getOutput();
        } finally {
            if ($process->isRunning()) {
                $process->stop(0);
            }
        }
    }

    public static function verify(string $dir): array
    {
        $streams = json_decode(self::run($dir, ['ffprobe', '-v', 'error', '-show_streams', '-of', 'json', 'master.mp4']), true, flags: JSON_THROW_ON_ERROR)['streams'];
        [$video,$audio] = $streams;
        if (count($streams) !== 2 || [$video['codec_name'], $video['width'], $video['height'], $video['r_frame_rate'], $video['avg_frame_rate'], $video['nb_frames'], $audio['codec_name'], $audio['sample_rate']]
            !== ['h264', 1080, 1920, '30/1', '30/1', '360', 'aac', '48000'] || $video['duration'] !== '12.000000') {
            throw new RuntimeException('Unexpected master stream format.');
        }
        $decode = self::run($dir, ['ffmpeg', '-v', 'error', '-xerror', '-threads', '2', '-i', 'master.mp4', '-map', '0:v', '-map', '0:a', '-progress', 'pipe:1', '-nostats', '-f', 'null', '-']);
        if (! preg_match('/^frame=360$/m', $decode) || ! str_contains($decode, 'progress=end')) {
            throw new RuntimeException('Full decode failed.');
        }

        return ['frames' => 360, 'fps' => 30, 'width' => 1080, 'height' => 1920, 'audio_hz' => 48000, 'sha256' => hash_file('sha256', "$dir/master.mp4")];
    }

    public static function render(bool $captions, ?callable $monitor = null, ?string $previous = null, ?int $repair = null, ?string $opening = null): string
    {
        $id = (string) Str::uuid();
        $root = storage_path('app/private/fixtures');
        $dir = "$root/.partial-$id";
        File::ensureDirectoryExists($dir, 0700);
        $prior = $previous ? json_decode(file_get_contents("$previous/edit.json"), true, flags: JSON_THROW_ON_ERROR) : null;
        $beats = [];
        foreach (self::BEATS as [$start,$frames,$caption]) {
            $index = count($beats);
            $reuse = $prior && $repair !== $index;
            $beats[] = ['start' => $start, 'frames' => $frames, 'caption' => $captions ? ($index === 0 && $opening ? $opening : $caption) : '',
                'reuse' => $reuse, 'alternate' => $repair === $index, 'take' => $reuse ? $prior['beats'][$index]['take'] : (string) Str::uuid()];
        }
        $ff = ['ffmpeg', '-nostdin', '-loglevel', 'error', '-filter_threads', '2', '-filter_complex_threads', '2'];
        try {
            self::run($dir, [config('studio.node_binary'), resource_path('fixtures/oyen.mjs'), $dir, json_encode($beats, JSON_THROW_ON_ERROR)]);
            $list = '';
            foreach ($beats as $i => $beat) {
                $clip = "shot-$i.mp4";
                if ($beat['reuse']) {
                    if (! is_file("$previous/$clip") || ! hash_equals($prior['beats'][$i]['sha256'], hash_file('sha256', "$previous/$clip")) || ! copy("$previous/$clip", "$dir/$clip")) {
                        throw new RuntimeException('Missing or modified source take.');
                    }
                } else {
                    self::run($dir, [...$ff, '-threads', '2', '-framerate', '30', '-i', "$i-%03d.png", '-frames:v', (string) $beat['frames'],
                        '-c:v', 'libx264', '-threads', '2', '-preset', 'veryfast', '-crf', '18', '-pix_fmt', 'yuv420p', '-stats_period', '0.05', '-progress', 'pipe:1', $clip], $monitor);
                }
                $beats[$i]['clip'] = $clip;
                $beats[$i]['sha256'] = hash_file('sha256', "$dir/$clip");
                $list .= "file '$clip'\n";
                foreach (glob("$dir/$i-*.png") as $frame) {
                    unlink($frame);
                }
            }
            file_put_contents("$dir/clips.txt", $list);
            // Original seeded noise for the griddle, paper rustle and dough landing.
            $mix = '[1:a]highpass=f=3200,volume=0.055[s];[2:a]highpass=f=800,lowpass=f=3000,afade=t=out:st=0.1:d=0.4,adelay=2100,volume=0.22[p];[3:a]afade=t=out:st=0:d=0.16,adelay=1800,volume=1.2[d];[s][p][d]amix=inputs=3:duration=first:normalize=0,volume=2.4,alimiter=limit=0.9[a]';
            self::run($dir, [...$ff, '-f', 'concat', '-safe', '1', '-i', 'clips.txt',
                '-f', 'lavfi', '-i', 'anoisesrc=r=48000:d=12:seed=9', '-f', 'lavfi', '-i', 'anoisesrc=r=48000:d=0.5:seed=21',
                '-f', 'lavfi', '-i', 'sine=f=120:r=48000:d=0.16', '-filter_complex', $mix, '-map', '0:v', '-map', '[a]',
                '-c:v', 'copy', '-c:a', 'aac', '-ar', '48000', '-movflags', '+faststart', 'master.mp4']);
            $master = self::verify($dir);
            self::run($dir, [...$ff, '-ss', '0.2', '-i', 'master.mp4', '-frames:v', '1', '-threads', '1', 'cover.png']);
            self::run($dir, [...$ff, '-ss', '11.966', '-i', 'master.mp4', '-frames:v', '1', '-threads', '1', 'last.png']);
            self::run($dir, [...$ff, '-i', 'master.mp4', '-frames:v', '1', '-threads', '1', 'first.png']);
            $analysis = new Process(['ffmpeg', '-nostdin', '-threads', '2', '-i', 'master.mp4', '-vf', 'freezedetect=n=-55dB:d=1', '-af', 'ebur128=peak=true', '-f', 'null', '-'], $dir);
            $analysis->setTimeout(90)->mustRun();
            $report = $analysis->getErrorOutput();
            preg_match_all('/I:\s+(-?[0-9.]+) LUFS/', $report, $levels);
            if (empty($levels[1]) || ! is_file("$dir/last.png")) {
                throw new RuntimeException('Audio or final frame check failed.');
            }
            $master['loudness_lufs'] = end($levels[1]);
            $master['freeze_warning'] = str_contains($report, 'freeze_start:');
            $manifest = ['schema' => 'fixture.edit.v1', 'first.png' => hash_file('sha256', "$dir/first.png"), 'last.png' => hash_file('sha256', "$dir/last.png"), 'beats' => $beats, 'master' => $master, 'cover_sha256' => hash_file('sha256', "$dir/cover.png"),
                'source' => 'Original local canvas drawing', 'foley' => 'Original synthesis, no third-party recording', 'mix' => $mix, 'release_approved' => false];
            file_put_contents("$dir/edit.json", json_encode($manifest, JSON_PRETTY_PRINT | JSON_THROW_ON_ERROR));
            if (! rename($dir, "$root/$id")) {
                throw new RuntimeException('Could not promote verified fixture.');
            }

            return "$root/$id";
        } finally {
            if (is_dir($dir)) {
                File::deleteDirectory($dir);
            }
        }
    }
}
