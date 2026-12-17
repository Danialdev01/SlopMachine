<?php

namespace Tests\Feature;

use App\Providers\FakeMedia\Provider;
use App\Support\OutboundPaused;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\Mail;
use Tests\TestCase;

final class OutboundTest extends TestCase
{
    private function sent(): int
    {
        return count(Mail::mailer('array')->getSymfonyTransport()->messages());
    }

    public function test_global_pause_blocks_provider_http_and_mail_side_effects(): void
    {
        Http::fake(['*' => Http::response('ok')]);
        Http::preventStrayRequests();
        config(['studio.outbound_paused' => true]);
        $provider = app(Provider::class);
        foreach ([fn () => $provider->submit('A', 'brief'), fn () => $provider->cancel('A'), fn () => Http::get('https://provider.example/status')] as $effect) {
            try {
                $effect();
                $this->fail('Outbound effect ran while paused');
            } catch (OutboundPaused) {
            }
        }
        $this->assertNull($provider->status('A'));
        $this->assertSame('MYR', $provider->quote('brief')['currency']);
        Http::assertNothingSent();
        Mail::raw('Paused', fn ($m) => $m->to('owner@example.test'));
        $this->assertSame(0, $this->sent());

        config(['studio.outbound_paused' => false]);
        $this->assertSame('succeeded', $provider->submit('A', 'brief')['state']);
        $this->assertSame('ok', Http::get('https://provider.example/status')->body());
        Mail::raw('Resumed', fn ($m) => $m->to('owner@example.test'));
        $this->assertSame(1, $this->sent());
    }
}
