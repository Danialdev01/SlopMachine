<?php

namespace App\Services\Publishing\Adapters;

final class TikTokAdapter extends Adapter
{
    public function platform(): string
    {
        return 'tiktok';
    }

    public function label(): string
    {
        return 'TikTok';
    }

    public function host(): string
    {
        return 'tiktok.com';
    }

    protected function fields(string $title, string $caption): array
    {
        return ['caption' => trim($title.' '.$caption), 'allow_comments' => true, 'allow_duet' => false, 'allow_stitch' => false, 'ai_generated' => true];
    }
}
