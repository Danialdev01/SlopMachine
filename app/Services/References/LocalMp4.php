<?php

namespace App\Services\References;

use Illuminate\Http\UploadedFile;
use Illuminate\Support\Str;

/**
 * A local MP4 upload. This is a cheap pre-check of name, type and size. Research::record then runs
 * the sandboxed probe that enforces the 20 MiB, 60 second and 1080 x 1920 pixel import limit.
 */
final class LocalMp4
{
    /** @return array{platform:string,kind:string,title:string} */
    public function recognize(UploadedFile $clip): array
    {
        if (! $clip->isValid() || strtolower($clip->getClientOriginalExtension()) !== 'mp4' || $clip->getSize() > config('studio.research.max_bytes')) {
            throw ReferenceDenied::because('processing_limit', 'Use an authorized MP4 under 20 MiB, 60 seconds and 1080 × 1920 pixels.', ['upload'], null, 'clip');
        }
        // A filename is untrusted text: keep printable characters only for display.
        $title = trim(preg_replace(['/[^\pL\pN ._()-]+/u', '/\s+/u'], ' ', pathinfo($clip->getClientOriginalName(), PATHINFO_FILENAME)) ?? '');

        return ['platform' => 'Other', 'kind' => 'Local MP4', 'title' => Str::limit($title !== '' ? $title : 'Uploaded reference', 110)];
    }
}
