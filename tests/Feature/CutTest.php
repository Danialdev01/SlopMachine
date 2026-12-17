<?php

namespace Tests\Feature;

use App\Jobs\ProduceCut;
use App\Services\Cuts;
use App\Services\OwnerProvisioner;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Queue;
use Tests\TestCase;

class CutTest extends TestCase
{
    use RefreshDatabase;

    private string $url;

    private array $data;

    private string $script;

    protected function setUp(): void
    {
        parent::setUp();
        $this->actingAs(OwnerProvisioner::create('Owner', 'owner@example.test', 'fixture-password'));
        $this->post('/drafts', ['title' => 'Oyen', 'format' => 'AI Pet Comedy', 'platform' => 'TikTok']);
        $brand = DB::table('brands')->sole();
        $id = $this->postJson('/v1/drafts/1/promote', ['brand_id' => $brand->id, 'revision' => 1, 'budget_limit_minor' => 0])->json('project_id');
        $this->postJson("/v1/projects/$id/runs", ['request_key' => 'cut-test', 'revision' => 1, 'template_version' => 1, 'budget_limit_minor' => 0])->assertAccepted();
        $this->post("/v1/projects/$id/scripts", ['brand_id' => $brand->id, 'revision' => 1, 'brief_id' => DB::table('briefs')->sole()->id, 'hook_id' => 'h2', 'hook_text' => 'Sizzle', 'reason' => 'Fast'])->assertRedirect();
        $this->url = "/v1/projects/$id/cuts";
        $this->script = DB::table('script_versions')->sole()->id;
        $this->data = ['brand_id' => $brand->id, 'script_id' => $this->script, 'authorize' => true, 'budget_limit_minor' => 0];
        Queue::fake();
    }

    public function test_free_authorization_is_not_release_and_stops_after_two_attempts(): void
    {
        $this->postJson($this->url, [...$this->data, 'authorize' => false])->assertUnprocessable();
        $this->postJson($this->url, [...$this->data, 'budget_limit_minor' => 1])->assertUnprocessable();
        $this->patchJson('/v1/controls', ['work_paused' => true]);
        $this->postJson($this->url, $this->data)->assertUnprocessable();
        $this->patchJson('/v1/controls', ['work_paused' => false]);
        $this->post($this->url, $this->data)->assertRedirect();
        $cut = DB::table('fixture_cuts')->sole();
        $this->postJson($this->url, $this->data)->assertUnprocessable();
        $this->assertNull($cut->release_approved_at);
        $this->get("/v1/cuts/$cut->id/export")->assertNotFound();
        (new ProduceCut($cut->id))->failed(new \RuntimeException('worker lost'));
        $this->post($this->url, [...$this->data, 'previous_id' => $cut->id])->assertRedirect();
        $second = DB::table('fixture_cuts')->where('attempt', 2)->sole();
        (new ProduceCut($second->id))->failed(null);
        $this->postJson($this->url, [...$this->data, 'previous_id' => $second->id])->assertUnprocessable();
        Queue::assertPushed(ProduceCut::class, 2);
        $this->assertSame(0, (int) DB::table('cost_entries')->sum('amount_minor'));
        $this->assertSame(3, DB::table('cost_entries')->count());
    }

    public function test_lost_render_is_fenced_before_a_bounded_retry(): void
    {
        $this->post($this->url, $this->data);
        $id = DB::table('fixture_cuts')->sole()->id;
        DB::table('fixture_cuts')->update(['state' => 'rendering']);
        $this->assertSame(0, ProduceCut::expireAbandoned());
        $this->travel(331)->seconds();
        $this->assertSame(1, ProduceCut::expireAbandoned());
        $this->assertSame(0, ProduceCut::expireAbandoned());
        (new ProduceCut($id))->handle();
        $this->assertDatabaseHas('fixture_cuts', ['id' => $id, 'state' => 'failed', 'folder' => null]);
        $this->get("/v1/cuts/$id/export")->assertNotFound();
        $this->post($this->url, [...$this->data, 'previous_id' => $id])->assertRedirect();
        Queue::assertPushed(ProduceCut::class, 2);
    }

    public function test_repair_requires_a_defect_and_supersedes_only_after_selection(): void
    {
        $this->post($this->url, $this->data);
        $id = DB::table('fixture_cuts')->sole()->id;
        $digest = hash('sha256', 'test');
        DB::table('fixture_cuts')->update(['state' => 'ready', 'release_approved_at' => now(), 'manifest' => json_encode(['master' => ['sha256' => $digest]])]);
        $this->get("/v1/cuts/$id/export")->assertForbidden();
        $this->postJson("/v1/cuts/$id/review", ['digest' => $digest, 'checks' => []])->assertUnprocessable();
        $this->postJson("/v1/cuts/$id/review", ['digest' => hash('sha256', 'wrong'), 'checks' => Cuts::CHECKS])->assertConflict();
        $data = [...$this->data, 'previous_id' => $id, 'repair_index' => 1];
        $this->postJson($this->url, $data)->assertUnprocessable();
        $this->post($this->url, [...$data, 'defect' => 'Unclear order'])->assertRedirect();
        $this->assertDatabaseHas('fixture_cuts', ['id' => $id, 'state' => 'ready']);
        $this->assertDatabaseHas('fixture_cuts', ['state' => 'queued', 'defect' => 'Unclear order']);
        $this->actingAs(OwnerProvisioner::create('Other', 'other@example.test', 'fixture-password'))->flushSession();
        $this->get("/v1/cuts/$id/master.mp4")->assertNotFound();
    }
}
