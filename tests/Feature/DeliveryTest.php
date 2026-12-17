<?php

namespace Tests\Feature;

use App\Providers\FakeYouTube\Server;
use App\Services\OwnerProvisioner;
use App\Services\Publications;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Http;
use Tests\TestCase;

class DeliveryTest extends TestCase
{
    use DeliveryFixture, RefreshDatabase;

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

    public function test_manual_handoff_packages_the_verified_master_and_records_the_owner_upload(): void
    {
        $base = ['brand_id' => $this->brand->id, 'cut_id' => $this->cut, 'route' => 'manual', 'request_key' => 'handoff-1', 'title' => 'Oyen flips roti',
            'description' => 'Original animation.', 'audience' => 'not_made_for_kids', 'privacy' => 'private', 'disclosure' => 'synthetic', 'disclosure_notes' => 'Animated.'];
        $url = "/v1/projects/$this->project/publications";
        $this->postJson($url, [...$base, 'privacy' => 'public'])->assertUnprocessable()->assertJsonValidationErrors('privacy');
        $this->postJson($url, [...$base, 'title' => '<script>'])->assertUnprocessable()->assertJsonValidationErrors('title');
        $id = $this->postJson($url, $base)->assertCreated()->json('id');
        $this->postJson($url, $base)->assertOk()->assertJson(['id' => $id, 'replayed' => true]);
        $this->postJson($url, [...$base, 'title' => 'Changed'])->assertConflict();

        // The package needs an approval bound to the exact digest and metadata revision.
        $this->get("/v1/publications/$id/package")->assertConflict();
        $this->patchJson("/v1/publications/$id", [...$base, 'metadata_revision' => 1, 'title' => 'Oyen flips roti canai'])->assertOk()->assertJson(['metadata_revision' => 2]);
        $this->postJson("/v1/publications/$id/approve", ['brand_id' => $this->brand->id, 'metadata_revision' => 1, 'master_digest' => $this->digest, 'rights' => true])
            ->assertUnprocessable()->assertJsonValidationErrors('metadata_revision');
        $this->postJson("/v1/publications/$id/approve", ['brand_id' => $this->brand->id, 'metadata_revision' => 2, 'master_digest' => $this->digest])->assertUnprocessable();
        $this->approve($id)->assertOk()->assertJson(['state' => 'approved']);

        $download = $this->get("/v1/publications/$id/package")->assertOk()->assertHeader('Cache-Control', 'no-store, private');
        $zip = new \ZipArchive;
        $zip->open($download->baseResponse->getFile()->getPathname());
        $this->assertSame($this->digest, hash('sha256', $zip->getFromName('master.mp4')));
        $this->assertNotFalse($zip->getFromName('cover.png'));
        $meta = json_decode($zip->getFromName('metadata.json'), true);
        $this->assertSame(['Oyen flips roti canai', 'not_made_for_kids', 'private', 'synthetic', 'Animated.', 2],
            [$meta['title'], $meta['audience'], $meta['visibility'], $meta['disclosure'], $meta['disclosure_notes'], $meta['metadata_revision']]);
        foreach (Publications::HANDOFF as $item) {
            $this->assertStringContainsString("[ ] $item", $zip->getFromName('checklist.txt'));
        }
        $zip->close();
        unlink($download->baseResponse->getFile()->getPathname());
        $this->assertDatabaseHas('publications', ['id' => $id, 'state' => 'handed_off']);
        unlink($this->get("/v1/publications/$id/package")->assertOk()->baseResponse->getFile()->getPathname());
        $this->assertSame(1, DB::table('studio_events')->where('action', 'release.handoff')->where('result', 'success')->count());
        $this->assertSame(1, DB::table('studio_events')->where('action', 'release.handoff')->where('result', 'duplicate')->count());
        $this->patchJson("/v1/publications/$id", [...$base, 'metadata_revision' => 2])->assertConflict();

        // The owner reports what was actually published. Each fact is stored separately.
        $record = ['brand_id' => $this->brand->id, 'url' => 'https://youtube.com/shorts/AbCdEfGhIj0', 'channel_id' => 'UCownerChannel0000000001',
            'video_id' => 'AbCdEfGhIj0', 'visibility' => 'private', 'published_at' => now()->toIso8601String(), 'verification' => 'owner_checked_studio',
            'checklist' => Publications::HANDOFF];
        $this->postJson("/v1/publications/$id/confirm", [...$record, 'url' => 'https://example.com/AbCdEfGhIj0'])->assertJsonValidationErrors('url');
        $this->postJson("/v1/publications/$id/confirm", [...$record, 'video_id' => 'ZZZZZZZZZZZ'])->assertJsonValidationErrors('url');
        $this->postJson("/v1/publications/$id/confirm", [...$record, 'checklist' => array_slice(Publications::HANDOFF, 1)])->assertJsonValidationErrors('checklist');
        $this->postJson("/v1/publications/$id/confirm", [...$record, 'published_at' => now()->subDay()->toIso8601String()])->assertJsonValidationErrors('published_at');
        $this->postJson("/v1/publications/$id/confirm", $record)->assertOk()->assertJson(['state' => 'confirmed']);
        $row = DB::table('publications')->find($id);
        $this->assertSame(['AbCdEfGhIj0', 'UCownerChannel0000000001', 'https://youtube.com/shorts/AbCdEfGhIj0', 'private', 'owner_checked_studio'],
            [$row->external_id, $row->external_channel, $row->external_url, $row->actual_visibility, $row->verification]);
        $this->assertNotNull($row->published_at);
        $this->assertNotNull($row->confirmed_at);
        $this->postJson("/v1/publications/$id/confirm", $record)->assertConflict();

        // A second release of the same video is refused; the master stays untouched.
        $other = $this->release();
        $this->approve($other)->assertOk();
        unlink($this->get("/v1/publications/$other/package")->assertOk()->baseResponse->getFile()->getPathname());
        $this->postJson("/v1/publications/$other/confirm", $record)->assertJsonValidationErrors('video_id');
        $this->assertSame($this->digest, json_decode(DB::table('fixture_cuts')->find($this->cut)->manifest, true)['master']['sha256']);
        $this->assertSame(0, count(Server::videos()));
        Http::assertNothingSent();

        $this->get("/projects/$this->project")->assertInertia(fn ($page) => $page->where('delivery.publications', fn ($list) => collect($list)
            ->contains(fn ($p) => $p['id'] === $id && $p['state'] === 'confirmed' && $p['external_id'] === 'AbCdEfGhIj0' && ! isset($p['approval_digest']))));
        $this->actingAs(OwnerProvisioner::create('Other', 'other@example.test', 'fixture-password'))->flushSession();
        $this->get("/v1/publications/$id/package")->assertNotFound();
        $this->postJson("/v1/publications/$id/cancel", [])->assertNotFound();
        $this->postJson("/v1/projects/$this->project/publications", [...$base, 'request_key' => 'foreign', 'brand_id' => DB::table('brands')->where('id', '!=', $this->brand->id)->value('id')])->assertNotFound();
    }

    public function test_approval_is_bound_to_digest_metadata_account_audience_and_window(): void
    {
        config(['studio.publishing.youtube.api_enabled' => true]);
        $account = $this->connect();
        $manual = $this->release();
        $api = $this->release(['route' => 'youtube', 'account_id' => $account, 'window_end' => now()->addHours(2)->toIso8601String()]);
        $this->assertNotSame($manual, $api);
        $this->approve($api)->assertOk();
        $row = DB::table('publications')->find($api);
        $this->assertSame(Publications::binding($row), $row->approval_digest);
        $this->assertNull(Publications::invalid($row));
        // The window bounds the approval's lifetime.
        $this->assertSame(now()->addHours(2)->format('Y-m-d H:i'), substr($row->approval_expires_at, 0, 16));

        // Each bound field changes the digest.
        foreach (['audience' => 'made_for_kids', 'privacy' => 'unlisted', 'disclosure' => 'none', 'title' => 'Other', 'account_id' => $manual, 'master_digest' => str_repeat('0', 64), 'metadata_revision' => 9] as $field => $value) {
            $this->assertNotSame($row->approval_digest, Publications::binding((object) [...(array) $row, $field => $value]), $field);
        }

        // An edit withdraws the decision and starts a new metadata revision.
        $this->patchJson("/v1/publications/$api", ['brand_id' => $this->brand->id, 'metadata_revision' => 1, 'title' => 'Edited', 'description' => '',
            'audience' => 'not_made_for_kids', 'privacy' => 'private', 'disclosure' => 'synthetic', 'disclosure_notes' => 'Animated.', 'window_end' => $row->window_end])->assertOk();
        $this->assertDatabaseHas('publications', ['id' => $api, 'state' => 'draft', 'approval_digest' => null, 'metadata_revision' => 2]);
        $this->postJson("/v1/publications/$api/submit", ['brand_id' => $this->brand->id])->assertConflict();

        // Expiry invalidates at submit time, before anything is sent.
        $this->approve($api)->assertOk();
        $this->travel(3)->hours();
        $this->postJson("/v1/publications/$api/submit", ['brand_id' => $this->brand->id])->assertConflict();
        $this->assertDatabaseHas('publications', ['id' => $api, 'state' => 'draft', 'hold_reason' => 'The approved window closed']);
        $this->approve($api)->assertUnprocessable()->assertJsonValidationErrors('window_end');
        $this->travelBack();

        // A tampered stored decision no longer matches its binding.
        $this->patchJson("/v1/publications/$api", ['brand_id' => $this->brand->id, 'metadata_revision' => 2, 'title' => 'Edited', 'description' => '',
            'audience' => 'not_made_for_kids', 'privacy' => 'private', 'disclosure' => 'synthetic', 'disclosure_notes' => 'Animated.', 'window_end' => null])->assertOk();
        $this->approve($api)->assertOk();
        DB::table('publications')->where('id', $api)->update(['audience' => 'made_for_kids']);
        $this->assertSame('Approved details changed', Publications::invalid(DB::table('publications')->find($api)));
        DB::table('publications')->where('id', $api)->update(['audience' => 'not_made_for_kids']);

        // A repaired master supersedes the cut and withdraws approvals that depended on it.
        $this->approve($manual)->assertOk();
        DB::table('fixture_cuts')->where('id', $this->cut)->update(['state' => 'superseded']);
        Publications::invalidateCut($this->cut);
        foreach ([$manual, $api] as $id) {
            $this->assertDatabaseHas('publications', ['id' => $id, 'state' => 'held', 'approval_digest' => null, 'hold_reason' => 'The master changed after approval']);
        }
        $this->get("/v1/publications/$manual/package")->assertConflict();
        $this->postJson("/v1/publications/$api/submit", ['brand_id' => $this->brand->id])->assertConflict();
        $this->postJson("/v1/projects/$this->project/publications", ['brand_id' => $this->brand->id, 'cut_id' => $this->cut, 'route' => 'manual', 'request_key' => 'stale',
            'title' => 'x', 'description' => '', 'audience' => 'not_made_for_kids', 'privacy' => 'private', 'disclosure' => 'none', 'disclosure_notes' => 'n'])->assertJsonValidationErrors('cut_id');
        $this->assertSame(0, DB::table('publication_attempts')->count());
        $this->assertSame(0, count(Server::videos()));
        $this->assertSame(3, DB::table('studio_events')->where('action', 'release.submit')->where('result', 'conflict')->count());
    }
}
