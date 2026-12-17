<?php

namespace App\Http\Middleware;

use App\Http\Controllers\AuthController;
use Closure;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\Response;

final class EnsureActiveOwner
{
    public function handle(Request $request, Closure $next): Response
    {
        if (! $request->user()->is_active) {
            return app(AuthController::class)->logout($request, 'denied');
        }

        return $next($request);
    }
}
