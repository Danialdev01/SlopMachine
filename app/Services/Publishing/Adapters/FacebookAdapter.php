<?php

namespace App\Services\Publishing\Adapters;

final class FacebookAdapter extends Adapter
{
    public const CAPTION = 5000;

    public function platform(): string
    {
        return 'facebook';
    }

    public function label(): string
    {
        return 'Facebook';
    }

    public function host(): string
    {
        return 'facebook.com';
    }

    protected function fields(string $title, string $caption): array
    {
        return ['title' => $title, 'description' => $caption, 'surface' => 'reels', 'ai_label' => true];
    }
}
