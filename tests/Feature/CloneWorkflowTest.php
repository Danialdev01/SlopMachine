<?php

namespace Tests\Feature;

use App\Jobs\References\AnalyzeClone;
use App\Services\OwnerProvisioner;
use App\Services\RemoteReference;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Artisan;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Str;
use Symfony\Component\Process\Process;
use Tests\TestCase;

/** PLAN2-04: durable clone requests, idempotent submission, resumable status, leases, recovery and fenced completion. */
class CloneWorkflowTest extends TestCase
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

    private function clip(string $color = 'black'): UploadedFile
    {
        $path = Storage::disk('local')->path('clip-'.Str::random(6).'.mp4');
        (new Process(['ffmpeg', '-loglevel', 'error', '-f', 'lavfi', '-i', "color=c=$color:s=48x64:r=30:d=2", '-c:v', 'libx264', '-movflags', '+faststart', $path]))->mustRun();

        return new UploadedFile($path, 'demo.mp4', 'video/mp4', null, true);
    }

    private function read(string $id): array
    {
        return $this->getJson("/v1/clone/$id?".http_build_query($this->scope))->assertOk()->json();
    }

    private function analysis(): array
    {
        return json_decode('{"schema": "analysis.v1", "media": {"duration_ms": 2000, "width": 48, "height": 64, "fps": 30, "language": "none"}, "overview": {"topic": "Why ice floats", "niche": "science", "purpose": "explain density", "audience": "curious beginners"}, "hook": {"statement": null, "visual": "ice cube at a waterline", "technique": "question", "end_ms": 1800, "evidence": ["frame1"]}, "trend": {"type": "evergreen", "viral_hypothesis": "A familiar observation has a surprising cause", "confidence": 0.65, "basis": "inferred"}, "story": {"beats": ["question", "demonstration", "answer"], "retention": ["reveal at 10 seconds"], "ending": "return to waterline", "cta": null}, "visual": {"style": "flat_cartoon", "palette": ["#E6F5FF", "#183642"], "type": "bold sans", "layout": "centered diagram"}, "editing": {"shots": 1, "pace": "continuous reveal", "transitions": ["scale"]}, "audio": {"voice": null, "music": null, "effects": [], "rhythm_bpm": null}, "captions": {"placement": "lower safe area", "emphasis": "key noun", "animation": "word highlight"}, "production": {"assets": ["original vector diagram"], "complexity": "low", "fit": "flat_cartoon"}, "originality": {"reuse": ["question then reveal"], "replace": ["script", "art", "audio"]}, "scenes": [{"id": "s1", "start_ms": 0, "end_ms": 2000, "purpose": "show density", "transcript": null, "visual": "cube floats", "background": "plain", "objects": ["cube", "glass"], "characters": [], "motion": "slow rise", "camera": "fixed", "captions": "highlight density", "audio_cues_ms": [], "transition": "loop", "rule": "reveal cause after effect", "evidence": ["frame1"]}], "evidence": [{"id": "frame1", "at_ms": 1000, "kind": "frame", "basis": "measured"}], "unknown": ["voice", "music", "rhythm_bpm", "transcript", "cta", "statement"]}', true);
    }

    public function test_double_submit_creates_one_request_and_a_changed_payload_conflicts(): void
    {
        $clip = $this->clip();
        $key = (string) Str::uuid();
        $first = $this->withHeader('Idempotency-Key', $key)->post('/v1/clone', $this->data + ['clip' => $clip])->assertAccepted()->json();
        $second = $this->withHeader('Idempotency-Key', $key)->post('/v1/clone', $this->data + ['clip' => $clip])->assertAccepted()->json();
        $this->assertSame($first['id'], $second['id']);
        $this->assertSame(['queued', 'retrieve', "/v1/clone/{$first['id']}"], [$first['state'], $first['stage'], $first['status_url']]);
        $this->assertDatabaseCount('clone_requests', 1);
        $this->assertDatabaseCount('clone_attempts', 1);
        $this->assertDatabaseCount('source_permissions', 1);
        $this->assertDatabaseCount('research_sources', 1);
        $this->assertDatabaseCount('jobs', 1);
        $this->withHeader('Idempotency-Key', $key)->post('/v1/clone', [...$this->data, 'style' => 'generative', 'clip' => $clip])->assertConflict();
        $this->withHeader('Idempotency-Key', $key)->post('/v1/clone', $this->data + ['clip' => $this->clip('red')])->assertConflict();
        $this->withHeader('Idempotency-Key', '')->post('/v1/clone', $this->data + ['clip' => $clip])->assertJsonValidationErrors('key');
        $this->assertDatabaseCount('clone_requests', 1);
        $this->assertSame(2, DB::table('studio_events')->where('action', 'clone.create')->where('result', 'conflict')->count());
        $this->assertSame(1, DB::table('studio_events')->where('action', 'clone.create')->where('result', 'success')->count());
        // Another brand's identifier cannot read or reuse the request.
        $this->getJson("/v1/clone/{$first['id']}?brand_id=".Str::uuid())->assertNotFound();
    }

    public function test_status_is_resumable_after_a_reload(): void
    {
        $id = $this->withHeader('Idempotency-Key', (string) Str::uuid())->post('/v1/clone', $this->data + ['clip' => $this->clip()])->assertAccepted()->json('id');
        // A fresh page load reads everything it needs from the server.
        $list = $this->getJson('/v1/clone?'.http_build_query($this->scope))->assertOk()->json();
        $this->assertSame([$id], array_column($list['jobs'], 'id'));
        $status = $this->read($id);
        $this->assertSame(['queued', 'retrieve', 1, ['cancel'], 2000, null], [$status['state'], $status['stage'], $status['attempt'], $status['actions'], $status['poll_after_ms'], $status['result']]);
        (new AnalyzeClone($id, 1))->handle(new RemoteReference);
        $status = $this->read($id);
        $this->assertSame(['needs_input', 'analyze', 1, ['import', 'cancel'], null, ['no_audio']], [$status['state'], $status['stage'], $status['attempt'], $status['actions'], $status['poll_after_ms'], $status['notices']]);
        $this->assertSame(['absent', 'not_applicable'], [$status['evidence']['audio']['status'], $status['evidence']['transcript']['status']]);
        $this->assertNull($this->getJson('/v1/clone?'.http_build_query($this->scope))->json('jobs.0.evidence'), 'The list omits private evidence.');
    }

    public function test_an_interrupted_worker_is_recovered_by_a_new_attempt_and_only_that_attempt_attaches_a_result(): void
    {
        $id = $this->withHeader('Idempotency-Key', (string) Str::uuid())->post('/v1/clone', $this->data + ['clip' => $this->clip()])->assertAccepted()->json('id');
        $first = new AnalyzeClone($id, 1);
        $this->assertTrue($first->claim());
        $this->assertFalse((new AnalyzeClone($id, 1))->claim(), 'A live lease cannot be taken by a duplicate delivery.');
        $this->assertTrue($first->transition('running', 'extract'));
        // The worker dies here. Nothing renews the lease.
        $this->assertSame(0, AnalyzeClone::recover());
        $this->travel(AnalyzeClone::LEASE_SECONDS + 5)->seconds();
        $this->assertSame(['retry', 'cancel'], $this->read($id)['actions']);
        $this->assertSame('interrupted', $this->read($id)['error_code']);
        Artisan::call('studio:sweep');
        $this->assertStringContainsString('Interrupted clone attempts recovered 1', Artisan::output());
        $status = $this->read($id);
        $this->assertSame(['queued', 'extract', 2, ['cancel']], [$status['state'], $status['stage'], $status['attempt'], $status['actions']]);
        $this->assertSame(['abandoned', 'queued'], DB::table('clone_attempts')->where('request_id', $id)->orderBy('attempt')->pluck('state')->all());

        // The old worker wakes up: every write is fenced out.
        $this->assertFalse($first->transition('needs_input', 'analyze', ['evidence' => '{"forged":true}']));
        $first->handle(new RemoteReference);
        $this->assertSame('queued', $this->read($id)['state']);
        $first->failed(null);
        $this->assertSame('queued', $this->read($id)['state']);

        (new AnalyzeClone($id, 2))->handle(new RemoteReference);
        $status = $this->read($id);
        $this->assertSame(['needs_input', 2], [$status['state'], $status['attempt']]);
        $this->assertArrayNotHasKey('forged', $status['evidence']);
        $this->assertSame(['abandoned', 'needs_input'], DB::table('clone_attempts')->where('request_id', $id)->orderBy('attempt')->pluck('state')->all());
        $this->assertDatabaseCount('research_sources', 1);
    }

    public function test_recovery_requeues_lost_notifications_and_stops_after_bounded_attempts(): void
    {
        $id = $this->withHeader('Idempotency-Key', (string) Str::uuid())->post('/v1/clone', $this->data + ['clip' => $this->clip()])->assertAccepted()->json('id');
        DB::table('jobs')->delete();
        foreach ([2, 3] as $attempt) {
            $this->travel(AnalyzeClone::QUEUED_SECONDS + 5)->seconds();
            $this->assertSame(1, AnalyzeClone::recover());
            $this->assertSame($attempt, $this->read($id)['attempt']);
        }
        $this->assertSame(2, DB::table('jobs')->count());
        $this->travel(AnalyzeClone::QUEUED_SECONDS + 5)->seconds();
        $this->assertSame(0, AnalyzeClone::recover());
        $status = $this->read($id);
        $this->assertSame(['failed', 'interrupted', ['retry', 'cancel']], [$status['state'], $status['error_code'], $status['actions']]);
        // An owner retry continues from the original intent.
        $this->postJson("/v1/clone/$id/retry", $this->scope)->assertOk()->assertJsonPath('attempt', 4)->assertJsonPath('state', 'queued');
        $this->postJson("/v1/clone/$id/retry", $this->scope)->assertOk()->assertJsonPath('attempt', 4);
        (new AnalyzeClone($id, 4))->handle(new RemoteReference);
        $this->assertSame('needs_input', $this->read($id)['state']);
    }

    public function test_replayed_completion_returns_the_existing_result_and_cancellation_converges(): void
    {
        $id = $this->withHeader('Idempotency-Key', (string) Str::uuid())->post('/v1/clone', $this->data + ['clip' => $this->clip()])->assertAccepted()->json('id');
        $job = new AnalyzeClone($id, 1);
        $job->handle(new RemoteReference);
        $job->handle(new RemoteReference);
        (new AnalyzeClone($id, 1))->handle(new RemoteReference);
        $this->assertDatabaseCount('research_sources', 1);
        $bad = $this->analysis();
        $bad['media']['width'] = 1080;
        $this->postJson("/v1/clone/$id/import", $this->scope + ['analysis' => $bad])->assertUnprocessable()->assertJsonPath('code', 'malformed_output');
        $this->assertSame('needs_input', $this->read($id)['state']);
        $result = $this->postJson("/v1/clone/$id/import", $this->scope + ['analysis' => $this->analysis()])->assertOk()->assertJsonPath('state', 'succeeded')->json('result');
        $this->postJson("/v1/clone/$id/import", $this->scope + ['analysis' => $this->analysis()])->assertOk()->assertJsonPath('result', $result);
        $this->assertDatabaseCount('reference_templates', 1);
        $this->assertDatabaseCount('reference_analyses', 1);
        $this->postJson("/v1/clone/$id/retry", $this->scope)->assertConflict();
        $this->postJson("/v1/clone/$id/cancel", $this->scope)->assertConflict();
        $final = $this->read($id);
        $this->assertSame(['succeeded', 'ready', $result, []], [$final['state'], $final['stage'], $final['result'], $final['actions']]);

        $other = $this->withHeader('Idempotency-Key', (string) Str::uuid())->post('/v1/clone', $this->data + ['clip' => $this->clip()])->assertAccepted()->json('id');
        $this->postJson("/v1/clone/$other/cancel", $this->scope)->assertOk()->assertJsonPath('state', 'cancelled');
        $this->postJson("/v1/clone/$other/cancel", $this->scope)->assertOk()->assertJsonPath('state', 'cancelled');
        (new AnalyzeClone($other, 1))->handle(new RemoteReference);
        $this->assertSame(['cancelled', 'retrieve', []], [$this->read($other)['state'], $this->read($other)['stage'], $this->read($other)['actions']]);
        $this->assertSame('cancelled', DB::table('clone_attempts')->where('request_id', $other)->value('state'));
        $this->assertSame(1, DB::table('studio_events')->where('action', 'clone.cancel')->where('target', $other)->count());
    }

    public function test_revocation_stops_pending_work_and_keeps_the_request_for_audit(): void
    {
        $id = $this->withHeader('Idempotency-Key', (string) Str::uuid())->post('/v1/clone', $this->data + ['clip' => $this->clip()])->assertAccepted()->json('id');
        $source = DB::table('clone_requests')->value('source_id');
        $this->deleteJson("/v1/research/$source", $this->scope)->assertNoContent();
        $row = DB::table('clone_requests')->find($id);
        $this->assertSame(['cancelled', 'rights_revoked', null], [$row->state, $row->error_code, $row->source_id]);
        $this->assertNotNull(DB::table('source_permissions')->value('revoked_at'));
        (new AnalyzeClone($id, 1))->handle(new RemoteReference);
        $this->assertSame('cancelled', $this->read($id)['state']);
        $this->assertSame('rights_revoked', $this->read($id)['error_code']);
    }
}
