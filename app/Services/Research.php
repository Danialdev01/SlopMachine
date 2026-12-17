<?php

namespace App\Services;

use App\Services\References\ReferenceDenied;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Facades\Validator;
use Illuminate\Support\Str;
use Illuminate\Validation\ValidationException;
use Symfony\Component\Process\Exception\ProcessTimedOutException;
use Symfony\Component\Process\Process;

final class Research
{
    private const HOSTS = ['youtube.com' => 'YouTube', 'youtu.be' => 'YouTube', 'instagram.com' => 'Instagram', 'facebook.com' => 'Facebook', 'fb.watch' => 'Facebook',
        'tiktok.com' => 'TikTok', 'vm.tiktok.com' => 'TikTok', 'vt.tiktok.com' => 'TikTok'];

    public const WEIGHTS = ['growth' => 20, 'fit' => 20, 'history' => 15, 'originality' => 15, 'feasibility' => 10, 'commercial' => 10, 'saturation' => 5, 'reuse' => 5];

    public static function scoped(object $brand)
    {
        return DB::table('research_sources')->where('workspace_id', $brand->workspace_id)->where('brand_id', $brand->id);
    }

    /** Attribution only. Keep content IDs but discard tracking parameters, fragments and credentials. */
    private static function bookmark(string $url, string $platform): string
    {
        $parts = parse_url($url);
        $host = preg_replace('/^(www|m)\./', '', strtolower($parts['host'] ?? ''));
        $path = $parts['path'] ?? '';
        if (($parts['scheme'] ?? '') !== 'https' || isset($parts['user']) || isset($parts['pass']) || isset($parts['port'])
            || (self::HOSTS[$host] ?? null) !== $platform || ! preg_match('~^/[A-Za-z0-9_@./-]+$~D', $path) || str_starts_with(strtolower($path), '/redirect') || str_contains($path, '..')) {
            throw ValidationException::withMessages(['url' => 'Use a public HTTPS post link from the selected platform or save owner notes instead.']);
        }
        if ($host === 'youtube.com' && $path === '/watch') {
            parse_str($parts['query'] ?? '', $query);
            if (! is_string($query['v'] ?? null) || ! preg_match('/^[a-zA-Z0-9_-]{6,32}$/D', $query['v'])) {
                throw ValidationException::withMessages(['url' => 'Provide a YouTube video ID.']);
            }
            $path .= '?v='.$query['v'];
        }

        return "https://$host$path";
    }

    /** Only a pipe is visible to the MOV demuxer. Never supply a user URL or filename. */
    private static function inspect(UploadedFile $clip): array
    {
        if (! $clip->isValid()) {
            throw self::rejected('clip');
        }

        return self::probe($clip->getRealPath(), 'clip');
    }

    private static function rejected(string $field): ValidationException
    {
        return ReferenceDenied::because('processing_limit', 'Use an authorized MP4 under 20 MiB, 60 seconds and 1080 × 1920 pixels.', ['upload'], null, $field);
    }

    /** Sandboxed ffprobe over stdin with memory, CPU, wall-clock and allocation limits. Shared by uploads and permitted remote fetches. */
    public static function probe(string $path, string $field = 'clip'): array
    {
        $bad = fn () => self::rejected($field);
        if (! is_file($path) || filesize($path) > 20971520 || mime_content_type($path) !== 'video/mp4') {
            throw $bad();
        }
        $probe = new Process(['prlimit', '--as=805306368', '--cpu=6', '--', 'ffprobe', '-v', 'error', '-protocol_whitelist', 'pipe',
            '-max_alloc', '33554432', '-f', 'mov', '-show_entries', 'stream=codec_type,codec_name,width,height,duration,nb_frames', '-of', 'json', 'pipe:0']);
        $probe->setTimeout(10)->setInput(fopen($path, 'rb'));
        try {
            $probe->run();
        } catch (ProcessTimedOutException) {
            throw $bad();
        }
        $streams = json_decode($probe->getOutput(), true)['streams'] ?? [];
        $video = collect($streams)->firstWhere('codec_type', 'video');
        if (! $probe->isSuccessful() || count($streams) > 2 || ! $video || ! in_array($video['codec_name'] ?? null, ['h264', 'hevc', 'av1'], true)
            || ! is_numeric($video['duration'] ?? null) || $video['duration'] <= 0 || $video['duration'] > 60
            || empty($video['width']) || empty($video['height']) || $video['width'] * $video['height'] > 2073600
            || ! is_numeric($video['nb_frames'] ?? null) || $video['nb_frames'] > 3600 || $video['nb_frames'] < 1) {
            throw $bad();
        }

        return ['width' => $video['width'], 'height' => $video['height'], 'duration_ms' => (int) round(1000 * $video['duration']),
            'digest' => hash_file('sha256', $path), 'bytes' => filesize($path)];
    }

    public static function record(object $brand, int $user, array $input): string
    {
        $rules = ['title' => 'required|string|max:120', 'platform' => 'required|in:YouTube,TikTok,Instagram,Facebook,Other',
            'method' => 'required|in:bookmark,notes,upload', 'url' => 'required_if:method,bookmark|prohibited_unless:method,bookmark|nullable|string|max:1500',
            'notes' => 'required_if:method,notes|nullable|string|max:3000', 'purpose' => 'required|in:attribution,analysis',
            'provenance' => 'required|string|max:500', 'observed_on' => 'required|date_format:Y-m-d|before_or_equal:today',
            'expires_on' => 'required|date_format:Y-m-d|after:today', 'clip' => 'required_if:method,upload|prohibited_unless:method,upload|nullable|file|max:20480',
            'authorized' => 'accepted_if:method,upload', 'competitor' => 'nullable|string|max:100',
            'verified' => 'sometimes|boolean', 'cost_minor' => 'nullable|integer|between:0,100000000', 'views' => 'nullable|integer|between:0,9007199254740991'];
        foreach (self::WEIGHTS as $key => $weight) {
            $rules[$key] = 'nullable|integer|between:0,100';
        }
        $data = Validator::make($input, $rules)->validate();
        $bookmark = $data['method'] === 'bookmark';
        $url = $bookmark ? self::bookmark($data['url'], $data['platform']) : null;
        $clip = $data['clip'] ?? null;
        if ($clip && $data['purpose'] !== 'analysis') {
            throw ValidationException::withMessages(['purpose' => 'Uploads require analysis permission.']);
        }
        $media = $clip ? self::inspect($clip) : null;
        $snapshot = null;
        if (! empty($data['verified'])) {
            if (! $bookmark || empty($data['competitor']) || $data['purpose'] !== 'analysis' || ! isset($data['views'])) {
                throw ValidationException::withMessages(['verified' => 'Measured snapshots require a competitor, public bookmark, views and analysis rights.']);
            }
            $snapshot = ['revision' => 1, 'views' => (int) $data['views'], 'cost_minor' => isset($data['cost_minor']) ? (int) $data['cost_minor'] : null];
            foreach (self::WEIGHTS as $key => $weight) {
                $snapshot[$key] = isset($data[$key]) ? (int) $data[$key] : null;
            }
        }
        $id = (string) Str::uuid();
        if ($clip && ! Storage::disk('local')->put("research/$id", fopen($clip->getRealPath(), 'rb'), 'private')) {
            abort(503);
        }
        try {
            self::scoped($brand)->insert(['id' => $id, 'workspace_id' => $brand->workspace_id, 'brand_id' => $brand->id, 'user_id' => $user,
                'title' => $data['title'], 'method' => $data['method'], 'platform' => $data['platform'], 'url' => $url, 'notes' => $data['notes'] ?? null,
                'purpose' => $data['purpose'], 'provenance' => $data['provenance'], 'observed_on' => $data['observed_on'], 'expires_on' => $data['expires_on'],
                'media' => $media ? json_encode($media) : null, 'digest' => $media['digest'] ?? null, 'competitor' => $data['competitor'] ?? null, 'snapshot' => $snapshot ? json_encode($snapshot) : null,
                'created_at' => now(), 'updated_at' => now()]);
        } catch (\Throwable $error) {
            if ($clip) {
                Storage::disk('local')->delete("research/$id");
            }
            throw $error;
        }

        return $id;
    }

    public static function remove(object $source): void
    {
        if ($source->media && ! Storage::disk('local')->delete("research/$source->id")) {
            abort(503);
        }
        // Sampled frames and other private evidence artifacts go with the source.
        Storage::disk('local')->deleteDirectory(ReferenceAnalysis::artifacts($source->id));
        PlanTemplates::revoke($source->id);
        // Pending clone work stops and its rights record is revoked. The request row stays for audit.
        DB::table('source_permissions')->where('source_id', $source->id)->whereNull('revoked_at')->update(['revoked_at' => now(), 'updated_at' => now()]);
        DB::table('clone_requests')->where('source_id', $source->id)->whereIn('state', ['queued', 'running', 'needs_input', 'failed'])
            ->update(['state' => 'cancelled', 'error_code' => 'rights_revoked', 'evidence' => null, 'cancelled_at' => now(), 'next_attempt_at' => null, 'updated_at' => now()]);
        // Revocation or expiry stops reuse: derived templates are revoked and the analyses, with their quoted text, are deleted.
        DB::table('reference_templates')->where('source_id', $source->id)->whereNull('revoked_at')
            ->update(['status' => 'revoked', 'revoked_at' => now(), 'updated_at' => now()]);
        DB::table('reference_analyses')->where('source_id', $source->id)->delete();
        DB::table('research_sources')->where('id', $source->id)->delete();
    }

    public static function library(object $brand): array
    {
        $rows = self::scoped($brand)->where('expires_on', '>', today()->toDateString())->orderByDesc('observed_on')->orderByDesc('created_at')->get();
        $ranking = [];
        $seen = [];
        foreach ($rows as $row) {
            $row->media = json_decode($row->media ?? 'null', true);
            $row->snapshot = json_decode($row->snapshot ?? 'null', true);
            $row->age = (int) Carbon::parse($row->observed_on)->diffInDays(today());
            if (! $row->snapshot || isset($seen[$row->url])) {
                continue;
            }
            $seen[$row->url] = true;
            $weight = $sum = 0;
            foreach (self::WEIGHTS as $key => $w) {
                $value = $row->snapshot[$key] ?? null;
                if ($value === null) {
                    continue;
                }
                $weight += $w;
                $sum += $w * ($key === 'saturation' ? 100 - $value : $value);
            }
            if ($weight > 0) {
                $ranking[] = ['id' => $row->id, 'score' => round($sum / $weight, 1), 'coverage' => $weight,
                    'confidence' => 'Low · single source', 'discovery' => $weight < 60 || $row->age > 30];
            }
        }

        return ['sources' => $rows, 'ranking' => collect($ranking)->sortBy([['discovery', 'asc'], ['score', 'desc']])->values()];
    }
}
