<?php

namespace App\Services\Publishing\Adapters;

final class InstagramAdapter extends Adapter
{
    public function platform(): string
    {
        return 'instagram';
    }

    public function label(): string
    {
        return 'Instagram';
    }

    public function host(): string
    {
        return 'instagram.com';
    }

    protected function fields(string $title, string $caption): array
    {
        return ['caption' => trim($title."\n".$caption), 'surface' => 'reels', 'share_to_feed' => false, 'ai_label' => true];
    }
}
