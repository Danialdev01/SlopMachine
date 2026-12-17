<?php

namespace App\Services\AI;

use RuntimeException;

/** The planner's output failed validation twice (original plus the one permitted repair). The owner must correct it. */
final class ManualCorrectionRequired extends RuntimeException
{
    /** @param list<string> $errors */
    public function __construct(public readonly array $errors)
    {
        parent::__construct('The analysis still does not match the contract after one repair. Correct it manually.');
    }
}
