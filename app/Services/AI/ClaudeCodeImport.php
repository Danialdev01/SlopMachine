<?php

namespace App\Services\AI;

use RuntimeException;

/**
 * Claude Code stays owner-run: the studio shows the analysis prompt, the owner runs it in their own
 * signed-in session and imports the JSON, which is validated like any planner output. The prompt is
 * text only, so imports are validated without frame access. Nothing is executed by the server.
 */
final class ClaudeCodeImport implements Planner
{
    public function kind(): string
    {
        return 'claude-code';
    }

    public function automatic(): bool
    {
        return false;
    }

    public function status(object $brand, ?object $profile, string $task): PlannerStatus
    {
        if ($task === 'clone.analysis.visual') {
            return new PlannerStatus('unsupported_capability', 'The copied prompt carries text evidence only. Frame analysis is not supported through this import.', ['text' => true, 'vision' => false]);
        }

        return new PlannerStatus('manual_import', 'Copy the prompt into your signed-in Claude Code session, review the JSON it returns, then import it here.', ['text' => true, 'vision' => false]);
    }

    public function propose(?object $profile, string $prompt): string
    {
        throw new RuntimeException('Claude Code analysis is owner-run. Import its JSON instead.');
    }
}
