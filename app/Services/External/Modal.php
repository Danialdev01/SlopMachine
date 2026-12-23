<?php

namespace App\Services\External;

use App\Services\Films\FilmLog;
use App\Services\Films\PreviewBudget;
use App\Services\Films\RenderSelector;
use App\Services\Rendering\HyperFrames;
use App\Support\ServiceFailed;
use Illuminate\Http\Client\ConnectionException;
use Illuminate\Http\Client\PendingRequest;
use Illuminate\Http\Client\Response;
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

        $settings['token_id'] = trim((string) ($settings['token_id'] ?? ''));
        $secret = trim(Services::secret($connection));
        if (! preg_match('/^wk-[A-Za-z0-9_-]{4,100}$/D', $settings['token_id']) || ! preg_match('/^[!-~]+$/D', $secret)) {
            throw self::refused(401);
        }

        return Http::baseUrl($settings['endpoint'])->withHeaders(['Modal-Key' => $settings['token_id'], 'Modal-Secret' => $secret])
            ->withoutRedirecting()->acceptJson()->connectTimeout(15)->timeout(140);
    }

    /** Authenticated client for studio:modal-benchmark, which drives the hardware directly. */
    public static function benchClient(object $connection): PendingRequest
    {
        return self::http($connection);
    }

    private static function timeout(int $limit): float
    {
        // Reserve time for cancelling remote work. Zero disables the cURL timeout.
        $left = PreviewBudget::remaining() - 3;
        if ($left < 0.1) {
            throw new ServiceFailed('preview_timeout', 'The drawing deadline was reached. Try again.');
        }

        return min($limit, $left);
    }

    private static function pause(int $seconds): void
    {
        if ($seconds > 0) {
            usleep((int) (self::timeout($seconds) * 1_000_000));
        }
    }

    private static function poll(object $connection, string $path, int &$misses): ?Response
    {
        try {
            $response = self::http($connection)->timeout(self::timeout(30))->get($path);
        } catch (ConnectionException) {
            $response = null;
        }
        if ($response && ! $response->serverError() && ! in_array($response->status(), [404, 408, 429], true)) {
            $misses = 0;

            return $response;
        }
        if (++$misses > 5) {
            throw $response ? self::refused($response->status()) : new ConnectionException;
        }
        self::pause(min(30, (int) config('studio.modal.poll_seconds') * (1 << ($misses - 1))));

        return null;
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
        $remaining = min(Services::cap('modal') - Services::used($brand->workspace_id, 'modal'),
            intdiv(ModalBudget::totals()['remaining'], ModalBudget::RATE['cpu']));
        $parts = max(1, min(8, intdiv($remaining, self::SECONDS) - 1));
        $reserved = ($parts > 1 ? $parts + 1 : 1) * self::SECONDS;
        $hold = Services::hold($brand, 'modal', "modal:$job:{$manifest['fence']}", $reserved);
        $started = microtime(true);
        $finished = false;
        try {
            $response = self::http($connection)->post('/renders', ['manifest' => $manifest, 'secret' => $secret, 'cache' => (object) $cache, 'parts' => $parts]);
            if (! $response->successful()) {
                // Rejected at the door, so nothing rendered.
                $finished = true;
                ($response->serverError() || $response->status() === 408) ? Services::unknown($hold) : Services::release($hold);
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
                $response = self::poll($connection, "/renders/$job", $misses);
                if (! $response) {
                    continue;
                }
                if ($response->status() !== 202) {
                    break;
                }
                self::pause((int) config('studio.modal.poll_seconds'));
            }
            if (! $response->successful()) {
                throw self::refused($response->status());
            }
            $seconds = $response->json('seconds');
            if (! in_array($response->json('state'), ['failed', 'succeeded'], true) || ! is_numeric($seconds) || $seconds < 0 || $seconds > $reserved || $response->json('uncertain')) {
                throw new ServiceFailed('modal_unknown', 'Modal could not confirm the render time.');
            }
            Services::settle($hold, max(1, (int) ceil($seconds)), $job);
            $finished = true;
            if ($response->json('state') !== 'succeeded') {
                throw new ServiceFailed('modal_render', 'The render failed its checks on Modal.');
            }
            self::download($connection, $job, $manifest, $response->json('files') ?? [], $dir);

            return $response->json('envelope');
        } catch (ConnectionException) {
            Services::unknown($hold);
            throw new ServiceFailed('modal_unknown', 'Modal stopped answering. The render may still have used credit. Check your Modal dashboard.');
        } finally {
            if (! $finished) {
                Services::unknown($hold);
            }
            // Stops a running render and deletes its private files. Files also expire on the Modal side.
            rescue(fn () => self::http($connection)->timeout(20)->delete("/renders/$job"), null, false);
        }
    }

    /** Wall-clock bounds of the film function in workers/modal/app.py (FILM_SECONDS). */
    public const GPU_START_SECONDS = 120;

    public const GPU_SECONDS = 1200 + 120; // Execution plus startup.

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
    public static function film(object $brand, array $request, array $voices, string $dir, callable $active, callable $progress, bool $designs = false): ?array
    {
        $connection = Services::guard($brand, 'modal');
        $shots = $request['film']['shots'] ?? [];
        $characters = array_sum(array_map(fn ($shot) => mb_strlen($shot['line'] ?? ''), $shots));
        $workload = $request['mode'].':'.($request['backend'] ?? '3d').':'.($characters < 300 ? 'short' : ($characters < 900 ? 'medium' : 'long'));
        $hardware = RenderSelector::choose($workload);
        try {
            return self::attempt($brand, $connection, $request, $voices, $dir, $active, $progress, $designs, $hardware, $workload);
        } catch (ServiceFailed $e) {
            // Only retry definitive refusals or settled hardware failures, with a fresh UUID and reservation.
            if ($hardware === 'cpu' || ! in_array($e->reason, ['modal_gpu_refused', 'modal_budget', 'modal_graphics'], true) || ! $active()) {
                throw $e;
            }

            $reason = $e->reason === 'modal_budget'
                ? "The $hardware reservation exceeded the available budget."
                : ($e->reason === 'modal_graphics' ? "$hardware graphics verification failed." : "Modal declined the $hardware request.");

            return self::attempt($brand, $connection, $request, $voices, $dir, $active, $progress, $designs, 'cpu', $workload, $reason);
        }
    }

    private static function attempt(object $brand, object $connection, array $request, array $voices, string $dir, callable $active, callable $progress, bool $designs, string $hardware, string $workload, ?string $fallback = null): ?array
    {
        $limit = $hardware === 'cpu' ? self::FILM_SECONDS[$request['mode']] : self::GPU_SECONDS;
        $job = (string) Str::uuid();
        $client = self::http($connection);
        $parts = 1;
        $join = 0;
        if ($hardware === 'cpu') {
            $video = $request['mode'] === 'video';
            $remaining = min(
                Services::cap('modal') - Services::used($brand->workspace_id, 'modal'),
                intdiv(ModalBudget::totals()['remaining'], ModalBudget::RATE['cpu'])
            );
            // Match film_part and film_join hard limits. A single worker retains its full timeout.
            $perPart = $video ? 1800 : $limit;
            $target = $video ? 8 : min(8, count($request['only'] ?? []));
            $parts = max(1, min($target, intdiv($remaining - ($video ? 1800 : 0), $perPart)));
            if ($parts > 1 && $video) {
                $limit = $perPart;
                $join = 1800;
            }
        }
        $reserved = $parts * $limit + $join;
        $limit += $join;
        self::timeout(300);
        $submitted = false;
        $hold = Services::hold($brand, 'modal', "modal-film:$job", $reserved, $hardware, $workload);
        $started = microtime(true);
        $finished = false;
        try {
            FilmLog::event('modal_job', ['modal' => $job, 'hardware' => $hardware, 'containers' => $parts, 'reserved_seconds' => $reserved, 'fallback' => $fallback]);
            $payload = ['job' => $job, 'request' => $request, 'voices' => (object) array_map('base64_encode', $voices)];
            // Older CPU workers validate the exact set of request keys.
            if ($hardware !== 'cpu') {
                $payload['hardware'] = $hardware;
            }
            if ($request['mode'] === 'video' || $parts > 1) {
                $payload['parts'] = $parts;
            }
            try {
                $client->timeout(self::timeout(300));
                $submitted = true;
                $response = $client->post('/films', $payload);
            } catch (ConnectionException) {
                // A lost acknowledgement can follow a successful spawn. Only probe this UUID.
                $response = null;
            }
            if ($response && ! $response->successful() && ! $response->serverError() && $response->status() !== 408) {
                Services::release($hold);
                $finished = true;
                if ($hardware !== 'cpu' && in_array($response->status(), [422, 429], true)) {
                    throw new ServiceFailed('modal_gpu_refused', 'Modal refused the GPU request.');
                }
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
                $response = self::poll($connection, "/films/$job", $misses);
                if (! $response) {
                    continue;
                }
                if ($response->status() !== 202) {
                    break;
                }
                $p = $response->json('progress');
                if ($hardware !== 'cpu' && $seen === null && ! is_array($p) && microtime(true) - $started >= self::GPU_START_SECONDS) {
                    throw new ServiceFailed('modal_timeout', "No $hardware progress within 120 seconds. Check Modal capacity and retry.");
                }
                if (is_array($p) && $p !== $seen) {
                    $seen = $p;
                    $progress((int) ($p['done'] ?? 0), (int) ($p['total'] ?? 0), (string) ($p['step'] ?? ''));
                }
                self::pause((int) config('studio.modal.poll_seconds'));
            }
            FilmLog::report(['modal' => $job, 'containers_asked' => $parts, 'wall_seconds' => round(microtime(true) - $started, 1), 'http' => $response->status(), 'answer' => $response->json()], (string) $response->json('log'));
            if (! $response->successful()) {
                throw self::refused($response->status());
            }
            $seconds = $response->json('seconds');
            if (! in_array($response->json('state'), ['succeeded', 'failed'], true) || ! is_numeric($seconds) || $seconds < 0 || $seconds > $reserved || $response->json('uncertain')) {
                throw new ServiceFailed('modal_unknown', 'Modal could not confirm the render time. Check the Modal dashboard.');
            }
            if ($hardware !== 'cpu' && $response->json('hardware') !== $hardware) {
                throw new ServiceFailed('modal_unknown', 'Modal could not confirm the requested hardware. Check the worker deployment.');
            }
            $used = max(1, (int) ceil($seconds));
            if ($response->json('state') !== 'succeeded') {
                Services::settle($hold, $used, $job);
                $finished = true;
                if ($hardware !== 'cpu' && str_starts_with((string) $response->json('error'), 'Expected NVIDIA WebGL2')) {
                    throw new ServiceFailed('modal_graphics', 'The GPU worker could not verify hardware acceleration.');
                }
                throw new \RuntimeException('Renderer stopped: Error: '.mb_substr((string) ($response->json('error') ?: 'The render failed on Modal.'), 0, 300));
            }
            Services::settle($hold, $used, $job, is_array($response->json('output')) ? max(1, (int) round((microtime(true) - $started) * 1000)) : null, $fallback);
            $finished = true;
            foreach (array_filter((array) $response->json('files'), fn ($n) => is_string($n) && preg_match('/^(?:shot-\d{1,2}\.jpg|film\.mp4|cover\.jpg)$/D', $n)) as $name) {
                self::fetch($connection, "/films/$job/files/$name", "$dir/$name", 600 << 20);
            }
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
            if (! $submitted) {
                Services::release($hold);
            } elseif (! $finished) {
                Services::unknown($hold);
            }
            $cleanup = min(20, PreviewBudget::remaining());
            if ($submitted && $cleanup >= 0.1) {
                rescue(fn () => self::http($connection)->timeout($cleanup)->delete("/films/$job"), null, false);
            }
        }
    }

    private static function fetch(object $connection, string $path, string $file, int $max): void
    {
        $response = self::http($connection)->timeout(self::timeout(600))->sink($file)->withOptions(['progress' => function ($total, $done) use ($max) {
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
            $status === 403 => new ServiceFailed('modal_forbidden', 'Modal access denied. Check the endpoint and workspace permissions in AI providers.'),
            $status === 401 => new ServiceFailed('modal_key', 'Modal rejected the proxy token. Check the ID (wk-) and matching secret in AI providers. Use the workspace that deployed this app.'),
            $status === 404, $status === 410 => new ServiceFailed('modal_missing', 'The Modal render app or job was not found. Deploy workers/modal/app.py again.'),
            $status === 422 => new ServiceFailed('modal_request', 'Modal rejected the render request. Check that workers/modal/app.py has been redeployed.'),
            $status === 409 => new ServiceFailed('modal_build', 'The Modal app runs a different renderer version. Deploy it again.'),
            $status === 429 => new ServiceFailed('modal_busy', 'Modal is busy. Try again later.'),
            default => new ServiceFailed('modal_error', "Modal returned an error ($status)."),
        };
    }

    /** Confirms the address, the token and that the deployed renderer matches this studio. */
    public static function check(object $connection): array
    {
        try {
            $response = self::http($connection)->timeout(self::timeout(20))->get('/health');
        } catch (ConnectionException) {
            throw new ServiceFailed('modal_unreachable', 'Modal did not answer. Check the address and try again.');
        }
        if (! $response->successful()) {
            throw self::refused($response->status());
        }
        if ($response->json('build') !== HyperFrames::BUILD) {
            throw self::refused(409);
        }

        $films = array_values(array_intersect(['explainer', '3d', 'orbital'], (array) $response->json('films')));
        $names = ['explainer' => 'Explainer styles', '3d' => '3D template', 'orbital' => 'Orbital'];

        return ['ok' => true, 'message' => 'Connected · renderer '.HyperFrames::BUILD.' · films: '.($films ? implode(', ', array_map(fn ($f) => $names[$f], $films)) : 'none, deploy again'), 'at' => now()->toIso8601ZuluString()];
    }
}
