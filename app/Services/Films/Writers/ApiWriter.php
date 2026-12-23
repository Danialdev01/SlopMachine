<?php

namespace App\Services\Films\Writers;

use App\Services\External\Services;
use App\Services\Films\FilmLog;
use App\Services\Films\PreviewBudget;
use App\Support\ServiceFailed;
use Illuminate\Http\Client\ConnectionException;
use Illuminate\Http\Client\PendingRequest;
use Illuminate\Http\Client\Response;
use Illuminate\Support\Facades\Http;

/** One metered writing request. Tokens are held first, settled from the reported usage, and kept when the outcome is unclear. */
abstract class ApiWriter
{
    protected const SERVICE = '';

    protected const MAX_OUTPUT = 32000;

    /** Web results the provider reads while researching also count as input tokens. */
    private const RESEARCH = 90000;

    protected const TIMEOUT = 900;

    /** @return array{string, int, ?string} reply, tokens used and the provider's reference */
    abstract protected static function ask(string $key, string $model, string $prompt, array $images): array;

    public static function write(object $brand, object $row, string $model, #[\SensitiveParameter] string $prompt, array $images, string $operation): string
    {
        $hold = Services::hold($brand, static::SERVICE, $operation, intdiv(strlen($prompt), 3) + count($images) * 3000 + static::MAX_OUTPUT + self::RESEARCH);
        try {
            [$reply, $used, $reference] = static::ask(Services::secret($row), $model, $prompt, $images);
        } catch (Refused $e) {
            // Nothing was generated, or the provider told us what it cost.
            $e->used === null ? Services::release($hold) : Services::settle($hold, $e->used);
            throw new ServiceFailed($e->reason, $e->getMessage());
        } catch (ServiceFailed $e) {
            Services::unknown($hold);
            throw $e;
        } catch (\Throwable) {
            // Request errors can quote the prompt or the key, so the cause is not passed on.
            Services::unknown($hold);
            throw new ServiceFailed(static::SERVICE.'_error', static::name().' did not finish. Check your provider dashboard before trying again.');
        }
        Services::settle($hold, $used, $reference);

        return $reply;
    }

    protected static function name(): string
    {
        return Services::NAMES[static::SERVICE];
    }

    protected static function http(int $timeout = self::TIMEOUT): PendingRequest
    {
        $timeout = min($timeout, max(0.1, PreviewBudget::remaining(true)));

        return Http::acceptJson()->asJson()->connectTimeout(15)->timeout($timeout)->withoutRedirecting();
    }

    protected static function send(callable $request): Response
    {
        try {
            $response = $request();
        } catch (ConnectionException) {
            PreviewBudget::check(true);
            throw new ServiceFailed(static::SERVICE.'_unreachable', static::name().' did not answer in time. Check your provider dashboard before trying again.');
        }
        // A background answer is polled; only the finished one is worth keeping.
        in_array($response->json('status'), ['queued', 'in_progress'], true) || FilmLog::raw((string) json_encode($response->json() ?? ['status' => $response->status(), 'body' => $response->body()], JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES));
        if ($response->successful()) {
            return $response;
        }
        $status = $response->status();
        if ($response->serverError()) {
            throw new ServiceFailed(static::SERVICE.'_error', static::name()." returned an error ($status). Try again later.");
        }
        throw new Refused(static::SERVICE.match (true) {
            $status === 401, $status === 403 => '_key',
            $status === 402 => '_credits',
            $status === 404 => '_model',
            $status === 413 => '_size',
            $status === 429 => '_busy',
            default => '_request',
        }, static::name().match (true) {
            $status === 401, $status === 403 => ' rejected the key, or the key cannot use this model.',
            $status === 402 => ' reports that this account has no credits left.',
            $status === 404 => ' does not offer this model to your account.',
            $status === 413 => ' says the request is too large. Use fewer pictures.',
            $status === 429 => ' is busy or your limit is reached. Try again later.',
            default => " refused the request ($status).",
        });
    }

    protected static function declined(int $used): Refused
    {
        return new Refused(static::SERVICE.'_declined', static::name().' declined this idea. Change the description or choose another model.', $used);
    }

    protected static function cutOff(int $used): Refused
    {
        return new Refused(static::SERVICE.'_length', static::name().' ran out of room before finishing. Ask for a shorter video or choose another model.', $used);
    }

    protected static function data(array $image): string
    {
        return base64_encode(file_get_contents($image['path']));
    }
}
