<?php

namespace App\Services\Films;

use App\Services\External\ElevenLabs;
use App\Services\RenderJobs;
use App\Support\Detached;
use App\Support\ServiceFailed;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\File;
use Illuminate\Support\Facades\Log;
use Illuminate\Support\Str;
use Symfony\Component\Process\Process;

/**
 * Runs film_jobs. A cancelled job never changes its film.
 *
 * No queue worker is needed: asking for work starts a detached process for its lane, which runs what is
 * waiting there and ends. Each AI account, the previews and the videos have their own lane, so a long
 * video never holds up a draft and one account never does two things at once.
 */
final class FilmWorker
{
    private const SECONDS = ['draft' => 1800, 'ask' => 1800, 'preview' => 1500, 'video' => 11200];

    /** A job still waiting after this, with nobody working in its lane, was never started. */
    private const START = 120;

    private static function lane(object $film, string $kind): string
    {
        return in_array($kind, ['draft', 'ask'], true) ? 'write-'.$film->writer : $kind;
    }

    private static function waiting(string $lane)
    {
        $write = str_starts_with($lane, 'write-');

        return DB::table('film_jobs as j')->join('films as f', 'f.id', '=', 'j.film_id')->whereIn('j.kind', $write ? ['draft', 'ask'] : [$lane])
            ->when($write, fn ($q) => $q->where('f.writer', substr($lane, 6)));
    }

    /** The lane's lock, or null while a process works there. The system frees it if that process dies. */
    private static function hold(string $lane): mixed
    {
        $folder = storage_path('app/private/film-lanes');
        File::ensureDirectoryExists($folder, 0700);
        $file = fopen("$folder/$lane.lock", 'ce');

        return flock($file, LOCK_EX | LOCK_NB) ? $file : null;
    }

    /** Make sure a waiting job is being worked towards. Called when it is made and whenever it is read. */
    public static function wake(object $film, object $job): void
    {
        $lane = self::lane($film, $job->kind);
        if (! $lock = self::hold($lane)) {
            return;
        }
        fclose($lock);
        $late = Carbon::parse($job->created_at)->lt(now()->subSeconds(self::START));
        try {
            $late ?: Detached::artisan('studio:film-worker', $lane);
        } catch (\Throwable $e) {
            Log::warning('Film worker did not start', ['lane' => $lane, 'cause' => class_basename($e)]);
            $late = true;
        }
        if ($late) {
            DB::table('film_jobs')->where('id', $job->id)->where('state', 'queued')->update(['state' => 'failed', 'error' => 'This did not start. Try again.', 'updated_at' => now()]);
        }
    }

    /** Whether other work in the same lane has to finish first. */
    public static function behind(object $film, object $job): bool
    {
        return self::waiting(self::lane($film, $job->kind))->where('j.state', 'running')->where('j.id', '!=', $job->id)->exists();
    }

    public static function drain(string $lane): void
    {
        if (! preg_match('/^(?:write-[a-z0-9-]{1,64}|preview|video)$/D', $lane)) {
            return;
        }
        $next = fn () => self::waiting($lane)->where('j.state', 'queued')->orderBy('j.id')->value('j.id');
        // Look again after letting go: work can arrive between the last look and the release.
        while ($next() && $lock = self::hold($lane)) {
            while ($id = $next()) {
                self::run($id);
            }
            fclose($lock);
        }
    }

    public static function run(string $id): void
    {
        $query = DB::table('film_jobs')->where('id', $id);
        $kind = (clone $query)->value('kind');
        if (! $kind || ! (clone $query)->where('state', 'queued')->update(['state' => 'running', 'started_at' => now(), 'lease_until' => now()->addSeconds(self::SECONDS[$kind] + 60), 'updated_at' => now()])) {
            return;
        }
        $job = $query->first();
        $film = DB::table('films')->find($job->film_id);
        $brand = (object) ['id' => $film->brand_id, 'workspace_id' => $film->workspace_id];
        $active = fn () => DB::table('film_jobs')->where('id', $id)->where('state', 'running')->exists();
        try {
            $change = match ($kind) {
                'draft' => self::draft($brand, $film, $id, $active),
                'ask' => self::ask($brand, $film, $job, $active),
                'preview' => self::preview($film, $job, $active),
                'video' => self::video($brand, $film, $job, $active),
            };
            DB::transaction(function () use ($id, $film, $job, $change) {
                $done = DB::table('film_jobs')->where('id', $id)->where('state', 'running')->update(['state' => 'succeeded', 'updated_at' => now()]);
                if ($done && DB::table('films')->where('id', $film->id)->where('version', $job->version)->update($change + ['updated_at' => now()]) !== 1) {
                    throw new ServiceFailed('film_changed', 'The plan changed while this was running. Try again.');
                }
            });
        } catch (\Throwable $e) {
            if (! $e instanceof ServiceFailed) {
                Log::warning('Film job failed', ['job' => $id, 'kind' => $kind, 'cause' => class_basename($e).': '.$e->getMessage()]);
            }
            DB::table('film_jobs')->where('id', $id)->where('state', 'running')->update(['state' => 'failed', 'updated_at' => now(),
                'error' => $e instanceof ServiceFailed ? mb_substr($e->getMessage(), 0, 500) : 'This step failed on the server. Try again, or check the server log.']);
        }
        self::tidy($film->id);
    }

    private static function draft(object $brand, object $film, string $id, callable $active): array
    {
        $images = self::pictures($film);

        return self::planned($film, self::written($brand, $film, $id, $active, FilmPrompt::draft($film, count($images)), $images, FilmContract::parse(...)));
    }

    /** One change the owner asked for, limited to the fields of its task. */
    private static function ask(object $brand, object $film, object $job, callable $active): array
    {
        ['task' => $task, 'wish' => $wish, 'shots' => $only] = json_decode($job->input, true);
        $images = in_array($task, ['idea', 'script', 'look'], true) ? self::pictures($film) : [];
        $result = self::written($brand, $film, $job->id, $active, FilmPrompt::ask($film, $task, $wish, $only, count($images)), $images,
            fn (string $reply) => $task === 'idea' ? FilmRevision::idea($reply) : FilmRevision::apply(json_decode($film->plan, true), $task, $reply, $only));

        return $task === 'idea' ? $result : FilmRevision::replaced($film, $result);
    }

    private static function pictures(object $film): array
    {
        return array_map(fn ($i) => ['path' => Films::folder($film->id).'/'.$i['file'], 'mime' => 'image/jpeg'], json_decode($film->images, true));
    }

    /** Ask the chosen AI, and once more when $read finds problems in the reply. */
    private static function written(object $brand, object $film, string $id, callable $active, string $prompt, array $images, callable $read): array
    {
        $tick = function (?string $step) use ($id, $active) {
            if (! $active()) {
                throw new ServiceFailed('cancelled', 'Cancelled.');
            }
            if ($step !== null) {
                self::progress($id, 0, 0, $step);
            }
        };
        $reply = Writers::write($brand, (string) $film->writer, (string) $film->model, $prompt, $images, "film:$id:1", $tick);
        try {
            return $read($reply);
        } catch (InvalidFilm $e) {
            if (! $active()) {
                throw new ServiceFailed('cancelled', 'Cancelled.');
            }
            self::progress($id, 0, 0, 'Fixing the reply');
            try {
                return $read(Writers::write($brand, (string) $film->writer, (string) $film->model, FilmPrompt::repair($prompt, $reply, $e->problems), [], "film:$id:2", $tick));
            } catch (InvalidFilm $again) {
                throw new ServiceFailed('film_plan', 'The AI did not return a usable reply. '.implode(' ', array_slice($again->problems, 0, 3)).' Try again or choose another model.');
            }
        }
    }

    /** A new plan replaces the old one and its approval. Frames that still match are kept. */
    public static function planned(object $film, array $plan): array
    {
        return ['plan' => json_encode(['language' => $film->language] + $plan, JSON_THROW_ON_ERROR), 'version' => (int) $film->version + 1, 'approved' => null];
    }

    private static function preview(object $film, object $job, callable $active): array
    {
        $plan = json_decode($film->plan, true);
        $shots = json_decode($job->input, true)['shots'] ?? array_keys($plan['shots']);

        return self::render(['mode' => 'stills', 'film' => $plan, 'only' => $shots], $job->id, self::SECONDS['preview'], [], $active, function (string $dir, array $out) use ($film, $plan, $shots) {
            $previews = json_decode($film->previews, true) ?: [];
            $drawn = array_column($out['files'] ?? [], null, 'shot');
            foreach ($shots as $shot) {
                $previews[$shot] = ['file' => self::keep($film, $dir, $drawn[$shot] ?? [], 'jpg'), 'digest' => Films::digest($plan, $shot)];
            }
            $previews = array_intersect_key($previews, $plan['shots']);
            ksort($previews);

            return ['previews' => json_encode((object) $previews, JSON_THROW_ON_ERROR)];
        });
    }

    private static function video(object $brand, object $film, object $job, callable $active): array
    {
        $plan = json_decode($film->plan, true);
        $narrator = json_decode($job->input, true)['narrator'] ?? null;
        $voice = [];
        if ($narrator) {
            self::progress($job->id, 0, 0, 'Recording the voice');
            $takes = ElevenLabs::lines($brand, $narrator, $plan['language'], array_map(fn ($s) => ['text' => $s['line'], 'direction' => $s['direction']], $plan['shots']), $job->id, $active);
            foreach ($takes as $i => $bytes) {
                $voice["line-$i.mp3"] = $bytes;
            }
        }
        $request = ['mode' => 'video', 'film' => $plan];
        if ($voice) {
            $request['voice'] = array_map(fn ($i) => ['shot' => $i, 'file' => "line-$i.mp3"], array_keys($plan['shots']));
        }

        return self::render($request, $job->id, self::SECONDS['video'], $voice, $active, function (string $dir, array $out) use ($film, $narrator) {
            RenderJobs::verifyMix($out['loudness'] ?? null);

            return ['video' => json_encode(['file' => self::keep($film, $dir, ['file' => $out['video'] ?? '', 'sha256' => $out['sha256'] ?? ''], 'mp4'),
                'cover' => self::keep($film, $dir, ['file' => $out['cover'] ?? '', 'sha256' => $out['cover_sha256'] ?? ''], 'jpg'),
                'duration_ms' => (int) $out['duration_ms'], 'lufs' => $out['loudness']['lufs'], 'voice' => $narrator ? 'ElevenLabs' : 'Studio voice', 'version' => (int) $film->version], JSON_THROW_ON_ERROR)];
        });
    }

    /** Run workers/film3d in an empty folder with an empty environment, then hand its checked output to $store. */
    private static function render(array $request, string $id, int $seconds, array $files, callable $active, callable $store): array
    {
        if ($reason = SkillKit::reason()) {
            throw new ServiceFailed('film_template', $reason);
        }
        $dir = storage_path('app/private/film-'.Str::uuid());
        File::makeDirectory($dir, 0700, true);
        try {
            foreach ($files as $name => $bytes) {
                file_put_contents("$dir/$name", $bytes);
            }
            $process = new Process(['/usr/bin/python3', '-I', config('films.worker')], $dir, array_fill_keys(array_keys(getenv()), false),
                json_encode($request + ['kit' => realpath(SkillKit::source()), 'width' => 1080, 'height' => 1920, 'fps' => 30], JSON_THROW_ON_ERROR), $seconds);
            try {
                $process->start();
                $seen = '';
                while ($process->isRunning()) {
                    usleep(1000000);
                    $process->checkTimeout();
                    if (! $active()) {
                        throw new ServiceFailed('cancelled', 'Cancelled.');
                    }
                    $text = (string) @file_get_contents("$dir/progress.json");
                    if ($text !== $seen && is_array($p = json_decode($text, true))) {
                        $seen = $text;
                        self::progress($id, (int) ($p['done'] ?? 0), (int) ($p['total'] ?? 0), FilmContract::text($p['step'] ?? '', 60));
                    }
                }
            } finally {
                if ($process->isRunning()) {
                    $process->stop(3);
                }
            }
            if (! $process->isSuccessful()) {
                preg_match('/^\w*Error\b.*$/m', $process->getErrorOutput(), $found);
                throw new \RuntimeException('Renderer stopped: '.mb_substr($found[0] ?? 'exit '.$process->getExitCode(), 0, 300));
            }
            $lines = explode("\n", trim($process->getOutput()));

            return $store($dir, json_decode(end($lines), true, 16, JSON_THROW_ON_ERROR));
        } finally {
            File::deleteDirectory($dir);
        }
    }

    /** Move one checked output into the film's folder under a name of our own. */
    private static function keep(object $film, string $dir, array $file, string $type): string
    {
        $path = $dir.'/'.($file['file'] ?? '');
        if (! preg_match('/^[a-z0-9-]+\.(?:jpg|mp4)$/D', $file['file'] ?? '') || ! is_file($path) || is_link($path) || filesize($path) > 600 << 20
            || ! hash_equals(hash_file('sha256', $path), (string) ($file['sha256'] ?? '')) || mime_content_type($path) !== ($type === 'mp4' ? 'video/mp4' : 'image/jpeg')) {
            throw new \RuntimeException('Renderer output failed its check.');
        }
        File::ensureDirectoryExists(Films::folder($film->id), 0700);
        $name = Str::uuid().".$type";
        File::move($path, Films::folder($film->id)."/$name");

        return $name;
    }

    private static function progress(string $id, int $done, int $total, string $step): void
    {
        DB::table('film_jobs')->where('id', $id)->where('state', 'running')->update(['progress' => json_encode(compact('done', 'total', 'step'), JSON_THROW_ON_ERROR), 'updated_at' => now()]);
    }

    /** Delete files no saved field points to any more. */
    private static function tidy(string $id): void
    {
        $film = DB::table('films')->find($id);
        $video = json_decode((string) $film?->video, true) ?: [];
        $used = $film ? [...array_column(json_decode($film->images, true), 'file'), ...array_column(json_decode($film->previews, true) ?: [], 'file'), $video['file'] ?? '', $video['cover'] ?? ''] : [];
        foreach (is_dir(Films::folder($id)) ? File::files(Films::folder($id)) : [] as $file) {
            if (! in_array($file->getFilename(), $used, true)) {
                File::delete($file->getPathname());
            }
        }
    }
}
