<?php

namespace App\Providers\FakeMedia;

use App\Support\Outbound;

/** Blocks provider side effects while OUTBOUND_PAUSED is set. Reads stay available for reconciliation. */
final class Guarded implements Provider
{
    public function __construct(public readonly Provider $inner) {}

    public function capabilities(): array
    {
        return $this->inner->capabilities();
    }

    public function quote(string $request): array
    {
        return $this->inner->quote($request);
    }

    public function submit(string $key, string $request): array
    {
        Outbound::guard('provider submit');

        return $this->inner->submit($key, $request);
    }

    public function status(string $key): ?array
    {
        return $this->inner->status($key);
    }

    public function cancel(string $key): ?array
    {
        Outbound::guard('provider cancel');

        return $this->inner->cancel($key);
    }

    public function receipt(string $key): ?array
    {
        return $this->inner->receipt($key);
    }
}
