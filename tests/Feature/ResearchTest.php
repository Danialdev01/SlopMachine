<?php

namespace Tests\Feature;

use App\Services\OwnerProvisioner;
use App\Services\Research;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Str;
use Symfony\Component\Process\Process;
use Tests\TestCase;

class ResearchTest extends TestCase
{
    use RefreshDatabase;

    private array $data;

    private object $brand;

    protected function setUp(): void
    {
        parent::setUp();
        $this->withoutVite();
        Http::fake();
        Storage::fake('local');
        $this->actingAs(OwnerProvisioner::create('Owner', 'owner@example.test', 'fixture-password'));
        $this->brand = DB::table('brands')->sole();
        $this->data = ['brand_id' => $this->brand->id, 'title' => 'Opening beat', 'platform' => 'YouTube', 'method' => 'bookmark',
            'url' => 'https://www.youtube.com/watch?v=abcdefghijk&feature=private', 'purpose' => 'analysis', 'provenance' => 'Owner observation',
            'observed_on' => today()->subDay()->toDateString(), 'expires_on' => today()->addDays(2)->toDateString()];
    }

    public function test_inaccessible_links_are_only_bookmarks_untrusted_content_is_data(): void
    {
        $id = $this->postJson('/v1/research', $this->data)->assertCreated()->json('id');
        $this->assertDatabaseHas('research_sources', ['id' => $id, 'url' => 'https://youtube.com/watch?v=abcdefghijk']);
        foreach (['http://youtube.com/watch?v=abcdef', 'https://youtube.com.bad.test/x', 'https://a@youtube.com/watch?v=abcdef', 'https://127.0.0.1/x', 'https://youtube.com/redirect?url=https://example.com'] as $url) {
            $this->postJson('/v1/research', [...$this->data, 'url' => $url])->assertUnprocessable();
        }
        $this->postJson('/v1/research', [...$this->data, 'method' => 'notes', 'notes' => '<script>Never execute</script>', 'url' => null])->assertCreated();
        $this->assertDatabaseCount('research_sources', 2);
        $this->postJson('/v1/research', [...$this->data, 'expires_on' => today()->toDateString()])->assertUnprocessable();
        $this->actingAs(OwnerProvisioner::create('Other', 'another@example.test', 'fixture-password'))->flushSession();
        $this->get('/research')->assertInertia(fn ($p) => $p->has('research.sources', 0));
        $this->deleteJson('/v1/research/'.$id)->assertNotFound();
        Http::assertNothingSent();
    }

    public function test_authorized_mp4_is_private_and_revocation_and_expiry_purge_it(): void
    {
        $path = storage_path('app/private/'.Str::uuid().'.mp4');
        try {
            (new Process(['ffmpeg', '-loglevel', 'error', '-f', 'lavfi', '-i', 'color=s=48x64:r=30:d=2', '-c:v', 'libx264', '-movflags', '+faststart', $path]))->mustRun();
            $data = [...$this->data, 'method' => 'upload', 'url' => null, 'clip' => new UploadedFile($path, 'owner.mp4', test: true)];
            $this->post('/v1/research', $data)->assertSessionHasErrors('authorized');
            $this->post('/v1/research', [...$data, 'authorized' => true, 'clip' => UploadedFile::fake()->createWithContent('fake.mp4', 'wrong')])->assertSessionHasErrors('clip');
            for ($i = 0; $i < 2; $i++) {
                $this->post('/v1/research', [...$data, 'authorized' => true])->assertSessionHasNoErrors();
                $id = DB::table('research_sources')->sole()->id;
                Storage::disk('local')->assertExists("research/$id");
                if (! $i) {
                    $this->deleteJson('/v1/research/'.$id)->assertNoContent();
                } else {
                    $this->travel(2)->days();
                    $this->assertCount(0, Research::library($this->brand)['sources']);
                    $this->artisan('studio:expire-research')->assertSuccessful();
                }
                Storage::disk('local')->assertMissing("research/$id");
            }
        } finally {
            if (is_file($path)) {
                unlink($path);
            }
        }
    }

    public function test_rankings_use_weighted_observations_and_preserve_unknowns(): void
    {
        $base = [...$this->data, 'competitor' => 'Studio A', 'views' => 1000, 'growth' => 80, 'fit' => 75, 'history' => 60, 'originality' => 100,
            'feasibility' => 75, 'commercial' => 75, 'saturation' => 60, 'reuse' => 100];
        $this->postJson('/v1/research', $base)->assertCreated();
        $this->assertCount(0, Research::library($this->brand)['ranking']);
        $this->postJson('/v1/research', [...$base, 'verified' => true])->assertCreated();
        $this->postJson('/v1/research', [...$this->data, 'url' => 'https://youtu.be/different', 'verified' => true, 'competitor' => 'Studio B', 'views' => 0, 'growth' => 98])->assertCreated();
        $this->get('/research')->assertInertia(fn ($p) => $p->has('research.ranking', 2)->where('research.ranking.0.score', 77)
            ->where('research.ranking.1.coverage', 20)->where('research.ranking.1.discovery', true));
        $this->assertNull(Research::library($this->brand)['sources']->firstWhere('competitor', 'Studio B')->snapshot['fit']);
    }
}
