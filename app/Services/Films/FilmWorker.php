<?php

namespace App\Services\Films;

use App\Services\External\ElevenLabs;
use App\Services\External\Modal;
use App\Services\External\Services;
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
    private const SECONDS = ['draft' => 1800, 'ask' => 1800, 'preview' => PreviewBudget::SECONDS, 'designs' => PreviewBudget::DESIGN_SECONDS, 'video' => 11200];

    /** The running job's progress. One job runs at a time in a worker process. */
    private static ?Progress $p = null;

    /** How long a reply usually is, in characters, and how long it takes when nothing is known yet. */
    private const REPLY = ['draft' => [9000, 150], 'scene' => [12000, 150], 'designs' => [9000, 120], 'voices' => [2500, 60], 'script' => [9000, 90], 'look' => [3000, 60], 'idea' => [1200, 30], 'voice' => [2000, 40], 'post' => [1000, 30]];

    /** Fixes the AI may make to a scene that fails to draw, before the preview gives up. */
    private const SCENE_REPAIRS = 2;

    /** A job still waiting after this, with nobody working in its lane, was never started. */
    private const START = 120;

    private static function lane(object $film, string $kind): string
    {
        return in_array($kind, ['draft', 'ask'], true) ? 'write-'.$film->writer : ($kind === 'designs' ? 'preview' : $kind);
    }

    private static function waiting(string $lane)
    {
        $write = str_starts_with($lane, 'write-');

        return DB::table('film_jobs as j')->join('films as f', 'f.id', '=', 'j.film_id')->whereIn('j.kind', $write ? ['draft', 'ask'] : ($lane === 'preview' ? ['preview', 'designs'] : [$lane]))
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
        $change = [];
        FilmLog::start($job, $film);
        try {
            if (in_array($kind, ['preview', 'designs'], true)) {
                PreviewBudget::start(now()->timestamp - Carbon::parse($job->created_at)->timestamp, $kind === 'designs');
                PreviewBudget::check();
                $running = $active;
                $active = static function () use ($running) {
                    PreviewBudget::check();

                    return $running();
                };
            }
            self::$p = new Progress($id, self::steps($kind, $film, json_decode($job->input, true) ?: []));
            self::$p->save(true);
            // Check the same authenticated endpoint before paying for a scene or narration.
            if (in_array($kind, ['preview', 'video'], true) && Modal::forFilms($brand)) {
                self::$p->label('Checking Modal connection');
                Modal::check(Services::guard($brand, 'modal'));
                if (! $active()) {
                    return;
                }
                self::$p->label(self::$p->current());
            }
            $change = match ($kind) {
                'draft' => self::draft($brand, $film, $id, $active),
                'ask' => self::ask($brand, $film, $job, $active),
                'preview' => self::preview($film, $job, $active),
                'designs' => self::designs($brand, $film, $job, $active),
                'video' => self::video($brand, $film, $job, $active),
            };
            PreviewBudget::check();
            self::$p->finish();
            DB::transaction(function () use ($id, $film, $job, $change) {
                $done = DB::table('film_jobs')->where('id', $id)->where('state', 'running')->update(['state' => 'succeeded', 'updated_at' => now()]);
                if ($done && DB::table('films')->where('id', $film->id)->where('version', $job->version)->update($change + ['updated_at' => now()]) !== 1) {
                    throw new ServiceFailed('film_changed', 'The plan changed while this was running. Try again.');
                }
            });
        } catch (\Throwable $e) {
            FilmLog::problem($e);
            if (! $e instanceof ServiceFailed) {
                Log::warning('Film job failed', ['job' => $id, 'kind' => $kind, 'cause' => class_basename($e).': '.$e->getMessage()]);
            }
            DB::table('film_jobs')->where('id', $id)->where('state', 'running')->update(['state' => 'failed', 'updated_at' => now(),
                'error' => $e instanceof ServiceFailed ? mb_substr($e->getMessage(), 0, 500) : 'This step failed on the server. Try again, or check the server log.']);
        } finally {
            PreviewBudget::clear();
            FilmLog::finish($change);
        }
        self::tidy($film->id);
    }

    /**
     * The named steps of a job and their weight in the overall percentage.
     *
     * @return array<string, int>
     */
    private static function steps(string $kind, object $film, array $input): array
    {
        $explainer = $film->template === Explainer::ID;

        return match (true) {
            $kind === 'draft' => ['Researching and writing' => 85, 'Fixing the reply' => 10, 'Checking the plan' => 5],
            $kind === 'ask' && ($input['task'] ?? '') === 'voices' => ['Finding voices' => 15, 'Choosing voices' => 70, 'Fixing the reply' => 10, 'Checking the picks' => 5],
            $kind === 'ask' => [FilmRevision::TASKS[$input['task'] ?? ''] ?? 'Asking the AI' => 85, 'Fixing the reply' => 10, 'Checking the change' => 5],
            $kind === 'preview' && $explainer && ! self::reusable($film) => ['Writing the scene' => 45, 'Fixing the scene' => 10, 'Drawing the stills' => 45],
            $kind === 'preview' && $explainer => ['Drawing the stills' => 85, 'Fixing the scene' => 15],
            $kind === 'preview' => ['Drawing the stills' => 100],
            $kind === 'designs' && $explainer && ! self::designScene($film) => ['Writing the scene' => 45, 'Fixing the scene' => 10, 'Drawing the designs' => 45],
            $kind === 'designs' && $explainer => ['Drawing the designs' => 85, 'Fixing the scene' => 15],
            $kind === 'designs' => ['Drawing the designs' => 100],
            default => ['Recording voices' => ($input['speakers'] ?? null) ? 12 : 0, 'Drawing frames' => 80, 'Finishing' => 8],
        };
    }

    /** What a writer call is timed under, so the next one can be estimated. */
    private static function timing(object $film, string $what): string
    {
        return "$what:{$film->writer}:{$film->model}";
    }

    private static function draft(object $brand, object $film, string $id, callable $active): array
    {
        $images = self::pictures($film);
        $prompt = $film->template === Orbital::ID ? Orbital::prompt($film, count($images)) : FilmPrompt::draft($film, count($images));
        [$plan, $style] = self::written($brand, $film, $id, $active, $prompt, $images, fn (string $reply) => self::read($film, $reply), 'draft', 'Researching and writing');

        return self::planned($film, $plan) + ($style ? ['style' => $style] : []);
    }

    /**
     * A checked plan and, for a film on Auto, the style the AI chose with it.
     *
     * @return array{0: array, 1: ?string}
     */
    public static function read(object $film, string $reply): array
    {
        $data = FilmContract::json($reply);
        if ($film->template === Orbital::ID) {
            return [Orbital::check(['language' => $film->language] + $data), null];
        }

        return [FilmContract::check($data), Styles::picked($data, $film)];
    }

    /** One change the owner asked for, limited to the fields of its task. */
    private static function ask(object $brand, object $film, object $job, callable $active): array
    {
        $input = json_decode($job->input, true);
        ['task' => $task, 'wish' => $wish, 'shots' => $only] = $input;
        if ($task === 'voices') {
            return self::voices($brand, $film, $job, $active);
        }
        $target = $input['target'] ?? null;
        if ($task !== 'idea' && Orbital::is(json_decode((string) $film->plan, true))) {
            $plan = self::written($brand, $film, $job->id, $active, Orbital::ask($film, $task, $wish), [],
                fn (string $reply) => Orbital::apply(json_decode($film->plan, true), $task, $reply), $task, FilmRevision::TASKS[$task]);

            return FilmRevision::replaced($film, $plan);
        }
        $images = in_array($task, ['idea', 'script', 'look'], true) ? self::pictures($film) : [];
        $result = self::written($brand, $film, $job->id, $active, FilmPrompt::ask($film, $task, $wish, $only, count($images), $target), $images,
            fn (string $reply) => $task === 'idea' ? FilmRevision::idea($reply, $film) : FilmRevision::apply(json_decode($film->plan, true), $task, $reply, $only, $target), $task, FilmRevision::TASKS[$task]);

        return $task === 'idea' ? $result : FilmRevision::replaced($film, $result);
    }

    /** Three voice suggestions per speaker, chosen by the AI from the owner's and the public ElevenLabs voices. */
    private static function voices(object $brand, object $film, object $job, callable $active): array
    {
        $plan = json_decode($film->plan, true);
        $speakers = FilmContract::speakers($plan);
        self::$p->step('Finding voices');
        $candidates = ElevenLabs::candidates($brand, $plan['language']);
        if (! $candidates) {
            throw new ServiceFailed('film_voices', 'ElevenLabs returned no voices for this language.');
        }
        self::$p->count(count($candidates), count($candidates), count($candidates).' voices found');
        $known = array_column($candidates, null, 'voice_id');
        $picks = self::written($brand, $film, $job->id, $active, FilmPrompt::voices($film, $plan, $speakers, $candidates), [], function (string $reply) use ($speakers, $known) {
            $given = FilmContract::json($reply)['voices'] ?? null;
            $problems = [];
            $picks = [];
            foreach ($speakers as $id => $name) {
                $rows = is_array($given[$id] ?? null) ? array_slice(array_values(array_filter($given[$id], 'is_array')), 0, 3) : [];
                $rows = array_values(array_filter($rows, fn ($r) => isset($known[$r['voice_id'] ?? ''])));
                if (count($rows) < min(3, count($known))) {
                    $problems[] = "Give three voices from the list for \"$id\".";

                    continue;
                }
                $picks[$id] = array_map(fn ($r) => $known[$r['voice_id']] + ['reason' => FilmContract::text($r['reason'] ?? '', 100)], $rows);
            }
            if ($problems) {
                throw new InvalidFilm($problems);
            }

            return $picks;
        }, 'voices', 'Choosing voices');

        return ['voice_suggestions' => json_encode($picks, JSON_THROW_ON_ERROR | JSON_UNESCAPED_SLASHES)];
    }

    /**
     * The film's explainer scene while it still belongs to this plan version and style, else null. One
     * scene draws the design sheet, the stills and the video, so it is written once.
     */
    private static function reusable(object $film): ?array
    {
        $scene = json_decode((string) $film->scene, true);

        return is_array($scene) && ($scene['version'] ?? null) === (int) $film->version && ($scene['style'] ?? null) === $film->style && is_string($scene['code'] ?? null) ? $scene : null;
    }

    /** Only bespoke drawing modules can supply a custom sheet. */
    private static function designScene(object $film): ?array
    {
        $scene = self::reusable($film);

        return self::customModule($scene['code'] ?? null) ? $scene : null;
    }

    private static function customModule(?string $code): bool
    {
        return $code && $code !== Explainer::fallback() && ! ScenePlanner::compact($code) && ! str_starts_with($code, 'const dossier = ');
    }

    /** The last scene written for this film, whatever its version: the base for the next one. */
    private static function lastScene(object $film): ?string
    {
        $code = json_decode((string) $film->scene, true)['code'] ?? json_decode((string) $film->designs, true)['scene']['code'] ?? null;

        return self::customModule($code) ? $code : null;
    }

    /** A short name for the scene that drew a picture, so a picture from an older scene is redrawn. */
    private static function sceneId(?string $code): ?string
    {
        return $code === null ? null : substr(hash('sha256', $code), 0, 16);
    }

    /**
     * The design sheet: one picture per character, set and object, drawn with the film's template. Only
     * missing and out-of-date designs are drawn. With Explainer styles the film's one scene draws them in
     * its sheet mode; it is written here when there is none for this version and style.
     */
    private static function designs(object $brand, object $film, object $job, callable $active): array
    {
        $plan = json_decode($film->plan, true);
        $items = Films::sheet($plan);
        $sheet = ['shots' => array_column($items, 'shot')] + $plan;
        $saved = json_decode((string) $film->designs, true) ?: [];
        $old = [];
        foreach ($saved['images'] ?? [] as $image) {
            $old["{$image['kind']}:{$image['id']}"] = $image;
        }
        $explainer = $film->template === Explainer::ID;
        // Which items still have a current picture, drawn by $scene when there is one.
        $kept = fn (?string $scene) => array_filter(array_map(function ($item) use ($old, $film, $plan, $scene) {
            $image = $old["{$item['kind']}:{$item['id']}"] ?? null;

            return $image && $image['digest'] === Films::designDigest($film, $plan, $item['kind'], $item['id']) && ($image['scene'] ?? null) === $scene
                && is_file(Films::folder($film->id).'/'.$image['file']) ? $image : null;
        }, $items));
        $scene = $explainer ? self::designScene($film) : null;
        $native = ! $explainer;
        if (($native || $scene) && count($kept(self::sceneId($scene['code'] ?? null))) === count($items)) {
            return ['designs' => $film->designs];
        }
        if (Modal::forFilms($brand)) {
            self::$p->label('Checking Modal connection');
            Modal::check(Services::guard($brand, 'modal'));
            if (! $active()) {
                throw new ServiceFailed('cancelled', 'Cancelled.');
            }
        }
        $merge = function (array $keep, string $dir, array $out, ?string $scene) use ($film, $plan, $items) {
            $drawn = array_column($out['files'] ?? [], null, 'shot');
            $images = [];
            foreach ($items as $i => $item) {
                $images[] = $keep[$i] ?? ['kind' => $item['kind'], 'id' => $item['id'], 'file' => self::keep($film, $dir, $drawn[$i] ?? [], 'jpg'),
                    'digest' => Films::designDigest($film, $plan, $item['kind'], $item['id']), 'scene' => $scene];
            }

            return $images;
        };
        if (Orbital::is($plan)) {
            // The fixed cast, each drawn from the film at its moment, with this film's words.
            self::$p->step('Drawing the designs');
            $keep = $kept(null);
            $draw = array_values(array_diff(array_keys($items), array_keys($keep)));
            $images = $draw ? self::render($film, ['mode' => 'stills', 'film' => $plan, 'only' => $draw] + Orbital::request($plan, array_column(Orbital::SHEET, 'at')), $job->id, self::SECONDS['designs'], [], $active,
                fn (string $dir, array $out) => $merge($keep, $dir, $out, null)) : array_values($keep);

            return ['designs' => json_encode(['images' => $images], JSON_THROW_ON_ERROR)];
        }
        if ($native) {
            self::$p->step('Drawing the designs');
            $keep = $kept(null);
            $draw = array_values(array_diff(array_keys($items), array_keys($keep)));
            // A design is a reference picture: no spoken captions over it. Older workers ignore the flag.
            $images = $draw ? self::render($film, ['mode' => 'stills', 'film' => $sheet, 'only' => $draw, 'captions' => false], $job->id, self::SECONDS['designs'], [], $active,
                fn (string $dir, array $out) => $merge($keep, $dir, $out, null)) : array_values($keep);

            return ['designs' => json_encode(['images' => $images], JSON_THROW_ON_ERROR)];
        }
        $names = array_map(fn ($i) => ['kind' => $i['kind'], 'id' => $i['id'], 'name' => $i['name']], $items);
        [$images, $code] = self::drawScene($brand, $film, $job, $active, Explainer::prompt($film, $plan, self::lastScene($film), designs: true), $scene['code'] ?? null, 'Writing the scene', 'scene',
            function (string $code, bool $fresh) use ($film, $job, $active, $items, $sheet, $names, $kept, $merge) {
                $id = self::sceneId($code);
                $keep = $fresh ? [] : $kept($id);
                $draw = array_values(array_diff(array_keys($items), array_keys($keep)));

                return $draw ? self::render($film, ['mode' => 'stills', 'film' => $sheet, 'only' => $draw, 'backend' => 'explainer', 'scene' => $code, 'sheet' => true, 'items' => $names],
                    $job->id, self::SECONDS['designs'], [], $active, fn (string $dir, array $out) => $merge($keep, $dir, $out, $id)) : array_values($keep);
            });

        // Never approve an older set of pictures after replacing its drawing module.
        $reset = ($film->previews && json_decode($film->previews, true) && (self::reusable($film)['code'] ?? null) !== $code)
            ? ['previews' => '{}', 'approved' => null] : [];

        return $reset + ['designs' => json_encode(['images' => $images, 'scene' => ['code' => $code, 'style' => $film->style]], JSON_THROW_ON_ERROR),
            'scene' => json_encode(['code' => $code, 'version' => (int) $film->version, 'style' => $film->style], JSON_THROW_ON_ERROR)];
    }

    /** Up to six current design pictures, shown to the AI when it writes the film's scene. */
    private static function designPictures(object $film): array
    {
        $plan = json_decode((string) $film->plan, true);
        $out = [];
        foreach (json_decode((string) $film->designs, true)['images'] ?? [] as $image) {
            $path = Films::folder($film->id).'/'.$image['file'];
            if (! empty($image['scene']) && count($out) < 6 && is_file($path) && $image['digest'] === Films::designDigest($film, $plan, $image['kind'], $image['id'])) {
                $out[] = ['path' => $path, 'mime' => 'image/jpeg'];
            }
        }

        return $out;
    }

    private static function pictures(object $film): array
    {
        return array_map(fn ($i) => ['path' => Films::folder($film->id).'/'.$i['file'], 'mime' => 'image/jpeg'], json_decode($film->images, true));
    }

    /** Ask the chosen AI once, timed, with progress from its stream or an estimate from earlier runs. */
    private static function ask1(object $brand, object $film, string $id, callable $active, string $prompt, array $images, string $operation, string $what): string
    {
        [$expected, $fallback] = self::REPLY[$what] ?? [3000, 60];
        self::$p->expect(self::timing($film, $what), $fallback);
        $started = time();
        $running = $active;
        $active = static function () use ($running, $id) {
            PreviewBudget::check(true);
            self::lease($id);

            return $running();
        };
        PreviewBudget::check(true);
        // A design writer has its own clock; the drawing clock waits for it.
        PreviewBudget::writing();
        self::lease($id, true);
        try {
            $reply = Writers::write($brand, (string) $film->writer, (string) $film->model, $prompt, $images, $operation, self::$p->writer($active, $expected, $what === 'scene' || $what === 'designs' ? 'lines' : 'characters'));
        } catch (\Throwable $e) {
            // Subscription clients sanitize all process exceptions, including a deadline from the tick. A reply
            // that did arrive is kept even when it came in just after the deadline.
            PreviewBudget::written();
            PreviewBudget::check(true);
            throw $e;
        } finally {
            PreviewBudget::written();
            self::lease($id, true);
        }
        Progress::record(self::timing($film, $what), time() - $started);

        return $reply;
    }

    /**
     * Keep a preview or design job's lease ahead of its budget, so a slow scene writer is not taken for a
     * lost worker. Checked about every 15 seconds while the writer runs, and when it starts and stops.
     */
    private static function lease(string $id, bool $now = false): void
    {
        static $last = 0;
        $seconds = PreviewBudget::leaseSeconds();
        if ($seconds === null || (! $now && time() - $last < 15)) {
            return;
        }
        $last = time();
        DB::table('film_jobs')->where('id', $id)->where('state', 'running')->update(['lease_until' => now()->addSeconds($seconds + 60)]);
    }

    /** Ask the chosen AI, and once more when $read finds problems in the reply. */
    private static function written(object $brand, object $film, string $id, callable $active, string $prompt, array $images, callable $read, string $what, string $step): array
    {
        self::$p->step($step);
        $reply = self::ask1($brand, $film, $id, $active, $prompt, $images, "film:$id:1", $what);
        try {
            $result = $read($reply);
            self::$p->step(array_key_last(self::$p->steps()));

            return $result;
        } catch (InvalidFilm $e) {
            if (! $active()) {
                throw new ServiceFailed('cancelled', 'Cancelled.');
            }
            FilmLog::event('reply_rejected', ['problems' => $e->problems]);
            self::$p->step('Fixing the reply');
            try {
                return $read(self::ask1($brand, $film, $id, $active, FilmPrompt::repair($prompt, $reply, $e->problems), [], "film:$id:2", $what));
            } catch (InvalidFilm $again) {
                FilmLog::event('reply_rejected', ['problems' => $again->problems]);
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
        if (Orbital::is($plan)) {
            self::$p->step('Drawing the stills');

            return self::stills($film, $job, $active, $plan, $shots, Orbital::request($plan, Orbital::STILLS));
        }
        if ($film->template === Explainer::ID) {
            return self::explained($film, $job, $active, $plan, $shots);
        }
        self::$p->step('Drawing the stills');

        return self::stills($film, $job, $active, $plan, $shots, []);
    }

    /** Draw stills and keep them with the digest of the plan they show. */
    private static function stills(object $film, object $job, callable $active, array $plan, array $shots, array $backend): array
    {
        $scene = self::sceneId($backend['scene'] ?? null);
        if (! $shots) {
            return [];
        }

        return self::render($film, ['mode' => 'stills', 'film' => $plan, 'only' => $shots] + $backend, $job->id, self::SECONDS['preview'], [], $active, function (string $dir, array $out) use ($film, $plan, $shots, $scene) {
            $previews = json_decode($film->previews, true) ?: [];
            $drawn = array_column($out['files'] ?? [], null, 'shot');
            foreach ($shots as $shot) {
                $previews[$shot] = ['file' => self::keep($film, $dir, $drawn[$shot] ?? [], 'jpg'), 'digest' => Films::digest($plan, $shot)] + ($scene ? ['scene' => $scene] : []);
            }
            $previews = array_intersect_key($previews, $plan['shots']);
            ksort($previews);

            return ['previews' => json_encode((object) $previews, JSON_THROW_ON_ERROR)];
        });
    }

    /**
     * The explainer template: the film's scene draws the stills. A scene written for this version and style
     * (usually by the design sheet) is reused without asking the AI; otherwise the AI writes one, seeing the
     * approved designs. A scene that fails goes back to the AI with the error, a few times. Stills drawn by
     * another scene are redrawn.
     */
    private static function explained(object $film, object $job, callable $active, array $plan, array $shots): array
    {
        $scene = self::reusable($film);
        $brand = (object) ['id' => $film->brand_id, 'workspace_id' => $film->workspace_id];
        $images = $scene ? [] : self::designPictures($film);
        $previews = json_decode($film->previews, true) ?: [];
        $draw = function (string $code, bool $new) use ($film, $job, $active, $plan, $shots, $previews) {
            $id = self::sceneId($code);
            $redraw = $new ? array_keys($plan['shots']) : array_values(array_unique([...$shots, ...array_filter(array_keys($plan['shots']), fn ($i) => ($previews[$i]['scene'] ?? null) !== $id)]));
            sort($redraw);

            return self::stills($film, $job, $active, $plan, $redraw, ['backend' => 'explainer', 'scene' => $code]);
        };
        try {
            [$change, $code] = self::drawScene($brand, $film, $job, $active, Explainer::prompt($film, $plan, self::lastScene($film), count($images)), $scene['code'] ?? null, 'Writing the scene', 'scene', $draw, $images);
        } catch (ServiceFailed $e) {
            if (! in_array($e->reason, ['preview_writer_timeout', 'openai_timeout'], true) || ! $active()) {
                throw $e;
            }
            self::$p->step('Drawing the stills', 'Drawing a caption animation after the writer timed out');
            $code = Explainer::fallback();
            $change = $draw($code, true);
        }

        return $change + ['scene' => json_encode(['code' => $code, 'version' => (int) $film->version, 'style' => $film->style], JSON_THROW_ON_ERROR)];
    }

    /**
     * Write a scene (or reuse $code), draw it with $draw, and when it fails send the error back to the AI
     * a few times. Returns what $draw returned and the code that worked.
     *
     * @param  callable(string, bool): array  $draw
     */
    private static function drawScene(object $brand, object $film, object $job, callable $active, string $prompt, ?string $code, string $step, string $what, callable $draw, array $images = []): array
    {
        $fresh = $code === null;
        $code ??= self::scene($brand, $film, $job->id, $active, $prompt, $step, 1, $what, $images);
        for ($try = 1; ; $try++) {
            try {
                self::$p->step(isset(self::$p->steps()['Drawing the designs']) ? 'Drawing the designs' : 'Drawing the stills');

                return [$draw($code, $fresh), $code];
            } catch (\RuntimeException $e) {
                FilmLog::event('drawing_failed', ['try' => $try, 'problem' => $e->getMessage()]);
                if ($e instanceof ServiceFailed) {
                    // Cancelled, out of time, blocked or a Modal problem: not the scene's fault. A new scene is
                    // kept so the next try draws at once instead of waiting for the writer again.
                    if ($fresh) {
                        self::keepScene($film, $job, $code);
                    }
                    throw $e;
                }
                $problem = trim(preg_replace('/^Renderer stopped:\s*(Error:\s*)?/', '', $e->getMessage()));
                if (! $active() || $try > self::SCENE_REPAIRS || preg_match('/isolation failed|engine was not found|ran out of memory/i', $problem)) {
                    throw new ServiceFailed('film_scene', 'The scene could not be drawn: '.mb_substr($problem, 0, 200).' Try again, or choose another model.');
                }
                $code = self::scene($brand, $film, $job->id, $active, Explainer::repair($prompt, $code, $problem), 'Fixing the scene, try '.($try + 1).' of '.(self::SCENE_REPAIRS + 1), $try + 1, $what, $images);
                $fresh = true;
            }
        }
    }

    /** Save a scene the AI wrote for this plan version and style when the job stops before it is drawn. */
    private static function keepScene(object $film, object $job, string $code): void
    {
        if ($code === Explainer::fallback()) {
            return;
        }
        DB::table('films')->where('id', $film->id)->where('version', $job->version)->where('style', $film->style)
            ->update(['scene' => json_encode(['code' => $code, 'version' => (int) $job->version, 'style' => $film->style], JSON_THROW_ON_ERROR), 'updated_at' => now()]);
    }

    /** Ask the chosen AI for the scene module, and once more when the reply breaks the rules. */
    private static function scene(object $brand, object $film, string $id, callable $active, string $prompt, string $step, int $round, string $what = 'scene', array $images = []): string
    {
        $round === 1 && isset(self::$p->steps()['Writing the scene']) ? self::$p->step('Writing the scene', $step) : self::$p->step('Fixing the scene', $step);
        $reply = self::ask1($brand, $film, $id, $active, $prompt, $images, "film:$id:$what:$round", $what);
        $parse = fn (string $answer) => ScenePlanner::compact($prompt) ? ScenePlanner::compile($answer, $film) : Explainer::code($answer);
        try {
            return $parse($reply);
        } catch (InvalidFilm $e) {
            FilmLog::event('reply_rejected', ['problems' => $e->problems]);
            self::$p->step('Fixing the scene', 'Fixing the scene');
            try {
                return $parse(self::ask1($brand, $film, $id, $active, Explainer::repair($prompt, $reply, implode(' ', $e->problems)), $images, "film:$id:$what:$round:b", $what));
            } catch (InvalidFilm $again) {
                FilmLog::event('reply_rejected', ['problems' => $again->problems]);
                throw new ServiceFailed('film_scene', 'The AI did not return a usable scene. '.implode(' ', array_slice($again->problems, 0, 3)).' Try again or choose another model.');
            }
        }
    }

    private static function video(object $brand, object $film, object $job, callable $active): array
    {
        $plan = json_decode($film->plan, true);
        $scene = json_decode((string) $film->scene, true);
        if ($film->template === Explainer::ID && (! $scene || $scene['version'] !== (int) $film->version || $scene['style'] !== $film->style)) {
            throw new ServiceFailed('film_scene', 'Draw the preview again first: the scene belongs to an older draft or style.');
        }
        $input = json_decode($job->input, true);
        // Older jobs carry one narrator for every line.
        $speakers = $input['speakers'] ?? (isset($input['narrator']) ? ['narrator' => $input['narrator']] : null);
        $voice = [];
        if ($speakers) {
            self::$p->step('Recording voices');
            $lines = array_map(fn ($s) => ['text' => $s['line'], 'direction' => $s['direction'], 'narrator' => $speakers[$s['speaker'] ?? 'narrator'] ?? $speakers['narrator'] ?? null], $plan['shots']);
            foreach ($lines as $i => $line) {
                if (! $line['narrator']) {
                    throw new ServiceFailed('film_voice', 'Choose a voice for every speaker in Voices first.');
                }
            }
            $takes = ElevenLabs::lines($brand, null, $plan['language'], $lines, $job->id, $active, fn (int $done) => self::$p->count($done, count($lines), "line $done of ".count($lines)));
            foreach ($takes as $i => $bytes) {
                $voice["line-$i.mp3"] = $bytes;
            }
        }
        self::$p->step('Drawing frames');
        $cast = array_column($plan['cast'], 'id');
        $request = ['mode' => 'video', 'film' => $plan, 'speakers' => array_map(fn ($s) => ($s['speaker'] ?? 'narrator') === 'narrator' ? 0 : array_search($s['speaker'], $cast, true) + 1, $plan['shots'])]
            + ($film->template === Explainer::ID ? ['backend' => 'explainer', 'scene' => $scene['code']] : [])
            + (Orbital::is($plan) ? Orbital::request($plan, []) : []);
        if ($voice) {
            $request['voice'] = array_map(fn ($i) => ['shot' => $i, 'file' => "line-$i.mp3"], array_keys($plan['shots']));
        }

        return self::render($film, $request, $job->id, self::SECONDS['video'], $voice, $active, function (string $dir, array $out) use ($film, $speakers) {
            RenderJobs::verifyMix($out['loudness'] ?? null);

            return ['video' => json_encode(['file' => self::keep($film, $dir, ['file' => $out['video'] ?? '', 'sha256' => $out['sha256'] ?? ''], 'mp4'),
                'cover' => self::keep($film, $dir, ['file' => $out['cover'] ?? '', 'sha256' => $out['cover_sha256'] ?? ''], 'jpg'),
                'duration_ms' => (int) $out['duration_ms'], 'lufs' => $out['loudness']['lufs'], 'voice' => $speakers ? 'ElevenLabs' : 'Studio voice', 'version' => (int) $film->version], JSON_THROW_ON_ERROR)];
        });
    }

    /** Run workers/film3d in an empty folder with an empty environment, then hand its checked output to $store. */
    private static function render(object $film, array $request, string $id, int $seconds, array $files, callable $active, callable $store): array
    {
        $backend = $request['backend'] ?? '3d';
        $brand = (object) ['id' => $film->brand_id, 'workspace_id' => $film->workspace_id];
        $modal = Modal::forFilms($brand);
        // On Modal the engine and kit come from the deployed image, so this server needs neither.
        if (! $modal && ($reason = match ($backend) {
            'explainer' => Explainer::reason(), Orbital::ID => Orbital::reason(), default => SkillKit::reason()
        })) {
            throw new ServiceFailed('film_template', 'Drawing stopped. '.$reason);
        }
        $dir = storage_path('app/private/film-'.Str::uuid());
        File::makeDirectory($dir, 0700, true);
        try {
            $request += ['width' => 1080, 'height' => 1920, 'fps' => 30];
            FilmLog::rendering($request, $files, $modal ? 'modal' : 'server');
            if ($modal) {
                self::$p->label(self::$p->current().' on Modal');
                $out = Modal::film($brand, $request + ['kit' => '/opt/studio/kit'], $files, $dir, $active, fn (int $done, int $total, string $step) => self::drawn($done, $total, $step), designs: PreviewBudget::isDesign());
                if ($out === null) {
                    throw new ServiceFailed('cancelled', 'Cancelled.');
                }

                FilmLog::outputs($dir);
                $kept = $store($dir, $out);
                FilmLog::rendered();

                return $kept;
            }
            foreach ($files as $name => $bytes) {
                file_put_contents("$dir/$name", $bytes);
            }
            // This server: as many browsers as it can feed, and long 3D films drawn smaller so they end in time.
            $request += ['browsers' => self::browsers()] + ($request['mode'] === 'video' ? ['small' => true] : []);
            PreviewBudget::check();
            $seconds = min($seconds, PreviewBudget::remaining());
            $process = new Process(['/usr/bin/python3', '-I', config('films.worker')], $dir, array_fill_keys(array_keys(getenv()), false),
                json_encode($request + ['kit' => realpath(match ($backend) {
                    'explainer' => Explainer::root(), Orbital::ID => Orbital::kit(), default => SkillKit::source()
                })], JSON_THROW_ON_ERROR), $seconds);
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
                        self::drawn((int) ($p['done'] ?? 0), (int) ($p['total'] ?? 0), (string) ($p['step'] ?? ''));
                    }
                }
            } finally {
                if ($process->isRunning()) {
                    $process->stop(3);
                }
                $process->isStarted() && FilmLog::report(null, $process->getErrorOutput());
            }
            if (! $process->isSuccessful()) {
                preg_match('/^\w*Error\b.*$/m', $process->getErrorOutput(), $found);
                throw new \RuntimeException('Renderer stopped: '.mb_substr($found[0] ?? 'exit '.$process->getExitCode(), 0, 300));
            }
            $lines = explode("\n", trim($process->getOutput()));
            $out = json_decode(end($lines), true, 16, JSON_THROW_ON_ERROR);
            FilmLog::report($out);
            FilmLog::outputs($dir);
            $kept = $store($dir, $out);
            FilmLog::rendered();

            return $kept;
        } catch (\Throwable $e) {
            FilmLog::outputs($dir);
            FilmLog::rendered($e);
            throw $e;
        } finally {
            File::deleteDirectory($dir);
        }
    }

    /** Browsers for a local render: FILM_BROWSERS, or a third of the cores, at most 4 to stay within the worker's 7 GB. */
    private static function browsers(): int
    {
        if (($set = (int) config('films.browsers')) > 0) {
            return min(8, $set);
        }
        $cores = preg_match_all('/^processor\s*:/m', (string) @file_get_contents('/proc/cpuinfo')) ?: 2;

        // SwiftShader already spreads one browser over several cores: a third of the cores was fastest when measured.
        return max(1, min(4, intdiv($cores, 3)));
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

    /** What the renderer reports: frames or stills drawn, the voice track, then finishing. */
    private static function drawn(int $done, int $total, string $step): void
    {
        $p = self::$p;
        if ($step === 'finishing' && isset($p->steps()['Finishing'])) {
            $p->current() === 'Finishing' ?: $p->step('Finishing', 'Finishing the video');

            return;
        }
        $unit = match ($step) {
            'frames' => isset($p->steps()['Drawing frames']) ? 'frames' : (isset($p->steps()['Drawing the designs']) ? 'designs' : 'stills'),
            'voice' => 'lines timed',
            default => '',
        };
        $unit === '' ? $p->label(ucfirst(FilmContract::text($step, 40)) ?: $p->current()) : $p->count($done, $total, number_format($done).' of '.number_format($total)." $unit");
    }

    /** Take files no saved field points to any more out of the film. FilmLog keeps them. */
    private static function tidy(string $id): void
    {
        $film = DB::table('films')->find($id);
        $used = $film ? Films::assets($film) : [];
        foreach (is_dir(Films::folder($id)) ? File::files(Films::folder($id)) : [] as $file) {
            if (! in_array($file->getFilename(), $used, true)) {
                FilmLog::retain($id, [$file->getPathname()]);
                File::delete($file->getPathname());
            }
        }
    }
}
