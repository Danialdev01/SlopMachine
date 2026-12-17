<?php

namespace Tests\Feature;

use App\Services\OwnerProvisioner;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Tests\TestCase;

class ProjectScriptTest extends TestCase
{
    use RefreshDatabase;

    public function test_only_current_project_hooks_can_create_versioned_scripts_and_storyboards(): void
    {
        $this->withoutVite();
        $this->actingAs(OwnerProvisioner::create('Owner', 'owner@example.test', 'fixture-password'));
        $this->post('/drafts', ['title' => 'Oyen', 'format' => 'AI Pet Comedy', 'platform' => 'TikTok'])->assertRedirect();
        $brand = DB::table('brands')->sole();
        $base = ['brand_id' => $brand->id, 'revision' => 1];
        $id = $this->postJson('/v1/drafts/1/promote', [...$base, 'budget_limit_minor' => 0])->json('project_id');
        $this->get('/projects/'.Str::uuid())->assertNotFound();
        $this->postJson("/v1/projects/$id/runs", [...$base, 'request_key' => 'script-fixture', 'budget_limit_minor' => 0, 'template_version' => 1])->assertAccepted();
        $url = "/v1/projects/$id/scripts";
        $data = [...$base, 'brief_id' => DB::table('briefs')->sole()->id, 'hook_id' => 'h2', 'hook_text' => 'Hot pan!', 'reason' => 'Tighter opening'];
        foreach (['hook_id' => 'fake', 'reason' => '  ', 'brief_id' => Str::uuid()->toString(), 'brand_id' => Str::uuid()->toString()] as $key => $value) {
            $this->postJson($url, [...$data, $key => $value])->assertUnprocessable();
        }
        $this->post($url, $data)->assertRedirect("/projects/$id");
        $this->postJson($url, $data)->assertUnprocessable();
        $this->post($url, [...$data, 'revision' => 2, 'hook_text' => 'Sizzle!'])->assertRedirect();
        $this->assertDatabaseCount('script_versions', 2);
        $this->assertDatabaseCount('storyboards', 2);
        $this->assertDatabaseCount('scenes', 10);
        $this->assertDatabaseHas('script_versions', ['version' => 1, 'hook_text' => 'Hot pan!', 'reason' => 'Tighter opening']);
        $this->assertDatabaseHas('studio_events', ['action' => 'script.save', 'target' => $id, 'revision' => 2]);
        $this->get("/projects/$id")->assertInertia(fn ($p) => $p->has('project.brief.hooks', 3)->where('project.scripts.0.hook_text', 'Sizzle!')->has('project.board.scenes', 5));
    }
}
