<?php

namespace Tests\Feature;

use App\Providers\FakeYouTube\Server;
use App\Services\Cuts;
use App\Services\OwnerProvisioner;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\File;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\Queue;
use Illuminate\Support\Str;
use Illuminate\Testing\TestResponse;

/** A reviewed fixture cut with a small private master and cover, plus helpers for the fake channel. */
trait DeliveryFixture
{
    protected object $brand;

    protected string $project;

    protected string $cut;

    protected string $digest;

    protected array $folders = [];

    protected function setUpDelivery(): void
    {
        $this->withoutVite();
        Server::reset();
        // Record every request. The fake server still answers as the transport; nothing leaves the process.
        Http::fake(fn () => null);
        $this->actingAs(OwnerProvisioner::create('Owner', 'owner@example.test', 'fixture-password'));
        $this->brand = DB::table('brands')->sole();
        $this->post('/drafts', ['title' => 'Oyen', 'format' => 'AI Pet Comedy', 'platform' => 'YouTube']);
        $this->project = $this->postJson('/v1/drafts/1/promote', ['brand_id' => $this->brand->id, 'revision' => 1, 'budget_limit_minor' => 0])->json('project_id');
        $this->postJson("/v1/projects/$this->project/runs", ['request_key' => 'delivery', 'revision' => 1, 'template_version' => 1, 'budget_limit_minor' => 0])->assertAccepted();
        $this->post("/v1/projects/$this->project/scripts", ['brand_id' => $this->brand->id, 'revision' => 1, 'brief_id' => DB::table('briefs')->sole()->id,
            'hook_id' => 'h2', 'hook_text' => 'Sizzle', 'reason' => 'Fast'])->assertRedirect();
        Queue::fake();
        $this->cut = $this->reviewedCut();
    }

    protected function tearDownDelivery(): void
    {
        foreach ($this->folders as $folder) {
            File::deleteDirectory(storage_path("app/private/fixtures/$folder"));
        }
    }

    /** Stand-in for a rendered, reviewed cut. The bytes are distinct per call so digests differ. */
    protected function reviewedCut(?string $previous = null): string
    {
        $folder = (string) Str::uuid();
        $this->folders[] = $folder;
        $dir = storage_path("app/private/fixtures/$folder");
        File::ensureDirectoryExists($dir);
        file_put_contents("$dir/master.mp4", random_bytes(4096));
        file_put_contents("$dir/cover.png", random_bytes(512));
        $this->digest = hash_file('sha256', "$dir/master.mp4");
        $id = (string) Str::uuid();
        $script = DB::table('script_versions')->latest('version')->first();
        DB::table('fixture_cuts')->insert(['id' => $id, 'script_id' => $script->id, 'user_id' => 1, 'trace_id' => (string) Str::uuid(),
            'attempt' => DB::table('fixture_cuts')->where('script_id', $script->id)->count() + 1, 'previous_id' => $previous, 'state' => 'ready', 'folder' => $folder,
            'manifest' => json_encode(['master' => ['sha256' => $this->digest], 'cover_sha256' => hash_file('sha256', "$dir/cover.png"), 'beats' => []]),
            'reviewed_at' => now(), 'review' => json_encode(['checks' => Cuts::CHECKS, 'digest' => $this->digest]), 'created_at' => now(), 'updated_at' => now()]);

        return $id;
    }

    /** Run the full fake OAuth round trip and return the callback response. */
    protected function authorize(array $extra = []): TestResponse
    {
        $url = $this->postJson('/v1/accounts/youtube/connect', ['brand_id' => $this->brand->id, ...$extra])->assertOk()->json('url');
        $callback = $this->get($url)->assertRedirect()->headers->get('Location');

        return $this->get($callback);
    }

    protected function connect(): string
    {
        $this->authorize()->assertRedirect('/accounts');
        $connection = DB::table('account_connections')->where('state', 'pending')->latest('created_at')->first();
        $this->postJson("/v1/accounts/connections/$connection->id/confirm", ['brand_id' => $this->brand->id, 'channel_id' => $connection->channel_id])->assertOk();

        return DB::table('account_connections')->find($connection->id)->account_id;
    }

    protected function release(array $data = []): string
    {
        return $this->postJson("/v1/projects/$this->project/publications", [
            'brand_id' => $this->brand->id, 'cut_id' => $this->cut, 'route' => 'manual', 'request_key' => (string) Str::uuid(),
            'title' => 'Oyen flips roti #shorts', 'description' => 'Original animation. No real restaurant.', 'audience' => 'not_made_for_kids',
            'privacy' => 'private', 'disclosure' => 'synthetic', 'disclosure_notes' => 'Animated cat; treat as altered content for review.', ...$data,
        ])->assertCreated()->json('id');
    }

    protected function approve(string $id): TestResponse
    {
        $row = DB::table('publications')->find($id);

        return $this->postJson("/v1/publications/$id/approve", ['brand_id' => $this->brand->id, 'metadata_revision' => $row->metadata_revision,
            'master_digest' => $row->master_digest, 'rights' => true]);
    }
}
