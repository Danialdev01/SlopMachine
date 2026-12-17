<?php

namespace App\Providers;

use App\Providers\FakeMedia\FakeProvider;
use App\Providers\FakeMedia\Guarded;
use App\Providers\FakeMedia\Provider;
use App\Support\Outbound;
use Illuminate\Http\Middleware\TrustProxies;
use Illuminate\Mail\Events\MessageSending;
use Illuminate\Support\Facades\Event;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\ServiceProvider;
use Psr\Http\Message\RequestInterface;

class AppServiceProvider extends ServiceProvider
{
    /**
     * Register any application services.
     */
    public function register(): void
    {
        $this->app->singleton(Provider::class, fn () => new Guarded(new FakeProvider));
    }

    /**
     * Bootstrap any application services.
     */
    public function boot(): void
    {
        // OUTBOUND_PAUSED stops every HTTP client request and outgoing mail.
        Http::globalRequestMiddleware(function (RequestInterface $request) {
            Outbound::guard('HTTP '.$request->getMethod().' '.$request->getUri()->getHost());

            return $request;
        });
        Event::listen(MessageSending::class, fn () => ! Outbound::paused());
        // Trust forwarded host and scheme only from configured proxies. Empty trusts none.
        $proxies = trim((string) config('studio.trusted_proxies'));
        if ($proxies !== '') {
            TrustProxies::at($proxies === '*' ? '*' : array_map('trim', explode(',', $proxies)));
        }
    }
}
