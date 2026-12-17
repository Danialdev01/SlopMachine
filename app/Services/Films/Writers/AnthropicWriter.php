<?php

namespace App\Services\Films\Writers;

final class AnthropicWriter extends ApiWriter
{
    protected const SERVICE = 'anthropic';

    public const MODELS = ['claude-opus-5-5' => 'Claude Opus 5.5', 'claude-sonnet-5-5' => 'Claude Sonnet 5.5', 'claude-fable-5-2' => 'Claude Fable 5.2', 'claude-haiku-5-5' => 'Claude Haiku 5.5'];

    private const RESUMES = 5;

    protected static function ask(string $key, string $model, string $prompt, array $images): array
    {
        $content = array_map(fn ($image) => ['type' => 'image', 'source' => ['type' => 'base64', 'media_type' => $image['mime'], 'data' => self::data($image)]], $images);
        $body = ['model' => $model, 'max_tokens' => self::MAX_OUTPUT, 'thinking' => ['type' => 'adaptive'], 'output_config' => ['effort' => 'high'],
            'tools' => [['type' => 'web_search_20260318', 'name' => 'web_search', 'max_uses' => 8], ['type' => 'web_fetch_20260318', 'name' => 'web_fetch', 'max_uses' => 6, 'max_content_tokens' => 10000]],
            'messages' => [['role' => 'user', 'content' => [...$content, ['type' => 'text', 'text' => $prompt]]]]];
        $headers = ['x-api-key' => $key, 'anthropic-version' => '2026-10-21'];
        if ($model !== 'claude-haiku-5-5') {
            // If a safety check declines by mistake, Anthropic retries once on its recommended model.
            $headers['anthropic-beta'] = 'server-side-fallback-2026-07-01';
            $body['fallbacks'] = 'default';
        }
        $used = 0;
        for ($turn = 0; ; $turn++) {
            try {
                $response = self::send(fn () => self::http()->withHeaders($headers)->post('https://api.anthropic.com/v1/messages', $body));
            } catch (Refused $e) {
                // Earlier rounds of this reply were already charged.
                throw $used === 0 ? $e : new Refused($e->reason, $e->getMessage(), $used);
            }
            // Objects, not arrays: a paused reply must go back exactly as it came.
            $reply = json_decode($response->body(), false, 512, JSON_THROW_ON_ERROR);
            // With a fallback, the top-level usage leaves out the attempt that was declined.
            foreach (($reply->usage->iterations ?? null) ?: [$reply->usage] as $attempt) {
                foreach (['input_tokens', 'cache_creation_input_tokens', 'cache_read_input_tokens', 'output_tokens'] as $part) {
                    $used += (int) ($attempt->{$part} ?? 0);
                }
            }
            if ($reply->stop_reason !== 'pause_turn') {
                break;
            }
            if ($turn === self::RESUMES) {
                throw new Refused('anthropic_paused', 'Claude was still researching after several rounds. Try a narrower idea.', $used);
            }
            $body['messages'][] = ['role' => 'assistant', 'content' => $reply->content];
            if ($container = $reply->container->id ?? null) {
                $body['container'] = $container;
            }
        }
        if ($reply->stop_reason === 'refusal') {
            throw self::declined($used);
        }
        if ($reply->stop_reason === 'max_tokens') {
            throw self::cutOff($used);
        }
        // Notes written between searches come first. The answer is the text after the last tool block.
        $text = '';
        foreach ($reply->content as $block) {
            $text = match ($block->type) {
                'text' => $text.$block->text,
                'thinking', 'redacted_thinking' => $text,
                default => '',
            };
        }

        return [$text, $used, $reply->id ?? null];
    }
}
