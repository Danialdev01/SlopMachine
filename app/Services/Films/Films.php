<?php

namespace App\Services\Films;

use App\Services\Creative\Craft;
use App\Services\External\ElevenLabs;
use App\Services\External\Services;
use App\Services\Spend;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\File;
use Illuminate\Support\Str;
use Illuminate\Validation\ValidationException;

/** One video from idea to download: idea, draft, preview, generate, publish. Every row belongs to one brand. */
final class Films
{
    public const LIMITS = ['images' => 6, 'image_mb' => 8, 'links' => 5];

    private const STAGES = ['draft' => 'Writing the draft', 'preview' => 'Drawing the preview', 'video' => 'Making the video'];

    private static function table(object $brand)
    {
        return DB::table('films')->where('workspace_id', $brand->workspace_id)->where('brand_id', $brand->id);
    }

    public static function find(object $brand, string $id): object
    {
        $film = self::table($brand)->find($id);
        abort_unless($film, 404);

        return $film;
    }

    /** Props of the Create page. */
    public static function page(object $brand, ?string $id): array
    {
        $film = $id === null ? null : self::find($brand, $id);

        return ['film' => $film ? self::read($brand, $film) : null,
            'films' => self::cards($brand, limit: 8),
            'writers' => Writers::options($brand),
            'templates' => [['id' => SkillKit::ID, 'name' => '3D Animated Template', 'about' => 'Simple characters in lit 3D worlds, filmed by a moving camera.', 'ready' => SkillKit::reason() === null, 'reason' => SkillKit::reason()]],
            'voice' => self::voice($brand), 'vocabulary' => FilmContract::vocabulary(),
            'stories' => array_map(fn ($id, $s) => ['id' => $id, 'label' => $s['label'], 'about' => $s['about']], array_keys(Craft::STORIES), Craft::STORIES),
            'limits' => self::LIMITS];
    }

    /** Saved videos as cards, latest work first. A film is a draft until its video is made. */
    public static function cards(object $brand, string $term = '', bool $drafts = false, ?int $limit = null): array
    {
        $rows = self::table($brand)->when($term !== '', fn ($q) => $q->whereLike('title', "%$term%"))->when($drafts, fn ($q) => $q->whereNull('video'))
            ->latest('updated_at')->orderBy('id')->when($limit, fn ($q) => $q->limit($limit))->get(['id', 'title', 'plan', 'template', 'version', 'approved', 'previews', 'video', 'updated_at']);
        $busy = DB::table('film_jobs')->whereIn('film_id', $rows->pluck('id'))->whereIn('state', ['queued', 'running'])->pluck('film_id')->flip();

        return $rows->map(function ($f) use ($busy) {
            $image = json_decode((string) $f->video, true)['cover'] ?? json_decode($f->previews, true)[0]['file'] ?? null;

            return ['id' => $f->id, 'title' => $f->title, 'step' => self::step($f), 'updated_at' => $f->updated_at, 'busy' => $busy->has($f->id),
                'image' => $image ? "/v1/films/$f->id/files/$image" : null];
        })->all();
    }

    /** The voice a video made now would use, and why it is not ElevenLabs. */
    public static function voice(object $brand): array
    {
        $reason = Services::blocked($brand, 'elevenlabs');

        return ['name' => $reason ? 'Studio voice (basic)' : 'ElevenLabs', 'reason' => $reason, 'model' => $reason ? null : ElevenLabs::narrator($brand)['model_id'],
            'models' => array_map(fn ($id, $name) => compact('id', 'name'), array_keys(ElevenLabs::MODELS), ElevenLabs::MODELS)];
    }

    public static function read(object $brand, object $film): array
    {
        $job = self::job($film->id);
        $input = json_decode((string) $job?->input, true);
        $plan = json_decode((string) $film->plan, true);
        $previews = json_decode($film->previews, true) ?: [];
        $url = fn (string $file) => "/v1/films/$film->id/files/$file";
        $shown = [];
        foreach ($plan['shots'] ?? [] as $i => $_) {
            if (isset($previews[$i])) {
                $shown[] = ['shot' => $i, 'url' => $url($previews[$i]['file'])];
            }
        }
        $video = json_decode((string) $film->video, true);

        return ['id' => $film->id, 'title' => $film->title, 'description' => $film->description, 'language' => $film->language, 'seconds' => (int) $film->seconds,
            'writer' => $film->writer, 'model' => $film->model, 'links' => json_decode($film->links, true),
            'images' => array_map(fn ($i) => ['id' => $i['id'], 'name' => $i['name'], 'url' => $url($i['file'])], json_decode($film->images, true)),
            'step' => self::step($film), 'template' => $film->template, 'plan' => $plan, 'version' => (int) $film->version, 'approved' => $film->approved === null ? null : (int) $film->approved,
            'previews' => $shown, 'preview_stale' => $plan !== null && self::stale($film) !== [], 'stale_shots' => self::stale($film),
            'job' => $job ? ['id' => $job->id, 'kind' => $job->kind, 'task' => $input['task'] ?? null, 'before' => ($input['task'] ?? null) === 'idea' ? $input['before'] : null, 'state' => $job->state, 'progress' => json_decode((string) $job->progress, true), 'error' => $job->error, 'behind' => $job->state === 'queued' && FilmWorker::behind($film, $job),
                'started_at' => $job->started_at ? Carbon::parse($job->started_at)->toIso8601ZuluString() : null] : null,
            'undo' => self::undoable($film, $job) !== null,
            'video' => $video ? ['url' => $url($video['file']), 'download' => $url($video['file']).'?download=1', 'cover' => $url($video['cover']), 'duration_ms' => $video['duration_ms'],
                'lufs' => $video['lufs'], 'voice' => $video['voice'], 'stale' => $video['version'] !== (int) $film->version] : null];
    }

    /** The furthest step that is open. */
    public static function step(object $film): string
    {
        return match (true) {
            $film->video !== null => 'publish',
            $film->plan === null => 'draft',
            $film->approved !== null && (int) $film->approved === (int) $film->version => 'generate',
            $film->template !== null => 'preview',
            default => 'draft',
        };
    }

    /** The latest job, started if it is waiting. One that outlived its lease was lost with its worker. */
    public static function job(string $film): ?object
    {
        $job = DB::table('film_jobs')->where('film_id', $film)->latest()->orderByDesc('id')->first();
        if ($job?->state === 'running' && $job->lease_until < now()->toDateTimeString()) {
            DB::table('film_jobs')->where('id', $job->id)->where('state', 'running')->update(['state' => 'failed', 'error' => 'The work stopped unexpectedly. Try again.', 'updated_at' => now()]);
            $job = DB::table('film_jobs')->find($job->id);
        }
        if ($job?->state === 'queued') {
            FilmWorker::wake(DB::table('films')->find($film), $job);
            $job = DB::table('film_jobs')->find($job->id);
        }

        return $job;
    }

    /** A preview frame is current while nothing it shows has changed. */
    public static function digest(array $plan, int $shot): string
    {
        $s = $plan['shots'][$shot];
        unset($s['direction'], $s['sound'], $s['visual'], $s['beat']);
        $used = array_merge(array_column($s['actors'], 'id'), array_column($s['props'], 'kind'));

        return hash('sha256', json_encode([$s, array_values(array_filter([...$plan['cast'], ...$plan['objects']], fn ($x) => in_array($x['id'], $used, true)))], JSON_THROW_ON_ERROR));
    }

    /** @return list<int> shots whose frame is missing or out of date */
    public static function stale(object $film): array
    {
        $plan = json_decode((string) $film->plan, true);
        $previews = json_decode($film->previews, true) ?: [];

        return array_values(array_filter(array_keys($plan['shots'] ?? []), fn ($i) => ($previews[$i]['digest'] ?? null) !== self::digest($plan, $i)));
    }

    public static function folder(string $film): string
    {
        return storage_path("app/private/films/$film");
    }

    /** @param list<UploadedFile> $uploads */
    public static function save(object $brand, ?object $film, array $data, array $uploads, array $keep = []): string
    {
        $id = $film->id ?? (string) Str::uuid();
        if ($film) {
            self::idle($film);
        }
        $images = array_values(array_filter($film ? json_decode($film->images, true) : [], fn ($i) => in_array($i['id'], $keep, true)));
        if (count($images) + count($uploads) > self::LIMITS['images']) {
            throw ValidationException::withMessages(['images' => 'Add at most '.self::LIMITS['images'].' pictures.']);
        }
        foreach ($uploads as $upload) {
            $images[] = self::picture($id, $upload);
        }
        $row = ['title' => $data['title'], 'description' => $data['description'], 'language' => $data['language'], 'seconds' => $data['seconds'],
            'writer' => $data['writer'], 'model' => $data['model'], 'links' => json_encode($data['links'], JSON_THROW_ON_ERROR), 'images' => json_encode($images, JSON_THROW_ON_ERROR), 'updated_at' => now()];
        if ($film) {
            self::table($brand)->where('id', $id)->update($row);
            foreach (array_diff(array_column(json_decode($film->images, true), 'file'), array_column($images, 'file')) as $file) {
                File::delete(self::folder($id)."/$file");
            }
        } else {
            DB::table('films')->insert($row + ['id' => $id, 'workspace_id' => $brand->workspace_id, 'brand_id' => $brand->id, 'previews' => '{}', 'created_at' => now()]);
        }

        return $id;
    }

    /** Pictures are redrawn as plain JPEGs, which also drops location and camera details. */
    private static function picture(string $film, UploadedFile $upload): array
    {
        $size = @getimagesize($upload->getPathname());
        $image = $size && $size[0] * $size[1] <= 50_000_000 ? @imagecreatefromstring((string) file_get_contents($upload->getPathname())) : false;
        if (! $image) {
            throw ValidationException::withMessages(['images' => 'One picture could not be read. Use a JPG, PNG or WebP file.']);
        }
        $scale = min(1, 1568 / max($size[0], $size[1]));
        $canvas = imagecreatetruecolor(max(1, (int) round($size[0] * $scale)), max(1, (int) round($size[1] * $scale)));
        imagefill($canvas, 0, 0, imagecolorallocate($canvas, 255, 255, 255));
        imagecopyresampled($canvas, $image, 0, 0, 0, 0, imagesx($canvas), imagesy($canvas), $size[0], $size[1]);
        $id = (string) Str::uuid();
        File::ensureDirectoryExists(self::folder($film), 0700);
        imagejpeg($canvas, self::folder($film)."/$id.jpg", 88);

        return ['id' => $id, 'name' => FilmContract::text($upload->getClientOriginalName(), 100) ?: 'Picture', 'file' => "$id.jpg"];
    }

    /** Save a checked plan. The version must be the one the owner was looking at. */
    public static function plan(object $brand, object $film, array $plan, int $version): void
    {
        self::idle($film);
        $same = json_encode(json_decode((string) $film->plan, true)) === json_encode($plan);
        $saved = $same && $version === (int) $film->version || self::table($brand)->where('id', $film->id)->where('version', $version)
            ->update(['plan' => json_encode($plan, JSON_THROW_ON_ERROR), 'version' => $version + 1, 'approved' => null, 'updated_at' => now()]);
        if (! $saved) {
            throw ValidationException::withMessages(['plan' => 'This draft changed in another window. Reload the page to get the latest version.']);
        }
    }

    /** Remember which AI the owner picked. Every step uses it. */
    public static function writer(object $brand, object $film, string $writer, ?string $model): object
    {
        self::idle($film);
        self::table($brand)->where('id', $film->id)->update(['writer' => $writer, 'model' => $model, 'updated_at' => now()]);

        return self::find($brand, $film->id);
    }

    /** The plan from before the AI's latest change, while nothing has changed since. */
    private static function undoable(object $film, ?object $job): ?array
    {
        $before = $job?->state === 'succeeded' && in_array($job->kind, ['ask', 'draft'], true) && (int) $film->version === (int) $job->version + 1
            ? json_decode($job->input, true)['before'] ?? null : null;

        return isset($before['shots']) ? $before : null;
    }

    public static function undo(object $brand, object $film): void
    {
        $before = self::undoable($film, self::job($film->id));
        if (! $before || ! self::table($brand)->where('id', $film->id)->where('version', $film->version)->update(FilmRevision::replaced($film, $before) + ['updated_at' => now()])) {
            throw ValidationException::withMessages(['film' => 'This change can no longer be undone.']);
        }
    }

    public static function choose(object $brand, object $film, string $template): void
    {
        self::table($brand)->where('id', $film->id)->whereNotNull('plan')->update(['template' => $template, 'updated_at' => now()])
            ?: throw ValidationException::withMessages(['film' => 'Write the draft first.']);
    }

    public static function approve(object $brand, object $film): void
    {
        self::idle($film);
        self::table($brand)->where('id', $film->id)->where('version', $film->version)->update(['approved' => $film->version, 'updated_at' => now()]);
    }

    public static function idle(object $film): void
    {
        if (in_array(self::job($film->id)?->state, ['queued', 'running'], true)) {
            throw ValidationException::withMessages(['film' => 'Wait for the current step to finish, or cancel it first.']);
        }
    }

    /** Queue one step. A film does one thing at a time. */
    public static function start(object $brand, object $film, string $kind, array $input = []): void
    {
        if (in_array($kind, ['ask', 'draft'], true) && $film->plan !== null) {
            $input['before'] ??= json_decode($film->plan, true);
        }
        DB::transaction(function () use ($brand, $film, $kind, $input) {
            self::table($brand)->where('id', $film->id)->lockForUpdate()->first();
            self::idle($film);
            if (Spend::controls($brand->workspace_id)->work_paused) {
                throw ValidationException::withMessages(['film' => 'Work is paused in Settings.']);
            }
            $id = (string) Str::uuid7(); // in time order, so job() finds the newest within one second
            DB::table('film_jobs')->insert(['id' => $id, 'film_id' => $film->id, 'kind' => $kind, 'version' => $film->version, 'input' => json_encode((object) $input, JSON_THROW_ON_ERROR),
                'progress' => json_encode(['done' => 0, 'total' => 0, 'step' => FilmRevision::TASKS[$input['task'] ?? ''] ?? self::STAGES[$kind]], JSON_THROW_ON_ERROR), 'created_at' => now(), 'updated_at' => now()]);
            self::table($brand)->where('id', $film->id)->update(['updated_at' => now()]);
        }, 3);
        self::job($film->id);
    }

    public static function cancel(object $film): void
    {
        DB::table('film_jobs')->where('film_id', $film->id)->whereIn('state', ['queued', 'running'])->update(['state' => 'cancelled', 'updated_at' => now()]);
    }

    public static function delete(object $brand, object $film): void
    {
        self::cancel($film);
        self::table($brand)->where('id', $film->id)->delete();
        File::deleteDirectory(self::folder($film->id));
    }

    /** A stored file of this film, or null. Names are made by the studio. */
    public static function file(object $film, string $name): ?string
    {
        $path = self::folder($film->id)."/$name";

        return preg_match('/^[a-z0-9-]{1,80}\.(?:jpg|mp4)$/D', $name) && is_file($path) && ! is_link($path) ? $path : null;
    }
}
