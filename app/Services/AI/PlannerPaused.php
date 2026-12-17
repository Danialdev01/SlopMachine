<?php

namespace App\Services\AI;

use RuntimeException;

/** A run stopped because the selected profile cannot continue. Never handled by switching to another account. */
final class PlannerPaused extends RuntimeException
{
    public function __construct(public readonly string $reason, public readonly string $remedy, public readonly ?string $resetAt = null)
    {
        parent::__construct($remedy);
    }
}
