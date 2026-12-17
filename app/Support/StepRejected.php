<?php

namespace App\Support;

/** Permanent rejection. The run fails for review instead of retrying. */
final class StepRejected extends \RuntimeException
{
    public function __construct(public readonly string $reason, public readonly ?array $error = null)
    {
        parent::__construct($reason);
    }
}
