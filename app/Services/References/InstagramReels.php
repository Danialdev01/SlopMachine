<?php

namespace App\Services\References;

/** Instagram Reels only. Photo posts, stories and profiles are not video references. */
final class InstagramReels implements SourceAdapter
{
    public function platform(): string
    {
        return 'Instagram';
    }

    public function social(): bool
    {
        return true;
    }

    public function recognize(string $host, string $path, array $query): ?array
    {
        if ($host !== 'instagram.com') {
            return null;
        }
        if (preg_match('~^/reels?/([A-Za-z0-9_-]{5,40})/?$~D', $path, $m)) {
            return ['kind' => 'Instagram Reels', 'id' => $m[1], 'canonical' => "https://instagram.com/reel/$m[1]"];
        }

        throw Catalog::unsupported('Instagram', 'Use an Instagram Reel link.');
    }
}
