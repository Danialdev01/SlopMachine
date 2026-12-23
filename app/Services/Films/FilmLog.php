<?php

namespace App\Services\Films;

use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\File;
use Illuminate\Support\Facades\Log;

/**
 * Keeps everything a film job did, so its quality and speed can be reviewed later (studio:film-log):
 *
 *   film-logs/<film>/<job>/job.json      what was asked, how it ended, seconds and tokens
 *                         /film.json     the film as the job found it; result.json is what the job changed
 *                         /events.jsonl  the timeline: steps, counts, rejected replies, errors
 *                         /ai-NN/        prompt, raw events, reply and usage of each AI call
 *                         /render-NN/    request, voice lines, renderer report and log, every picture and video
 *
 * Nothing here is pruned. Finished pictures and videos are hard links, so they take no extra space while
 * the film still uses them. Files are private to the server's user and keys are masked. One job runs at a
 * time in a worker process. A logging problem never fails the job.
 */
final class FilmLog
{
    private static ?string $dir = null;

    private static ?string $call = null;

    private static ?string $render = null;

    private static array $job = [];

    private static float $started = 0;

    private static string $last = '';

    public static function root(): string
    {
        return storage_path('app/private/film-logs');
    }

    public static function folder(string $film, string $job): string
    {
        return self::root()."/$film/$job";
    }

    public static function start(object $job, object $film): void
    {
        self::$dir = self::$call = self::$render = null;
        self::$last = '';
        self::safely(function () use ($job, $film) {
            $dir = self::folder($film->id, $job->id);
            File::ensureDirectoryExists($dir, 0700, true);
            self::$dir = $dir;
            self::$started = microtime(true);
            self::$job = ['job' => $job->id, 'film' => $film->id, 'title' => $film->title, 'kind' => $job->kind, 'state' => 'running', 'error' => null,
                'template' => $film->template, 'style' => $film->style, 'writer' => $film->writer, 'model' => $film->model, 'version' => (int) $job->version,
                'input' => json_decode($job->input, true), 'created_at' => $job->created_at, 'started_at' => now()->toIso8601String(),
                'waited' => max(0, now()->timestamp - strtotime($job->created_at.' UTC')), 'seconds' => null, 'ai' => [], 'renders' => []];
            self::json("$dir/film.json", self::film((array) $film));
            self::json("$dir/job.json", self::$job);
        });
    }

    public static function finish(array $change = []): void
    {
        self::safely(function () use ($change) {
            if (! self::$dir) {
                return;
            }
            $row = DB::table('film_jobs')->find(self::$job['job']);
            // A deleted film takes its jobs along.
            self::$job = ['state' => $row->state ?? 'cancelled', 'error' => $row->error ?? null, 'seconds' => round(microtime(true) - self::$started, 1)] + self::$job;
            self::event('finished', ['state' => self::$job['state'], 'error' => self::$job['error']]);
            $change && self::json(self::$dir.'/result.json', self::film($change));
            self::json(self::$dir.'/job.json', self::$job);
        });
        self::$dir = self::$call = self::$render = null;
    }

    /** One line in the timeline. $data names what happened; the time is seconds since the job started. */
    public static function event(string $type, array $data = []): void
    {
        self::safely(function () use ($type, $data) {
            $line = json_encode(['type' => $type] + $data, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES | JSON_INVALID_UTF8_SUBSTITUTE | JSON_PARTIAL_OUTPUT_ON_ERROR);
            if (! self::$dir || $line === self::$last) {
                return;
            }
            self::$last = $line;
            self::append(self::$dir.'/events.jsonl', '{"at":'.json_encode(round(microtime(true) - self::$started, 2)).','.substr($line, 1)."\n");
        });
    }

    /** What went wrong, with where: the owner only sees a short message. */
    public static function problem(\Throwable $e): void
    {
        $causes = [];
        for ($at = $e; $at; $at = $at->getPrevious()) {
            $causes[] = ['class' => $at::class, 'message' => $at->getMessage(), 'reason' => $at->reason ?? null, 'at' => $at->getFile().':'.$at->getLine(), 'trace' => explode("\n", $at->getTraceAsString())];
        }
        self::event('exception', ['causes' => $causes]);
    }

    /**
     * Keep one AI call: the prompt before it is sent, the reply or the error after.
     *
     * @param  list<array{path: string, mime: string}>  $images
     * @param  callable(): string  $ask
     */
    public static function call(string $what, string $operation, string $platform, string $model, #[\SensitiveParameter] string $prompt, array $images, callable $ask): string
    {
        $started = microtime(true);
        $n = null;
        self::safely(function () use ($what, $operation, $platform, $model, $prompt, $images, &$n) {
            if (! self::$dir) {
                return;
            }
            $n = count(self::$job['ai']);
            $what = is_numeric($what) ? self::$job['input']['task'] ?? self::$job['kind'] : $what;
            self::$call = self::$dir.sprintf('/ai-%02d', $n + 1);
            File::ensureDirectoryExists(self::$call, 0700);
            self::$job['ai'][$n] = ['folder' => basename(self::$call), 'what' => $what, 'operation' => $operation, 'platform' => $platform, 'model' => $model, 'state' => 'running',
                'started' => round(microtime(true) - self::$started, 1), 'seconds' => null, 'prompt_chars' => mb_strlen($prompt), 'reply_chars' => 0, 'images' => count($images), 'searches' => 0, 'usage' => null, 'error' => null];
            self::put(self::$call.'/prompt.txt', $prompt);
            foreach ($images as $i => $image) {
                self::link($image['path'], self::$call."/image-$i.".pathinfo($image['path'], PATHINFO_EXTENSION));
            }
            self::json(self::$dir.'/job.json', self::$job);
            self::event('ai_started', ['call' => basename(self::$call), 'what' => $what, 'model' => $model]);
        });
        $reply = $error = null;
        try {
            return $reply = $ask();
        } catch (\Throwable $e) {
            $error = $e;
            throw $e;
        } finally {
            self::safely(function () use ($n, $started, $reply, $error) {
                if ($n === null || ! self::$dir) {
                    return;
                }
                $reply !== null && self::put(self::$call.'/reply.txt', $reply);
                self::$job['ai'][$n] = ['state' => $error ? 'failed' : 'succeeded', 'seconds' => round(microtime(true) - $started, 1),
                    'reply_chars' => mb_strlen((string) $reply), 'error' => $error?->getMessage()] + self::$job['ai'][$n];
                self::json(self::$dir.'/job.json', self::$job);
                self::event('ai_finished', ['call' => basename(self::$call), 'state' => self::$job['ai'][$n]['state'], 'error' => $error?->getMessage()]);
            });
            self::$call = null;
        }
    }

    /** What the AI's command line program or API sent back, as it came. */
    public static function raw(#[\SensitiveParameter] string $output, #[\SensitiveParameter] string $errors = ''): void
    {
        self::safely(function () use ($output, $errors) {
            if (! self::$call) {
                return;
            }
            $kept = $partial = '';
            $usage = null;
            $searches = 0;
            foreach (explode("\n", $output) as $line) {
                $event = json_decode($line, true);
                // The reply also arrives in small pieces. Join them: when a call is stopped they are all there is.
                if (($event['type'] ?? '') === 'stream_event') {
                    $partial .= $event['event']['delta']['text'] ?? '';

                    continue;
                }
                $kept .= $line === '' ? '' : "$line\n";
                if (is_array($event)) {
                    $usage = is_array($event['usage'] ?? null) ? $event['usage'] + array_intersect_key($event, array_flip(['total_cost_usd', 'num_turns', 'duration_api_ms'])) : $usage;
                    $searches += ($event['type'] ?? '') === 'item.completed' && ($event['item']['type'] ?? '') === 'web_search' ? 1 : 0;
                    foreach (is_array($event['message']['content'] ?? null) ? $event['message']['content'] : [] as $part) {
                        $searches += ($part['type'] ?? '') === 'tool_use' && ($part['name'] ?? '') === 'WebSearch' ? 1 : 0;
                    }
                    foreach ([...(array) ($event['output'] ?? []), ...(array) ($event['content'] ?? [])] as $part) {
                        $searches += is_array($part) && (($part['type'] ?? '') === 'web_search_call' || ($part['name'] ?? '') === 'web_search') ? 1 : 0;
                    }
                }
            }
            $kept === '' ?: self::append(self::$call.'/events.jsonl', self::mask($kept));
            $partial === '' ?: self::append(self::$call.'/streamed.txt', self::mask($partial));
            trim($errors) === '' ?: self::append(self::$call.'/stderr.txt', self::mask($errors));
            $n = array_key_last(self::$job['ai']);
            self::$job['ai'][$n]['usage'] = $usage ?? self::$job['ai'][$n]['usage'];
            self::$job['ai'][$n]['searches'] += $searches;
        });
    }

    /** @param  array<string, string>  $files  voice lines by name */
    public static function rendering(array $request, array $files, string $where): void
    {
        self::safely(function () use ($request, $files, $where) {
            if (! self::$dir) {
                return;
            }
            $n = count(self::$job['renders']);
            self::$render = self::$dir.sprintf('/render-%02d', $n + 1);
            File::ensureDirectoryExists(self::$render, 0700);
            self::$job['renders'][$n] = ['folder' => basename(self::$render), 'mode' => $request['mode'], 'backend' => $request['backend'] ?? '3d', 'where' => $where, 'state' => 'running',
                'started' => round(microtime(true) - self::$started, 1), 'seconds' => null, 'error' => null];
            if (isset($request['scene'])) {
                self::put(self::$render.'/scene.js', $request['scene']);
            }
            self::json(self::$render.'/request.json', $request);
            foreach ($files as $name => $bytes) {
                self::put(self::$render.'/'.basename($name), $bytes);
            }
            self::json(self::$dir.'/job.json', self::$job);
            self::event('render_started', ['render' => basename(self::$render), 'mode' => $request['mode'], 'where' => $where]);
        });
    }

    /** The renderer's own report. On Modal this is its whole last answer, with seconds and hardware. */
    public static function report(mixed $report, string $log = ''): void
    {
        self::safely(function () use ($report, $log) {
            if (self::$render) {
                $report === null || self::json(self::$render.'/report.json', $report);
                trim($log) === '' ?: self::append(self::$render.'/log.txt', self::mask($log));
            }
        });
    }

    /** Keep what the renderer left in $dir. Called before the film takes its files, and again when a render stops early. */
    public static function outputs(string $dir): void
    {
        self::safely(function () use ($dir) {
            foreach (self::$render && is_dir($dir) ? File::files($dir) : [] as $file) {
                if (preg_match('/^[a-z0-9.-]+\.(?:jpg|png|mp4|json|wav)$/D', $file->getFilename())) {
                    self::link($file->getPathname(), self::$render.'/'.$file->getFilename());
                }
            }
        });
    }

    public static function rendered(?\Throwable $error = null): void
    {
        self::safely(function () use ($error) {
            if (! self::$render) {
                return;
            }
            $n = array_key_last(self::$job['renders']);
            self::$job['renders'][$n] = ['state' => $error ? 'failed' : 'succeeded', 'error' => $error?->getMessage(),
                'seconds' => round(microtime(true) - self::$started - self::$job['renders'][$n]['started'], 1)] + self::$job['renders'][$n];
            self::json(self::$dir.'/job.json', self::$job);
            self::event('render_finished', ['render' => basename(self::$render), 'state' => self::$job['renders'][$n]['state'], 'error' => $error?->getMessage()]);
        });
        self::$render = null;
    }

    /** Keep pictures and videos a film is about to lose, unless a job folder already holds them. */
    public static function retain(string $film, array $paths): void
    {
        self::safely(function () use ($film, $paths) {
            foreach ($paths as $path) {
                if (is_file($path) && ! is_link($path) && stat($path)['nlink'] === 1) {
                    File::ensureDirectoryExists(self::root()."/$film/earlier", 0700, true);
                    self::link($path, self::root()."/$film/earlier/".basename($path));
                }
            }
        });
    }

    /** The saved JSON columns as JSON, not as strings inside it. */
    private static function film(array $row): array
    {
        return array_map(fn ($v) => is_string($v) && in_array($v[0] ?? '', ['{', '['], true) ? json_decode($v, true) ?? $v : $v, $row);
    }

    private static function mask(#[\SensitiveParameter] string $text): string
    {
        return preg_replace('/\b(?:sk-[\w-]{12,}|(?:wk|ws|ak|as)-[A-Za-z0-9]{12,}|sk_[A-Za-z0-9]{20,}|eyJ[\w-]{10,}\.[\w-]{10,}(?:\.[\w-]+)?)|(?<=Bearer )[\w.~+\/=-]{12,}/', '[masked]', $text) ?? '[masked: unreadable text]';
    }

    private static function json(string $file, mixed $data): void
    {
        self::put($file, json_encode($data, JSON_PRETTY_PRINT | JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES | JSON_INVALID_UTF8_SUBSTITUTE | JSON_PARTIAL_OUTPUT_ON_ERROR)."\n");
    }

    private static function put(string $file, string $text): void
    {
        file_put_contents("$file.tmp", str_ends_with($file, '.mp3') ? $text : self::mask($text));
        chmod("$file.tmp", 0600);
        rename("$file.tmp", $file);
    }

    private static function append(string $file, string $text): void
    {
        $new = ! is_file($file);
        file_put_contents($file, $text, FILE_APPEND);
        ! $new ?: chmod($file, 0600);
    }

    private static function link(string $from, string $to): void
    {
        if (! is_file($from) || is_link($from) || file_exists($to)) {
            return;
        }
        @link($from, $to) || copy($from, $to);
    }

    private static function safely(callable $do): void
    {
        try {
            $do();
        } catch (\Throwable $e) {
            Log::warning('Film log not written', ['job' => self::$job['job'] ?? null, 'cause' => class_basename($e)]);
        }
    }
}
