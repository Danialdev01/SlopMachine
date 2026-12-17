<?php

namespace App\Services\References;

/** YouTube watch pages, youtu.be short links and Shorts. */
final class YouTube implements SourceAdapter
{
    public function platform(): string
    {
        return 'YouTube';
    }

    public function social(): bool
    {
        return true;
    }

    public function recognize(string $host, string $path, array $query): ?array
    {
        if (! in_array($host, ['youtube.com', 'youtu.be'], true)) {
            return null;
        }
        $id = '[A-Za-z0-9_-]{6,32}';
        if ($host === 'youtu.be' && preg_match("~^/($id)/?$~D", $path, $m)) {
            return ['kind' => 'YouTube', 'id' => $m[1], 'canonical' => "https://youtube.com/watch?v=$m[1]"];
        }
        if ($path === '/watch' && is_string($query['v'] ?? null) && preg_match("~^$id$~D", $query['v'])) {
            return ['kind' => 'YouTube', 'id' => $query['v'], 'canonical' => 'https://youtube.com/watch?v='.$query['v']];
        }
        if (preg_match("~^/shorts/($id)/?$~D", $path, $m)) {
            return ['kind' => 'YouTube Shorts', 'id' => $m[1], 'canonical' => "https://youtube.com/shorts/$m[1]"];
        }

        throw Catalog::unsupported('YouTube', 'Use a YouTube video or Shorts link.');
    }
}
