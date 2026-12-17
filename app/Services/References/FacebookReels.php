<?php

namespace App\Services\References;

/** Facebook Reels and fb.watch short links. A short link is never expanded by fetching. */
final class FacebookReels implements SourceAdapter
{
    public function platform(): string
    {
        return 'Facebook';
    }

    public function social(): bool
    {
        return true;
    }

    public function recognize(string $host, string $path, array $query): ?array
    {
        if ($host === 'fb.watch' && preg_match('~^/([A-Za-z0-9_-]{5,20})/?$~D', $path, $m)) {
            return ['kind' => 'Facebook Reels', 'id' => $m[1], 'canonical' => "https://fb.watch/$m[1]"];
        }
        if (! in_array($host, ['facebook.com', 'fb.watch'], true)) {
            return null;
        }
        if (preg_match('~^/reel/(\d{5,25})/?$~D', $path, $m)) {
            return ['kind' => 'Facebook Reels', 'id' => $m[1], 'canonical' => "https://facebook.com/reel/$m[1]"];
        }

        throw Catalog::unsupported('Facebook', 'Use a Facebook Reel link.');
    }
}
