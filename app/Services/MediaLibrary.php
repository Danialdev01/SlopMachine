<?php

namespace App\Services;

use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Facades\Validator;
use Illuminate\Support\Str;
use Symfony\Component\Process\Process;

final class MediaLibrary
{
    public static function issue(string $project, int $user, array $input): string
    {
        $data = Validator::make($input, [
            'kind' => 'required|in:reference,generated',
            'source_ref' => 'required|string|max:500',
            'rights_ref' => 'required|string|max:500',
            'permitted_use' => 'required|in:reference,production',
            'cleared' => 'required|accepted',
            'mime' => 'required|in:image/png,image/jpeg,video/mp4',
            'bytes' => 'required|integer|between:1,52428800',
            'width' => 'required|integer|between:1,4096',
            'height' => 'required|integer|between:1,4096',
            'digest' => ['required', 'string', 'regex:/^[a-f0-9]{64}$/D'],
        ])->validate();
        unset($data['cleared']);
        $id = (string) Str::uuid();
        DB::table('media_assets')->insert([...$data, 'id' => $id, 'project_id' => $project, 'user_id' => $user,
            'state' => 'pending', 'expires_at' => now()->addMinutes(5), 'created_at' => now(), 'updated_at' => now()]);

        return $id;
    }

    public static function key(object $asset): string
    {
        return "projects/$asset->project_id/media/$asset->id";
    }

    /** Keep previews private to their revision, even when no production project exists yet. */
    public static function ingestComposition(object $brand, string $revision, string $dir, array $report): array
    {
        foreach (['video' => ['out.mp4', 'video/mp4'], 'cover' => ['cover.png', 'image/png']] as $key => [$file,$mime]) {
            $path = $dir.'/'.$file;
            abort_unless(is_file($path) && ! is_link($path), 422);
            $asset = (object) ['bytes' => filesize($path), 'mime' => $mime, 'digest' => $report[$key],
                'width' => $report['width'], 'height' => $report['height']];
            abort_unless(self::failure($asset, $path, $report) === null, 422, 'Invalid rendered media.');
        }
        $video = PlanAssets::store($brand, $revision, $dir.'/out.mp4');
        try {
            $cover = PlanAssets::store($brand, $revision, $dir.'/cover.png');
        } catch (\Throwable $e) {
            Storage::disk('local')->delete('plan-assets/'.$video);
            throw $e;
        }

        return ['asset_id' => $video, 'cover_id' => $cover];
    }

    /** Read dimensions from the actual stream. Restrict demuxers and disable network protocols. */
    public static function failure(object $asset, string $path, ?array $composition = null): ?string
    {
        if (filesize($path) !== $asset->bytes) {
            return 'size';
        }
        if (! hash_equals($asset->digest, hash_file('sha256', $path))) {
            return 'checksum';
        }
        if (mime_content_type($path) !== $asset->mime) {
            return 'type';
        }
        if ($asset->mime === 'video/mp4') {
            $probe = new Process(['ffprobe', '-v', 'error', '-protocol_whitelist', 'file', '-f', 'mov', ...($composition ? [] : ['-select_streams', 'v:0']),
                '-show_entries', 'stream=width,height,codec_name,duration,avg_frame_rate,nb_frames', '-of', 'json', $path]);
            $probe->setTimeout(10);
            $probe->run();
            $streams = json_decode($probe->getOutput(), true)['streams'] ?? [];
            $stream = $streams[0] ?? null;
            if ($composition !== null && (count($streams) !== ($composition['audio'] ? 2 : 1)
                || ($stream['codec_name'] ?? '') !== 'h264' || ($stream['avg_frame_rate'] ?? '') !== '30/1'
                || (int) ($stream['nb_frames'] ?? 0) !== $composition['frames']
                || abs((float) ($stream['duration'] ?? 0) - $composition['frames'] / 30) > 1 / 30
                || ($composition['audio'] && (($streams[1]['codec_name'] ?? '') !== 'aac'
                    || abs((float) ($streams[1]['duration'] ?? 0) - $composition['frames'] / 30) > 1 / 30)))) {
                return 'composition';
            }
            if (! $probe->isSuccessful() || ! in_array($stream['codec_name'] ?? null, ['h264', 'hevc', 'av1'], true)
                || ! is_numeric($stream['duration'] ?? null) || $stream['duration'] <= 0 || $stream['duration'] > ($composition ? 180 : 120)) {
                return 'stream';
            }
            $width = $stream['width'];
            $height = $stream['height'];
        } else {
            $info = @getimagesize($path);
            if (! $info || $info['mime'] !== $asset->mime) {
                return 'image';
            }
            [$width,$height] = $info;
        }
        if ($width !== $asset->width || $height !== $asset->height) {
            return 'dimensions';
        }
        if ($asset->mime !== 'video/mp4' && ! @imagecreatefromstring(file_get_contents($path))) {
            return 'decode';
        }

        return null;
    }
}
