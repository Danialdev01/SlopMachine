<?php

namespace Tests\Feature;

use App\Jobs\RenderTemplatePreview;
use App\Services\OwnerProvisioner;
use App\Services\PlanAssets;
use App\Services\PlanRenderer;
use App\Services\PlanTemplates;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Queue;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Str;
use Symfony\Component\Process\Process;
use Tests\TestCase;

class RefinementTest extends TestCase
{
    use RefreshDatabase;
    use TemplateFixtures;

    private object $brand;

    private object $owner;

    private array $scope;

    protected function setUp(): void
    {
        parent::setUp();
        $this->withoutVite();
        $disk = Storage::fake('refinement-'.getmypid());
        Storage::set('local', $disk);
        $this->beforeApplicationDestroyed(fn () => $disk->deleteDirectory(''));
        $this->owner = OwnerProvisioner::create('Owner', 'owner@example.test', 'fixture-password');
        $this->actingAs($this->owner);
        $this->brand = DB::table('brands')->sole();
        $this->scope = ['brand_id' => $this->brand->id];
    }

    private function send(string $id, string $path, array $body = [], ?string $key = null)
    {
        return $this->withHeader('Idempotency-Key', $key ?? (string) Str::uuid())->postJson("/v1/templates/$id/$path", $this->scope + $body);
    }

    public function test_chat_and_structured_edits_converge_and_acceptance_is_atomic(): void
    {
        $id = $this->family($this->brand, $this->owner->id, 'Frost on windows')['revision'];
        $before = $this->send($id, 'studio')->assertOk()->json();
        $base = ['base_digest' => $before['revision']['digest']];
        $input = $base + ['client_turn_id' => (string) Str::uuid(), 'message' => 'Rename scene 2 to "Show the cause"'];
        $chat = $this->send($id, 'refinements', $input)->assertCreated()->json('turn');
        $this->send($id, 'refinements', $input)->assertOk()->assertJsonPath('turn.id', $chat['id']);
        $this->send($id, 'refinements', array_replace($input, ['message' => 'Use a fade transition']))->assertConflict();
        $direct = $this->send($id, 'refinements', $base + ['client_turn_id' => (string) Str::uuid(), 'patch' => [['op' => 'set', 'path' => 'beats.1', 'value' => 'Show the cause']]])->assertCreated()->json('turn');
        foreach (['patch', 'changes', 'scenes', 'patch_digest', 'spec_digest'] as $k) {
            $this->assertSame($chat[$k], $direct[$k]);
        }
        $this->assertSame('unchanged', $chat['scenes'][0]['status']);
        $this->assertSame('changed', $chat['scenes'][1]['status']);
        $key = (string) Str::uuid();
        $v2 = $this->send($id, "refinements/{$chat['id']}/accept", [], $key)->assertCreated()->json('id');
        $this->send($id, "refinements/{$chat['id']}/accept", [], $key)->assertOk()->assertJsonPath('id', $v2);
        $this->send($id, "refinements/{$direct['id']}/accept")->assertConflict();
        $after = $this->send($v2, 'studio')->assertOk()->assertJsonPath('session.id', $before['session']['id'])->assertJsonPath('spec.beats.1', 'Show the cause')->json();
        $this->assertSame($before['draft']['scenes'][0], $after['draft']['scenes'][0]);
        $this->assertSame($before['spec']['design'], $after['spec']['design']);
        $this->send($id, 'refinements', array_replace($input, ['client_turn_id' => (string) Str::uuid()]))->assertConflict()->assertJsonPath('working_id', $v2);
        $t = $this->send($v2, 'refinements', ['base_digest' => $after['revision']['digest'], 'client_turn_id' => (string) Str::uuid(), 'message' => 'Make the first two seconds faster'])->assertCreated()->json('turn.id');
        $this->send($v2, "refinements/$t/discard")->assertOk();
        $this->send($v2, "refinements/$t/accept")->assertConflict();
        $v3 = $this->send($id, 'restore', ['base_id' => $v2])->assertCreated()->json('id');
        $this->send($v3, 'studio')->assertOk()->assertJsonPath('spec.beats', $before['spec']['beats']);
        $this->assertDatabaseCount('refinement_sessions', 1);
        $this->assertDatabaseCount('reference_templates', 3);
    }

    public function test_invalid_patches_are_never_recorded(): void
    {
        $id = $this->family($this->brand, $this->owner->id, 'Frost on windows')['revision'];
        $d = PlanTemplates::read($this->brand, $id)['digest'];
        foreach (['source_id' => 'bad', 'beats.*' => 'oops', 'beats.9' => 'oops', 'audio.voice' => 'unknown', 'captions.max_lines' => 999, 'design.palette' => ['bad']] as $path => $value) {
            $this->send($id, 'refinements', ['base_digest' => $d, 'client_turn_id' => (string) Str::uuid(), 'patch' => [['op' => 'set', 'path' => $path, 'value' => $value]]])->assertUnprocessable();
        }
        $this->assertDatabaseCount('refinement_turns', 0);
    }

    public function test_edited_preview_reuses_registry_assets_and_preserves_untouched_clips(): void
    {
        config(['hyperframes.enabled' => true]);
        Queue::fake();
        $id = $this->family($this->brand, $this->owner->id, 'Frost on windows')['revision'];
        $request = ['scope' => 'full', 'topic' => 'Water vapour'];
        $old = $this->send($id, 'preview', $request)->assertAccepted()->json('id');
        $read = fn ($job) => json_decode(DB::table('plan_render_attempts')->find($job)->manifest, true);
        $before = $read($old);
        $turn = $this->send($id, 'refinements', ['message' => 'Rename scene 2 to "Show the cause"', 'base_digest' => $before['digest'], 'client_turn_id' => (string) Str::uuid()])->assertCreated()->json('turn.id');
        $next = $this->send($id, "refinements/$turn/accept")->assertCreated()->json('id');
        $new = $this->send($next, 'preview', $request)->assertAccepted()->json('id');
        $after = $read($new);
        $this->assertSame($before['assets'], $after['assets']);
        $this->assertNotEmpty($after['assets']);
        $this->assertSame($before['scenes'][0], $after['scenes'][0]);
        $this->assertNotSame($before['scenes'][1], $after['scenes'][1]);
        $this->assertSame($before['scenes'][2], $after['scenes'][2]);
        $this->assertSame($before['duration_ms'], array_sum(array_column($after['scenes'], 'duration_ms')));
        $this->getJson("/v1/templates/$next/samples")->assertOk()->assertJsonCount(2);
        $this->postJson("/v1/template-jobs/$old/cancel", $this->scope)->assertJsonPath('state', 'cancelled');
        if (getenv('HYPERFRAMES_MATRIX')) {
            (new RenderTemplatePreview($new))->handle();
            $result = PlanRenderer::sample($this->brand, $next, $new);
            $this->assertTrue($result['qa']);
            $path = PlanAssets::path($this->brand, $result['asset_id']);
            $decode = new Process(['ffmpeg', '-nostdin', '-v', 'error', '-xerror', '-threads', '1', '-i', $path, '-f', 'null', '-']);
            $decode->mustRun();
            $this->assertSame('', $decode->getErrorOutput());
        }
    }
}
