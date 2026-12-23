<?php

namespace Tests\Feature;

use App\Services\External\ElevenLabs;
use App\Services\External\Modal;
use App\Services\External\Services;
use App\Services\Films\PreviewBudget;
use App\Services\OwnerProvisioner;
use App\Services\PlanRenderer;
use App\Services\Rendering\HyperFrames;
use App\Services\Rendering\Narration;
use App\Services\Spend;
use App\Support\ServiceFailed;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\Client\ConnectionException;
use Illuminate\Http\Client\Factory;
use Illuminate\Http\Client\Request;
use Illuminate\Support\Facades\Crypt;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\Queue;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Str;
use Symfony\Component\HttpKernel\Exception\HttpException;
use Symfony\Component\Process\Process;
use Tests\TestCase;

/** ElevenLabs narration and Modal rendering, with simulated HTTP only. */
class ExternalServicesTest extends TestCase
{
    use PlanFixture, RefreshDatabase;

    private const ENDPOINT = 'https://studio--slopmachine-render-web.modal.run';

    private const VOICE = 'JBFqnCBsd6RMkjVDRZzb';

    private object $brand;

    private string $revision;

    protected function setUp(): void
    {
        parent::setUp();
        $this->withoutVite();
        Http::preventStrayRequests();
        Queue::fake();
        $disk = Storage::fake('external-'.getmypid());
        Storage::set('local', $disk);
        $this->beforeApplicationDestroyed(fn () => $disk->deleteDirectory(''));
        $owner = OwnerProvisioner::create('Owner', 'external@example.test', 'example-password');
        $this->actingAs($owner);
        $this->brand = DB::table('brands')->sole();
        $this->revision = $this->approvedRevision($this->brand, $owner->id, 'en')['revision'];
        config(['hyperframes.enabled' => true, 'studio.elevenlabs.enabled' => true, 'studio.modal.enabled' => false, 'studio.modal.poll_seconds' => 0]);
        Spend::setControls($this->brand->workspace_id, ['paid_enabled' => true]);
    }

    private function connect(string $platform, array $overrides = []): string
    {
        $data = $platform === 'modal'
            ? ['secret' => 'ws-private-secret', 'settings' => ['endpoint' => self::ENDPOINT, 'token_id' => 'wk-public-id']]
            : ['secret' => 'sk-private-key', 'settings' => ['voice_id' => self::VOICE, 'model_id' => 'eleven_v4']];
        $this->postJson('/studio-connections', ['brand_id' => $this->brand->id, 'platform' => $platform, 'label' => 'Main', ...$data, ...$overrides])->assertRedirect();

        return DB::table('studio_connections')->where('platform', $platform)->sole()->id;
    }

    private function licensed(): void
    {
        $spec = json_decode(DB::table('template_specs')->find($this->revision)->spec, true);
        $spec['audio']['voice'] = 'licensed_voice';
        $json = json_encode($spec);
        DB::table('template_specs')->where('id', $this->revision)->update(['spec' => $json, 'digest' => hash('sha256', $json)]);
    }

    /** A spoken-length tone as MP3, standing in for a returned take. */
    private function audio(float $seconds = 1.2): string
    {
        $process = new Process(['/usr/bin/ffmpeg', '-v', 'error', '-f', 'lavfi', '-i', "sine=frequency=220:duration=$seconds", '-ac', '1', '-ar', '44100', '-f', 'mp3', '-']);

        return $process->mustRun()->getOutput();
    }

    private function preview(string $key = 'one', string $topic = 'water in a glass'): object
    {
        return PlanRenderer::preview($this->brand, $this->revision, ['topic' => $topic, 'scope' => 'full'], $key);
    }

    private function row(string $id): object
    {
        return DB::table('plan_render_attempts')->find($id);
    }

    public function test_connections_keep_secrets_private_and_replace_the_previous_one(): void
    {
        $first = $this->connect('elevenlabs');
        $second = $this->connect('elevenlabs', ['secret' => 'sk-second-key']);
        $this->assertNotSame($first, $second);
        $this->assertSame('sk-second-key', Crypt::decryptString(DB::table('studio_connections')->sole()->secret));
        $this->connect('modal');
        $this->get('/ai-provider')->assertOk()->assertDontSee('sk-second-key')->assertDontSee('ws-private-secret')->assertInertia(fn ($page) => $page
            ->where('connectionsList', fn ($rows) => collect($rows)->pluck('service', 'platform')->map(fn ($s) => [$s['blocked'] === null, $s['used'], $s['unit']])->sortKeys()->all()
                === ['elevenlabs' => [true, 0, 'characters'], 'modal' => [false, 0, 'seconds']])
            ->where('serviceOptions.voice_models.eleven_v4', 'Eleven v4'));
        $this->get('/accounts')->assertInertia(fn ($page) => $page->where('connectionsList', fn ($rows) => collect($rows)->every(fn ($r) => ! isset($r['settings'], $r['service']))));
        foreach ([
            ['modal', ['settings' => ['endpoint' => 'https://modal.run.evil.example', 'token_id' => 'wk-public-id']], 'settings.endpoint'],
            ['modal', ['settings' => ['endpoint' => 'http://studio.modal.run', 'token_id' => 'wk-public-id']], 'settings.endpoint'],
            ['modal', ['settings' => ['endpoint' => 'https://a.b.c.modal.run', 'token_id' => 'wk-public-id']], 'settings.endpoint'],
            ['modal', ['settings' => ['endpoint' => 'https://studio.us-east.modal.run/renders', 'token_id' => 'wk-public-id']], 'settings.endpoint'],
            ['modal', ['settings' => ['endpoint' => self::ENDPOINT.'/path', 'token_id' => 'wk-public-id']], 'settings.endpoint'],
            ['modal', ['settings' => ['endpoint' => self::ENDPOINT, 'token_id' => 'ak-wrong-kind']], 'settings.token_id'],
            ['elevenlabs', ['settings' => ['voice_id' => '../user', 'model_id' => 'eleven_v4']], 'settings.voice_id'],
            ['elevenlabs', ['settings' => ['voice_id' => self::VOICE, 'model_id' => 'other']], 'settings.model_id'],
            ['openai', ['settings' => ['voice_id' => self::VOICE]], 'settings'],
        ] as [$platform, $data, $error]) {
            $this->postJson('/studio-connections', ['brand_id' => $this->brand->id, 'platform' => $platform, 'label' => 'Main', 'secret' => 'key', ...$data])->assertJsonValidationErrors($error);
        }
        $this->postJson('/studio-connections', ['brand_id' => $this->brand->id, 'platform' => 'modal', 'label' => 'Main', 'secret' => 'as-x',
            'settings' => ['endpoint' => self::ENDPOINT, 'token_id' => 'ak-wrong-kind']])->assertJsonPath('errors', fn ($e) => str_contains($e['settings.token_id'][0], 'Proxy Auth Tokens'));
    }

    public function test_checking_a_connection_reports_the_plan_or_renderer_without_spending(): void
    {
        $id = $this->connect('elevenlabs');
        Http::fake([ElevenLabs::API.'/user/subscription' => Http::response(['tier' => 'creator', 'character_count' => 21000, 'character_limit' => 121000])]);
        $this->postJson("/studio-connections/$id/check", ['brand_id' => $this->brand->id])->assertRedirect();
        $this->assertSame('Creator plan · 100,000 of 121,000 credits left', json_decode(DB::table('studio_connections')->find($id)->settings, true)['checked']['message']);
        Http::assertSent(fn (Request $r) => $r->hasHeader('xi-api-key', 'sk-private-key'));

        $modal = $this->connect('modal');
        $check = fn () => $this->postJson("/studio-connections/$modal/check", ['brand_id' => $this->brand->id]);
        $check()->assertJsonValidationErrors('connection');
        config(['studio.modal.enabled' => true]);
        Http::fake([self::ENDPOINT.'/health' => Http::sequence()->push(['ok' => true, 'build' => 'old'])->push('', 401)->push('', 403)->push(['ok' => true, 'build' => HyperFrames::BUILD])]);
        $check()->assertJsonValidationErrors(['connection' => 'different renderer version']);
        $check()->assertJsonValidationErrors(['connection' => 'rejected the proxy token']);
        $check()->assertJsonValidationErrors(['connection' => 'workspace permissions']);
        $check()->assertRedirect();
        Http::assertSent(fn (Request $r) => $r->hasHeader('Modal-Key', 'wk-public-id') && $r->hasHeader('Modal-Secret', 'ws-private-secret'));
        $this->assertDatabaseCount('service_usage', 0);
    }

    public function test_design_containers_respect_remaining_credit_and_do_not_reserve_a_join(): void
    {
        config(['studio.modal.enabled' => true, 'studio.modal.monthly_seconds' => 2400]);
        $this->connect('modal');
        Http::fake([
            self::ENDPOINT.'/films' => Http::response([], 202),
            self::ENDPOINT.'/films/*' => Http::response(['state' => 'succeeded', 'seconds' => 24, 'output' => ['ok' => true]]),
        ]);
        $draw = fn () => Modal::film($this->brand, ['mode' => 'stills', 'only' => range(1, 13)], [], '', fn () => true, fn () => null, designs: true);
        $draw();
        $draw();
        $posts = Http::recorded(fn (Request $r) => $r->method() === 'POST')->values();
        $this->assertSame(2, $posts[0][0]['parts']);
        $this->assertArrayNotHasKey('parts', $posts[1][0]->data());
        $this->assertSame(48, (int) DB::table('service_usage')->where('service', 'modal')->sum('used'));
    }

    public function test_expired_modal_preview_never_reserves_or_submits(): void
    {
        config(['studio.modal.enabled' => true]);
        $this->connect('modal');
        Http::fake();
        PreviewBudget::start(300);
        try {
            Modal::film($this->brand, ['mode' => 'stills'], [], '', fn () => true, fn () => null);
            $this->fail('Expected the preview deadline to stop submission.');
        } catch (ServiceFailed $error) {
            $this->assertSame('preview_timeout', $error->reason);
        } finally {
            PreviewBudget::clear();
        }
        Http::assertNothingSent();
        $this->assertDatabaseCount('service_usage', 0);
    }

    public function test_every_switch_blocks_a_licensed_voice_before_anything_is_queued(): void
    {
        $this->licensed();
        $blocked = function (string $reason) {
            try {
                $this->preview();
                $this->fail('Expected a refusal');
            } catch (HttpException $e) {
                $this->assertSame(409, $e->getStatusCode());
                $this->assertStringContainsString($reason, $e->getMessage());
            }
        };
        $blocked('Connect ElevenLabs');
        $this->connect('elevenlabs');
        foreach ([['studio.elevenlabs.enabled', false, true, 'switched off'], ['studio.outbound_paused', true, false, 'paused']] as [$key, $off, $on, $reason]) {
            config([$key => $off]);
            $blocked($reason);
            config([$key => $on]);
        }
        foreach ([['paid_enabled', false, 'paid work'], ['spending_frozen', true, 'frozen'], ['work_paused', true, 'paused']] as [$switch, $value, $reason]) {
            Spend::setControls($this->brand->workspace_id, [$switch => $value]);
            $blocked($reason);
            Spend::setControls($this->brand->workspace_id, [$switch => ! $value]);
        }
        $this->assertDatabaseCount('plan_render_attempts', 0);
        $this->preview();
        $this->assertDatabaseCount('plan_render_attempts', 1);
        Http::assertNothingSent();
    }

    public function test_each_line_is_bought_once_and_fitted_to_its_scene(): void
    {
        $this->licensed();
        $this->connect('elevenlabs');
        $manifest = json_decode($this->row($this->preview()->id)->manifest, true);
        $this->assertSame(['licensed', self::VOICE], [$manifest['voice'], $manifest['narrator']['voice_id']]);
        $characters = array_sum(array_map(fn ($s) => mb_strlen($s['text']), $manifest['scenes']));
        $this->assertSame($characters, ElevenLabs::pending($this->brand, $manifest));
        Http::fake([ElevenLabs::API.'/text-to-speech/*' => Http::response($this->audio(), 200, ['request-id' => 'req-1'])]);
        $clips = ElevenLabs::clips($this->brand, $manifest, 'job-a', fn () => true);
        $scenes = count($manifest['scenes']);
        Http::assertSentCount($scenes);
        Http::assertSent(fn (Request $r) => str_ends_with($r->url(), self::VOICE.'?output_format=mp3_44100_128') && $r['model_id'] === 'eleven_v4' && $r['language_code'] === 'en');
        foreach ($manifest['scenes'] as $i => $scene) {
            $pcm = base64_decode($clips['cache'][(string) $i]);
            $this->assertSame(hash('sha256', $pcm), $clips['reuse'][$i]['sha256']);
            $this->assertEqualsWithDelta($scene['duration_ms'] * 96, strlen($pcm), 3200);
            $this->assertSame(0, strlen($pcm) % 3200);
        }
        // The same lines in another job, even with new timing, cost nothing more.
        $manifest['scenes'][1]['duration_ms'] += 2000;
        $again = ElevenLabs::clips($this->brand, $manifest, 'job-b', fn () => true);
        $this->assertSame($clips['cache']['0'], $again['cache']['0']);
        Http::assertSentCount($scenes);
        $this->assertSame(0, ElevenLabs::pending($this->brand, $manifest));
        $this->assertSame($characters, Services::used($this->brand->workspace_id, 'elevenlabs'));
        $this->assertSame($scenes, DB::table('service_usage')->where('state', 'settled')->where('reference', 'req-1')->count());
    }

    public function test_film_lines_are_recorded_a_few_at_a_time_and_each_bought_once(): void
    {
        $this->licensed();
        $this->connect('elevenlabs');
        $narrator = ElevenLabs::narrator($this->brand);
        $lines = array_map(fn ($i) => ['text' => "Line number $i is spoken here.", 'direction' => ''], range(0, 6));
        $lines[5]['text'] = $lines[1]['text'];
        Http::fake([ElevenLabs::API.'/text-to-speech/*' => fn (Request $r) => str_contains($r['text'], 'refused')
            ? Http::response('', 429) : Http::response($this->audio().'#'.$r['text'], 200, ['request-id' => 'req'])]);
        $counts = [];
        $takes = ElevenLabs::lines($this->brand, $narrator, 'en', $lines, 'film-a', fn () => true, function (int $n) use (&$counts) {
            $counts[] = $n;
        });
        $this->assertCount(7, $takes);
        foreach ($lines as $i => $line) {
            $this->assertStringEndsWith('#'.$line['text'], $takes[$i], "take $i is in its place");
        }
        Http::assertSentCount(6);
        $this->assertSame(7, end($counts));
        $this->assertSame($counts, array_values(array_unique($counts)), 'the count only rises');
        $this->assertSame(6, DB::table('service_usage')->where('state', 'settled')->count());

        // Bought lines cost nothing; a refused line fails the job, and the others in its batch stay bought.
        $lines[] = ['text' => 'This one is refused.', 'direction' => ''];
        $lines[] = ['text' => 'A new line is fine.', 'direction' => ''];
        try {
            ElevenLabs::lines($this->brand, $narrator, 'en', $lines, 'film-b', fn () => true);
            $this->fail('Expected a refusal');
        } catch (ServiceFailed $e) {
            $this->assertSame('elevenlabs_busy', $e->reason);
        }
        Http::assertSentCount(8);
        $this->assertSame(7, DB::table('voice_takes')->count());
        $this->assertSame(1, DB::table('service_usage')->where('state', 'released')->count());
        // Every line lock was let go: the same lines again are served at once from what was bought.
        array_splice($lines, 7, 1);
        $this->assertCount(8, ElevenLabs::lines($this->brand, $narrator, 'en', $lines, 'film-c', fn () => true));
        Http::assertSentCount(8);
    }

    public function test_voice_failures_are_explained_counted_safely_and_never_replaced_by_another_voice(): void
    {
        $this->licensed();
        $this->connect('elevenlabs');
        $manifest = json_decode($this->row($this->preview()->id)->manifest, true);
        $attempt = function (string $job) use ($manifest): string {
            try {
                ElevenLabs::clips($this->brand, $manifest, $job, fn () => true);
            } catch (ServiceFailed $e) {
                return $e->reason;
            }
            $this->fail('Expected a failure');
        };
        $state = fn () => DB::table('service_usage')->orderByDesc('created_at')->orderByDesc('id')->pluck('state')->countBy()->sortKeys()->all();
        Http::fakeSequence(ElevenLabs::API.'/text-to-speech/*')->push(['detail' => 'sk-private-key'], 401)->push('', 429)->push('', 500)
            ->whenEmpty(fn () => throw new ConnectionException('timed out'));
        $this->assertSame('elevenlabs_key', $attempt('a'));
        $this->assertSame('elevenlabs_busy', $attempt('b'));
        $this->assertSame(['released' => 2], $state());
        $this->assertSame(0, Services::used($this->brand->workspace_id, 'elevenlabs'));
        $this->assertSame('elevenlabs_error', $attempt('c'));
        $this->assertSame('elevenlabs_unknown', $attempt('d'));
        $this->assertSame(['released' => 2, 'unknown' => 2], $state());
        $this->assertSame(2 * mb_strlen($manifest['scenes'][0]['text']), Services::used($this->brand->workspace_id, 'elevenlabs'));
        config(['studio.elevenlabs.monthly_characters' => 2 * mb_strlen($manifest['scenes'][0]['text'])]);
        $this->assertSame('elevenlabs_cap', $attempt('e'));
        $this->assertDatabaseCount('voice_takes', 0);

        // The job stores the safe message only, and a local voice is never accepted in its place.
        $job = DB::table('plan_render_attempts')->value('id');
        PlanRenderer::run($job);
        $status = PlanRenderer::status($this->brand, $job);
        $this->assertSame(['failed', 'elevenlabs_cap'], [$status['state'], $status['error']]);
        $this->assertStringContainsString('monthly limit reached', $status['message']);
        $this->assertStringNotContainsString('sk-private-key', json_encode($this->row($job)));
        $this->expectException(HttpException::class);
        $list = array_map(fn ($i) => ['i' => $i, 'reused' => false, 'sha256' => str_repeat('a', 64)], array_keys($manifest['scenes']));
        Narration::verify($manifest, ['narration' => $list], '/nonexistent');
    }

    public function test_narration_too_long_for_its_scene_stops_with_the_scene_number(): void
    {
        $this->licensed();
        $this->connect('elevenlabs');
        $manifest = json_decode($this->row($this->preview()->id)->manifest, true);
        Http::fake([ElevenLabs::API.'/text-to-speech/*' => Http::response($this->audio($manifest['scenes'][0]['duration_ms'] / 1000 * 1.8))]);
        $this->expectExceptionMessage('scene 1 is too long');
        ElevenLabs::clips($this->brand, $manifest, 'job', fn () => true);
    }

    /** Simulates the deployed app: signs a report for whatever manifest it receives. */
    private function modal(callable $status, array $overrides = []): void
    {
        $sent = null;
        Http::fake(function (Request $r) use (&$sent, $status, $overrides) {
            $path = parse_url($r->url(), PHP_URL_PATH);
            if ($r->method() === 'POST') {
                $sent = $r->data();

                return Http::response(['id' => $sent['manifest']['job']], 202);
            }
            if ($r->method() === 'DELETE') {
                return Http::response(['ok' => true]);
            }
            if (str_contains($path, '/files/')) {
                return Http::response('not a real video');
            }
            if ($early = $status()) {
                return $early;
            }
            $m = $sent['manifest'];
            $frames = (int) round($m['duration_ms'] * .03);
            $result = json_encode(array_intersect_key($m, array_flip(['digest', 'job', 'build', 'fence', 'version', 'attempt', 'profile'])) + ['frames' => $frames, 'width' => 540, 'height' => 960, 'audio' => true,
                'coverFrame' => 0, 'qa' => true, 'video' => hash('sha256', 'not a real video'), 'cover' => hash('sha256', 'not a real video'), 'loudness' => ['lufs' => -14.1, 'true_peak' => -2, 'range' => 4, 'music_gap' => null], ...$overrides]);

            return Http::response(['state' => 'succeeded', 'seconds' => 41.2, 'files' => ['out.mp4', 'cover.png'], 'envelope' => ['result' => $result, 'signature' => hash_hmac('sha256', $result, $sent['secret'])]]);
        });
    }

    public function test_modal_results_pass_the_same_checks_as_local_renders(): void
    {
        config(['studio.modal.enabled' => true, 'hyperframes.enabled' => false]);
        $this->connect('modal');
        $job = $this->preview()->id;
        $this->assertSame('modal', $this->row($job)->runner);
        $polls = 0;
        $this->modal(function () use (&$polls) {
            return $polls++ < 2 ? Http::response(['state' => 'running'], 202) : null;
        });
        PlanRenderer::run($job);
        // Signed but not a playable video with its captions: refused by the studio, not trusted because it was signed.
        $this->assertSame(['failed', 'render_failed'], [$this->row($job)->state, $this->row($job)->error]);
        $this->assertSame(3, $polls);
        $usage = DB::table('service_usage')->sole();
        $this->assertSame(['settled', 42, 'modal'], [$usage->state, (int) $usage->used, $usage->service]);
        $this->assertDatabaseCount('plan_assets', 0);
        Http::assertSent(fn (Request $r) => $r->method() === 'DELETE' && str_ends_with($r->url(), "/renders/$job"));
        Http::assertSent(fn (Request $r) => str_starts_with($r->url(), self::ENDPOINT) && $r->hasHeader('Modal-Key', 'wk-public-id'));
        Http::assertSent(fn (Request $r) => $r->method() === 'POST' && ($r['parts'] ?? null) === 8);
    }

    public function test_modal_cancellation_failure_and_limits_stop_without_a_local_fallback(): void
    {
        config(['studio.modal.enabled' => true]);
        $this->connect('modal');
        $cancelled = $this->preview('cancel')->id;
        $this->modal(function () use ($cancelled) {
            PlanRenderer::status($this->brand, $cancelled, true);

            return Http::response(['state' => 'running'], 202);
        });
        PlanRenderer::run($cancelled);
        $this->assertSame('cancelled', $this->row($cancelled)->state);
        Http::assertSent(fn (Request $r) => $r->method() === 'DELETE');

        $failed = $this->preview('failed', 'steam from a cup')->id;
        Http::swap(new Factory);
        Http::preventStrayRequests();
        $this->modal(fn () => Http::response(['state' => 'failed', 'seconds' => 12]));
        PlanRenderer::run($failed);
        $this->assertSame(['failed', 'modal_render'], [$this->row($failed)->state, $this->row($failed)->error]);

        config(['studio.modal.monthly_seconds' => 600]);
        $capped = $this->preview('capped', 'ice in a cup')->id;
        PlanRenderer::run($capped);
        $this->assertSame('modal_cap', $this->row($capped)->error);
        $this->assertStringContainsString('Modal monthly limit', PlanRenderer::status($this->brand, $capped)['message']);
        $this->assertSame(0, DB::table('service_usage')->where('state', 'held')->count());
    }

    public function test_a_refused_master_can_be_tried_again_but_an_unclear_one_cannot(): void
    {
        $this->licensed();
        $this->connect('elevenlabs');
        $scenes = array_fill(0, 6, ['text' => 'Water finds its level.', 'duration_ms' => 5000]);
        $produce = function () use ($scenes): string {
            try {
                PlanRenderer::produce($this->brand, $this->revision, 'Water levels', $scenes, 'episode:test');
            } catch (ServiceFailed $e) {
                return $e->reason;
            }
            $this->fail('Expected a failure');
        };
        Http::fakeSequence()->push('', 429)->push('', 402)->push('', 503)->whenEmpty(Http::response($this->audio()));
        $this->assertSame('elevenlabs_busy', $produce());
        $this->assertSame('elevenlabs_credits', $produce());
        $this->assertSame('elevenlabs_error', $produce());
        $this->assertSame('elevenlabs_error', $produce());
        Http::assertSentCount(3);
        $this->assertDatabaseCount('plan_render_attempts', 1);
    }

    public function test_a_licensed_voice_renders_a_complete_video_with_the_real_worker(): void
    {
        if (! getenv('HYPERFRAMES_MATRIX')) {
            $this->markTestSkipped('Run HYPERFRAMES_MATRIX=1 with the worker installed.');
        }
        $this->licensed();
        $this->connect('elevenlabs');
        Http::fake([ElevenLabs::API.'/text-to-speech/*' => Http::response($this->audio(1.0))]);
        $job = $this->preview()->id;
        PlanRenderer::run($job);
        $status = PlanRenderer::status($this->brand, $job);
        $this->assertSame(['succeeded', null, true, 'elevenlabs', 'local'], [$status['state'], $status['error'], $status['qa'], $status['cost']['basis'], $status['runner']]);
        $this->assertEqualsWithDelta(-14, $status['loudness']['lufs'], 1);
        $report = json_decode($this->row($job)->report, true);
        $this->assertSame([true], array_values(array_unique(array_column($report['narration'], 'reused'))));
        $this->assertDatabaseCount('template_narration_assets', 0);
    }

    /** MODAL_LOCAL_PYTHON is a Python with modal, fastapi and uvicorn. Requests to modal.run are rewritten to it. */
    public function test_the_modal_app_renders_for_the_studio_over_real_http(): void
    {
        $python = getenv('MODAL_LOCAL_PYTHON');
        if (! $python) {
            $this->markTestSkipped('Set MODAL_LOCAL_PYTHON to run the Modal routes locally.');
        }
        $port = random_int(20000, 40000);
        $server = new Process([$python, 'serve_local.py', (string) $port], base_path('workers/modal'), ['PYTHONDONTWRITEBYTECODE' => '1'], timeout: 400);
        $server->start();
        try {
            for ($i = 0; $i < 100 && ! @fsockopen('127.0.0.1', $port); $i++) {
                usleep(200000);
            }
            Http::allowStrayRequests();
            Http::globalRequestMiddleware(fn ($request) => $request->withUri($request->getUri()->withScheme('http')->withHost('127.0.0.1')->withPort($port)));
            config(['studio.modal.enabled' => true, 'hyperframes.enabled' => false, 'studio.modal.poll_seconds' => 1]);
            $id = $this->connect('modal');
            $this->postJson("/studio-connections/$id/check", ['brand_id' => $this->brand->id])->assertRedirect();
            $job = $this->preview()->id;
            PlanRenderer::run($job);
            $status = PlanRenderer::status($this->brand, $job);
            $this->assertSame(['succeeded', null, true, 'modal'], [$status['state'], $status['error'], $status['qa'], $status['runner']], $server->getErrorOutput());
            $this->assertDatabaseCount('plan_assets', 2);
            $this->assertGreaterThan(0, DB::table('template_narration_assets')->count(), 'local narration made on Modal is kept for later tests');
            $usage = DB::table('service_usage')->sole();
            $this->assertSame('settled', $usage->state);
            $this->assertSame(404, Http::get(self::ENDPOINT."/renders/$job")->status(), 'the finished job is deleted');
        } finally {
            $server->stop(1);
        }
    }

    public function test_other_workspaces_cannot_check_or_use_a_connection(): void
    {
        $id = $this->connect('elevenlabs');
        $this->flushSession();
        $this->actingAs(OwnerProvisioner::create('Other', 'other@example.test', 'ExampleOwnerPassword!123'));
        $brand = DB::table('brands')->where('id', '!=', $this->brand->id)->sole();
        $this->postJson("/studio-connections/$id/check", ['brand_id' => $brand->id])->assertNotFound();
        $this->assertNull(Services::connection($brand, 'elevenlabs'));
        $this->assertTrue(Str::isUuid($id));
        Http::assertNothingSent();
    }
}
