<?php

namespace App\Services\Films\Writers;

/** A known refusal. `used` is null when nothing was charged. */
final class Refused extends \RuntimeException
{
    public function __construct(public readonly string $reason, string $message, public readonly ?int $used = null)
    {
        parent::__construct($message);
    }
}
