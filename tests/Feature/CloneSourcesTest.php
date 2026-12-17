<?php

namespace Tests\Feature;

use App\Jobs\References\AnalyzeClone;
use App\Services\OwnerProvisioner;
use App\Services\References\Catalog;
use App\Services\References\ReferenceDenied;
use App\Services\RemoteReference;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\Client\Request as Sent;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Str;
use Symfony\Component\Process\Process;
use Tests\TestCase;

/** PLAN2-03: source adapters, authorized retrieval through a fake transport and refusal paths. */
class CloneSourcesTest extends TestCase
{
    use RefreshDatabase;

    private array $data;

    private array $scope;

    protected function setUp(): void
    {
        parent::setUp();
        $this->withoutVite();
        Storage::fake('local');
        $this->actingAs(OwnerProvisioner::create('Owner', 'owner@example.test', 'fixture-password'));
        $this->scope = ['brand_id' => DB::table('brands')->sole()->id];
        $this->data = $this->scope + ['authorized' => true, 'mode' => 'formula', 'style' => 'auto', 'language' => 'auto', 'permission' => ['basis' => 'owner', 'expires_on' => today()->addDays(3)->toDateString(), 'allow_external_analysis' => false], 'planner' => ['kind' => 'manual']];
        $this->withHeaders(['Accept' => 'application/json']);
    }

    private function clip(string $size = '48x64', int $seconds = 2, string $name = 'clip.mp4'): string
    {
        $path = Storage::disk('local')->path($name);
        (new Process(['ffmpeg', '-loglevel', 'error', '-y', '-f', 'lavfi', '-i', "color=s=$size:r=10:d=$seconds", '-c:v', 'libx264', '-preset', 'ultrafast', '-movflags', '+faststart', $path]))->setTimeout(60)->mustRun();

        return $path;
    }

    private function submit(array $extra)
    {
        return $this->withHeader('Idempotency-Key', (string) Str::uuid())->post('/v1/clone', [...$this->data, ...$extra]);
    }

    private function work(string $statusUrl): array
    {
        (new AnalyzeClone(basename($statusUrl), 1))->handle(new RemoteReference(fn () => ['93.184.216.34']));

        return $this->getJson($statusUrl.'?'.http_build_query($this->scope))->json();
    }

    public function test_adapters_recognize_each_source_without_fetching(): void
    {
        Http::fake();
        $cases = [
            'https://www.youtube.com/watch?v=abcdefghijk&si=track' => ['YouTube', 'YouTube', 'https://youtube.com/watch?v=abcdefghijk'],
            'https://youtu.be/abcdefghijk?t=3' => ['YouTube', 'YouTube', 'https://youtube.com/watch?v=abcdefghijk'],
            'https://m.youtube.com/shorts/abcdefghijk' => ['YouTube', 'YouTube Shorts', 'https://youtube.com/shorts/abcdefghijk'],
            'https://www.tiktok.com/@creator.one/video/7300000000000000001?lang=en' => ['TikTok', 'TikTok', 'https://tiktok.com/@creator.one/video/7300000000000000001'],
            'https://vm.tiktok.com/ZMabc123/' => ['TikTok', 'TikTok', 'https://vm.tiktok.com/ZMabc123'],
            'https://www.instagram.com/reel/Cabc_123/?igsh=x' => ['Instagram', 'Instagram Reels', 'https://instagram.com/reel/Cabc_123'],
            'https://instagram.com/reels/Cabc_123' => ['Instagram', 'Instagram Reels', 'https://instagram.com/reel/Cabc_123'],
            'https://www.facebook.com/reel/1234567890' => ['Facebook', 'Facebook Reels', 'https://facebook.com/reel/1234567890'],
            'https://fb.watch/abcDEF12/' => ['Facebook', 'Facebook Reels', 'https://fb.watch/abcDEF12'],
            'https://media.example.invalid/owned.mp4#t=1' => ['Other', 'Direct HTTPS', 'https://media.example.invalid/owned.mp4'],
        ];
        foreach ($cases as $url => [$platform, $kind, $canonical]) {
            $found = Catalog::detect($url);
            $this->assertSame([$platform, $kind, $canonical], [$found['platform'], $found['kind'], $found['canonical']], $url);
            $this->assertSame($platform !== 'Other', $found['social']);
        }
        foreach (['http://youtube.com/watch?v=abcdefghijk', 'https://user@youtube.com/shorts/abcdefg', 'https://youtube.com:8443/shorts/abcdefg', 'https://10.0.0.1/a.mp4',
            'https://instagram.com/p/Cabc123', 'https://youtube.com/@channel', 'https://facebook.com/watch?v=123456', 'https://tiktok.com/@creator', 'https://media.example.invalid/'] as $bad) {
            try {
                Catalog::detect($bad);
                $this->fail("Recognized $bad");
            } catch (ReferenceDenied $e) {
                $this->assertSame('unsupported_source', $e->reason, $bad);
            }
        }
        $local = Catalog::local(new UploadedFile($this->clip(), 'My <clip>.mp4', 'video/mp4', null, true));
        $this->assertSame(['platform' => 'Other', 'kind' => 'Local MP4', 'title' => 'My clip'], $local);
        Http::assertNothingSent();
    }

    public function test_one_authorized_fixture_per_source_direct_https_and_local_mp4(): void
    {
        $bytes = file_get_contents($this->clip());
        $exports = [
            'https://youtube.com/watch?v=abcdefghijk' => 'youtube', 'https://youtube.com/shorts/shortsid01' => 'shorts',
            'https://tiktok.com/@creator/video/7300000000000000001' => 'tiktok', 'https://instagram.com/reel/Creel01' => 'instagram',
            'https://facebook.com/reel/1234567890' => 'facebook',
        ];
        config(['studio.research.clone_remote' => true, 'studio.outbound_paused' => false, 'studio.research.remote_hosts' => ['media.example.invalid'],
            'studio.research.approved_exports' => array_map(fn ($name) => "https://media.example.invalid/$name.mp4", $exports)]);
        Http::fake(['media.example.invalid/*' => fn () => Http::response($bytes, 200, ['Content-Type' => 'video/mp4'])]);
        $links = ['https://www.youtube.com/watch?v=abcdefghijk&si=x' => 'YouTube', 'https://youtube.com/shorts/shortsid01' => 'YouTube Shorts',
            'https://www.tiktok.com/@creator/video/7300000000000000001' => 'TikTok', 'https://www.instagram.com/reel/Creel01/' => 'Instagram Reels',
            'https://www.facebook.com/reel/1234567890' => 'Facebook Reels', 'https://media.example.invalid/direct.mp4' => 'Direct HTTPS'];
        foreach ($links as $url => $kind) {
            $accepted = $this->submit(['url' => $url])->assertAccepted()->assertJsonPath('kind', $kind)->assertJsonPath('state', 'queued')->json();
            $status = $this->work($accepted['status_url']);
            $this->assertSame(['needs_input', 'analyze'], [$status['state'], $status['stage']], $url);
        }
        $local = $this->submit(['clip' => new UploadedFile($this->clip(), 'owned.mp4', 'video/mp4', null, true)])->assertAccepted()->assertJsonPath('kind', 'Local MP4')->json('status_url');
        $this->assertSame('needs_input', $this->work($local)['state']);

        // Exactly one fetch per remote source, each to its approved export. The local upload fetched nothing.
        Http::assertSentCount(6);
        $sent = collect(Http::recorded())->map(fn ($pair) => $pair[0]->url())->sort()->values()->all();
        $this->assertSame(['direct', 'facebook', 'instagram', 'shorts', 'tiktok', 'youtube'], array_map(fn ($u) => basename($u, '.mp4'), $sent));
        $this->assertSame(7, DB::table('research_sources')->whereNotNull('digest')->count());
        $this->assertSame(7, DB::table('source_permissions')->whereNotNull('source_id')->count());
        $this->assertSame(['Facebook', 'Instagram', 'Other', 'TikTok', 'YouTube'], DB::table('research_sources')->distinct()->orderBy('platform')->pluck('platform')->all());
    }

    public function test_blocked_redirects_fail_safely_and_production_rejects_reserved_hosts(): void
    {
        config(['studio.research.clone_remote' => true, 'studio.outbound_paused' => false, 'studio.research.remote_hosts' => ['media.example.invalid']]);
        Http::fake([
            'media.example.invalid/away.mp4' => Http::response('', 302, ['Location' => 'https://unlisted.example.invalid/x.mp4']),
            'media.example.invalid/inside.mp4' => Http::response('', 302, ['Location' => 'https://localhost/x.mp4']),
            'media.example.invalid/plain.mp4' => Http::response('', 302, ['Location' => 'http://media.example.invalid/x.mp4']),
        ]);
        foreach (['away', 'inside', 'plain'] as $name) {
            $status = $this->work($this->submit(['url' => "https://media.example.invalid/$name.mp4"])->assertAccepted()->json('status_url'));
            $this->assertSame(['failed', 'retrieve', 'blocked_host'], [$status['state'], $status['stage'], $status['error_code']], $name);
            $this->assertSame(['retry', 'cancel'], $status['actions']);
        }
        Http::assertSentCount(3);
        Http::assertNotSent(fn (Sent $r) => ! str_starts_with($r->url(), 'https://media.example.invalid/'));
        $this->assertDatabaseCount('research_sources', 0);

        $accepted = $this->submit(['url' => 'https://media.example.invalid/owned.mp4'])->assertAccepted()->json('status_url');
        $this->app['env'] = 'production';
        $status = $this->work($accepted);
        $this->app['env'] = 'testing';
        $this->assertSame('blocked_host', $status['error_code']);
        Http::assertSentCount(3);
    }

    public function test_unsupported_social_access_offers_upload_or_bookmark_and_a_bookmark_never_completes_analysis(): void
    {
        Http::fake();
        $offers = $this->submit(['url' => 'https://www.tiktok.com/@creator/video/7300000000000000001'])->assertUnprocessable()
            ->assertJsonPath('code', 'remote_disabled')->assertJsonPath('offers', ['upload', 'bookmark'])->json();
        $this->assertSame('https://tiktok.com/@creator/video/7300000000000000001', $offers['reference']['canonical']);
        config(['studio.research.clone_remote' => true, 'studio.research.remote_hosts' => ['media.example.invalid']]);
        $this->submit(['url' => 'https://www.tiktok.com/@creator/video/7300000000000000001'])->assertUnprocessable()
            ->assertJsonPath('code', 'unsupported_source')->assertJsonPath('offers', ['upload', 'bookmark']);
        $this->submit(['url' => 'https://instagram.com/p/Cphoto1'])->assertUnprocessable()->assertJsonPath('code', 'unsupported_source')->assertJsonPath('offers', ['upload', 'bookmark']);
        $this->submit(['url' => 'https://unlisted.example.invalid/a.mp4'])->assertAccepted();
        $this->assertDatabaseCount('clone_requests', 1);
        Http::assertNothingSent();

        // The offered bookmark is attribution only. It cannot be analyzed or turned into evidence.
        $bookmark = $this->postJson('/v1/research', $this->scope + ['title' => 'TikTok reference', 'platform' => 'TikTok', 'method' => 'bookmark',
            'url' => $offers['reference']['canonical'], 'purpose' => 'attribution', 'provenance' => 'Clone attribution bookmark',
            'observed_on' => today()->toDateString(), 'expires_on' => today()->addDays(30)->toDateString()])->assertCreated()->json('id');
        $this->postJson("/v1/research/$bookmark/analyses", $this->scope + ['narrative' => ['premise' => 'p', 'character' => 'c', 'action' => 'a', 'location' => 'l', 'payoff' => 'x']])
            ->assertUnprocessable();
        $this->postJson('/v1/research', $this->scope + ['title' => 'Bookmark', 'platform' => 'TikTok', 'method' => 'bookmark', 'url' => $offers['reference']['canonical'],
            'purpose' => 'analysis', 'provenance' => 'x', 'observed_on' => today()->toDateString(), 'expires_on' => today()->addDays(3)->toDateString(),
            'clip' => new UploadedFile($this->clip(), 'x.mp4', 'video/mp4', null, true)])->assertUnprocessable();
        $this->assertDatabaseCount('reference_analyses', 0);
        $this->assertNull(DB::table('research_sources')->where('id', $bookmark)->value('media'));
        Http::assertNothingSent();
    }

    public function test_oversized_files_are_refused_and_the_import_limit_is_kept(): void
    {
        Http::fake();
        $this->submit(['clip' => UploadedFile::fake()->create('huge.mp4', 20481, 'video/mp4')])->assertUnprocessable()->assertJsonValidationErrors('clip');
        $this->submit(['clip' => new UploadedFile($this->clip('48x64', 61, 'long.mp4'), 'long.mp4', 'video/mp4', null, true)])
            ->assertUnprocessable()->assertJsonPath('code', 'processing_limit');
        $this->submit(['clip' => new UploadedFile($this->clip('1088x1920', 1, 'wide.mp4'), 'wide.mp4', 'video/mp4', null, true)])
            ->assertUnprocessable()->assertJsonPath('code', 'processing_limit');
        $this->submit(['clip' => new UploadedFile($this->clip(), 'notes.txt', 'text/plain', null, true)])->assertUnprocessable()->assertJsonPath('code', 'processing_limit');
        $this->assertDatabaseCount('clone_requests', 0);
        $this->assertDatabaseCount('research_sources', 0);
        $this->assertSame(20971520, config('studio.research.max_bytes'));

        config(['studio.research.clone_remote' => true, 'studio.outbound_paused' => false, 'studio.research.remote_hosts' => ['media.example.invalid']]);
        Http::fake(['media.example.invalid/*' => Http::response('x', 200, ['Content-Type' => 'video/mp4', 'Content-Length' => '20971521'])]);
        $status = $this->work($this->submit(['url' => 'https://media.example.invalid/big.mp4'])->assertAccepted()->json('status_url'));
        $this->assertSame(['failed', 'processing_limit', ['cancel']], [$status['state'], $status['error_code'], $status['actions']]);
        $this->assertDatabaseCount('research_sources', 0);
    }

    public function test_no_fetch_happens_without_recorded_permission_or_approval(): void
    {
        config(['studio.research.clone_remote' => true, 'studio.outbound_paused' => false, 'studio.research.remote_hosts' => ['media.example.invalid'],
            'studio.research.approved_exports' => ['https://youtube.com/shorts/shortsid01' => 'https://media.example.invalid/a.mp4']]);
        Http::fake();
        $url = 'https://youtube.com/shorts/shortsid01';
        $this->submit(['url' => $url, 'authorized' => false])->assertJsonValidationErrors('authorized');
        $this->submit(['url' => $url, 'permission' => ['basis' => 'owner', 'allow_external_analysis' => false]])->assertJsonValidationErrors('permission.expires_on');
        $this->submit(['url' => $url, 'permission' => [...$this->data['permission'], 'expires_on' => today()->toDateString()]])->assertJsonValidationErrors('permission.expires_on');
        $this->submit(['url' => $url, 'permission' => [...$this->data['permission'], 'basis' => 'licensed']])->assertJsonValidationErrors('permission.evidence');
        $this->submit(['url' => $url, 'mode' => 'reconstruction'])->assertJsonValidationErrors(['permission.evidence', 'permission.uses']);
        $this->submit(['url' => $url, 'mode' => 'reconstruction', 'permission' => [...$this->data['permission'], 'evidence' => 'Licence 2026-44 on file', 'uses' => ['footage', 'piracy']]])
            ->assertJsonValidationErrors('permission.uses.1');
        $this->submit(['url' => $url, 'clip' => new UploadedFile($this->clip(), 'a.mp4', 'video/mp4', null, true)])->assertJsonValidationErrors('url');
        $this->submit(['url' => 'https://youtube.com/shorts/otherid999'])->assertUnprocessable()->assertJsonPath('code', 'unsupported_source');
        $this->assertDatabaseCount('clone_requests', 0);
        $this->assertDatabaseCount('jobs', 0);

        // Accepted, then permission expires before the worker runs: rights are rechecked and nothing is fetched.
        $accepted = $this->submit(['url' => $url, 'mode' => 'reconstruction', 'permission' => [...$this->data['permission'], 'evidence' => 'Licence 2026-44 on file', 'uses' => ['footage', 'voice']]])
            ->assertAccepted()->json('status_url');
        $this->assertSame(['footage', 'voice'], json_decode(DB::table('source_permissions')->sole()->uses));
        DB::table('source_permissions')->update(['expires_on' => today()->toDateString()]);
        $status = $this->work($accepted);
        $this->assertSame(['expired', 'rights_expired', []], [$status['state'], $status['error_code'], $status['actions']]);
        // Approval withdrawn after acceptance: the worker re-derives the address and fetches nothing.
        DB::table('source_permissions')->update(['expires_on' => today()->addDay()->toDateString()]);
        $accepted = $this->submit(['url' => $url])->assertAccepted()->json('status_url');
        config(['studio.research.approved_exports' => []]);
        $this->assertSame('unsupported_source', $this->work($accepted)['error_code']);
        Http::assertNothingSent();
    }
}
