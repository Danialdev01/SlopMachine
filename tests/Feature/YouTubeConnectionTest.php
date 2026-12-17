<?php

namespace Tests\Feature;

use App\Providers\FakeYouTube\Server;
use App\Services\Accounts;
use App\Services\OwnerProvisioner;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\Client\Request;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\Crypt;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Str;
use Tests\TestCase;

/** P5.02 against the fake authorization server. No Google endpoint is contacted. */
class YouTubeConnectionTest extends TestCase
{
    use DeliveryFixture, RefreshDatabase;

    private const FIRST = 'UCsimOyenStudio000000001';

    private const SECOND = 'UCsimOyenSecond000000002';

    protected function setUp(): void
    {
        parent::setUp();
        $this->setUpDelivery();
    }

    protected function tearDown(): void
    {
        $this->tearDownDelivery();
        parent::tearDown();
    }

    private function start(array $extra = []): array
    {
        $url = $this->postJson('/v1/accounts/youtube/connect', ['brand_id' => $this->brand->id, ...$extra])->assertOk()->json('url');
        parse_str(parse_url($url, PHP_URL_QUERY), $query);

        return [$url, $query];
    }

    public function test_one_use_state_pkce_identity_confirmation_and_encrypted_tokens(): void
    {
        [$url, $query] = $this->start();
        $this->assertSame(['S256', 'code', 'offline', 'false'], [$query['code_challenge_method'], $query['response_type'], $query['access_type'], $query['include_granted_scopes']]);
        $this->assertSame(config('studio.publishing.youtube.scopes'), explode(' ', $query['scope']));
        $this->assertSame(route('youtube.callback'), $query['redirect_uri']);
        $state = DB::table('oauth_states')->sole();
        $this->assertSame(hash('sha256', $query['state']), $state->state_hash);
        $this->assertSame($query['code_challenge'], rtrim(strtr(base64_encode(hash('sha256', Crypt::decryptString($state->verifier), true)), '+/', '-_'), '='));
        $this->assertStringNotContainsString($query['state'], json_encode($state));

        $callback = $this->get($url)->assertRedirect()->headers->get('Location');
        $this->get($callback)->assertRedirect('/accounts');
        Http::assertSent(fn (Request $r) => str_ends_with($r->url(), '/token') && $r['grant_type'] === 'authorization_code'
            && $r['code_verifier'] === Crypt::decryptString($state->verifier) && $r['redirect_uri'] === route('youtube.callback'));
        Http::assertSent(fn (Request $r) => str_contains($r->url(), '/channels') && $r['mine'] === 'true');

        // The grant is stored encrypted and is not usable until the owner confirms the channel.
        $connection = DB::table('account_connections')->sole();
        $this->assertSame(['pending', self::FIRST, 1], [$connection->state, $connection->channel_id, $connection->key_version]);
        $this->assertStringStartsWith('fake-access-', Crypt::decryptString($connection->access_token));
        $this->assertStringNotContainsString('fake-', $connection->access_token.$connection->refresh_token);
        $this->assertStringNotContainsString('fake-', DB::table('studio_events')->get()->toJson());
        $this->get('/accounts')->assertInertia(fn ($page) => $page->where('delivery.connections.0.channel_id', self::FIRST)
            ->where('delivery.connections.0.state', 'pending')->missing('delivery.connections.0.access_token'));
        $this->postJson("/v1/accounts/connections/$connection->id/confirm", ['brand_id' => $this->brand->id, 'channel_id' => self::SECOND])->assertJsonValidationErrors('channel_id');
        $this->assertSame(0, DB::table('social_accounts')->count());

        // Replaying the callback is refused, and nothing new is exchanged.
        $this->get($callback)->assertForbidden();
        $this->assertSame(1, Server::count('exchanges'));
        $this->assertSame(1, DB::table('account_connections')->count());

        $this->postJson("/v1/accounts/connections/$connection->id/confirm", ['brand_id' => $this->brand->id, 'channel_id' => self::FIRST])->assertOk();
        $account = DB::table('social_accounts')->sole();
        $this->assertSame([self::FIRST, 'connected', '@oyenstudio-sim'], [$account->external_id, $account->state, $account->handle]);
        $this->assertDatabaseHas('account_connections', ['id' => $connection->id, 'state' => 'active', 'account_id' => $account->id]);
        $this->postJson("/v1/accounts/connections/$connection->id/confirm", ['brand_id' => $this->brand->id, 'channel_id' => self::FIRST])->assertJsonValidationErrors('channel_id');
        foreach (['account.connect', 'account.identity', 'account.bind'] as $action) {
            $this->assertDatabaseHas('studio_events', ['action' => $action, 'result' => 'success']);
        }
    }

    public function test_callbacks_for_another_session_workspace_or_an_expired_state_are_refused(): void
    {
        // A code bound to another PKCE challenge cannot be exchanged.
        [$url] = $this->start();
        [, $other] = $this->start();
        $code = parse_url($this->get($url)->headers->get('Location'), PHP_URL_QUERY);
        parse_str($code, $issued);
        $this->get('/v1/accounts/youtube/callback?'.http_build_query(['state' => $other['state'], 'code' => $issued['code']]))->assertSessionHasErrors('platform');
        $this->assertSame(0, DB::table('account_connections')->count());

        // Expired.
        [$url] = $this->start();
        $callback = $this->get($url)->headers->get('Location');
        $this->travel(Accounts::STATE_MINUTES + 1)->minutes();
        $this->get($callback)->assertForbidden();
        $this->travelBack();

        // Another browser session (the session nonce is missing).
        [$url] = $this->start();
        $callback = $this->get($url)->headers->get('Location');
        $this->flushSession();
        $this->get($callback)->assertForbidden();

        // The owner switched to another workspace brand while Google was open.
        [$url] = $this->start();
        $callback = $this->get($url)->headers->get('Location');
        $second = (array) $this->brand;
        $second['id'] = (string) Str::uuid();
        $second['name'] = 'Global';
        DB::table('brands')->insert($second);
        $this->post('/switch', ['brand_id' => $second['id']])->assertRedirect();
        $this->get($callback)->assertForbidden();
        $this->post('/switch', ['brand_id' => $this->brand->id]);

        // Another user cannot use the owner's state.
        [$url] = $this->start();
        $callback = $this->get($url)->headers->get('Location');
        $this->actingAs(OwnerProvisioner::create('Other', 'other@example.test', 'fixture-password'))->session(['password_hash_web' => null]);
        session()->forget('password_hash_web');
        $this->get($callback)->assertForbidden();

        $this->assertSame(['expired' => 1, 'wrong_actor' => 2, 'wrong_workspace' => 1], DB::table('oauth_states')->whereIn('outcome', ['expired', 'wrong_actor', 'wrong_workspace'])
            ->pluck('outcome')->countBy()->sortKeys()->all());
        $this->assertSame(0, DB::table('account_connections')->count());
        $this->assertSame(0, DB::table('social_accounts')->count());
    }

    public function test_a_creator_with_two_channels_must_confirm_the_intended_one(): void
    {
        $first = $this->connect();
        // Google returns the second channel. Naming the intended channel refuses it and revokes the grant.
        Server::scenario('second_channel');
        $this->authorize(['expected_channel' => self::FIRST])->assertSessionHasErrors('platform');
        $this->assertDatabaseHas('oauth_states', ['outcome' => 'identity_refused']);
        $this->assertSame(1, DB::table('account_connections')->count());
        Http::assertSent(fn (Request $r) => str_contains($r->url(), '/revoke'));

        // Without a named channel the owner sees the second channel and binds it as a separate account.
        $second = $this->connect();
        $this->assertNotSame($first, $second);
        $this->assertEqualsCanonicalizing([self::FIRST, self::SECOND], DB::table('social_accounts')->pluck('external_id')->all());
        $this->assertSame(2, DB::table('account_connections')->where('state', 'active')->count());

        // A different channel never replaces a bound account. The bound channel is checked before upload.
        DB::table('account_connections')->where('account_id', $first)->update(['channel_id' => self::SECOND]);
        config(['studio.publishing.youtube.api_enabled' => true]);
        $id = $this->release(['route' => 'youtube', 'account_id' => $first]);
        $this->approve($id)->assertOk();
        $this->postJson("/v1/publications/$id/submit", ['brand_id' => $this->brand->id])->assertStatus(202)->assertJson(['state' => 'held', 'error' => 'channel_changed']);
        $this->assertDatabaseHas('social_accounts', ['id' => $first, 'state' => 'reconnect_required']);
        $this->assertSame([], Server::videos());
    }

    public function test_refresh_is_serialized_and_disconnect_revokes_and_holds_queued_releases(): void
    {
        $account = $this->connect();
        $before = Accounts::token($account)['token'];
        $this->assertSame($before, Accounts::token($account)['token']);
        $this->assertSame(0, Server::count('refreshes'));

        // After expiry exactly one refresh happens; the next caller reuses the stored token.
        $this->travel(2)->hours();
        $after = Accounts::token($account)['token'];
        $this->assertNotSame($before, $after);
        $this->assertSame($after, Accounts::token($account)['token']);
        $this->assertSame(1, Server::count('refreshes'));
        $this->assertSame(1, DB::table('account_connections')->sole()->refresh_count);

        // While another process holds the refresh lock, a caller waits instead of refreshing in parallel.
        $lock = Cache::lock('youtube-refresh:'.DB::table('account_connections')->sole()->id, 30);
        $this->assertTrue($lock->get());
        $this->assertFalse(Cache::lock('youtube-refresh:'.DB::table('account_connections')->sole()->id, 30)->get());
        $lock->release();

        config(['studio.publishing.youtube.api_enabled' => true]);
        $approved = $this->release(['route' => 'youtube', 'account_id' => $account]);
        $this->approve($approved)->assertOk();
        $draft = $this->release(['route' => 'youtube', 'account_id' => $account]);
        $this->deleteJson("/v1/accounts/$account", ['brand_id' => $this->brand->id])->assertOk()->assertJson(['revocation' => 'revoked', 'held' => 2]);
        $connection = DB::table('account_connections')->sole();
        $this->assertSame(['revoked', null, null], [$connection->state, $connection->access_token, $connection->refresh_token]);
        foreach ([$approved, $draft] as $id) {
            $this->assertDatabaseHas('publications', ['id' => $id, 'state' => 'held', 'approval_digest' => null, 'hold_reason' => 'Account disconnected']);
        }
        $this->postJson("/v1/publications/$approved/submit", ['brand_id' => $this->brand->id])->assertConflict();
        $this->approve($approved)->assertConflict();
        Http::assertSent(fn (Request $r) => str_contains($r->url(), '/revoke'));
        $this->assertSame([], Server::videos());
        $this->assertDatabaseHas('studio_events', ['action' => 'account.disconnect', 'affected' => 2]);

        // A foreign owner cannot disconnect or confirm anything here.
        $this->actingAs(OwnerProvisioner::create('Other', 'other@example.test', 'fixture-password'))->flushSession();
        $this->deleteJson("/v1/accounts/$account", [])->assertNotFound();
        $this->postJson("/v1/accounts/connections/$connection->id/confirm", ['brand_id' => DB::table('brands')->where('id', '!=', $this->brand->id)->value('id'), 'channel_id' => self::FIRST])->assertNotFound();
    }

    public function test_live_google_needs_credentials_and_the_fake_consent_page_is_absent(): void
    {
        config(['studio.publishing.youtube.driver' => 'google']);
        $this->postJson('/v1/accounts/youtube/connect', ['brand_id' => $this->brand->id])->assertJsonValidationErrors('platform');
        $this->get('/v1/accounts/youtube/fake-authorize?client_id=x')->assertNotFound();
        config(['studio.publishing.youtube.client_id' => 'id.apps.googleusercontent.com', 'studio.publishing.youtube.client_secret' => 'secret']);
        $url = $this->postJson('/v1/accounts/youtube/connect', ['brand_id' => $this->brand->id])->assertOk()->json('url');
        $this->assertStringStartsWith('https://accounts.google.com/o/oauth2/v2/auth?', $url);
        Http::assertNothingSent();
    }
}
