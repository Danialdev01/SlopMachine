<?php

namespace App\Support;

/** Global switch for outbound and provider side effects (OUTBOUND_PAUSED). */
final class Outbound
{
    public static function paused(): bool
    {
        return (bool) config('studio.outbound_paused');
    }

    public static function guard(string $effect): void
    {
        if (self::paused()) {
            throw new OutboundPaused("Outbound actions are paused: $effect");
        }
    }
}
