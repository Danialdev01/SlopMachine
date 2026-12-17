<?php

namespace App\Http\Controllers;

use App\Models\User;
use App\Services\Studio;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Auth;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\RateLimiter;
use Illuminate\Support\Str;
use Illuminate\Validation\ValidationException;
use Inertia\Inertia;
use Inertia\Response;

final class AuthController extends Controller
{
    public function show(): Response
    {
        return Inertia::render('Login');
    }

    public function login(Request $request): RedirectResponse
    {
        $credentials = $request->validate([
            'email' => ['required', 'string', 'email', 'max:255'],
            'password' => ['required', 'string', 'max:1024'],
        ]);
        $credentials['email'] = Str::lower($credentials['email']);
        $key = 'login:'.hash('sha256', $credentials['email'].'|'.$request->ip());
        if (RateLimiter::tooManyAttempts($key, 5)) {
            if (Cache::add('audited:'.$key, true, 60)) {
                Studio::audit($request, 'login', target: Studio::subject($credentials['email']), affected: 0, result: 'throttled');
            }
            abort(429, 'Too many attempts. Try again in a minute.', ['Retry-After' => RateLimiter::availableIn($key)]);
        }

        $inactive = false;
        $authenticated = Auth::attemptWhen($credentials, function (User $user) use ($request, &$inactive) {
            if (! $user->is_active) {
                $inactive = true;

                return false;
            }

            Studio::capture($request);

            return true;
        });
        if (! $authenticated) {
            RateLimiter::hit($key, 60);
            Studio::audit($request, 'login', target: Studio::subject($credentials['email']), affected: 0, result: $inactive ? 'denied' : 'failed');
            throw ValidationException::withMessages(['email' => 'Unable to sign in with those credentials.']);
        }

        RateLimiter::clear($key);
        $request->session()->regenerate();
        Studio::audit($request, 'login');

        return redirect()->intended(route('studio'));
    }

    public function logout(Request $request, string $result = 'success'): RedirectResponse
    {
        if ($request->user()) {
            Studio::audit($request, 'logout', result: $result);
        }
        Auth::logout();
        $request->session()->invalidate();
        $request->session()->regenerateToken();
        Inertia::clearHistory();

        return to_route('login');
    }
}
