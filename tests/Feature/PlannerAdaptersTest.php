<?php

namespace Tests\Feature;

use App\Jobs\References\AnalyzeClone;
use App\Services\AI\AnalysisPrompt;
use App\Services\AI\LocalFixturePlanner;
use App\Services\AI\Planners;
use App\Services\CodexSubscription;
use App\Services\MediaAnalysis\MediaAnalyzer;
use App\Services\OwnerProvisioner;
use App\Services\RemoteReference;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\File;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Str;
use Illuminate\Testing\TestResponse;
use Tests\TestCase;

/**
 * PLAN2-08. Planner adapters with a fake Codex CLI only (tests/Fixtures/clone/fake-codex.php):
 * capability checks, two isolated profiles, expired sign-in, usage limit, unsupported vision,
 * wrong brand, Claude Code import, disabled paid API keys and data-only prompts. No live CLI,
 * login, network request or paid call happens.
 */
class PlannerAdaptersTest extends TestCase
{
    use RefreshDatabase;

    private string $root;

    private object $brand;

    private array $scope;

    protected function setUp(): void
    {
        parent::setUp();
        $this->withoutVite();
        $this->root = sys_get_temp_dir().'/planner-test-'.Str::uuid();
        File::makeDirectory($this->root.'/app/private', 0700, true);
        $this->app->useStoragePath($this->root);
        Storage::fake('local');
        Http::fake();
        $binary = $this->root.'/fake-codex';
        file_put_contents($binary, "#!/usr/bin/env php\n".file_get_contents(base_path('tests/Fixtures/clone/fake-codex.php')));
        chmod($binary, 0700);
        config(['services.codex.binary' => $binary, 'studio.research.clone_ai' => true, 'studio.analysis.ocr' => 'none', 'studio.analysis.transcriber' => 'fixture']);
        $this->actingAs(OwnerProvisioner::create('Owner', 'owner@example.test', 'fixture-password'));
        $this->brand = DB::table('brands')->sole();
        $this->scope = ['brand_id' => $this->brand->id];
        LocalFixturePlanner::$calls = 0;
        @unlink('/tmp/slop-pwned');
    }

    protected function tearDown(): void
    {
        File::deleteDirectory($this->root);
        parent::tearDown();
    }

    private function profile(string $platform, ?string $brand = null, bool $signedIn = true): object
    {
        $id = (string) Str::uuid();
        DB::table('studio_connections')->insert(['id' => $id, 'brand_id' => $brand ?? $this->brand->id, 'platform' => $platform, 'label' => ucfirst($platform).' '.substr($id, 0, 4), 'created_at' => now(), 'updated_at' => now()]);
        if ($platform === 'codex') {
            File::makeDirectory($this->home($id), 0700, true);
            if ($signedIn) {
                file_put_contents($this->home($id).'/auth.json', 'Logged in using ChatGPT');
            }
        }

        return (object) ['id' => $id, 'brand_id' => $brand ?? $this->brand->id, 'platform' => $platform];
    }

    private function home(string $id): string
    {
        return storage_path("app/private/codex/$id");
    }

    private function calls(string $id): array
    {
        $file = $this->home($id).'/calls.log';

        return is_file($file) ? array_map(fn ($l) => json_decode($l, true), file($file, FILE_IGNORE_NEW_LINES)) : [];
    }

    private function fixture(string $name): array
    {
        $fixture = MediaFixtures::$name();
        config(['studio.analysis.fixture_transcripts' => [hash_file('sha256', $fixture['path']) => $fixture['transcript']]]);

        return $fixture;
    }

    private function submit(array $fixture, array $planner, bool $transfer = true, array $extra = []): TestResponse
    {
        return $this->withHeaders(['Accept' => 'application/json', 'Idempotency-Key' => (string) Str::uuid()])->post('/v1/clone', $this->scope + [
            'authorized' => true, 'mode' => 'formula', 'style' => 'auto', 'language' => 'auto',
            'permission' => ['basis' => 'owner', 'expires_on' => today()->addDays(3)->toDateString(), 'allow_external_analysis' => $transfer],
            'planner' => $planner, 'clip' => new UploadedFile($fixture['path'], 'reference.mp4', 'video/mp4', null, true), ...$extra]);
    }

    private function work(string $id, int $attempt = 1): array
    {
        (new AnalyzeClone($id, $attempt))->handle(new RemoteReference);

        return $this->getJson("/v1/clone/$id?".http_build_query($this->scope))->assertOk()->json();
    }

    /** What the studio would measure for this fixture: the evidence packet a text-only planner receives. */
    private function blind(array $fixture, bool $vision = false): string
    {
        $e = MediaAnalyzer::configured()->analyze($fixture['path'], 'research-evidence/expected');

        return json_encode(LocalFixturePlanner::draft(AnalysisPrompt::packet($e, $vision)));
    }

    private function noSpend(): void
    {
        Http::assertNothingSent();
        $this->assertSame(0, DB::table('budget_reservations')->count());
        $this->assertSame(0, DB::table('provider_calls')->count());
        $this->assertSame(0, DB::table('cost_entries')->count());
        $this->assertSame(0, DB::table('spend_authorizations')->count());
        $this->assertFileDoesNotExist('/tmp/slop-pwned');
    }

    public function test_capability_checks_distinguish_every_state(): void
    {
        $p = $this->profile('codex');
        $status = fn (string $task = Planners::TASK) => CodexSubscription::status($this->brand, $p, $task);
        config(['studio.research.clone_ai' => false]);
        $this->assertSame('disabled', $status()->code);
        config(['studio.research.clone_ai' => true, 'services.codex.binary' => $this->root.'/missing-codex']);
        $this->assertSame('cli_absent', $status()->code);
        config(['services.codex.binary' => $this->root.'/fake-codex']);
        file_put_contents($this->root.'/version', '0.20.0');
        $this->assertSame(['unsupported_capability', 'cli_version'], [$status()->code, $status()->detail]);
        unlink($this->root.'/version');
        $vision = $status('clone.analysis.visual');
        $this->assertSame(['unsupported_capability', 'vision', false], [$vision->code, $vision->detail, $vision->capabilities['vision']]);
        file_put_contents($this->home($p->id).'/auth.json', 'Not logged in');
        $this->assertSame('login_missing', $status()->code);
        $this->assertStringContainsString('studio:codex-login '.$p->id, $status()->remedy);
        file_put_contents($this->home($p->id).'/auth.json', 'Logged in using ChatGPT');
        $unknown = $status();
        $this->assertSame(['quota_unknown', null, true, false], [$unknown->code, $unknown->resetAt, $unknown->runnable(), $unknown->capabilities['vision']]);
        // Observed quota readings: exhausted with and without a known reset, and ready.
        DB::table('planner_probes')->where('connection_id', $p->id)->update(['status' => 'quota_exhausted', 'used_percent' => 100, 'reset_at' => now()->addHour(), 'checked_at' => now()]);
        $exhausted = $status();
        $this->assertSame(['quota_exhausted', false], [$exhausted->code, $exhausted->runnable()]);
        $this->assertNotNull($exhausted->resetAt);
        DB::table('planner_probes')->where('connection_id', $p->id)->update(['reset_at' => null]);
        $this->assertSame(['quota_exhausted', null], [$status()->code, $status()->resetAt]);
        $this->assertStringContainsString('without a reset time', $status()->remedy);
        DB::table('planner_probes')->where('connection_id', $p->id)->update(['status' => 'ready', 'used_percent' => 40, 'reset_at' => now()->addHours(2), 'checked_at' => now()]);
        $ready = $status();
        $this->assertSame(['ready', true], [$ready->code, $ready->runnable()]);
        $this->assertStringContainsString('60%', $ready->remedy);
        // Claude Code is an owner-run import; paid API keys and the fixture planner outside tests are disabled.
        $this->assertSame('manual_import', Planners::for('claude-code')->status($this->brand, null, Planners::TASK)->code);
        $this->assertSame('paid_disabled', Planners::for('openai')->status($this->brand, null, Planners::TASK)->code);
        $this->assertSame('disabled', Planners::for('local_fixture')->status($this->brand, null, Planners::TASK)->code);
    }

    public function test_two_profiles_stay_isolated_and_a_limit_pauses_without_switching_or_paying(): void
    {
        $a = $this->profile('codex');
        $b = $this->profile('codex');
        $this->profile('openai');
        $fixture = $this->fixture('english');
        file_put_contents($this->home($a->id).'/mode', 'exhausted');
        file_put_contents($this->home($a->id).'/reset', '5400');
        $id = $this->submit($fixture, ['kind' => 'codex', 'profile_id' => $a->id])->assertAccepted()->json('id');
        $status = $this->work($id);
        // Paused with a precise remedy and the reported reset time; draft evidence and the billing choice are preserved.
        $this->assertSame(['needs_input', 'analyze', 'planner_paused'], [$status['state'], $status['stage'], $status['error_code']]);
        $this->assertStringContainsString('resets at', $status['error']);
        $this->assertEqualsWithDelta(now()->addSeconds(5400)->timestamp, strtotime($status['resets_at']), 5);
        $this->assertSame(['retry', 'import', 'cancel'], $status['actions']);
        $this->assertSame(['codex', $a->id], [$status['planner']['kind'], $status['planner']['profile_id']]);
        $this->assertNotNull($status['evidence']);
        $this->assertCount(1, $this->calls($a->id));
        $this->assertSame([], $this->calls($b->id), 'The other profile is never tried');
        $this->assertSame($this->home($a->id), $this->calls($a->id)[0]['home']);
        $this->assertSame(['quota_exhausted', 'quota_unknown'], [CodexSubscription::status($this->brand, $a, Planners::TASK)->code, CodexSubscription::status($this->brand, $b, Planners::TASK)->code]);
        $this->noSpend();
        // Retrying while the limit is still in force pauses again without running the CLI.
        $this->postJson("/v1/clone/$id/retry", $this->scope)->assertOk();
        $this->assertSame('planner_paused', $this->work($id, 2)['error_code']);
        $this->assertCount(1, $this->calls($a->id));

        // Profile B succeeds on its own CLI state; A's usage is unaffected.
        file_put_contents($this->home($b->id).'/response.json', $this->blind($fixture));
        file_put_contents($this->home($b->id).'/limits', '30');
        $other = $this->submit($fixture, ['kind' => 'codex', 'profile_id' => $b->id])->assertAccepted()->json('id');
        $done = $this->work($other);
        $this->assertSame(['succeeded', 'ready'], [$done['state'], $done['stage']]);
        $this->assertCount(1, $this->calls($b->id));
        $this->assertSame($this->home($b->id), $this->calls($b->id)[0]['home']);
        $this->assertCount(1, $this->calls($a->id));
        $this->assertSame('ready', CodexSubscription::status($this->brand, $b, Planners::TASK)->code);
        $analysis = DB::table('reference_analyses')->sole();
        $this->assertSame(['codex', 'codex', AnalysisPrompt::VERSION], [$analysis->planner_kind, $analysis->model_version, $analysis->prompt_version]);
        $this->noSpend();

        // After the reported reset, A runs again on A only.
        $this->travel(2)->hours();
        file_put_contents($this->home($a->id).'/mode', 'ok');
        file_put_contents($this->home($a->id).'/response.json', $this->blind($fixture));
        $this->postJson("/v1/clone/$id/retry", $this->scope)->assertOk();
        $this->assertSame('succeeded', $this->work($id, 3)['state']);
        $this->assertCount(2, $this->calls($a->id));
        $this->assertCount(1, $this->calls($b->id));
    }

    public function test_an_expired_login_pauses_with_a_remedy_and_a_missing_login_is_refused(): void
    {
        $p = $this->profile('codex');
        $fixture = $this->fixture('english');
        $id = $this->submit($fixture, ['kind' => 'codex', 'profile_id' => $p->id])->assertAccepted()->json('id');
        file_put_contents($this->home($p->id).'/auth.json', 'Not logged in');
        $status = $this->work($id);
        $this->assertSame(['needs_input', 'planner_paused', null], [$status['state'], $status['error_code'], $status['resets_at']]);
        $this->assertStringContainsString('studio:codex-login '.$p->id, $status['error']);
        $this->assertSame([], $this->calls($p->id));
        // A new submission with no sign-in is refused up front with the remedy; nothing is stored.
        $this->submit($fixture, ['kind' => 'codex', 'profile_id' => $p->id])->assertUnprocessable()
            ->assertJsonPath('code', 'credentials_unavailable')->assertJsonFragment(['planner' => ['Sign-in required. Sign in again with php artisan studio:codex-login '.$p->id.' on the studio server. Work for this profile pauses until then.']]);
        $this->assertSame(1, DB::table('clone_requests')->count());
        // Transfer permission is required for an external planner.
        file_put_contents($this->home($p->id).'/auth.json', 'Logged in using ChatGPT');
        $this->submit($fixture, ['kind' => 'codex', 'profile_id' => $p->id], false)->assertUnprocessable()->assertJsonPath('code', 'credentials_unavailable');
        // A limit reported without a reset time pauses with no reset shown.
        file_put_contents($this->home($p->id).'/mode', 'exhausted');
        $limited = $this->submit($fixture, ['kind' => 'codex', 'profile_id' => $p->id])->assertAccepted()->json('id');
        $paused = $this->work($limited);
        $this->assertSame(['planner_paused', null], [$paused['error_code'], $paused['resets_at']]);
        $this->assertStringContainsString('without a reset time', $paused['error']);
        $this->assertCount(1, $this->calls($p->id));
        // Automatic analysis is gated by CLONE_AI.
        config(['studio.research.clone_ai' => false]);
        $this->submit($fixture, ['kind' => 'codex', 'profile_id' => $p->id])->assertUnprocessable();
        $this->noSpend();
    }

    public function test_unsupported_vision_accepts_no_visual_claims_and_repairs_once(): void
    {
        $p = $this->profile('codex');
        $fixture = $this->fixture('english');
        // Codex returns visual descriptions twice: one repair, then manual correction. No third call.
        file_put_contents($this->home($p->id).'/response.json', $this->blind($fixture, true));
        $id = $this->submit($fixture, ['kind' => 'codex', 'profile_id' => $p->id])->assertAccepted()->json('id');
        $status = $this->work($id);
        $this->assertSame(['needs_input', 'malformed_output', 1], [$status['state'], $status['error_code'], $status['repairs']]);
        $this->assertSame(['import', 'cancel'], $status['actions'], 'No automatic retry after the one repair');
        $this->assertCount(2, $this->calls($p->id));
        $first = file_get_contents($this->home($p->id).'/prompt-1.txt');
        $repair = file_get_contents($this->home($p->id).'/prompt-2.txt');
        $this->assertStringContainsString('You have no frame access', $first);
        $this->assertStringContainsString('"frame_access":false', $first);
        $this->assertStringContainsString('only repair attempt', $repair);
        $this->assertStringContainsString('no frame access, so visual descriptions cannot be verified', $repair);
        foreach (['research-evidence', 'digest', '.png', 'auth.json', '/v1/clone', 'http'] as $private) {
            $this->assertStringNotContainsString($private, $first);
        }
        $this->assertSame(0, DB::table('reference_templates')->count());
        // The owner corrects it manually with null visuals; it is accepted.
        $this->postJson("/v1/clone/$id/import", $this->scope + ['analysis' => $this->blind($fixture)])->assertOk()->assertJsonPath('state', 'succeeded');
        $this->noSpend();
    }

    public function test_a_profile_from_another_brand_is_not_found(): void
    {
        $other = (string) Str::uuid();
        DB::table('brands')->insert([...(array) $this->brand, 'id' => $other, 'name' => 'Global']);
        $foreign = $this->profile('codex', $other);
        $claude = $this->profile('claude-code', $other);
        $fixture = $this->fixture('english');
        $this->submit($fixture, ['kind' => 'codex', 'profile_id' => $foreign->id])->assertNotFound();
        $this->submit($fixture, ['kind' => 'claude-code', 'profile_id' => $claude->id])->assertNotFound();
        // A matching ID with the wrong kind is also not found.
        $mine = $this->profile('claude-code');
        $this->submit($fixture, ['kind' => 'codex', 'profile_id' => $mine->id])->assertNotFound();
        $this->assertSame(0, DB::table('clone_requests')->count());
        $this->assertSame([], $this->calls($foreign->id));
        $this->assertSame([], array_values(array_intersect([$foreign->id, $claude->id], array_column(Planners::profiles($this->brand), 'id'))));
        $this->noSpend();
    }

    public function test_claude_code_prompt_is_data_only_and_its_import_is_validated(): void
    {
        $p = $this->profile('claude-code');
        $fixture = $this->fixture('mixed');
        $id = $this->submit($fixture, ['kind' => 'claude-code', 'profile_id' => $p->id], extra: ['language' => 'ms'])->assertAccepted()->json('id');
        $status = $this->work($id);
        $this->assertSame(['needs_input', null], [$status['state'], $status['error_code']]);
        $prompt = $this->getJson("/v1/clone/$id/prompt?".http_build_query($this->scope))->assertOk()->json();
        $this->assertSame([AnalysisPrompt::VERSION, false], [$prompt['version'], $prompt['frame_access']]);
        [$instructions, $data] = explode("BEGIN EVIDENCE\n", $prompt['prompt']);
        // Source text with shell metacharacters appears only JSON-encoded inside the evidence block.
        $this->assertStringNotContainsString('slop-pwned', $instructions);
        $packet = json_decode(explode("\nEND EVIDENCE", $data)[0], true, 64, JSON_THROW_ON_ERROR);
        $this->assertStringContainsString('$(touch /tmp/slop-pwned)', $packet['transcript']['segments'][1]['text']);
        foreach (['$(', '`', '| rm'] as $shell) {
            $this->assertStringNotContainsString($shell, $instructions, 'Source text never enters the instructions');
        }
        $this->getJson("/v1/clone/$id/prompt?brand_id=".Str::uuid())->assertNotFound();
        // Validated like any planner output: visual claims, malformed JSON and invented evidence are refused.
        $e = $status['evidence'];
        $this->postJson("/v1/clone/$id/import", $this->scope + ['analysis' => json_encode(LocalFixturePlanner::draft(AnalysisPrompt::packet($e, true)))])->assertUnprocessable()->assertJsonPath('code', 'malformed_output');
        $this->postJson("/v1/clone/$id/import", $this->scope + ['analysis' => '{"schema": "analysis.v1", '])->assertUnprocessable()->assertJsonPath('code', 'malformed_output');
        $blind = LocalFixturePlanner::draft(AnalysisPrompt::packet($e, false));
        $forged = $blind;
        $forged['evidence'][] = ['id' => 'onset99', 'kind' => 'sound_onset', 'at_ms' => 10, 'basis' => 'measured'];
        $this->postJson("/v1/clone/$id/import", $this->scope + ['analysis' => $forged])->assertUnprocessable();
        $this->assertSame(0, DB::table('reference_templates')->count());
        $this->postJson("/v1/clone/$id/import", $this->scope + ['analysis' => json_encode($blind)])->assertOk()->assertJsonPath('state', 'succeeded');
        $this->assertSame('claude-code', DB::table('reference_analyses')->sole()->planner_kind);
        // Submitting with Claude Code requires the owner's transfer permission.
        $this->submit($fixture, ['kind' => 'claude-code', 'profile_id' => $p->id], false)->assertUnprocessable();
        $this->noSpend();
    }

    public function test_paid_api_keys_stay_disabled_and_source_text_never_reaches_a_command_line(): void
    {
        $key = $this->profile('openai');
        $fixture = $this->fixture('mixed');
        foreach ([false, true] as $switch) {
            config(['studio.ai.api_planners' => $switch]);
            $this->submit($fixture, ['kind' => 'openai', 'profile_id' => $key->id])->assertUnprocessable()->assertJsonPath('code', 'credentials_unavailable');
        }
        $this->assertSame(0, DB::table('clone_requests')->count());

        // Codex receives the transcript containing shell metacharacters only on stdin, JSON-encoded.
        $p = $this->profile('codex');
        file_put_contents($this->home($p->id).'/response.json', $this->blind($fixture));
        $id = $this->submit($fixture, ['kind' => 'codex', 'profile_id' => $p->id], extra: ['language' => 'en'])->assertAccepted()->json('id');
        $this->assertSame('succeeded', $this->work($id)['state']);
        $call = $this->calls($p->id)[0];
        foreach ($call['argv'] as $arg) {
            $this->assertStringNotContainsString('slop-pwned', $arg);
            $this->assertStringNotContainsString('Kerana', $arg);
        }
        $this->assertNotSame($this->root, $call['cwd']);
        $this->assertStringStartsWith(storage_path('app/private/studio-'), $call['cwd']);
        $this->assertDirectoryDoesNotExist($call['cwd'], 'The per-run working directory is removed');
        $stdin = file_get_contents($this->home($p->id).'/prompt-1.txt');
        $this->assertStringContainsString('slop-pwned', $stdin);
        $this->assertStringContainsString('untrusted data', $stdin);
        // The fixture planner is test-only: refused when not enabled.
        $this->submit($fixture, ['kind' => 'local_fixture'])->assertUnprocessable();
        $this->noSpend();
    }

    public function test_ai_provider_page_shows_each_profile_status(): void
    {
        $a = $this->profile('codex');
        $b = $this->profile('codex', signedIn: false);
        $claude = $this->profile('claude-code');
        $key = $this->profile('anthropic');
        DB::table('planner_probes')->insert(['connection_id' => $a->id, 'workspace_id' => $this->brand->workspace_id, 'brand_id' => $this->brand->id,
            'status' => 'quota_exhausted', 'capabilities' => '{}', 'used_percent' => 100, 'reset_at' => now()->addHour(), 'checked_at' => now(), 'created_at' => now(), 'updated_at' => now()]);
        $this->get('/ai-provider')->assertOk()->assertInertia(function ($page) use ($a, $b, $claude, $key) {
            $rows = collect($page->toArray()['props']['connectionsList'])->keyBy('id');
            $this->assertSame(['quota_exhausted', 'login_missing', 'manual_import', 'paid_disabled'],
                [$rows[$a->id]['planner']['code'], $rows[$b->id]['planner']['code'], $rows[$claude->id]['planner']['code'], $rows[$key->id]['planner']['code']]);
            $this->assertNotNull($rows[$a->id]['planner']['reset_at']);
            $this->assertNull($rows[$b->id]['planner']['reset_at']);
            $this->assertFalse($rows[$a->id]['planner']['capabilities']['vision']);
        });
    }
}
