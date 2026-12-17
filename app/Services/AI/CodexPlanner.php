<?php

namespace App\Services\AI;

use App\Services\CodexSubscription;

/**
 * Codex subscription adapter for clone analysis, separate from the Oyen brief prompt. Fixed
 * invocation, isolated CLI state per profile, prompt over stdin only, text evidence only (the
 * adapter never sends frames, so it has no vision capability). Gated by CLONE_AI.
 */
final class CodexPlanner implements Planner
{
    public function kind(): string
    {
        return 'codex';
    }

    public function automatic(): bool
    {
        return true;
    }

    public function status(object $brand, ?object $profile, string $task): PlannerStatus
    {
        return CodexSubscription::status($brand, $profile, $task);
    }

    public function propose(?object $profile, string $prompt): string
    {
        return CodexSubscription::analyze($profile, $prompt);
    }
}
