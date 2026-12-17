<?php

namespace App\Services\AI;

/**
 * A planner proposes analysis.v1 JSON from scoped evidence. It never receives secrets, approvals,
 * publishing sessions or arbitrary tools. Its output is untrusted until AnalysisContract accepts it.
 */
interface Planner
{
    /** Clone intent planner.kind value. */
    public function kind(): string;

    /** True when the server can run it unattended (Codex, test fixture). False for owner-run imports. */
    public function automatic(): bool;

    public function status(object $brand, ?object $profile, string $task): PlannerStatus;

    /** Raw planner output. Only called when status() is runnable and the owner allowed the transfer. */
    public function propose(?object $profile, string $prompt): string;
}
