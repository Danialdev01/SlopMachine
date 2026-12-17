<?php

namespace App\Services\Publishing\Adapters;

use App\Services\YouTube;

final class YouTubeAdapter extends Adapter
{
    public const CAPTION = 5000;

    public function platform(): string
    {
        return 'youtube';
    }

    public function label(): string
    {
        return 'YouTube';
    }

    public function host(): string
    {
        return 'youtube.com';
    }

    protected function fields(string $title, string $caption): array
    {
        return ['title' => $title, 'description' => $caption, 'made_for_kids' => false, 'synthetic_media' => true];
    }

    public function apiRoute(): bool
    {
        return true;
    }

    public function real(): array
    {
        return YouTube::configured()
            ? ['state' => 'unverified', 'reason' => 'Google credentials are configured, but no live upload, project audit or owner release approval is recorded.']
            : ['state' => 'not_ready', 'reason' => 'No Google client credentials. The local server is simulated.'];
    }
}
