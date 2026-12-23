<?php

namespace App\Services\Films;

use App\Services\ClaudeSubscription;
use App\Services\CodexSubscription;
use App\Services\External\Services;
use App\Services\Films\Writers\AnthropicWriter;
use App\Services\Films\Writers\OpenAiWriter;
use App\Services\Films\Writers\OpenRouterWriter;
use App\Services\Spend;
use App\Support\Outbound;
use App\Support\ServiceFailed;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\DB;

/**
 * The AI choices for writing a film: the owner's saved subscriptions and API keys, plus copy and paste.
 * Nothing here switches to another account or model on its own.
 */
final class Writers
{
    public const API = ['anthropic' => AnthropicWriter::class, 'openai' => OpenAiWriter::class, 'openrouter' => OpenRouterWriter::class];

    public const MANUAL = 'manual';

    private const IMAGES = ['image/jpeg', 'image/png', 'image/webp'];

    /** @return list<array{id: string, name: string, kind: string, models: list<array{id: string, name: string}>, ready: bool, reason: ?string, vision: bool}> */
    public static function options(object $brand): array
    {
        $rows = DB::table('studio_connections')->where('brand_id', $brand->id)
            ->whereIn('platform', ['claude-code', 'codex', ...array_keys(self::API)])->orderBy('created_at')->orderBy('id')->get();
        $order = ['claude-code', 'codex', ...array_keys(self::API)];
        $options = $rows->sortBy(fn ($row) => array_search($row->platform, $order, true))->values()->map(function ($row) use ($brand) {
            $reason = self::blocked($brand, $row);

            return ['id' => $row->id, 'name' => self::title($row->platform).' · '.$row->label,
                'kind' => isset(self::API[$row->platform]) ? 'api' : 'subscription',
                'models' => array_map(fn ($id, $name) => compact('id', 'name'), array_keys($models = self::models($row->platform)), $models),
                'ready' => $reason === null, 'reason' => $reason, 'vision' => true];
        })->all();

        return [...$options, ['id' => self::MANUAL, 'name' => 'Copy and paste with any chat app', 'kind' => 'manual',
            'models' => [], 'ready' => true, 'reason' => null, 'vision' => false]];
    }

    /** Why this saved connection cannot write now, or null when it can. */
    public static function blocked(object $brand, object $row): ?string
    {
        if (isset(self::API[$row->platform])) {
            if (empty($row->secret)) {
                return 'Add an API key in AI providers first.';
            }

            return Services::blocked($brand, $row->platform);
        }

        return match (true) {
            Outbound::paused() => 'Outbound work is paused on the server.',
            (bool) Spend::controls($brand->workspace_id)->work_paused => 'Work is paused in Settings.',
            $row->platform === 'codex' => CodexSubscription::ready($row->id)
                ? null : 'Sign in to Codex in AI providers first.',
            ! ClaudeSubscription::installed() => 'Claude Code is not installed on the studio server (CLAUDE_BINARY).',
            $row->secret === null && ! ClaudeSubscription::ready($row->id) => 'Sign in to Claude in AI providers first.',
            default => null,
        };
    }

    /**
     * Ask the chosen model once and return its raw reply. $tick hears what a subscription is doing, about
     * twice a second, and stops it by throwing.
     *
     * @param  list<array{path: string, mime: string}>  $images
     */
    public static function write(object $brand, string $option, string $model, #[\SensitiveParameter] string $prompt, array $images, string $operation, ?callable $tick = null): string
    {
        if ($option === self::MANUAL) {
            throw new ServiceFailed('writer_manual', 'Copy the prompt into your chat app, then paste its reply here.');
        }
        $row = DB::table('studio_connections')->where('brand_id', $brand->id)->where('id', $option)->first();
        if (! $row || ! array_key_exists($model, self::models($row->platform))) {
            throw new ServiceFailed('writer_missing', 'Choose a connected AI and one of its models.');
        }
        if ($reason = self::blocked($brand, $row)) {
            throw new ServiceFailed('writer_blocked', $reason);
        }
        foreach ($images as $image) {
            if (! in_array($image['mime'], self::IMAGES, true) || ! is_file($image['path']) || is_link($image['path']) || filesize($image['path']) > 5 << 20) {
                throw new ServiceFailed('writer_image', 'A reference picture could not be read. Use JPG, PNG or WebP under 5 MB.');
            }
        }
        $reply = FilmLog::call(explode(':', $operation)[2] ?? 'ask', $operation, $row->platform, $model, $prompt, $images, fn () => match ($row->platform) {
            'codex' => self::exclusive('codex-profile:'.$row->id, fn () => CodexSubscription::write($row->id, $model, $prompt, array_column($images, 'path'), $tick, self::searches($operation))),
            'claude-code' => self::exclusive('claude-profile:'.$row->id, fn () => ClaudeSubscription::write($row->id, $row->secret === null ? null : Services::secret($row), $model, $prompt, $images, $tick)),
            default => (self::API[$row->platform])::write($brand, $row, $model, $prompt, $images, $operation),
        });
        if (trim($reply) === '') {
            throw new ServiceFailed('writer_empty', 'The AI returned an empty reply. Try again.');
        }

        return $reply;
    }

    /** Scene modules are code written from the saved plan: searching the web only slows them down. */
    public static function searches(string $operation): bool
    {
        return ! preg_match('/^film:[^:]+:(scene|designs):/', $operation);
    }

    /** @return array<string, string> model id => name */
    private static function models(string $platform): array
    {
        return match ($platform) {
            'codex' => CodexSubscription::MODELS,
            'claude-code' => ClaudeSubscription::MODELS,
            default => (self::API[$platform] ?? null) ? (self::API[$platform])::MODELS : [],
        };
    }

    private static function title(string $platform): string
    {
        return match ($platform) {
            'codex' => 'ChatGPT (Codex)', 'claude-code' => 'Claude subscription', 'anthropic' => 'Claude API', 'openai' => 'OpenAI API', default => 'OpenRouter',
        };
    }

    /**
     * One reply at a time per subscription account. The holder records its host and process, so a worker that
     * died (killed, server restarted) does not block the account until the lock expires. A job that was just
     * cancelled gets a few seconds to let go.
     */
    private static function exclusive(string $name, callable $work): string
    {
        $holder = $name.':holder';
        $owner = gethostname().':'.getmypid().':'.bin2hex(random_bytes(8));
        $lock = Cache::lock($name, 1000, $owner);
        $deadline = microtime(true) + max(0, (int) config('films.writer_wait', 5));
        while (! $lock->get()) {
            $held = Cache::get($holder);
            if (is_string($held) && self::dead($held)) {
                Cache::restoreLock($name, $held)->release();
                Cache::forget($holder);

                continue;
            }
            if (microtime(true) >= $deadline) {
                throw new ServiceFailed('writer_busy', 'This account is already writing. Try again when it finishes.');
            }
            usleep(250_000);
        }
        Cache::put($holder, $owner, 1000);
        try {
            return $work();
        } finally {
            Cache::forget($holder);
            $lock->release();
        }
    }

    /** True when the lock owner was a process on this machine that no longer runs. */
    private static function dead(string $owner): bool
    {
        [$host, $pid] = array_pad(explode(':', $owner), 2, '');
        if ($host !== gethostname() || ! ctype_digit($pid) || (int) $pid < 1) {
            return false;
        }

        return function_exists('posix_kill') ? ! posix_kill((int) $pid, 0) && posix_get_last_error() === 3 : ! file_exists('/proc/'.$pid);
    }
}
