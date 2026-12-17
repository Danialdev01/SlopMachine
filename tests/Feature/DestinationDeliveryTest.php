<?php

namespace Tests\Feature;

use App\Services\Publishing\Destinations;
use App\Services\Publishing\EpisodeDelivery;
use App\Services\Spend;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Illuminate\Validation\ValidationException;
use Symfony\Component\HttpKernel\Exception\HttpException;
use Tests\TestCase;

/** PLAN2-29: destination adapters, private defaults, export packages, authorization, callbacks, readiness. */
class DestinationDeliveryTest extends TestCase
{
    use EpisodeDeliveryFixture, RefreshDatabase;

    protected function setUp(): void
    {
        parent::setUp();
        $this->setUpExample();
    }

    private function common(string $platform, array $extra = []): array
    {
        return $extra + ['platform' => $platform, 'title' => 'Kenapa ais terapung', 'description' => 'Ketumpatan air berubah.', 'hashtags' => ['#Belajar', '#Sains'], 'language' => 'ms', 'tags' => ['leak'], 'account_token' => 'secret'];
    }

    public function test_adapters_shape_scoped_private_metadata_for_every_platform(): void
    {
        $expected = [
            'youtube' => ['platform', 'language', 'visibility', 'title', 'description', 'made_for_kids', 'synthetic_media'],
            'tiktok' => ['platform', 'language', 'visibility', 'caption', 'allow_comments', 'allow_duet', 'allow_stitch', 'ai_generated'],
            'instagram' => ['platform', 'language', 'visibility', 'caption', 'surface', 'share_to_feed', 'ai_label'],
            'facebook' => ['platform', 'language', 'visibility', 'title', 'description', 'surface', 'ai_label'],
        ];
        foreach ($expected as $platform => $keys) {
            $meta = Destinations::metadata($platform, $this->common($platform));
            $this->assertSame($keys, array_keys($meta), "$platform keeps only its own fields");
            $this->assertSame('private', $meta['visibility'], "$platform defaults to private");
            $this->assertStringNotContainsString('secret', json_encode($meta));
            $this->assertStringContainsString('#Sains', $meta['caption'] ?? $meta['description']);
            foreach (['public', 'unlisted'] as $wider) {
                try {
                    Destinations::metadata($platform, $this->common($platform, ['privacy' => $wider]));
                    $this->fail("$platform accepted $wider");
                } catch (ValidationException $e) {
                    $this->assertArrayHasKey('privacy', $e->errors());
                }
            }
            try {
                Destinations::metadata($platform, $this->common($platform, ['platform' => $platform === 'tiktok' ? 'youtube' : 'tiktok']));
                $this->fail('metadata for another platform was accepted');
            } catch (HttpException $e) {
                $this->assertSame(422, $e->getStatusCode());
            }
        }
        $this->expectException(ValidationException::class);
        Destinations::metadata('tiktok', $this->common('tiktok', ['description' => str_repeat('a', 2300)]));
    }

    public function test_simulated_and_real_readiness_are_recorded_separately_and_real_never_ready(): void
    {
        $this->getJson('/v1/destinations/readiness?brand_id='.Str::uuid())->assertNotFound();
        $rows = $this->getJson('/v1/destinations/readiness?brand_id='.$this->brand->id)->assertOk()->json();
        $this->assertSame(['youtube', 'tiktok', 'instagram', 'facebook'], array_keys($rows));
        foreach ($rows as $platform => $row) {
            $this->assertSame('available', $row['simulated']['state'], $platform);
            $this->assertSame('not_ready', $row['real']['state'], $platform);
            $this->assertTrue($row['manual']);
        }
        $this->assertTrue($rows['youtube']['api_route']);
        $this->assertFalse($rows['tiktok']['api_route'] || $rows['instagram']['api_route'] || $rows['facebook']['api_route']);
        $this->assertSame(8, DB::table('delivery_readiness')->count(), 'one simulated and one real row per platform');
        $this->assertSame(['real' => 4, 'simulated' => 4], DB::table('delivery_readiness')->get()->countBy('mode')->sortKeys()->all());

        // Credentials alone do not make YouTube real-ready: it stays unverified until a live check is recorded.
        config(['studio.publishing.youtube.driver' => 'google', 'studio.publishing.youtube.client_id' => 'id', 'studio.publishing.youtube.client_secret' => 'secret']);
        $this->assertSame('unverified', Destinations::record($this->brand)['youtube']['real']['state']);
        $this->assertSame('unverified', DB::table('delivery_readiness')->where('platform', 'youtube')->where('mode', 'real')->value('state'));
        $this->assertSame(8, DB::table('delivery_readiness')->count());

        // Outside local and testing the fixture transport is disabled and cannot issue receipts.
        $this->app['env'] = 'production';
        $this->assertSame('disabled', Destinations::readiness($this->brand)['tiktok']['simulated']['state']);
        try {
            Destinations::simulate('youtube', (string) Str::uuid(), str_repeat('0', 64));
            $this->fail('simulated receipt outside testing');
        } catch (HttpException $e) {
            $this->assertSame(403, $e->getStatusCode());
        }
        $this->app['env'] = 'testing';
    }

    public function test_export_packages_and_simulated_private_receipt_for_the_example(): void
    {
        $episodes = $this->example();
        $this->assertCount(2, $episodes);
        $this->assertSame(6, DB::table('occurrence_deliveries')->count());
        $url = fn ($d) => '/v1/deliveries/'.$d->id;

        // Manual destination: approve the exact output, then download a package.
        $tiktok = $this->intent('tiktok');
        $this->assertSame('export_ready', $tiktok->state);
        $this->get($url($tiktok).'/package')->assertStatus(409);
        $this->postJson($url($tiktok), ['brand_id' => $this->brand->id, 'action' => 'approve', 'digest' => str_repeat('a', 64)])->assertStatus(409);
        $this->postJson($url($tiktok), ['brand_id' => (string) Str::uuid(), 'action' => 'approve', 'digest' => $this->digest($tiktok)])->assertNotFound();
        $this->postJson($url($tiktok), ['brand_id' => $this->brand->id, 'action' => 'approve', 'digest' => $this->digest($tiktok)])->assertOk()->assertJson(['state' => 'approved', 'replayed' => false]);
        $this->postJson($url($tiktok), ['brand_id' => $this->brand->id, 'action' => 'approve', 'digest' => $this->digest($tiktok)])->assertOk()->assertJson(['replayed' => true]);
        $response = $this->get($url($tiktok).'/package')->assertOk();
        $this->assertStringContainsString('no-store', $response->headers->get('Cache-Control'));
        $zip = new \ZipArchive;
        $this->assertTrue($zip->open($response->getFile()->getPathname()));
        $names = array_map(fn ($i) => $zip->getNameIndex($i), range(0, $zip->numFiles - 1));
        sort($names);
        $this->assertSame(['checklist.txt', 'cover.png', 'master.mp4', 'metadata.json', 'subtitles.ms.vtt'], $names);
        $episode = DB::table('episodes')->where('occurrence_id', $tiktok->occurrence_id)->sole();
        $vtt = $zip->getFromName('subtitles.ms.vtt');
        $provenance = array_column(json_decode($episode->review, true)['provenance'], 'sha256', 'id');
        $this->assertSame(['ms', $provenance['subtitles']], [$episode->language, hash('sha256', $vtt)]);
        $this->assertStringStartsWith("WEBVTT\nKind: captions\nLanguage: ms\n", $vtt);
        $this->assertSame($episode->master_digest, hash('sha256', $zip->getFromName('master.mp4')), 'the package carries the reviewed master unchanged');
        $meta = json_decode($zip->getFromName('metadata.json'), true);
        $this->assertSame(['platform', 'language', 'visibility', 'caption', 'allow_comments', 'allow_duet', 'allow_stitch', 'ai_generated', 'profile_id', 'sha256'], array_keys($meta));
        $this->assertSame(['tiktok', 'private', $this->profiles['tiktok']], [$meta['platform'], $meta['visibility'], $meta['profile_id']]);
        $this->assertStringContainsString('private', $zip->getFromName('checklist.txt'));
        $zip->close();
        $this->assertSame('exported', DB::table('occurrence_deliveries')->find($tiktok->id)->state);
        $this->assertSame(1, DB::table('studio_events')->where('action', 'delivery.export')->where('target', $tiktok->id)->count());
        $this->assertSame('export_ready', $this->intent('instagram')->state, 'other destinations are independent');
        $instagram = $this->intent('instagram');
        $this->postJson($url($instagram), ['brand_id' => $this->brand->id, 'action' => 'approve', 'digest' => $this->digest($instagram)])->assertOk();
        $zip = new \ZipArchive;
        $this->assertTrue($zip->open($this->get($url($instagram).'/package')->assertOk()->baseResponse->getFile()->getPathname()));
        $meta = json_decode($zip->getFromName('metadata.json'), true);
        $this->assertSame(['instagram', 'private', false], [$meta['platform'], $meta['visibility'], $meta['share_to_feed']]);
        $zip->close();

        // A manual destination never dispatches, and an API destination has no package.
        $key = ['Idempotency-Key' => 'simulate-tiktok-1'];
        $this->postJson($url($tiktok), ['brand_id' => $this->brand->id, 'action' => 'simulate'], $key)->assertStatus(409);
        $youtube = $this->intent('youtube');
        $this->assertSame('awaiting_review', $youtube->state);
        $this->postJson($url($youtube), ['brand_id' => $this->brand->id, 'action' => 'simulate'], ['Idempotency-Key' => 'early-attempt'])->assertStatus(409);
        $this->postJson($url($youtube), ['brand_id' => $this->brand->id, 'action' => 'approve', 'digest' => $this->digest($youtube)])->assertOk();
        $this->get($url($youtube).'/package')->assertStatus(409);
        $this->postJson($url($youtube), ['brand_id' => $this->brand->id, 'action' => 'simulate'])->assertStatus(422);
        $first = $this->postJson($url($youtube), ['brand_id' => $this->brand->id, 'action' => 'simulate'], ['Idempotency-Key' => 'simulate-youtube-1'])->assertOk()->json();
        $this->assertFalse($first['replayed']);
        $this->assertStringStartsWith('fixture-youtube-', $first['receipt']);
        // The response is lost; the retry returns the same receipt and creates nothing new.
        $retry = $this->postJson($url($youtube), ['brand_id' => $this->brand->id, 'action' => 'simulate'], ['Idempotency-Key' => 'simulate-youtube-1'])->assertOk()->json();
        $this->assertSame([$first['receipt'], true], [$retry['receipt'], $retry['replayed']]);
        $row = DB::table('occurrence_deliveries')->find($youtube->id);
        $this->assertSame(['simulated', 1, 'private'], [$row->state, (int) $row->simulated, $row->visibility]);
        $this->assertSame(1, DB::table('occurrence_deliveries')->whereNotNull('receipt')->count());

        // A frozen workspace sends nothing on the second slot.
        $second = $this->intent('youtube', 1);
        $this->postJson($url($second), ['brand_id' => $this->brand->id, 'action' => 'approve', 'digest' => $this->digest($second)])->assertOk();
        Spend::setControls($this->brand->workspace_id, ['spending_frozen' => true]);
        $this->postJson($url($second), ['brand_id' => $this->brand->id, 'action' => 'simulate'], ['Idempotency-Key' => 'simulate-youtube-2'])->assertStatus(409);
        $this->assertNull(DB::table('occurrence_deliveries')->find($second->id)->receipt);

        // Another workspace's brand cannot see these intents at all.
        $foreign = (object) ['id' => (string) Str::uuid(), 'workspace_id' => (string) Str::uuid()];
        foreach ([fn () => EpisodeDelivery::approve($foreign, $youtube->id, $this->digest($youtube)), fn () => EpisodeDelivery::package($foreign, $tiktok->id),
            fn () => EpisodeDelivery::authorize($foreign, $youtube->id)] as $call) {
            try {
                $call();
                $this->fail('foreign access');
            } catch (HttpException $e) {
                $this->assertSame(404, $e->getStatusCode());
            }
        }
    }

    public function test_failed_authorization_blocks_only_that_destination_and_reconnect_recovers(): void
    {
        $tiktokAccount = $this->connectedAccount($this->brand, $this->owner->id, 'tiktok');
        $facebook = $this->manualProfile($this->brand, 'facebook');
        $this->example([['account_id' => $this->youtube], ['account_id' => $tiktokAccount], ['profile_id' => $facebook]]);
        $url = fn ($d) => '/v1/deliveries/'.$d->id;
        $approve = fn ($d) => $this->postJson($url($d), ['brand_id' => $this->brand->id, 'action' => 'approve', 'digest' => $this->digest($d)]);

        // TikTok has no authorized API route in this build: refused and blocked with a reason.
        $tiktok = $this->intent('tiktok');
        $this->assertSame(['api', 'awaiting_review'], [$tiktok->channel, $tiktok->state]);
        $approve($tiktok)->assertStatus(409)->assertJson(['message' => 'This platform has no authorized API route. Use the export package.']);
        $this->assertSame(['blocked', 'This platform has no authorized API route. Use the export package.'], [DB::table('occurrence_deliveries')->find($tiktok->id)->state, DB::table('occurrence_deliveries')->find($tiktok->id)->reason]);

        // A YouTube grant without the upload scope, a missing grant and a disconnected account are each refused.
        $youtube = $this->intent('youtube');
        $grant = DB::table('account_connections')->where('account_id', $this->youtube);
        $grant->update(['scopes' => json_encode(['https://www.googleapis.com/auth/youtube.readonly'])]);
        $approve($youtube)->assertStatus(409)->assertJson(['message' => 'The grant does not include upload permission. Reconnect and allow uploads.']);
        $grant->update(['state' => 'revoked']);
        $approve($youtube)->assertStatus(409)->assertJson(['message' => 'No active grant controls this channel. Reconnect it.']);
        DB::table('social_accounts')->where('id', $this->youtube)->update(['state' => 'disconnected']);
        $approve($youtube)->assertStatus(409)->assertJson(['message' => 'The account is disconnected. Reconnect it; other destinations continue.']);
        $row = DB::table('occurrence_deliveries')->find($youtube->id);
        $this->assertSame(['blocked', null], [$row->state, $row->approval_digest]);
        $this->assertSame(4, DB::table('studio_events')->where('action', 'delivery.approve')->where('result', 'conflict')->count());

        // The manual Facebook destination continues and the other slot is untouched.
        $this->assertSame('export_ready', $this->intent('facebook')->state);
        $approve($this->intent('facebook'))->assertOk();
        $zip = new \ZipArchive;
        $this->assertTrue($zip->open($this->get($url($this->intent('facebook')).'/package')->assertOk()->baseResponse->getFile()->getPathname()));
        $meta = json_decode($zip->getFromName('metadata.json'), true);
        $this->assertSame(['facebook', 'private', 'reels'], [$meta['platform'], $meta['visibility'], $meta['surface']]);
        $zip->close();
        $this->assertSame('awaiting_review', $this->intent('youtube', 1)->state);

        // Reconnecting with the upload scope recovers the blocked intent; nothing else changed.
        DB::table('social_accounts')->where('id', $this->youtube)->update(['state' => 'connected']);
        $grant->update(['state' => 'active', 'scopes' => json_encode(config('studio.publishing.youtube.scopes'))]);
        $approve($youtube)->assertOk()->assertJson(['state' => 'approved']);
        $this->postJson($url($youtube), ['brand_id' => $this->brand->id, 'action' => 'simulate'], ['Idempotency-Key' => 'after-reconnect'])->assertOk();
        $this->assertSame('blocked', DB::table('occurrence_deliveries')->find($tiktok->id)->state);
    }

    public function test_duplicate_and_stale_callbacks_converge_on_one_release(): void
    {
        $this->example();
        $youtube = $this->intent('youtube');
        $this->postJson('/v1/deliveries/'.$youtube->id, ['brand_id' => $this->brand->id, 'action' => 'approve', 'digest' => $this->digest($youtube)])->assertOk();
        $receipt = $this->postJson('/v1/deliveries/'.$youtube->id, ['brand_id' => $this->brand->id, 'action' => 'simulate'], ['Idempotency-Key' => 'simulate-cb'])->json('receipt');
        $send = fn (array $signed) => $this->postJson('/v1/deliveries/'.$youtube->id.'/callback', ['brand_id' => $this->brand->id] + $signed);
        $t = fn (int $minutes) => Carbon::parse('2027-01-06 04:00', 'UTC')->addMinutes($minutes)->toIso8601ZuluString();

        $processing = Destinations::fixtureEvent('youtube', $receipt, 'processing', $t(1));
        $send($processing)->assertOk()->assertJson(['outcome' => 'applied', 'state' => 'simulated', 'provider_state' => 'processing']);
        $send($processing)->assertOk()->assertJson(['outcome' => 'duplicate']);
        $tampered = $processing;
        $tampered['event']['visibility'] = 'public';
        $send($tampered)->assertForbidden();
        $reused = Destinations::fixtureEvent('youtube', $receipt, 'published', $t(2), eventId: $processing['event']['event_id']);
        $send($reused)->assertStatus(409);
        $send(Destinations::fixtureEvent('youtube', 'fixture-youtube-'.str_repeat('0', 64), 'published', $t(2)))->assertStatus(409);

        $published = Destinations::fixtureEvent('youtube', $receipt, 'published', $t(3));
        $send($published)->assertOk()->assertJson(['outcome' => 'applied', 'provider_state' => 'published']);
        $send($published)->assertOk()->assertJson(['outcome' => 'duplicate', 'provider_state' => 'published']);
        $send(Destinations::fixtureEvent('youtube', $receipt, 'processing', $t(2)))->assertOk()->assertJson(['outcome' => 'stale', 'provider_state' => 'published']);
        $send(Destinations::fixtureEvent('youtube', $receipt, 'failed', $t(5)))->assertOk()->assertJson(['outcome' => 'stale', 'provider_state' => 'published']);
        $row = DB::table('occurrence_deliveries')->find($youtube->id);
        $this->assertSame(['simulated', 'published', 'private', $receipt], [$row->state, $row->provider_state, $row->visibility, $row->receipt]);
        $this->assertSame(['applied' => 2, 'stale' => 2], DB::table('delivery_callbacks')->get()->countBy('outcome')->sortKeys()->all());
        $this->assertSame(1, DB::table('occurrence_deliveries')->whereNotNull('receipt')->count(), 'one release, however many callbacks');

        // A confirmed simulated release makes YouTube simulated-ready only; real stays not ready.
        $this->assertSame(['ready', 'not_ready'], [
            DB::table('delivery_readiness')->where('platform', 'youtube')->where('mode', 'simulated')->value('state'),
            DB::table('delivery_readiness')->where('platform', 'youtube')->where('mode', 'real')->value('state'),
        ]);
        $this->assertSame('available', DB::table('delivery_readiness')->where('platform', 'tiktok')->where('mode', 'simulated')->value('state'));

        // A wider visibility than the private approval holds the intent for review.
        $second = $this->intent('youtube', 1);
        $this->postJson('/v1/deliveries/'.$second->id, ['brand_id' => $this->brand->id, 'action' => 'approve', 'digest' => $this->digest($second)])->assertOk();
        $other = $this->postJson('/v1/deliveries/'.$second->id, ['brand_id' => $this->brand->id, 'action' => 'simulate'], ['Idempotency-Key' => 'simulate-cb-2'])->json('receipt');
        $this->postJson('/v1/deliveries/'.$second->id.'/callback', ['brand_id' => $this->brand->id] + Destinations::fixtureEvent('youtube', $other, 'published', $t(500), 'public'))
            ->assertOk()->assertJson(['outcome' => 'held', 'state' => 'needs_review']);
        $this->assertStringContainsString('public visibility', DB::table('occurrence_deliveries')->find($second->id)->reason);
        $this->assertSame(2, DB::table('studio_events')->where('action', 'delivery.callback')->where('result', 'duplicate')->count());
    }
}
