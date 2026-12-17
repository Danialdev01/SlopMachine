<?php

namespace Tests\Feature;

use App\Services\OwnerProvisioner;
use App\Services\PlanAssets;
use App\Services\PlanTemplates;
use App\Services\ReferenceAnalysis;
use App\Services\Research;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Storage;
use Tests\TestCase;

class PlanStorageTest extends TestCase
{
    use RefreshDatabase;

    public function test_templates_have_private_revocable_revision_assets_and_consistent_links(): void
    {
        $this->withoutVite();
        $disk = Storage::fake('local');
        $owner = OwnerProvisioner::create('Owner', 'owner@example.test', 'fixture-password');
        $this->actingAs($owner);
        $brand = DB::table('brands')->sole();
        $source = Research::record($brand, $owner->id, ['title' => 'Water in winter', 'platform' => 'YouTube', 'purpose' => 'analysis', 'method' => 'notes', 'notes' => 'A question and an experiment', 'provenance' => 'Owner tutorial', 'observed_on' => today()->toDateString(), 'expires_on' => today()->addWeek()->toDateString()]);
        $analysis = ReferenceAnalysis::analyze($brand, $owner->id, $source, ['narrative' => ['premise' => 'The strange behaviour of frozen water', 'character' => 'physicist', 'action' => 'places ice in tank', 'location' => 'research lab', 'payoff' => 'ice floats']]);
        $revision = $this->postJson("/v1/analyses/$analysis/templates", ['brand_id' => $brand->id, 'hook' => 'Ask a surprising question', 'audience' => 'Curious adults', 'format' => 'AI Pet Comedy', 'platform' => 'TikTok', 'beats' => ['Question', 'Demonstrate', 'Answer'], 'parameters' => ['duration_ms' => [15000, 30000], 'shots' => [3, 6], 'hook_ms' => [200, 1600]]])->assertCreated()->json('id');
        $details = PlanTemplates::read($brand, $revision);
        $this->assertSame('not_refined', $details['stage']);
        PlanTemplates::register($brand, $revision, ['name' => 'overwrite']);
        $this->assertSame($details, PlanTemplates::read($brand, $revision));
        $this->assertDatabaseCount('template_families', 1);
        $this->get("/templates/$revision/refine")->assertOk();
        $this->get("/templates/$revision")->assertOk();
        $this->exerciseCover($brand, $revision, $details['family_id']);
        $disk->put('cover.png', base64_decode('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRZkAAAAASUVORK5CYII='));
        $asset = PlanAssets::store($brand, $revision, $disk->path('cover.png'));
        $this->get("/v1/plan-assets/$asset")->assertOk()->assertHeader('Content-Type', 'image/png')->assertHeader('Cache-Control', 'no-store, private');
        $this->flushSession();
        $this->actingAs(OwnerProvisioner::create('Other', 'other@example.test', 'fixture-password'));
        $this->get("/templates/$revision/refine")->assertNotFound();
        $this->get("/v1/plan-assets/$asset")->assertNotFound();
        $this->flushSession();
        $this->actingAs($owner)->get('/');
        $this->deleteJson("/v1/research/$source", ['brand_id' => $brand->id])->assertNoContent();
        $this->get("/v1/plan-assets/$asset")->assertNotFound();
        $this->get("/templates/$revision")->assertNotFound();
        $this->assertDatabaseCount('template_specs', 0);
        $this->assertDatabaseCount('plan_assets', 0);
        $disk->assertMissing("plan-assets/$asset");
    }

    private function exerciseCover(object $brand, string $revision, string $family): void
    {
        $params = ['brand_id' => $brand->id];
        $url = "/v1/templates/$revision/cover-quote";
        $this->withHeader('Idempotency-Key', 'example-123');
        $this->postJson($url, $params)->assertConflict();
        DB::table('reference_templates')->where('id', $revision)->update(['status' => 'approved']);
        DB::table('template_families')->where('id', $family)->update(['approved_id' => $revision, 'stage' => 'ready']);
        $quote = $this->postJson($url, $params)->assertOk()->json();
        $this->postJson($url, $params)->assertJsonPath('id', $quote['id']);
        $path = '/v1/production-quotes/'.$quote['id'];
        $confirm = $params + ['max_minor' => 0, 'digest' => $quote['digest'], 'provider' => 'owner_handoff'];
        $this->postJson("$path/confirm", ['digest' => str_repeat('0', 64)] + $confirm)->assertConflict();
        $this->postJson("$path/confirm", $confirm)->assertOk()->assertJsonStructure(['prompt']);
        $file = UploadedFile::fake()->image('design.png', 720, 1280);
        $this->postJson("$path/image", $params + ['image' => $file])->assertUnprocessable();
        $payload = $params + ['image' => $file, 'rights' => true];
        $id = $this->postJson("$path/image", $payload)->assertOk()->json('id');
        $this->postJson("$path/image", $payload)->assertJsonPath('id', $id);
        $this->assertSame([540, 960], array_slice(getimagesize(PlanAssets::path($brand, $id)), 0, 2));
        $this->assertDatabaseCount('plan_assets', 1);
        $this->assertDatabaseHas('template_families', ['id' => $family, 'cover_id' => $id]);
    }
}
