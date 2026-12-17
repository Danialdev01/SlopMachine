<?php

namespace App\Services;

use App\Services\Production\Subtitles;
use App\Services\Rendering\HyperFrames;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Facades\Validator;
use Illuminate\Support\Str;
use Symfony\Component\Process\Process;

final class RenderJobs
{
    public const MAX = ['seconds' => 180, 'input_bytes' => 40000000, 'output_bytes' => 30000000, 'scratch_bytes' => 500000000, 'pixels_per_frame' => 2073600, 'frames' => 360];

    /** The render.v1 fixture stays capped at 360 frames. Only hyperframes.v1 may use longer timelines. */
    public static function verifyComposition(array $manifest, array $envelope, string $secret, string $dir): array
    {
        abort_unless($manifest['schema'] === 'hyperframes.v1' && is_string($envelope['result'] ?? null)
            && is_string($envelope['signature'] ?? null)
            && hash_equals(hash_hmac('sha256', $envelope['result'], $secret), $envelope['signature']), 422);
        $report = json_decode($envelope['result'], true, 32, JSON_THROW_ON_ERROR);
        foreach (['digest', 'job', 'build', 'fence', 'version', 'attempt', 'profile'] as $field) {
            abort_unless($manifest[$field] === ($report[$field] ?? null), 409);
        }
        $width = $manifest['profile'] === 'master' ? 1080 : 540;
        $frames = (int) round($manifest['duration_ms'] * .03);
        abort_unless(($report['qa'] ?? null) === true && ($report['frames'] ?? null) === $frames
            && $frames > 0 && $frames <= 5400 && ($report['width'] ?? null) === $width
            && ($report['height'] ?? null) === $width * 16 / 9 && ($report['audio'] ?? null) === ! $manifest['silent']
            && is_int($report['coverFrame'] ?? null) && $report['coverFrame'] >= 0 && $report['coverFrame'] < $frames, 422);
        if ($manifest['build'] !== HyperFrames::LEGACY_BUILD && ! $manifest['silent']) {
            Subtitles::verifyRender($manifest['scenes'], $report['captions'] ?? null, $manifest['captions']['highlight'] === 'word' ? 1 : 3);
        }
        if ($manifest['build'] === HyperFrames::BUILD && ! $manifest['silent']) {
            self::verifyMix($report['loudness'] ?? null);
        }
        foreach (['video' => 'out.mp4', 'cover' => 'cover.png'] as $type => $name) {
            $file = $dir.'/'.$name;
            abort_unless(is_file($file) && ! is_link($file) && filesize($file) <= 128 << 20
                && is_string($report[$type] ?? null) && hash_equals($report[$type], hash_file('sha256', $file)), 422);
        }

        return $report;
    }

    /** Voice near -14 LUFS, true peak under -1 dBTP, and any music bed 15 to 19 LU below the voice. */
    public static function verifyMix(mixed $loudness): void
    {
        $mix = HyperFrames::MIX;
        $number = fn ($key) => is_array($loudness) && (is_float($loudness[$key] ?? null) || is_int($loudness[$key] ?? null));
        abort_unless($number('lufs') && $number('true_peak') && abs($loudness['lufs'] - $mix['lufs']) <= 1 && $loudness['true_peak'] <= $mix['true_peak'], 422, 'The voice loudness is outside the target.');
        abort_unless(($loudness['music_gap'] ?? null) === null
            || ($number('music_gap') && $loudness['music_gap'] >= $mix['music_gap'][0] && $loudness['music_gap'] <= $mix['music_gap'][1]), 422, 'The music is too loud or too quiet.');
    }

    public static function submit(array $data): object
    {
        $rules = ['schema' => 'required|in:render.v1', 'workspace' => 'required|uuid', 'project' => 'required|uuid',
            'scene' => 'required|uuid', 'attempt' => 'required|uuid', 'trace' => 'required|uuid', 'fence' => 'required|integer|min:1',
            'inputs' => 'present|array|list|max:12', 'inputs.*' => 'uuid|distinct', 'limits' => 'required|array:'.implode(',', array_keys(self::MAX))];
        foreach (self::MAX as $key => $max) {
            $rules['limits.'.$key] = "required|integer|min:1|max:$max";
        }
        Validator::make($data, $rules)->validate();
        abort_if(array_diff(array_keys($data), array_keys($rules)) !== [], 422);

        return DB::transaction(function () use ($data) {
            $project = DB::table('content_projects')->where('workspace_id', $data['workspace'])->lockForUpdate()->find($data['project']);
            abort_unless($project, 404);
            $scene = DB::table('scenes as s')->join('storyboards as b', 'b.id', '=', 's.storyboard_id')
                ->where('b.project_id', $project->id)->where('b.project_revision', $project->revision)
                ->where('s.id', $data['scene'])->first(['s.*']);
            abort_unless($scene, 404);
            $bytes = json_encode($data, JSON_THROW_ON_ERROR);
            $digest = hash('sha256', $bytes);
            $jobs = DB::table('render_jobs');
            if ($old = (clone $jobs)->where('attempt', $data['attempt'])->first()) {
                abort_unless(hash_equals($old->digest, $digest), 409);

                return $old;
            }
            abort_if(Spend::controls($project->workspace_id)->work_paused, 409);
            $previous = (clone $jobs)->where('scene_id', $scene->id)->latest('fence')->lockForUpdate()->first();
            abort_unless((int) $data['fence'] === ($previous->fence ?? 0) + 1, 409);
            if ($previous && $previous->state === 'running') {
                abort_if(now()->lt($previous->lease_until), 409);
                (clone $jobs)->where('id', $previous->id)->update(['state' => 'expired', 'updated_at' => now()]);
            }
            $limits = $data['limits'];
            $assets = DB::table('media_assets')->where('project_id', $project->id)->where('state', 'ready')
                ->where('permitted_use', 'production')->whereIn('id', $data['inputs'])->get();
            abort_unless(count($data['inputs']) === $assets->count(), 422);
            abort_if($assets->sum('bytes') > $limits['input_bytes'] ||
                $assets->contains(fn ($a) => $a->width * $a->height > $limits['pixels_per_frame']) ||
                $limits['scratch_bytes'] < $assets->sum('bytes') + $limits['output_bytes'] ||
                ($scene->end_ms - $scene->start_ms) * 30 > $limits['frames'] * 1000, 422);
            $frames = 0;
            foreach ($assets as $asset) {
                abort_unless(self::intact($asset), 422);
                $frames += self::frames($asset);
                abort_if($frames > $limits['frames'], 422);
            }
            $id = (string) Str::uuid();
            $deadline = now()->addSeconds((int) $limits['seconds']);
            $jobs->insert(['id' => $id, 'project_id' => $project->id, 'scene_id' => $scene->id, 'attempt' => $data['attempt'],
                'fence' => $data['fence'], 'manifest' => $bytes, 'digest' => $digest, 'state' => 'running', 'deadline' => $deadline,
                'lease_until' => min($deadline, now()->addSeconds(45)), 'created_at' => now(), 'updated_at' => now()]);

            return $jobs->find($id);
        }, 3);
    }

    public static function active(object $job): bool
    {
        return $job->state === 'running' && now()->lt($job->lease_until) && now()->lt($job->deadline)
            && DB::table('scenes as s')->join('storyboards as b', 'b.id', '=', 's.storyboard_id')
                ->join('content_projects as p', 'p.id', '=', 'b.project_id')->where('s.id', $job->scene_id)
                ->whereColumn('b.project_revision', 'p.revision')->exists();
    }

    public static function scratch(object $job, callable $work): mixed
    {
        abort_unless(self::active($job), 409);
        $folder = "scratch/{$job->id}/{$job->attempt}";
        $disk = Storage::disk('local');
        abort_unless(@mkdir($disk->path($folder), 0700, true), 409);
        try {
            $limits = json_decode($job->manifest, true)['limits'];
            $result = $work($disk->path($folder), $limits);
            $bytes = 0;
            foreach ($disk->allFiles($folder) as $file) {
                $bytes += $disk->size($file);
                abort_if($bytes > $limits['scratch_bytes'], 422);
            }
            abort_unless(self::active(DB::table('render_jobs')->find($job->id)), 409);

            return $result;
        } finally {
            $disk->deleteDirectory($folder);
        }
    }

    public static function input(object $job, string $id): object
    {
        abort_unless(self::active($job) && in_array($id, json_decode($job->manifest, true)['inputs'], true), 403);
        $asset = DB::table('media_assets')->where('project_id', $job->project_id)->where('state', 'ready')
            ->where('permitted_use', 'production')->find($id);
        abort_unless($asset && self::intact($asset), 404);

        return $asset;
    }

    private static function frames(object $asset): int
    {
        if ($asset->mime !== 'video/mp4') {
            return 1;
        }
        $probe = new Process(['ffprobe', '-v', 'error', '-protocol_whitelist', 'file', '-f', 'mov', '-select_streams', 'v:0',
            '-count_packets', '-show_entries', 'stream=nb_read_packets', '-of', 'csv=p=0',
            Storage::disk('local')->path(MediaLibrary::key($asset))]);
        $probe->setTimeout(10);
        $probe->run();
        $frames = trim($probe->getOutput());
        abort_unless($probe->isSuccessful() && ctype_digit($frames) && (int) $frames > 0, 422);

        return (int) $frames;
    }

    private static function intact(object $asset): bool
    {
        $path = Storage::disk('local')->path(MediaLibrary::key($asset));

        return is_file($path) && hash_equals($asset->digest, hash_file('sha256', $path));
    }

    public static function finish(array $data): array
    {
        Validator::make($data, ['job' => 'required|uuid', 'attempt' => 'required|uuid', 'fence' => 'required|integer|min:1',
            'asset' => 'required|uuid', 'digest' => ['required', 'string', 'regex:/^[a-f0-9]{64}$/D']])->validate();
        abort_if(array_diff(array_keys($data), ['job', 'attempt', 'fence', 'asset', 'digest']) !== [], 422);

        return DB::transaction(function () use ($data) {
            $job = DB::table('render_jobs')->where('attempt', $data['attempt'])->where('fence', $data['fence'])->lockForUpdate()->find($data['job']);
            abort_unless($job, 409);
            if ($job->state === 'accepted') {
                abort_unless($job->result_id === $data['asset'] && hash_equals($job->result_digest, $data['digest']), 409);

                return ['accepted' => true, 'replayed' => true];
            }
            abort_unless(self::active($job), 409);
            $manifest = json_decode($job->manifest, true);
            foreach ($manifest['inputs'] as $input) {
                self::input($job, $input);
            }
            $asset = DB::table('media_assets')->where('project_id', $job->project_id)->where('kind', 'generated')
                ->where('state', 'ready')->where('permitted_use', 'production')->where('source_ref', 'attempt:'.$job->attempt)
                ->lockForUpdate()->find($data['asset']);
            abort_unless($asset && $asset->mime === 'video/mp4' && hash_equals($asset->digest, $data['digest']) && self::intact($asset), 409);
            $limits = $manifest['limits'];
            abort_if(self::frames($asset) > $limits['frames'] || $asset->bytes > $limits['output_bytes'] || $asset->width * $asset->height > $limits['pixels_per_frame'], 422);
            abort_unless(self::active($job), 409);
            DB::table('render_jobs')->where('id', $job->id)->update(['state' => 'accepted', 'result_id' => $asset->id, 'result_digest' => $asset->digest, 'updated_at' => now()]);

            return ['accepted' => true, 'replayed' => false];
        });
    }
}
