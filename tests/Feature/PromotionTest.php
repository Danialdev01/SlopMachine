<?php

namespace Tests\Feature;

use App\Jobs\RunWorkflowStep;
use App\Services\OwnerProvisioner;
use Illuminate\Database\QueryException;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Queue;
use Illuminate\Support\Str;
use Tests\TestCase;

final class PromotionTest extends TestCase
{
    use RefreshDatabase;

    private object $brand;

    private object $draft;

    private string $url;

    private array $payload;

    protected function setUp(): void
    {
        parent::setUp();
        $this->withoutVite();
        $this->actingAs(OwnerProvisioner::create('Owner', 'owner@example.test', 'fixture-password'));
        $this->post('/drafts', [
            'title' => 'Oyen flips roti', 'format' => 'AI Pet Comedy', 'platform' => 'TikTok',
        ])->assertRedirect();
        $this->brand = DB::table('brands')->sole();
        $this->draft = DB::table('drafts')->sole();
        $this->url = '/v1/drafts/'.$this->draft->id.'/promote';
        $this->payload = ['brand_id' => $this->brand->id, 'revision' => 1, 'budget_limit_minor' => 501];
    }

    public function test_promotion_freezes_the_source_and_production_settings_independently_of_publication(): void
    {
        $result = $this->postJson($this->url, $this->payload)->assertCreated()->assertJsonPath('revision', 1)->json();
        $this->patch('/drafts/'.$this->draft->id, [
            'title' => 'A different premise', 'format' => 'Fruit Drama', 'platform' => 'Instagram', 'revision' => 1,
        ])->assertSessionHasNoErrors();
        $this->assertDatabaseHas('drafts', ['id' => $this->draft->id, 'revision' => 2]);
        $this->assertDatabaseHas('content_ideas', [
            'id' => $result['idea_id'], 'brand_id' => $this->brand->id,
            'source_draft_id' => $this->draft->id, 'source_revision' => 1, 'premise' => $this->draft->title,
        ]);
        $this->assertDatabaseHas('content_projects', [
            'id' => $result['project_id'], 'idea_id' => $result['idea_id'], 'brand_id' => $this->brand->id,
            'revision' => 1, 'template' => $this->draft->format, 'template_version' => 1,
            'audience' => $this->brand->market, 'locale' => $this->brand->locale,
            'duration_ms' => 12000, 'aspect_ratio' => '9:16', 'budget_limit_minor' => 501,
        ]);
        $project = DB::table('content_projects')->sole();
        $this->assertNotEmpty($project->audio);
        $this->assertObjectNotHasProperty('platform', $project);
        $this->assertDatabaseCount('provider_calls', 0);
        $this->assertDatabaseCount('budget_reservations', 0);
    }

    public function test_same_revision_replays_once_and_cannot_change_its_budget(): void
    {
        $first = $this->postJson($this->url, $this->payload)->assertCreated()->json();
        $this->postJson($this->url, $this->payload)->assertOk()
            ->assertJsonPath('project_id', $first['project_id'])->assertJsonPath('idea_id', $first['idea_id']);
        $this->postJson($this->url, [...$this->payload, 'budget_limit_minor' => 502])->assertConflict();
        $this->assertDatabaseCount('content_ideas', 1);
        $this->assertDatabaseCount('content_projects', 1);
        $this->assertDatabaseHas('content_projects', ['budget_limit_minor' => 501]);
    }

    public function test_explicit_nonnegative_budget_and_current_revision_are_required(): void
    {
        $this->postJson($this->url, ['brand_id' => $this->brand->id, 'revision' => 1])
            ->assertUnprocessable()->assertJsonValidationErrors('budget_limit_minor');
        $this->postJson($this->url, [...$this->payload, 'budget_limit_minor' => -1])->assertUnprocessable();
        $this->postJson($this->url, [...$this->payload, 'revision' => 2])->assertConflict();
        $this->assertDatabaseCount('content_ideas', 0);
        $this->postJson($this->url, [...$this->payload, 'budget_limit_minor' => 0])->assertCreated();
        $this->assertDatabaseHas('content_projects', ['budget_limit_minor' => 0]);
    }

    public function test_inactive_brand_and_archived_drafts_are_hidden(): void
    {
        $other = (string) Str::uuid();
        DB::table('brands')->insert([
            'id' => $other, 'workspace_id' => $this->brand->workspace_id, 'name' => 'Global',
            'market' => 'GLOBAL', 'locale' => 'en', 'timezone' => 'UTC',
        ]);
        $this->post('/switch', ['brand_id' => $other])->assertRedirect();
        $this->postJson($this->url, [...$this->payload, 'brand_id' => $other])->assertNotFound();
        $this->post('/switch', ['brand_id' => $this->brand->id])->assertRedirect();
        $this->post('/drafts/'.$this->draft->id.'/archive', ['revision' => 1])->assertRedirect();
        $this->postJson($this->url, [...$this->payload, 'revision' => 2])->assertNotFound();
        $this->assertDatabaseCount('content_ideas', 0);
        $this->assertDatabaseCount('content_projects', 0);
    }

    public function test_project_write_failure_rolls_back_the_idea(): void
    {
        DB::statement("CREATE TRIGGER fail_project BEFORE INSERT ON content_projects BEGIN SELECT RAISE(ABORT, 'project write failed'); END");
        $this->withoutExceptionHandling();
        try {
            $this->postJson($this->url, $this->payload);
            $this->fail('The injected project failure did not run.');
        } catch (QueryException $failure) {
            $this->assertStringContainsString('project write failed', $failure->getMessage());
        }
        $this->assertDatabaseCount('content_ideas', 0);
        $this->assertDatabaseCount('content_projects', 0);
        $this->assertDatabaseHas('drafts', ['id' => $this->draft->id, 'revision' => 1]);
    }

    public function test_project_run_uses_snapshot_and_respects_limits_and_replay(): void
    {
        Queue::fake();
        $id = $this->postJson($this->url, $this->payload)->json('project_id');
        $url = "/v1/projects/$id/runs";
        $data = ['revision' => 1, 'template_version' => 1, 'budget_limit_minor' => 500, 'request_key' => 'project-test'];
        foreach (['revision' => 2, 'template_version' => 2, 'budget_limit_minor' => 502] as $key => $value) {
            $this->postJson($url, [...$data, $key => $value])->assertConflict();
        }
        DB::table('drafts')->delete();
        $run = $this->postJson($url, $data)->assertAccepted()->assertJsonPath('run.project_id', $id)->json('run.id');
        $this->patchJson('/v1/controls', ['spending_frozen' => true])->assertOk();
        $this->postJson($url, $data)->assertAccepted()->assertJsonPath('run.id', $run)->assertJsonPath('replayed', true);
        $this->postJson($url, [...$data, 'budget_limit_minor' => 100])->assertConflict();
        $this->postJson($url, [...$data, 'request_key' => 'second-key'])->assertConflict()->assertJsonPath('code', 'budget_frozen');
        $this->patchJson('/v1/controls', ['spending_frozen' => false])->assertOk();
        $input = json_decode(DB::table('workflow_runs')->sole()->input, true);
        $this->assertSame('Oyen flips roti', $input['brief']['idea']);
        $this->assertSame(500, $input['budget_limit_minor']);
        for ($i = 0; $i < 4; $i++) {
            (new RunWorkflowStep(DB::table('workflow_steps')->where('state', 'queued')->sole()->id))->handle();
        }
        $brief = DB::table('briefs')->sole();
        $this->assertSame('accepted', $brief->state);
        $this->assertSame($id, json_decode($brief->envelope, true)['project']);
        $this->assertSame(3, DB::table('cost_entries')->where('project_id', $id)->where('amount_minor', 0)->count());
    }
}
