<?php

namespace Tests\Feature;

use App\Services\FixtureRenderer;
use Illuminate\Support\Facades\File;
use Illuminate\Support\Str;
use Symfony\Component\Process\Exception\ProcessFailedException;
use Tests\TestCase;

class FixtureRendererTest extends TestCase
{
    public function test_incomplete_master_is_never_verified(): void
    {
        $dir = storage_path('app/private/'.Str::uuid());
        mkdir($dir, 0700);
        try {
            file_put_contents("$dir/master.mp4", 'partial mp4');
            $this->expectException(ProcessFailedException::class);
            FixtureRenderer::verify($dir);
        } finally {
            File::deleteDirectory($dir);
        }
    }
}
