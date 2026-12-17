<?php

namespace App\Services\References;

/** TikTok video pages and vm/vt short links. A short link is kept as given; it is never expanded by fetching. */
final class TikTok implements SourceAdapter
{
    public function platform(): string
    {
        return 'TikTok';
    }

    public function social(): bool
    {
        return true;
    }

    public function recognize(string $host, string $path, array $query): ?array
    {
        if (in_array($host, ['vm.tiktok.com', 'vt.tiktok.com'], true) && preg_match('~^/([A-Za-z0-9]{5,20})/?$~D', $path, $m)) {
            return ['kind' => 'TikTok', 'id' => $m[1], 'canonical' => "https://$host/$m[1]"];
        }
        if (! in_array($host, ['tiktok.com', 'vm.tiktok.com', 'vt.tiktok.com'], true)) {
            return null;
        }
        if (preg_match('~^/@([A-Za-z0-9_.]{1,40})/video/(\d{3,25})/?$~D', $path, $m)) {
            return ['kind' => 'TikTok', 'id' => $m[2], 'canonical' => "https://tiktok.com/@$m[1]/video/$m[2]"];
        }

        throw Catalog::unsupported('TikTok', 'Use a TikTok video link.');
    }
}
