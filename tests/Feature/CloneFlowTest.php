<?php

namespace Tests\Feature;

use App\Jobs\References\AnalyzeClone;
use App\Services\OwnerProvisioner;
use App\Services\RemoteReference;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Str;
use Symfony\Component\Process\Process;
use Tests\TestCase;

class CloneFlowTest extends TestCase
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
        $this->withHeaders(['Accept' => 'application/json', 'Idempotency-Key' => (string) Str::uuid()]);
    }

    private function clip(): UploadedFile
    {
        $path = Storage::disk('local')->path('clip.mp4');
        (new Process(['ffmpeg', '-loglevel', 'error', '-f', 'lavfi', '-i', 'color=s=48x64:r=30:d=2', '-c:v', 'libx264', '-movflags', '+faststart', $path]))->mustRun();

        return new UploadedFile($path, 'demo.mp4', 'video/mp4', null, true);
    }

    public function test_durable_upload_validation_and_registration(): void
    {
        $clip = $this->clip();
        $this->data['clip'] = $clip;
        $this->data['planner'] = ['kind' => 'claude-code', 'profile_id' => $this->profile('claude-code')];
        $this->data['permission']['allow_external_analysis'] = true;
        $base = $this->post('/v1/clone', $this->data)->assertAccepted()->json('status_url');
        $this->post('/v1/clone', $this->data)->assertJsonPath('status_url', $base);
        $this->post('/v1/clone', [...$this->data, 'language' => 'ms'])->assertConflict();
        $this->assertDatabaseCount('jobs', 1);
        $job = new AnalyzeClone(basename($base), 1);
        $job->handle(new RemoteReference);
        $job->handle(new RemoteReference);
        $this->getJson($base.'?brand_id='.Str::uuid())->assertNotFound();
        $e = $this->getJson($base.'?'.http_build_query($this->scope))->assertJsonPath('state', 'needs_input')->json('evidence');
        $this->assertSame('absent', $e['audio']['status']);
        $a = json_decode('{"schema": "analysis.v1", "media": {"duration_ms": 2000, "width": 48, "height": 64, "fps": 30, "language": "none"}, "overview": {"topic": "Why ice floats", "niche": "science", "purpose": "explain density", "audience": "curious beginners"}, "hook": {"statement": null, "visual": "ice cube at a waterline", "technique": "question", "end_ms": 1800, "evidence": ["frame1"]}, "trend": {"type": "evergreen", "viral_hypothesis": "A familiar observation has a surprising cause", "confidence": 0.65, "basis": "inferred"}, "story": {"beats": ["question", "demonstration", "answer"], "retention": ["reveal at 10 seconds"], "ending": "return to waterline", "cta": null}, "visual": {"style": "flat_cartoon", "palette": ["#E6F5FF", "#183642"], "type": "bold sans", "layout": "centered diagram"}, "editing": {"shots": 1, "pace": "continuous reveal", "transitions": ["scale"]}, "audio": {"voice": null, "music": null, "effects": [], "rhythm_bpm": null}, "captions": {"placement": "lower safe area", "emphasis": "key noun", "animation": "word highlight"}, "production": {"assets": ["original vector diagram"], "complexity": "low", "fit": "flat_cartoon"}, "originality": {"reuse": ["question then reveal"], "replace": ["script", "art", "audio"]}, "scenes": [{"id": "s1", "start_ms": 0, "end_ms": 2000, "purpose": "show density", "transcript": null, "visual": "cube floats", "background": "plain", "objects": ["cube", "glass"], "characters": [], "motion": "slow rise", "camera": "fixed", "captions": "highlight density", "audio_cues_ms": [], "transition": "loop", "rule": "reveal cause after effect", "evidence": ["frame1"]}], "evidence": [{"id": "frame1", "at_ms": 1000, "kind": "frame", "basis": "measured"}], "unknown": ["voice", "music", "rhythm_bpm", "transcript", "cta", "statement"]}', true);
        // Claude Code imports carry text evidence only: visual descriptions are rejected until they are null.
        $this->postJson($base.'/import', $this->scope + ['analysis' => $a])->assertUnprocessable()->assertJsonPath('code', 'malformed_output');
        $a['hook']['visual'] = $a['visual']['type'] = $a['visual']['layout'] = null;
        $a['captions'] = ['placement' => null, 'emphasis' => null, 'animation' => null];
        $a['visual']['palette'] = $a['scenes'][0]['objects'] = [];
        foreach (['visual', 'background', 'motion', 'camera', 'captions'] as $field) {
            $a['scenes'][0][$field] = null;
        }
        array_push($a['unknown'], 'visual', 'type', 'layout', 'placement', 'emphasis', 'animation', 'background', 'motion', 'camera', 'captions');
        $payload = $this->scope + ['analysis' => $a];
        foreach (['<script>', 'https://bad.test', '$(command)'] as $bad) {
            $invalid = $payload;
            $invalid['analysis']['overview']['topic'] = $bad;
            $this->postJson($base.'/import', $invalid)->assertUnprocessable();
        }
        $invalid = $payload;
        $invalid['analysis']['scenes'][0]['evidence'] = ['unknown'];
        $this->postJson($base.'/import', $invalid)->assertUnprocessable();
        $this->assertDatabaseCount('reference_templates', 0);
        $result = $this->postJson($base.'/import', $payload)->assertOk()->assertJsonPath('state', 'succeeded')->json('result');
        $this->postJson($base.'/import', $payload)->assertJsonPath('result', $result);
        $this->assertDatabaseCount('template_specs', 1);
        $this->assertSame('/templates/'.DB::table('reference_templates')->sole()->id.'/refine', $result);
    }

    public function test_permission_limits_and_no_unauthorized_fetch(): void
    {
        Http::fake();
        $url = 'https://youtube.com/shorts/abcdefgh';
        $this->postJson('/v1/clone', $this->data + ['url' => $url])->assertUnprocessable();
        $this->postJson('/v1/clone', [...$this->data, 'url' => $url, 'authorized' => false])->assertJsonValidationErrors('authorized');
        $this->postJson('/v1/clone', [...$this->data, 'url' => $url, 'mode' => 'reconstruction'])->assertJsonValidationErrors('permission.evidence');
        $this->post('/v1/clone', $this->data + ['clip' => UploadedFile::fake()->create('huge.mp4', 20481)])->assertJsonValidationErrors('clip');
        Http::assertNothingSent();
    }

    public function test_interruption_retry_and_cancellation(): void
    {
        config(['studio.research.clone_remote' => true, 'studio.research.remote_hosts' => ['media.test'], 'studio.outbound_paused' => false]);
        Http::fake(['media.test/*' => Http::response('', 302, ['Location' => 'https://localhost/a.mp4'])]);
        $base = $this->postJson('/v1/clone', $this->data + ['url' => 'https://media.test/a.mp4'])->assertAccepted()->json('status_url');
        $job = new AnalyzeClone(basename($base), 1);
        $job->handle(new RemoteReference(fn () => ['8.8.8.8']));
        Http::assertSentCount(1);
        $this->postJson($base.'/retry', $this->scope)->assertJsonPath('attempt', 2);
        $job->failed(null);
        $this->postJson($base.'/retry', $this->scope)->assertJsonPath('attempt', 2);
        $this->postJson($base.'/cancel', $this->scope)->assertJsonPath('state', 'cancelled');
        (new AnalyzeClone(basename($base), 2))->handle(new RemoteReference);
        Http::assertSentCount(1);
    }

    private function profile(string $platform): string
    {
        $id = (string) Str::uuid();
        DB::table('studio_connections')->insert([...$this->scope, 'id' => $id, 'platform' => $platform, 'label' => 'Test profile', 'created_at' => now(), 'updated_at' => now()]);

        return $id;
    }
}
