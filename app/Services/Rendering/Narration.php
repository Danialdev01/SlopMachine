<?php

namespace App\Services\Rendering;

use App\Services\Spend;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Str;

/**
 * Per-scene narration reuse for template tests (PLAN2-14).
 *
 * The worker synthesizes narration clip by clip. A clip's key binds everything that shapes its PCM:
 * renderer build, voice pipeline, language, narration text and frame length. After a successful
 * test the worker's signed report lists each clip's PCM digest; new clips are stored privately per
 * brand. A later test lists cached clips in its manifest ("reuse": index, key, digest) and receives
 * the bytes on stdin; the worker uses a clip only when its length and digest match, otherwise it
 * synthesizes again. So an edit to one scene regenerates that scene's narration only, while the
 * complete timeline is still rendered and checked. Production masters never use the cache.
 */
final class Narration
{
    /** The worker's voice pipeline (render.mjs). Changing it must change every key. */
    public const VOICE = 'espeak-ng@1.0.2 -s162 atempo loudnorm I=-17 TP=-2 LRA=9 48000Hz mono s16le';

    /** One key per clip, using the compiler's frame rounding (start and stop rounded once). */
    public static function keys(array $manifest): array
    {
        $end = 0;
        $keys = [];
        foreach ($manifest['scenes'] as $scene) {
            $start = (int) round($end * .03);
            $end += $scene['duration_ms'];
            $keys[] = hash('sha256', json_encode([$manifest['build'], self::VOICE, $manifest['language'], $scene['text'], (int) round($end * .03) - $start], JSON_THROW_ON_ERROR));
        }

        return $keys;
    }

    /** Cached clips this test can reuse. Empty for silent pieces and masters. */
    public static function plan(object $brand, array $manifest): array
    {
        if ($manifest['silent'] || $manifest['profile'] === 'master') {
            return [];
        }
        $keys = self::keys($manifest);
        $cached = DB::table('template_narration_assets')->where('workspace_id', $brand->workspace_id)->where('brand_id', $brand->id)
            ->whereIn('narration_key', array_unique($keys))->pluck('sha256', 'narration_key');
        $reuse = [];
        foreach ($keys as $i => $key) {
            if (isset($cached[$key])) {
                $reuse[] = ['i' => $i, 'key' => $key, 'sha256' => $cached[$key]];
            }
        }

        return $reuse;
    }

    private static function file(object $brand, string $key): string
    {
        return 'narration-cache/'.$brand->id.'/'.$key.'.pcm';
    }

    /** Bytes for the worker, base64 by clip index. A missing or altered file is simply not offered. */
    public static function payload(object $brand, array $manifest): array
    {
        $cache = [];
        foreach ($manifest['reuse'] ?? [] as $entry) {
            $bytes = Storage::disk('local')->get(self::file($brand, $entry['key']));
            if (is_string($bytes) && hash_equals($entry['sha256'], hash('sha256', $bytes))) {
                $cache[(string) $entry['i']] = base64_encode($bytes);
            }
        }

        return $cache;
    }

    /** Check the signed report's narration list against the manifest and the job directory. */
    public static function verify(array $manifest, array $report, string $dir): void
    {
        if ($manifest['silent']) {
            return;
        }
        $licensed = ($manifest['voice'] ?? null) === 'licensed';
        if ($manifest['profile'] === 'master' && ! $licensed) {
            return;
        }
        $list = $report['narration'] ?? null;
        abort_unless(is_array($list) && array_is_list($list) && count($list) === count($manifest['scenes']), 422, 'Narration report missing.');
        $reuse = array_column($manifest['reuse'] ?? [], 'sha256', 'i');
        foreach ($list as $i => $clip) {
            abort_unless(is_array($clip) && ($clip['i'] ?? null) === $i && is_bool($clip['reused'] ?? null)
                && is_string($clip['sha256'] ?? null) && preg_match('/^[0-9a-f]{64}$/', $clip['sha256']), 422, 'Narration report malformed.');
            abort_if($licensed && ! $clip['reused'], 422, 'The licensed narration was replaced.');
            if ($clip['reused']) {
                abort_unless(isset($reuse[$i]) && hash_equals($reuse[$i], $clip['sha256']), 422, 'Reused narration does not match the manifest.');
            } else {
                $file = "$dir/voice-$i.raw";
                abort_unless(is_file($file) && ! is_link($file) && hash_equals($clip['sha256'], hash_file('sha256', $file)), 422, 'Narration output missing.');
            }
        }
    }

    /** Keep newly synthesized clips for later tests. Returns the storage paths written (for cleanup). */
    public static function store(object $brand, string $job, array $manifest, array $report, string $dir): array
    {
        if ($manifest['silent'] || $manifest['profile'] === 'master') {
            return [];
        }
        $keys = self::keys($manifest);
        $written = [];
        try {
            foreach ($report['narration'] as $clip) {
                $key = $keys[$clip['i']];
                if ($clip['reused'] || DB::table('template_narration_assets')->where('brand_id', $brand->id)->where('narration_key', $key)->exists()) {
                    continue;
                }
                $path = self::file($brand, $key);
                $stream = fopen("$dir/voice-{$clip['i']}.raw", 'rb');
                try {
                    abort_unless(Storage::disk('local')->put($path, $stream), 503);
                } finally {
                    fclose($stream);
                }
                $written[] = $path;
                DB::table('template_narration_assets')->insertOrIgnore(['id' => (string) Str::uuid(), 'workspace_id' => $brand->workspace_id, 'brand_id' => $brand->id,
                    'narration_key' => $key, 'sha256' => $clip['sha256'], 'bytes' => filesize("$dir/voice-{$clip['i']}.raw"), 'job_id' => $job, 'created_at' => now()]);
            }
        } catch (\Throwable $e) {
            Storage::disk('local')->delete($written);
            throw $e;
        }

        return $written;
    }

    /**
     * What a test reused and what it cost, for the studio. Planned reuse is known at submission;
     * actual reuse comes from the signed report. Local rendering and narration have no charge.
     */
    public static function summary(array $manifest, ?array $report, string $state): array
    {
        $scenes = count($manifest['scenes'] ?? []);
        $planned = array_map(fn ($r) => $r['i'] + 1, $manifest['reuse'] ?? []);
        $actual = isset($report['narration']) ? array_map(fn ($c) => $c['i'] + 1, array_values(array_filter($report['narration'], fn ($c) => $c['reused']))) : null;
        $reused = $actual ?? $planned;
        $silent = (bool) ($manifest['silent'] ?? false);
        $licensed = isset($manifest['narrator']);
        if ($licensed) {
            $reused = []; // Takes are kept per line by ElevenLabs::clips, outside this cache.
        }

        return [
            'reuse' => ['scenes' => $scenes, 'silent' => $silent, 'final' => $actual !== null,
                'narration_reused' => $reused, 'narration_generated' => $silent || ! $scenes ? [] : array_values(array_diff(range(1, $scenes), $reused)),
                'registry_assets' => array_column($manifest['assets'] ?? [], 'id')],
            'cost' => ['currency' => Spend::CURRENCY, 'expected_minor' => 0, 'actual_minor' => $state === 'succeeded' ? 0 : null, 'basis' => $licensed ? 'elevenlabs' : 'local_render'],
            'loudness' => $report['loudness'] ?? null,
        ];
    }
}
