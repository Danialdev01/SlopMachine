<?php

namespace App\Support;

/** An outside voice or render service refused or failed. The code is stored; the message is safe to show. */
final class ServiceFailed extends \RuntimeException
{
    public function __construct(public readonly string $reason, string $message)
    {
        parent::__construct($message);
    }
}
