<?php

namespace App\Services\Films\Writers;

use App\Support\ServiceFailed;

final class OpenRouterWriter extends ApiWriter
{
    protected const SERVICE = 'openrouter';

    public const MODELS = ['anthropic/claude-opus-5.5' => 'Claude Opus 5.5', 'anthropic/claude-sonnet-5.5' => 'Claude Sonnet 5.5', 'openai/gpt-6.3-astra' => 'GPT-6.3 Astra',
        'openai/gpt-6.2-sol' => 'GPT-6.2 Sol', 'google/gemini-4-neon' => 'Gemini 4 Neon', 'google/gemini-4-hydrogen' => 'Gemini 4 Hydrogen'];

    protected static function ask(string $key, string $model, string $prompt, array $images): array
    {
        $content = [['type' => 'text', 'text' => $prompt], ...array_map(fn ($image) => ['type' => 'image_url', 'image_url' => ['url' => 'data:'.$image['mime'].';base64,'.self::data($image)]], $images)];
        $reply = self::send(fn () => self::http()->withToken($key)->post('https://openrouter.ai/api/v1/chat/completions', ['model' => $model, 'max_tokens' => self::MAX_OUTPUT,
            'tools' => [['type' => 'openrouter:web_search']], 'messages' => [['role' => 'user', 'content' => $content]]]))->json();
        $used = (int) ($reply['usage']['total_tokens'] ?? 0);
        $choice = $reply['choices'][0] ?? null;
        // OpenRouter can report an upstream failure inside a successful response.
        if (isset($reply['error']) || isset($choice['error']) || ! is_array($choice)) {
            throw new ServiceFailed('openrouter_error', 'OpenRouter could not finish this request. Try again or choose another model.');
        }
        match ($choice['finish_reason'] ?? '') {
            'length' => throw self::cutOff($used),
            'content_filter' => throw self::declined($used),
            default => null,
        };

        return [(string) ($choice['message']['content'] ?? ''), $used, $reply['id'] ?? null];
    }
}
