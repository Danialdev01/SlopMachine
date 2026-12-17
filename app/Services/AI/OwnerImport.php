<?php

namespace App\Services\AI;

use RuntimeException;

/** No planner: the owner writes or corrects the analysis after reviewing the private evidence and player, so frames were seen. */
final class OwnerImport implements Planner
{
    public function kind(): string
    {
        return 'manual';
    }

    public function automatic(): bool
    {
        return false;
    }

    public function status(object $brand, ?object $profile, string $task): PlannerStatus
    {
        return new PlannerStatus('manual_import', 'Review the evidence and player, then write or paste the analysis JSON.', ['text' => true, 'vision' => true]);
    }

    public function propose(?object $profile, string $prompt): string
    {
        throw new RuntimeException('Manual analysis is written by the owner.');
    }
}
