<?php

namespace App\Http\Controllers;

use App\Services\PlanAssets;
use App\Services\Studio;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\BinaryFileResponse;

class PlanController extends Controller
{
    public function asset(Request $request, string $asset): BinaryFileResponse
    {
        $path = PlanAssets::path(Studio::current($request), $asset);

        return response()->file($path, ['Content-Type' => mime_content_type($path), 'X-Content-Type-Options' => 'nosniff', 'Cache-Control' => 'private, no-store', 'Cross-Origin-Resource-Policy' => 'same-origin'])->setPrivate();
    }
}
