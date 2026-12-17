<?php

namespace App\Services\References;

/**
 * A direct HTTPS media address on any other host. Recognition grants nothing: RemoteReference
 * still requires the exact host in studio.research.remote_hosts and checks every redirect.
 */
final class DirectHttps implements SourceAdapter
{
    public function platform(): string
    {
        return 'Other';
    }

    public function social(): bool
    {
        return false;
    }

    public function recognize(string $host, string $path, array $query): ?array
    {
        if ($path === '' || $path === '/') {
            throw ReferenceDenied::because('unsupported_source', 'Link directly to an MP4 file.', ['upload']);
        }
        $canonical = "https://$host$path".($query ? '?'.http_build_query($query) : '');

        return ['kind' => 'Direct HTTPS', 'id' => hash('sha256', $canonical), 'canonical' => $canonical];
    }
}
