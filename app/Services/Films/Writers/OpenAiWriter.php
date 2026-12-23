<?php

namespace App\Services\Films\Writers;

use App\Services\Films\PreviewBudget;
use App\Support\ServiceFailed;
use Illuminate\Support\Sleep;

final class OpenAiWriter extends ApiWriter
{
    protected const SERVICE = 'openai';

    public const MODELS = ['gpt-6.3-astra' => 'GPT-6.3 Astra', 'gpt-6.2-sol' => 'GPT-6.2 Sol', 'gpt-6.1-terra' => 'GPT-6.1 Terra', 'gpt-6-luna' => 'GPT-6 Luna'];

    private const API = 'https://api.openai.com/v1/responses';

    /** Researching takes minutes, so the request runs in the background at OpenAI and is polled. */
    protected static function ask(string $key, string $model, string $prompt, array $images): array
    {
        $http = fn (int $timeout = 60) => self::http($timeout)->withToken($key);
        $content = array_map(fn ($image) => ['type' => 'input_image', 'image_url' => 'data:'.$image['mime'].';base64,'.self::data($image), 'detail' => 'auto'], $images);
        $reply = self::send(fn () => $http()->post(self::API, ['model' => $model, 'background' => true, 'max_output_tokens' => self::MAX_OUTPUT,
            'tools' => [['type' => 'web_search']], 'input' => [['role' => 'user', 'content' => [['type' => 'input_text', 'text' => $prompt], ...$content]]]]))->json();
        $id = (string) ($reply['id'] ?? '');
        if (! preg_match('/^resp_[A-Za-z0-9_-]{1,120}$/D', $id)) {
            throw new ServiceFailed('openai_error', 'OpenAI returned an unexpected reply.');
        }
        for ($waited = 0; in_array($reply['status'] ?? '', ['queued', 'in_progress'], true); $waited += 5) {
            if ($waited >= self::TIMEOUT || PreviewBudget::remaining(true) <= 5) {
                self::quietly(fn () => $http()->post(self::API."/$id/cancel"));
                throw new ServiceFailed('openai_timeout', 'OpenAI took too long and was stopped. Try again or choose a faster model.');
            }
            Sleep::for(5)->seconds();
            $next = self::poll(fn () => $http()->get(self::API."/$id"));
            $reply = $next ?? $reply;
        }
        $used = (int) ($reply['usage']['total_tokens'] ?? 0);
        // The studio keeps the reply, so OpenAI does not need to.
        self::quietly(fn () => $http()->delete(self::API."/$id"));
        if (($reply['status'] ?? '') === 'incomplete') {
            throw ($reply['incomplete_details']['reason'] ?? '') === 'content_filter' ? self::declined($used) : self::cutOff($used);
        }
        if (($reply['status'] ?? '') !== 'completed') {
            throw new ServiceFailed('openai_error', 'OpenAI could not finish this request. Try again later.');
        }
        $text = '';
        foreach ($reply['output'] ?? [] as $item) {
            if (($item['type'] ?? '') !== 'message') {
                continue;
            }
            $text = '';
            foreach ($item['content'] ?? [] as $part) {
                if ($part['type'] === 'refusal') {
                    throw self::declined($used);
                }
                $text .= $part['type'] === 'output_text' ? $part['text'] : '';
            }
        }

        return [$text, $used, $id];
    }

    /** A dropped poll is not a failed request. */
    private static function poll(callable $request): ?array
    {
        try {
            $response = $request();
        } catch (\Throwable) {
            return null;
        }

        return $response->successful() ? $response->json() : null;
    }

    private static function quietly(callable $request): void
    {
        try {
            $request();
        } catch (\Throwable) {
        }
    }
}
