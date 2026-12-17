<?php

namespace App\Support;

/** A classified provider outcome: revoked, quota, not_found, rejected, no_channel or unknown. */
final class DeliveryError extends \RuntimeException
{
    public function __construct(public readonly string $reason, int $status = 0)
    {
        parent::__construct("YouTube delivery: $reason", $status);
    }
}
