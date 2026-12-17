<?php

namespace App\Services\External;

use App\Services\Rendering\HyperFrames;
use App\Support\ServiceFailed;
use Illuminate\Http\Client\ConnectionException;
use Illuminate\Http\Client\PendingRequest;
use Illuminate\Support\Facades\Http;

/**
 * Runs the same HyperFrames worker on the owner's Modal account (workers/modal/app.py). The render
 * container has no network access. The studio checks the signed report and every file exactly as it
 * does for a local render. A failed Modal job is never repeated locally without the owner asking.
 */
final class Modal
{
    public const ENDPOINT = '~^https://[a-z0-9](?:[a-z0-9-]*[a-z0-9])?\.modal\.run$~D';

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

        return ['ok' => true, 'message' => 'Connected · renderer '.HyperFrames::BUILD, 'at' => now()->toIso8601ZuluString()];
    }
}
