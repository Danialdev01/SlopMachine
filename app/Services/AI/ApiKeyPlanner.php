<?php

namespace App\Services\AI;

use RuntimeException;

/**
 * OpenAI, Anthropic and OpenRouter API keys are independent paid options. They are disabled by
 * default (CLONE_API_PLANNERS) and, until a reviewed integration with capability checks and a quote
 * exists, stay disabled even when switched on. They are never chosen as a fallback.
 */
final class ApiKeyPlanner implements Planner
{
    public const PROVIDERS = ['openai', 'anthropic', 'openrouter'];

    public function __construct(private readonly string $provider) {}

    public function kind(): string
    {
        return $this->provider;
    }

    public function automatic(): bool
    {
        return true;
    }

    public function status(object $brand, ?object $profile, string $task): PlannerStatus
    {
        return new PlannerStatus('paid_disabled', config('studio.ai.api_planners')
            ? 'No reviewed paid integration exists yet. API analysis stays disabled and is never used as a fallback.'
            : 'Paid API analysis is off (CLONE_API_PLANNERS). It needs its own approval, capability check and quote.');
    }

    public function propose(?object $profile, string $prompt): string
    {
        throw new RuntimeException('Paid API planners are disabled.');
    }
}
