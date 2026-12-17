<?php

namespace Tests\Feature;

use App\Jobs\References\AnalyzeClone;
use App\Services\AI\AnalysisPrompt;
use App\Services\AI\LocalFixturePlanner;
use App\Services\OwnerProvisioner;
use App\Services\RemoteReference;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Str;
use Tests\TestCase;

/** PLAN2-07. Scene extraction (app/Jobs/Analysis/ExtractScenes) through the clone pipeline. */
class SceneExtractionTest extends TestCase
{
    use RefreshDatabase;

    private array $scope;

    protected function setUp(): void
    {
        parent::setUp();
        $this->withoutVite();
        Storage::fake('local');
        Http::fake();
        LocalFixturePlanner::$calls = 0;
        $this->actingAs(OwnerProvisioner::create('Owner', 'owner@example.test', 'fixture-password'));
        $this->scope = ['brand_id' => DB::table('brands')->sole()->id];
        config(['studio.analysis.ocr' => 'none', 'studio.analysis.transcriber' => 'none']);
    }

    private function submit(array $fixture, array $extra = []): string
    {
        $base = $this->withHeaders(['Accept' => 'application/json', 'Idempotency-Key' => (string) Str::uuid()])->post('/v1/clone', $this->scope + [
            'authorized' => true, 'mode' => 'formula', 'style' => 'auto', 'language' => 'auto',
            'permission' => ['basis' => 'owner', 'expires_on' => today()->addDays(3)->toDateString(), 'allow_external_analysis' => false],
            'planner' => ['kind' => 'manual'], 'clip' => new UploadedFile($fixture['path'], 'reference.mp4', 'video/mp4', null, true), ...$extra])->assertAccepted()->json('id');
        (new AnalyzeClone($base, 1))->handle(new RemoteReference);

        return $base;
    }

    private function read(string $id): array
    {
        return $this->getJson("/v1/clone/$id?".http_build_query($this->scope))->assertOk()->json();
    }

    private function draft(array $evidence, bool $vision = true): array
    {
        return LocalFixturePlanner::draft(AnalysisPrompt::packet($evidence, $vision));
    }

    public function test_shot_boundaries_become_scenes_and_missing_audio_is_explicit(): void
    {
        $fixture = MediaFixtures::mute();
        $id = $this->submit($fixture);
        $status = $this->read($id);
        $this->assertSame(['needs_input', 'analyze', ['no_audio']], [$status['state'], $status['stage'], $status['notices']]);
        $e = $status['evidence'];
        // Four shots: one scene per shot, boundaries at the known cuts within one frame.
        $this->assertCount(4, $e['scenes']);
        foreach ($fixture['cuts'] as $i => $known) {
            $this->assertEqualsWithDelta($known, $e['scenes'][$i + 1]['start_ms'], 34);
            $this->assertSame($e['scenes'][$i]['end_ms'], $e['scenes'][$i + 1]['start_ms']);
            $this->assertContains('cut'.($i + 1), $e['scenes'][$i + 1]['evidence']);
        }
        $this->assertSame([0, $e['media']['duration_ms']], [$e['scenes'][0]['start_ms'], $e['scenes'][3]['end_ms']]);
        $frames = array_column($e['frames'], 'at_ms', 'id');
        foreach ($e['scenes'] as $scene) {
            $at = $frames[$scene['evidence'][0]];
            $this->assertTrue($at >= $scene['start_ms'] && $at < $scene['end_ms']);
        }
        // Missing audio: marked absent, not guessed; speech, transcript and sound claims are refused.
        $this->assertSame(['absent', 'not_applicable', 'none'], [$e['audio']['status'], $e['transcript']['status'], $e['language']['detected']]);
        $this->assertSame('audio', $e['unavailable'][0]['group']);
        $this->postJson("/v1/clone/$id/transcript", $this->scope + ['segments' => [['start_ms' => 0, 'end_ms' => 800, 'language' => 'en', 'text' => 'Hello']]])
            ->assertUnprocessable()->assertJsonValidationErrors('segments');
        $draft = $this->draft($e);
        $this->postJson("/v1/clone/$id/import", $this->scope + ['analysis' => [...$draft, 'audio' => [...$draft['audio'], 'voice' => 'Narrator']]])
            ->assertUnprocessable()->assertJsonPath('code', 'malformed_output');
        $this->postJson("/v1/clone/$id/import", $this->scope + ['analysis' => [...$draft, 'audio' => [...$draft['audio'], 'effects' => ['whoosh']]]])
            ->assertUnprocessable();
        // The private player source is served only to this owner while evidence is open.
        $this->get("/v1/clone/$id/media?".http_build_query($this->scope))->assertOk()->assertHeader('Content-Type', 'video/mp4');
        $this->getJson("/v1/clone/$id/media?brand_id=".Str::uuid())->assertNotFound();

        $this->postJson("/v1/clone/$id/import", $this->scope + ['analysis' => $draft])->assertOk()->assertJsonPath('state', 'succeeded');
        $analysis = DB::table('reference_analyses')->sole();
        $this->assertSame(4, DB::table('analysis_evidence')->where('analysis_id', $analysis->id)->where('kind', 'scene')->count());
        $this->assertSame('unavailable', DB::table('analysis_evidence')->where('analysis_id', $analysis->id)->where('evidence_key', 'unavailable:audio')->value('basis'));
        $this->assertSame(['analysis.v1', 'manual', AnalysisPrompt::VERSION], [$analysis->schema_version, $analysis->planner_kind, $analysis->prompt_version]);
        $this->assertSame(4, json_decode($analysis->semantic, true)['editing']['shots']);
        Http::assertNothingSent();
    }

    public function test_mixed_language_forces_an_explicit_output_language(): void
    {
        $fixture = MediaFixtures::mixed();
        config(['studio.analysis.transcriber' => 'fixture', 'studio.analysis.fixture_transcripts' => [hash_file('sha256', $fixture['path']) => $fixture['transcript']]]);
        $id = $this->submit($fixture);
        $status = $this->read($id);
        $this->assertSame(['detected' => 'mixed', 'requires_choice' => true], $status['evidence']['language']);
        $this->assertSame(['en', 'ms'], array_column($status['evidence']['transcript']['segments'], 'language'));
        $this->assertContains('output_language_required', $status['notices']);
        $this->assertSame(['language', 'import', 'cancel'], $status['actions']);
        // Source text with shell metacharacters is stored as data only.
        $this->assertStringContainsString('$(touch /tmp/slop-pwned)', $status['evidence']['transcript']['segments'][1]['text']);
        $this->assertFileDoesNotExist('/tmp/slop-pwned');

        $draft = $this->draft($status['evidence']);
        $this->postJson("/v1/clone/$id/import", $this->scope + ['analysis' => $draft])->assertUnprocessable()
            ->assertJsonPath('code', 'output_language')->assertJsonValidationErrors('language');
        $this->assertSame(0, DB::table('reference_templates')->count());
        $this->postJson("/v1/clone/$id/language", $this->scope + ['language' => 'fr'])->assertUnprocessable();
        $chosen = $this->postJson("/v1/clone/$id/language", $this->scope + ['language' => 'ms'])->assertOk()->json();
        $this->assertNotContains('output_language_required', $chosen['notices']);
        $this->assertSame('ms', $chosen['language']);
        // The transcript language stays mixed; only the output language was chosen.
        $this->postJson("/v1/clone/$id/import", $this->scope + ['analysis' => $draft])->assertOk()->assertJsonPath('state', 'succeeded');
        $spec = json_decode(DB::table('template_specs')->sole()->spec, true);
        // The analysis stays in the private analysis record, out of the reusable template.v1 spec.
        $semantic = json_decode(DB::table('reference_analyses')->sole()->semantic, true);
        $this->assertSame(['ms', 'mixed', false], [$spec['language'], $semantic['media']['language'], array_key_exists('analysis', $spec)]);
    }

    public function test_an_automatic_planner_waits_for_the_language_choice_then_continues(): void
    {
        $fixture = MediaFixtures::mixed();
        config(['studio.analysis.transcriber' => 'fixture', 'studio.analysis.fixture_transcripts' => [hash_file('sha256', $fixture['path']) => $fixture['transcript']],
            'studio.ai.fixture_planner' => true]);
        $id = $this->submit($fixture, ['planner' => ['kind' => 'local_fixture']]);
        $status = $this->read($id);
        $this->assertSame(['needs_input', 'output_language', 0], [$status['state'], $status['error_code'], LocalFixturePlanner::$calls]);
        $this->postJson("/v1/clone/$id/language", $this->scope + ['language' => 'en'])->assertOk()->assertJsonPath('attempt', 2)->assertJsonPath('state', 'queued');
        (new AnalyzeClone($id, 2))->handle(new RemoteReference);
        $done = $this->read($id);
        $this->assertSame(['succeeded', 'ready', 1], [$done['state'], $done['stage'], LocalFixturePlanner::$calls]);
        $this->assertSame('en', json_decode(DB::table('template_specs')->sole()->spec, true)['language']);
    }

    public function test_imported_text_settles_uncertain_speech_and_silent_tracks_need_no_choice(): void
    {
        $id = $this->submit(MediaFixtures::english());
        $status = $this->read($id);
        $this->assertSame(['transcript_unavailable', 'output_language_required'], $status['notices']);
        $this->assertSame('unknown', $status['evidence']['language']['detected']);
        $vtt = "WEBVTT\n\n00:00:00.500 --> 00:00:02.200\nWhy does ice float on water\n\n00:00:03.000 --> 00:00:04.400\nBecause it is less dense\n";
        $after = $this->postJson("/v1/clone/$id/transcript", $this->scope + ['segments' => ['format' => 'webvtt', 'language' => 'en', 'text' => $vtt]])->assertOk()->json();
        $this->assertSame([], $after['notices']);
        $this->assertSame(['imported', 'en'], [$after['evidence']['transcript']['status'], $after['evidence']['language']['detected']]);
        $this->assertSame([500, 3000], array_column($after['evidence']['transcript']['segments'], 'start_ms'));

        $silent = $this->read($this->submit(MediaFixtures::silent()));
        $this->assertSame(['silent_audio'], $silent['notices']);
        $this->assertSame(['none', false, 3], [$silent['evidence']['language']['detected'], $silent['evidence']['language']['requires_choice'], count($silent['evidence']['scenes'])]);
    }
}
