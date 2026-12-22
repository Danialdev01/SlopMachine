<?php

namespace App\Services\External;

use App\Services\Rendering\HyperFrames;
use App\Support\ServiceFailed;
use Illuminate\Http\Client\ConnectionException;
use Illuminate\Http\Client\PendingRequest;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Str;

/**
 * Runs the same HyperFrames worker on the owner's Modal account (workers/modal/app.py). The render
 * container has no network access. The studio checks the signed report and every file exactly as it
 * does for a local render. A failed Modal job is never repeated locally without the owner asking.
 */
final class Modal
{
    /** The web address modal deploy prints, with an optional region label: https://ws--app-web.modal.run or https://ws--app-web.us-east.modal.run */
    public const ENDPOINT = '~^https://[a-z0-9](?:[a-z0-9-]*[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]*[a-z0-9])?)?\.modal\.run$~D';

    /** Same wall-clock bound as the local worker, including a cold start. */
    public const SECONDS = 1200;

    private static function http(object $connection): PendingRequest
    {
        $settings = $connection->settings;
        if (! preg_match(self::ENDPOINT, (string) ($settings['endpoint'] ?? ''))) {
            throw new ServiceFailed('modal_address', 'The saved Modal address is not valid.');
        }

        return Http::baseUrl($settings['endpoint'])->withHeaders(['Modal-Key' => $settings['token_id'], 'Modal-Secret' => Services::secret($connection)])
            ->withoutRedirecting()->acceptJson()->connectTimeout(15)->timeout(140);
    }

    /**
     * Render and download into $dir. Returns the signed envelope, or null when cancelled.
     *
     * @param  callable(): bool  $active
     */
    public static function render(object $brand, array $manifest, string $secret, array $cache, string $dir, callable $active): ?array
    {
        $connection = Services::guard($brand, 'modal');
        $job = $manifest['job'];
        $hold = Services::hold($brand, 'modal', "modal:$job:{$manifest['fence']}", self::SECONDS);
        $started = microtime(true);
        $elapsed = fn () => min(self::SECONDS, (int) ceil(microtime(true) - $started));
        $finished = false;
        try {
            $response = self::http($connection)->post('/renders', ['manifest' => $manifest, 'secret' => $secret, 'cache' => (object) $cache]);
            if (! $response->successful()) {
                // Rejected at the door, so nothing rendered.
                $finished = true;
                $response->serverError() ? Services::unknown($hold) : Services::release($hold);
                throw self::refused($response->status());
            }
            $misses = 0;
            while (true) {
                if (! $active()) {
                    return null;
                }
                if (microtime(true) - $started > self::SECONDS) {
                    throw new ServiceFailed('modal_timeout', 'The Modal render took longer than 20 minutes.');
                }
                try {
                    $response = self::http($connection)->get("/renders/$job");
                    $misses = 0;
                } catch (ConnectionException $e) {
                    if (++$misses > 5) {
                        throw $e;
                    }
                    sleep((int) config('studio.modal.poll_seconds'));

                    continue;
                }
                if ($response->status() !== 202) {
                    break;
                }
                sleep((int) config('studio.modal.poll_seconds'));
            }
            if (! $response->successful()) {
                throw self::refused($response->status());
            }
            if ($response->json('state') !== 'succeeded') {
                throw new ServiceFailed('modal_render', 'The render failed its checks on Modal.');
            }
            self::download($connection, $job, $manifest, $response->json('files') ?? [], $dir);
            Services::settle($hold, min(self::SECONDS, max(1, (int) ceil((float) $response->json('seconds')))), $job);
            $finished = true;

            return $response->json('envelope');
        } catch (ConnectionException) {
            Services::unknown($hold);
            throw new ServiceFailed('modal_unknown', 'Modal stopped answering. The render may still have used credit. Check your Modal dashboard.');
        } finally {
            if (! $finished) {
                Services::settle($hold, $elapsed());
            }
            // Stops a running render and deletes its private files. Files also expire on the Modal side.
            rescue(fn () => self::http($connection)->timeout(20)->delete("/renders/$job"), null, false);
        }
    }

    /** Wall-clock bounds of the film function in workers/modal/app.py (FILM_SECONDS). */
    public const FILM_SECONDS = ['stills' => 1200, 'video' => 7200];

    /** Whether films for this brand draw on Modal: switched on, connected and not blocked. */
    public static function forFilms(object $brand): bool
    {
        return config('studio.modal.enabled') && Services::connection($brand, 'modal') !== null;
    }

    /**
     * Draw a film request (workers/film3d) on Modal and download its files into $dir. Returns the renderer's
     * report, or null when cancelled. A failed drawing throws RuntimeException with the renderer's error,
     * so the caller can repair a scene exactly as for a local run.
     *
     * @param  array<string, string>  $voices  line-N.mp3 => bytes
     * @param  callable(): bool  $active
     * @param  callable(int, int, string): void  $progress
     */
    public static function film(object $brand, array $request, array $voices, string $dir, callable $active, callable $progress): ?array
    {
        $connection = Services::guard($brand, 'modal');
        $limit = self::FILM_SECONDS[$request['mode']];
        $job = (string) Str::uuid();
        $hold = Services::hold($brand, 'modal', "modal-film:$job", $limit);
        $started = microtime(true);
        $elapsed = fn () => min($limit, max(1, (int) ceil(microtime(true) - $started)));
        $finished = false;
        try {
            $response = self::http($connection)->timeout(300)->post('/films', ['job' => $job, 'request' => $request,
                'voices' => (object) array_map('base64_encode', $voices)]);
            if (! $response->successful()) {
                $finished = true;
                $response->serverError() ? Services::unknown($hold) : Services::release($hold);
                throw self::refused($response->status());
            }
            $misses = 0;
            $seen = null;
            while (true) {
                if (! $active()) {
                    return null;
                }
                // A cold start builds nothing, but allow it a few minutes on top of the function's own limit.
                if (microtime(true) - $started > $limit + 300) {
                    throw new ServiceFailed('modal_timeout', 'The Modal render took longer than '.intdiv($limit, 60).' minutes.');
                }
                try {
                    $response = self::http($connection)->get("/films/$job");
                    $misses = 0;
                } catch (ConnectionException $e) {
                    if (++$misses > 5) {
                        throw $e;
                    }
                    sleep((int) config('studio.modal.poll_seconds'));

                    continue;
                }
                if ($response->status() !== 202) {
                    break;
                }
                $p = $response->json('progress');
                if (is_array($p) && $p !== $seen) {
                    $seen = $p;
                    $progress((int) ($p['done'] ?? 0), (int) ($p['total'] ?? 0), (string) ($p['step'] ?? ''));
                }
                sleep((int) config('studio.modal.poll_seconds'));
            }
            if (! $response->successful()) {
                throw self::refused($response->status());
            }
            // A video is split across up to four containers; the app reports their seconds added up.
            $used = min($limit * ($request['mode'] === 'video' ? 4 : 1), max(1, (int) ceil((float) $response->json('seconds'))));
            if ($response->json('state') !== 'succeeded') {
                Services::settle($hold, $used, $job);
                $finished = true;
                throw new \RuntimeException('Renderer stopped: Error: '.mb_substr((string) ($response->json('error') ?: 'The render failed on Modal.'), 0, 300));
            }
            foreach (array_filter((array) $response->json('files'), fn ($n) => is_string($n) && preg_match('/^(?:shot-\d{1,2}\.jpg|film\.mp4|cover\.jpg)$/D', $n)) as $name) {
                self::fetch($connection, "/films/$job/files/$name", "$dir/$name", 600 << 20);
            }
            Services::settle($hold, $used, $job);
            $finished = true;
            $output = $response->json('output');
            if (! is_array($output)) {
                throw new \RuntimeException('Renderer output failed its check.');
            }

            return $output;
        } catch (ConnectionException) {
            if (! $finished) {
                Services::unknown($hold);
                $finished = true;
            }
            throw new ServiceFailed('modal_unknown', 'Modal stopped answering. The render may still have used credit. Check your Modal dashboard.');
        } finally {
            if (! $finished) {
                Services::settle($hold, $elapsed());
            }
            rescue(fn () => self::http($connection)->timeout(20)->delete("/films/$job"), null, false);
        }
    }

    private static function fetch(object $connection, string $path, string $file, int $max): void
    {
        $response = self::http($connection)->timeout(600)->sink($file)->withOptions(['progress' => function ($total, $done) use ($max) {
            if ($total > $max || $done > $max) {
                throw new ServiceFailed('modal_size', 'The Modal result is too large.');
            }
        }])->get($path);
        if (! $response->successful()) {
            throw self::refused($response->status());
        }
        // Http::fake() does not write sinks.
        if (! is_file($file) || filesize($file) === 0) {
            file_put_contents($file, $response->body());
        }
        chmod($file, 0600);
    }

    private static function download(object $connection, string $job, array $manifest, array $files, string $dir): void
    {
        $wanted = ['out.mp4', 'cover.png'];
        foreach (array_keys($manifest['scenes']) as $i) {
            if (in_array("voice-$i.raw", $files, true)) {
                $wanted[] = "voice-$i.raw";
            }
        }
        foreach ($wanted as $name) {
            $response = self::http($connection)->sink("$dir/$name")->withOptions(['progress' => function ($total, $done) {
                if ($total > 128 << 20 || $done > 128 << 20) {
                    throw new ServiceFailed('modal_size', 'The Modal result is too large.');
                }
            }])->get("/renders/$job/files/$name");
            if (! $response->successful()) {
                throw self::refused($response->status());
            }
            // Http::fake() does not write sinks.
            if (! is_file("$dir/$name") || filesize("$dir/$name") === 0) {
                file_put_contents("$dir/$name", $response->body());
            }
            chmod("$dir/$name", 0600);
        }
    }

    private static function refused(int $status): ServiceFailed
    {
        return match (true) {
            $status === 401, $status === 403 => new ServiceFailed('modal_key', 'Modal rejected the proxy token.'),
            $status === 404, $status === 410 => new ServiceFailed('modal_missing', 'The Modal render app or job was not found. Deploy workers/modal/app.py again.'),
            $status === 409 => new ServiceFailed('modal_build', 'The Modal app runs a different renderer version. Deploy it again.'),
            $status === 429 => new ServiceFailed('modal_busy', 'Modal is busy. Try again later.'),
            default => new ServiceFailed('modal_error', "Modal returned an error ($status)."),
        };
    }

    /** Confirms the address, the token and that the deployed renderer matches this studio. */
    public static function check(object $connection): array
    {
        try {
            $response = self::http($connection)->get('/health');
        } catch (ConnectionException) {
            throw new ServiceFailed('modal_unreachable', 'Modal did not answer. Check the address and try again.');
        }
        if (! $response->successful()) {
            throw self::refused($response->status());
        }
        if ($response->json('build') !== HyperFrames::BUILD) {
            throw self::refused(409);
        }

        $films = array_values(array_intersect(['explainer', '3d'], (array) $response->json('films')));
        $names = ['explainer' => 'Explainer styles', '3d' => '3D template'];

        return ['ok' => true, 'message' => 'Connected · renderer '.HyperFrames::BUILD.' · films: '.($films ? implode(', ', array_map(fn ($f) => $names[$f], $films)) : 'none, deploy again'), 'at' => now()->toIso8601ZuluString()];
    }
}
