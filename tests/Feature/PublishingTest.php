<?php

namespace Tests\Feature;

use App\Providers\FakeYouTube\Server;
use App\Services\Publications;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\Client\Request;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\Crypt;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Str;
use Illuminate\Testing\TestResponse;
use Tests\TestCase;

/** P5.04 and P5.05 against the deterministic fake YouTube server. Simulated only. */
class PublishingTest extends TestCase
{
    use DeliveryFixture, RefreshDatabase;

    private string $account;

    protected function setUp(): void
    {
        parent::setUp();
        $this->setUpDelivery();
        $this->account = $this->connect();
    }

    protected function tearDown(): void
    {
        $this->tearDownDelivery();
        parent::tearDown();
    }

    private function approved(array $data = []): string
    {
        $id = $this->release(['route' => 'youtube', 'account_id' => $this->account, ...$data]);
        $this->approve($id)->assertOk();

        return $id;
    }

    private function submit(string $id): TestResponse
    {
        return $this->postJson("/v1/publications/$id/submit", ['brand_id' => $this->brand->id]);
    }

    private function reconcile(string $id): TestResponse
    {
        return $this->postJson("/v1/publications/$id/reconcile", ['brand_id' => $this->brand->id])->assertOk();
    }

    public function test_private_test_is_submitted_once_with_a_durable_key_and_processing_is_checked(): void
    {
        $id = $this->approved();
        // Posting is off by default, and the global pause stops it as well.
        $this->submit($id)->assertJsonValidationErrors('submit');
        config(['studio.publishing.youtube.api_enabled' => true, 'studio.outbound_paused' => true]);
        $this->submit($id)->assertJsonValidationErrors('submit');
        config(['studio.outbound_paused' => false]);
        $this->assertSame(0, DB::table('publication_attempts')->count());

        $result = $this->submit($id)->assertStatus(202)->assertJson(['state' => 'processing'])->json();
        $attempt = DB::table('publication_attempts')->sole();
        $video = Server::videos()[0];
        $this->assertSame([1, 'accepted', $result['external_id'], 'upload_response'], [$attempt->ordinal, $attempt->state, $attempt->external_id, $attempt->evidence]);
        $this->assertStringStartsWith('https://upload.youtube.invalid/', Crypt::decryptString($attempt->upload_session));
        $this->assertStringNotContainsString('upload_id', $attempt->upload_session);
        // The exact approved bytes and metadata were sent.
        $this->assertSame([$this->digest, 'private', false, true], [$video['sha256'], $video['requested'], $video['made_for_kids'], $video['synthetic']]);
        $this->assertContains(Publications::tag(DB::table('publications')->find($id)), $video['tags']);
        Http::assertSent(fn (Request $r) => $r->method() === 'POST' && str_contains($r->url(), 'uploadType=resumable') && $r['status']['privacyStatus'] === 'private');

        // Repeated submits replay the same release. Nothing else is uploaded.
        $this->submit($id)->assertOk()->assertJson(['replayed' => true, 'state' => 'processing']);
        $this->assertSame(1, DB::table('publication_attempts')->count());

        // Processing is checked before availability is claimed, then the actual visibility is recorded.
        $this->reconcile($id)->assertJson(['state' => 'processing', 'changed' => false]);
        $this->reconcile($id)->assertJson(['state' => 'confirmed', 'visibility' => 'private']);
        $row = DB::table('publications')->find($id);
        $this->assertSame(['confirmed', 'succeeded', 'private', 'api_status', $result['external_id']],
            [$row->state, $row->processing, $row->actual_visibility, $row->verification, $row->external_id]);
        $this->assertNotNull($row->published_at);
        $this->reconcile($id)->assertJson(['state' => 'confirmed', 'changed' => false]);
        $this->submit($id)->assertOk()->assertJson(['replayed' => true]);
        $this->assertCount(1, Server::videos());
        $this->assertSame(1, DB::table('studio_events')->where('action', 'release.submit')->where('result', 'success')->count());
        $this->assertSame(2, DB::table('studio_events')->where('action', 'release.submit')->where('result', 'duplicate')->count());
    }

    public function test_lost_response_is_reconciled_from_provider_evidence_and_a_retry_cannot_post_again(): void
    {
        config(['studio.publishing.youtube.api_enabled' => true, 'studio.publishing.youtube.public_allowed' => true]);
        $id = $this->approved(['privacy' => 'public']);
        Server::scenario('lost_response');
        $this->submit($id)->assertStatus(202)->assertJson(['state' => 'unknown', 'error' => 'unknown']);
        $this->assertCount(1, Server::videos());
        $this->assertDatabaseHas('publication_attempts', ['state' => 'unknown', 'error_code' => 'unknown']);

        // No retry while the outcome is unknown.
        $this->submit($id)->assertConflict();
        $this->approve($id)->assertConflict();
        $this->patchJson("/v1/publications/$id", ['brand_id' => $this->brand->id, 'metadata_revision' => 1, 'title' => 'x', 'description' => '',
            'audience' => 'not_made_for_kids', 'privacy' => 'public', 'disclosure' => 'none', 'disclosure_notes' => 'n'])->assertConflict();
        $this->postJson("/v1/publications/$id/cancel", ['brand_id' => $this->brand->id])->assertConflict();

        // The session status query finds the upload, so the release binds to that one video.
        $this->reconcile($id)->assertJson(['state' => 'processing', 'evidence' => 'session_status']);
        $row = DB::table('publications')->find($id);
        $this->assertSame(Server::videos()[0]['id'], $row->external_id);
        $this->assertSame(1, DB::table('publication_attempts')->count());
        $this->submit($id)->assertOk()->assertJson(['replayed' => true]);
        $this->reconcile($id);
        $this->reconcile($id)->assertJson(['state' => 'confirmed', 'visibility' => 'public']);
        $this->assertCount(1, Server::videos());
        $this->assertSame(1, collect(Server::videos())->where('privacy', 'public')->count());
    }

    public function test_lost_session_falls_back_to_owned_uploads_and_inconclusive_evidence_holds(): void
    {
        config(['studio.publishing.youtube.api_enabled' => true]);
        $found = $this->approved();
        Server::scenario('lost_response');
        $this->submit($found)->assertJson(['state' => 'unknown']);
        // The provider no longer knows the session; the tagged upload on the channel is the evidence.
        foreach (DB::table('publication_attempts')->get() as $attempt) {
            Cache::forget('fake-youtube:session:'.substr(Crypt::decryptString($attempt->upload_session), -24));
        }
        $this->reconcile($found)->assertJson(['state' => 'processing', 'evidence' => 'owned_uploads']);

        // A second intent whose session vanished and which left no tagged upload stays on hold.
        $missing = $this->approved();
        DB::table('publications')->where('id', $missing)->update(['state' => 'unknown']);
        DB::table('publication_attempts')->insert(['id' => (string) Str::uuid(), 'publication_id' => $missing, 'ordinal' => 1, 'state' => 'unknown',
            'approval_digest' => str_repeat('a', 64), 'upload_session' => Crypt::encryptString('https://upload.youtube.invalid/upload/youtube/v3/videos?upload_id=gone'),
            'trace_id' => (string) Str::uuid(), 'created_at' => now(), 'updated_at' => now()]);
        $this->reconcile($missing)->assertJson(['state' => 'unknown', 'evidence' => 'inconclusive']);
        $this->submit($missing)->assertConflict();
        $this->assertCount(1, Server::videos());

        // A worker that died after reserving, before storing a session, cannot have sent bytes.
        $crashed = $this->approved();
        DB::table('publications')->where('id', $crashed)->update(['state' => 'submitting', 'updated_at' => now()]);
        DB::table('publication_attempts')->insert(['id' => (string) Str::uuid(), 'publication_id' => $crashed, 'ordinal' => 1, 'state' => 'submitting',
            'approval_digest' => str_repeat('a', 64), 'trace_id' => (string) Str::uuid(), 'created_at' => now(), 'updated_at' => now()]);
        $this->reconcile($crashed)->assertJson(['state' => 'submitting', 'changed' => false]);
        $this->submit($crashed)->assertOk()->assertJson(['replayed' => true]);
        $this->travel(config('studio.publishing.stale_submit_seconds') + 1)->seconds();
        $this->reconcile($crashed)->assertJson(['state' => 'failed', 'evidence' => 'no_session']);
        $this->submit($crashed)->assertStatus(202)->assertJson(['state' => 'processing']);
        $this->assertSame([1 => 'not_accepted', 2 => 'accepted'], DB::table('publication_attempts')->where('publication_id', $crashed)->pluck('state', 'ordinal')->all());
        $this->assertCount(2, Server::videos());
    }

    public function test_simulated_revocation_quota_private_only_invalidation_and_duplicates(): void
    {
        config(['studio.publishing.youtube.api_enabled' => true, 'studio.publishing.youtube.public_allowed' => true]);

        // Quota exhausted before acceptance: the attempt fails, nothing exists remotely, a later retry is safe.
        $quota = $this->approved();
        Server::scenario('quota');
        $this->submit($quota)->assertJson(['state' => 'failed', 'error' => 'quota']);
        $this->assertSame([], Server::videos());
        Server::scenario(null);
        $this->submit($quota)->assertStatus(202)->assertJson(['state' => 'processing']);
        $this->assertSame([1 => 'failed', 2 => 'accepted'], DB::table('publication_attempts')->where('publication_id', $quota)->pluck('state', 'ordinal')->all());

        // A public request that YouTube keeps private is recorded as restricted, never auto-promoted.
        $public = $this->approved(['privacy' => 'public']);
        Server::scenario('private_only');
        $this->submit($public)->assertJson(['state' => 'processing']);
        $this->reconcile($public);
        $this->reconcile($public)->assertJson(['state' => 'restricted', 'visibility' => 'private']);
        $row = DB::table('publications')->find($public);
        $this->assertSame(['restricted', 'private', 'public'], [$row->state, $row->actual_visibility, $row->privacy]);
        $this->assertStringContainsString('new owner decision', $row->hold_reason);
        $this->approve($public)->assertConflict();
        Server::scenario(null);

        // An edit after approval invalidates the decision before anything is sent.
        $edited = $this->approved();
        DB::table('publications')->where('id', $edited)->update(['title' => 'Changed behind the approval']);
        $this->submit($edited)->assertConflict();
        $this->assertDatabaseHas('publications', ['id' => $edited, 'state' => 'draft', 'hold_reason' => 'Approved details changed']);

        // Duplicate notices: a repeated acceptance and repeated checks change nothing.
        $accept = new \ReflectionMethod(Publications::class, 'accept');
        $attempt = DB::table('publication_attempts')->where('publication_id', $quota)->where('state', 'accepted')->sole();
        $this->assertFalse($accept->invoke(null, $quota, $attempt->id, ['id' => 'ZZZZZZZZZZZ'], 'duplicate'));
        $this->assertSame($attempt->external_id, DB::table('publications')->find($quota)->external_id);

        // Revoked access: the refresh is refused, the grant is wiped and every unsent release is held.
        $revoked = $this->approved();
        $waiting = $this->approved();
        $this->travel(2)->hours();
        Server::scenario('revoked');
        $this->submit($revoked)->assertJson(['state' => 'held', 'error' => 'revoked']);
        $this->assertDatabaseHas('account_connections', ['account_id' => $this->account, 'state' => 'revoked', 'access_token' => null, 'revocation' => 'provider_revoked']);
        $this->assertDatabaseHas('social_accounts', ['id' => $this->account, 'state' => 'reconnect_required']);
        $this->assertDatabaseHas('publications', ['id' => $waiting, 'state' => 'held', 'approval_digest' => null]);
        $this->submit($waiting)->assertConflict();
        $this->reconcile($quota)->assertJson(['error' => 'revoked', 'changed' => false]);
        $this->assertSame(2, count(Server::videos()));
        $this->assertSame(0, DB::table('publications')->where('state', 'confirmed')->count());
    }
}
