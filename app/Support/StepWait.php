<?php

namespace App\Support;

use DateTimeInterface;

/** A step cannot proceed yet. It waits without using a retry. A null time needs a signal. */
final class StepWait extends \RuntimeException
{
    public function __construct(public readonly string $reason, public readonly ?DateTimeInterface $until = null)
    {
        parent::__construct($reason);
    }
}
