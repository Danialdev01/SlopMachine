<?php

namespace Tests\Feature;

use App\Services\External\Services;
use App\Services\Films\Films;
use App\Services\Films\FilmWorker;
use App\Services\Films\Writers;
use App\Services\OwnerProvisioner;
use App\Services\Spend;
use App\Support\ServiceFailed;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\Client\Request;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\Crypt;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\File;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\Log;
use Illuminate\Support\Facades\Process;
use Illuminate\Support\Sleep;
use Illuminate\Support\Str;
use Inertia\Testing\AssertableInertia as Assert;
use Tests\TestCase;

/** Film writers with simulated HTTP and fake command-line tools only. */
class WritersTest extends TestCase
{
    use RefreshDatabase;

    private const TOKEN = 'sk-ant-oat01-ExampleOnlyToken_abcdefghijklmnop';

    private const KEY = 'sk-example-private-key';

    private const MODEL = ['anthropic' => 'claude-opus-5-5', 'openai' => 'gpt-6.3-astra', 'openrouter' => 'anthropic/claude-opus-5.5'];

    private object $brand;

    private string $root;

    protected function setUp(): void
    {
        parent::setUp();
        $this->withoutVite();
        Http::preventStrayRequests();
        Sleep::fake();
        $this->root = sys_get_temp_dir().'/studio-writers-'.Str::uuid();
        File::makeDirectory($this->root.'/app/private', 0700, true);
        $this->app->useStoragePath($this->root);
        config(['logging.default' => 'writers', 'logging.channels.writers' => ['driver' => 'single', 'path' => storage_path('logs/writers.log')]]);
        $this->actingAs(OwnerProvisioner::create('Owner', 'writers@example.test', 'ExampleOwnerPassword!123'));
        $this->brand = DB::table('brands')->sole();
        config(['studio.outbound_paused' => false]);
        Spend::setControls($this->brand->workspace_id, ['paid_enabled' => true]);
    }

    protected function tearDown(): void
    {
        File::deleteDirectory($this->root);
        parent::tearDown();
    }

    private function connect(string $platform, ?string $secret = self::KEY): string
    {
        $id = (string) Str::uuid();
        DB::table('studio_connections')->insert(['id' => $id, 'brand_id' => $this->brand->id, 'platform' => $platform, 'label' => 'Main',
            'secret' => $secret === null ? null : Crypt::encryptString($secret), 'created_at' => now(), 'updated_at' => now()]);

        return $id;
    }

    private function picture(): array
    {
        file_put_contents($this->root.'/ref.png', 'example-picture');

        return [['path' => $this->root.'/ref.png', 'mime' => 'image/png']];
    }

    private function write(string $platform, array $images = []): string
    {
        $id = DB::table('studio_connections')->where('platform', $platform)->value('id') ?? $this->connect($platform);

        return Writers::write($this->brand, $id, self::MODEL[$platform], 'Private prompt', $images, 'film-'.Str::uuid());
    }

    private function fails(string $reason, callable $work): ServiceFailed
    {
        try {
            $work();
        } catch (ServiceFailed $e) {
            $this->assertSame($reason, $e->reason);
            foreach ([self::KEY, self::TOKEN, 'Private prompt', 'raw provider detail'] as $private) {
                $this->assertStringNotContainsString($private, $e->getMessage());
            }
            $this->assertNull($e->getPrevious());

            return $e;
        }
        $this->fail("Expected $reason.");
    }

    private function usage(): object
    {
        return DB::table('service_usage')->latest('created_at')->orderByDesc('id')->first();
    }

    private static function claude(array $content, string $stop = 'end_turn', array $extra = []): array
    {
        return ['id' => 'msg_1', 'type' => 'message', 'content' => $content, 'stop_reason' => $stop, 'usage' => ['input_tokens' => 100, 'output_tokens' => 20, 'cache_read_input_tokens' => 5], ...$extra];
    }

    private static function text(string $text): array
    {
        return ['type' => 'text', 'text' => $text];
    }

    private static function openai(string $text = 'The film', array $extra = []): array
    {
        return ['id' => 'resp_1', 'status' => 'completed', 'usage' => ['total_tokens' => 77],
            'output' => [['type' => 'web_search_call'], ['type' => 'message', 'content' => [['type' => 'output_text', 'text' => $text]]]], ...$extra];
    }

    private static function router(string $text = 'The film', string $finish = 'stop', array $extra = []): array
    {
        return ['id' => 'gen-1', 'usage' => ['total_tokens' => 66], 'choices' => [['finish_reason' => $finish, 'message' => ['content' => $text]]], ...$extra];
    }

    /** Installs a fake Claude Code that records what it was given, then prints the result event. */
    private function fakeClaude(array $result, int $exit = 0): void
    {
        $binary = $this->root.'/fake-claude';
        $log = var_export($this->root.'/seen.json', true);
        $lines = var_export(json_encode(['type' => 'system'])."\n".json_encode(['type' => 'result', ...$result])."\n", true);
        file_put_contents($binary, "#!/usr/bin/env php\n<?php\nfile_put_contents($log, json_encode(['argv' => \$argv, 'env' => getenv(), 'cwd' => getcwd(), 'input' => stream_get_contents(STDIN)]));\necho $lines;\nfwrite(STDERR, 'raw provider detail');\nexit($exit);\n");
        chmod($binary, 0700);
        config(['services.claude.binary' => $binary]);
    }

    private function fakeCodex(string $events, string $login = 'Logged in using ChatGPT'): string
    {
        $id = $this->connect('codex', null);
        $home = $this->root.'/app/private/codex/'.$id;
        File::makeDirectory($home, 0700, true);
        file_put_contents($home.'/auth.json', '{}');
        $binary = $this->root.'/fake-codex';
        $log = var_export($this->root.'/seen.json', true);
        file_put_contents($binary, "#!/usr/bin/env php\n<?php\nif (in_array('status', \$argv)) { echo ".var_export($login, true)."; exit(0); }\nfile_put_contents($log, json_encode(['argv' => \$argv, 'env' => getenv(), 'cwd' => getcwd(), 'input' => stream_get_contents(STDIN)]));\necho ".var_export($events, true).";\n");
        chmod($binary, 0700);
        config(['services.codex.binary' => $binary]);

        return $id;
    }

    private function seen(): array
    {
        return json_decode(file_get_contents($this->root.'/seen.json'), true);
    }

    private function option(string $id): array
    {
        return collect(Writers::options($this->brand))->firstWhere('id', $id);
    }

    public function test_options_show_each_saved_choice_and_a_short_reason_when_not_ready(): void
    {
        $this->assertSame(['manual'], array_column(Writers::options($this->brand), 'id'));
        $this->assertTrue($this->option('manual')['ready']);
        $this->fails('writer_manual', fn () => Writers::write($this->brand, 'manual', '', 'Private prompt', [], 'x'));

        $this->fakeClaude([]);
        $codex = $this->fakeCodex('', 'Not logged in');
        $empty = $this->connect('claude-code', null);
        $claude = $this->connect('claude-code', self::TOKEN);
        $keys = array_map(fn ($platform) => $this->connect($platform), array_keys(Writers::API));
        $this->assertCount(7, Writers::options($this->brand));
        $this->assertSame('Sign in to Codex in AI providers first.', $this->option($codex)['reason']);
        $this->assertSame('Sign in to Claude in AI providers first.', $this->option($empty)['reason']);
        $this->assertTrue($this->option($claude)['ready']);
        $this->assertStringNotContainsString(self::TOKEN, json_encode(Writers::options($this->brand)));

        foreach ([[['paid_enabled' => false], 'Turn on paid work in Settings first.', true], [['paid_enabled' => true, 'spending_frozen' => true], 'Spending is frozen in Settings.', true],
            [['spending_frozen' => false, 'work_paused' => true], 'Work is paused in Settings.', false], [['work_paused' => false], null, true]] as [$controls, $reason, $subscription]) {
            Spend::setControls($this->brand->workspace_id, $controls);
            foreach ($keys as $id) {
                $this->assertSame([$reason === null, $reason], [$this->option($id)['ready'], $this->option($id)['reason']]);
            }
            $this->assertSame($subscription, $this->option($claude)['ready']);
            if ($reason) {
                $this->fails('writer_blocked', fn () => $this->write('openai'));
            }
        }
        config(['studio.outbound_paused' => true]);
        $this->assertFalse($this->option($claude)['ready']);
        $this->assertFalse($this->option($keys[0])['ready']);
        $this->assertDatabaseCount('service_usage', 0);
        Http::assertNothingSent();
    }

    public function test_unknown_models_other_brands_and_bad_pictures_are_refused_before_sending(): void
    {
        $id = $this->connect('openai');
        $write = fn ($brand, $model, $images = []) => fn () => Writers::write($brand, $id, $model, 'Private prompt', $images, 'x');
        $this->fails('writer_missing', $write($this->brand, 'other-model'));
        $this->fails('writer_missing', $write((object) [...(array) $this->brand, 'id' => (string) Str::uuid()], self::MODEL['openai']));
        $this->fails('writer_image', $write($this->brand, self::MODEL['openai'], [['path' => $this->root.'/missing.png', 'mime' => 'image/png']]));
        Http::assertNothingSent();
    }

    public function test_claude_api_resumes_paused_research_unchanged_and_returns_only_the_answer(): void
    {
        $paused = '{"id":"msg_0","content":[{"type":"thinking","thinking":"","signature":"s"},{"type":"server_tool_use","id":"t","name":"web_search","input":{}}],"stop_reason":"pause_turn","container":{"id":"c_1"},"usage":{"input_tokens":10,"output_tokens":5}}';
        Http::fakeSequence('api.anthropic.com/*')->push($paused)->push(self::claude([['type' => 'web_search_tool_result', 'content' => []], self::text('Let me check. '), ['type' => 'server_tool_use', 'input' => []], self::text('The '), self::text('film')]));
        $this->assertSame('The film', $this->write('anthropic', $this->picture()));
        $sent = Http::recorded()->map(fn ($pair) => $pair[0]);
        $first = $sent[0]->data();
        $this->assertSame([self::KEY], $sent[0]->header('x-api-key'));
        $this->assertSame(base64_encode('example-picture'), $first['messages'][0]['content'][0]['source']['data']);
        $this->assertSame(['adaptive', 'high', 'default'], [$first['thinking']['type'], $first['output_config']['effort'], $first['fallbacks']]);
        $this->assertStringContainsString(json_encode(json_decode($paused)->content), $sent[1]->body());
        $this->assertSame('c_1', $sent[1]->data()['container']);
        $this->assertCount(2, $sent[1]->data()['messages']);
        $this->assertSame(['settled', 140, 'msg_1'], [$this->usage()->state, (int) $this->usage()->used, $this->usage()->reference]);
    }

    public function test_claude_api_stops_after_too_many_pauses_and_counts_rounds_before_an_error(): void
    {
        Http::fake(['api.anthropic.com/*' => Http::response(self::claude([self::text('…')], 'pause_turn'))]);
        $this->fails('anthropic_paused', fn () => $this->write('anthropic'));
        Http::assertSentCount(6);
        $this->assertSame(6 * 125, (int) $this->usage()->used);
    }

    public function test_claude_api_keeps_the_cost_of_rounds_before_a_refused_request(): void
    {
        Http::fakeSequence('api.anthropic.com/*')->push(self::claude([self::text('…')], 'pause_turn'))->push('raw provider detail', 429);
        $this->fails('anthropic_busy', fn () => $this->write('anthropic'));
        $this->assertSame(['settled', 125], [$this->usage()->state, (int) $this->usage()->used]);
    }

    public function test_claude_api_counts_a_declined_attempt_before_a_fallback(): void
    {
        $attempt = ['input_tokens' => 100, 'output_tokens' => 10];
        Http::fake(['api.anthropic.com/*' => Http::response(self::claude([['type' => 'fallback'], self::text('The film')], 'end_turn', ['usage' => [...$attempt, 'iterations' => [['type' => 'message', ...$attempt], ['type' => 'fallback_message', ...$attempt]]]]))]);
        $this->assertSame('The film', $this->write('anthropic'));
        $this->assertSame(220, (int) $this->usage()->used);
    }

    public function test_openai_runs_in_the_background_survives_a_dropped_poll_and_deletes_its_copy(): void
    {
        $polls = 0;
        Http::fake(function (Request $request) use (&$polls) {
            return match (true) {
                $request->method() === 'POST' => Http::response(['id' => 'resp_1', 'status' => 'queued']),
                $request->method() === 'DELETE' => Http::response([]),
                ++$polls === 1 => Http::response('raw provider detail', 502),
                default => Http::response(self::openai()),
            };
        });
        $this->assertSame('The film', $this->write('openai', $this->picture()));
        Http::assertSent(fn (Request $r) => $r->method() === 'POST' && $r->hasHeader('Authorization', 'Bearer '.self::KEY) && $r['background'] === true && $r['tools'] === [['type' => 'web_search']]
            && $r['input'][0]['content'][1]['image_url'] === 'data:image/png;base64,'.base64_encode('example-picture'));
        Http::assertSent(fn (Request $r) => $r->method() === 'DELETE' && str_ends_with($r->url(), '/resp_1'));
        $this->assertSame(['settled', 77], [$this->usage()->state, (int) $this->usage()->used]);
    }

    public function test_openai_is_cancelled_when_it_takes_too_long(): void
    {
        Http::fake(['*' => Http::response(['id' => 'resp_1', 'status' => 'in_progress'])]);
        $this->fails('openai_timeout', fn () => $this->write('openai'));
        Http::assertSent(fn (Request $r) => str_ends_with($r->url(), '/resp_1/cancel'));
        $this->assertSame('unknown', $this->usage()->state);
    }

    public function test_openrouter_sends_pictures_and_web_search(): void
    {
        Http::fake(['openrouter.ai/*' => Http::response(self::router())]);
        $this->assertSame('The film', $this->write('openrouter', $this->picture()));
        Http::assertSent(fn (Request $r) => $r->hasHeader('Authorization', 'Bearer '.self::KEY) && $r['tools'] === [['type' => 'openrouter:web_search']]
            && str_starts_with($r['messages'][0]['content'][1]['image_url']['url'], 'data:image/png;base64,'));
        $this->assertSame(['settled', 66], [$this->usage()->state, (int) $this->usage()->used]);
    }

    public function test_every_api_reports_refusals_cut_off_and_empty_replies_and_records_their_tokens(): void
    {
        $cases = [
            ['anthropic', self::claude([], 'refusal'), 'anthropic_declined'], ['anthropic', self::claude([self::text('half')], 'max_tokens'), 'anthropic_length'],
            ['openai', self::openai('', ['output' => [['type' => 'message', 'content' => [['type' => 'refusal', 'refusal' => 'raw provider detail']]]]]), 'openai_declined'],
            ['openai', self::openai('', ['status' => 'incomplete', 'incomplete_details' => ['reason' => 'content_filter']]), 'openai_declined'],
            ['openai', self::openai('', ['status' => 'incomplete', 'incomplete_details' => ['reason' => 'max_output_tokens']]), 'openai_length'],
            ['openrouter', self::router('', 'content_filter'), 'openrouter_declined'], ['openrouter', self::router('half', 'length'), 'openrouter_length'],
            ['anthropic', self::claude([]), 'writer_empty'], ['openai', self::openai(' '), 'writer_empty'], ['openrouter', self::router(''), 'writer_empty'],
        ];
        $reply = null;
        Http::fake(function () use (&$reply) {
            return Http::response($reply);
        });
        foreach ($cases as [$platform, $reply, $reason]) {
            DB::table('service_usage')->delete();
            $this->fails($reason, fn () => $this->write($platform));
            $this->assertSame('settled', $this->usage()->state);
            $this->assertGreaterThan(0, $this->usage()->used);
        }
    }

    public function test_every_api_reports_errors_safely_and_frees_tokens_only_when_nothing_ran(): void
    {
        Log::spy();
        $status = 0;
        Http::fake(function () use (&$status) {
            return $status ? Http::response(['error' => 'raw provider detail '.self::KEY], $status) : Http::failedConnection('raw provider detail '.self::KEY);
        });
        foreach (array_keys(Writers::API) as $platform) {
            foreach ([[401, '_key', 'released'], [402, '_credits', 'released'], [404, '_model', 'released'], [413, '_size', 'released'], [429, '_busy', 'released'],
                [400, '_request', 'released'], [500, '_error', 'unknown'], [0, '_unreachable', 'unknown']] as [$status, $reason, $state]) {
                DB::table('service_usage')->delete();
                $this->fails($platform.$reason, fn () => $this->write($platform));
                $this->assertSame($state, $this->usage()->state, "$platform $status");
            }
        }
        Log::shouldNotHaveReceived('error');
    }

    public function test_unreadable_and_failed_replies_stay_counted(): void
    {
        $reply = null;
        Http::fake(function () use (&$reply) {
            return Http::response($reply);
        });
        foreach ([['anthropic', '<html>raw provider detail'], ['openai', ['id' => '../x']], ['openai', self::openai('', ['status' => 'failed', 'error' => 'raw provider detail'])],
            ['openrouter', ['error' => ['message' => 'raw provider detail']]]] as [$platform, $reply]) {
            DB::table('service_usage')->delete();
            $this->fails($platform.'_error', fn () => $this->write($platform));
            $this->assertSame('unknown', $this->usage()->state);
        }
    }

    public function test_the_monthly_token_cap_and_repeat_guard_stop_a_request_before_it_is_sent(): void
    {
        foreach (array_keys(Writers::API) as $platform) {
            config(["studio.$platform.monthly_tokens" => 1000]);
            $this->fails($platform.'_cap', fn () => $this->write($platform));
        }
        Http::assertNothingSent();
        config(['studio.openrouter.monthly_tokens' => 2000000]);
        Http::fake(['*' => Http::response(self::router())]);
        $id = DB::table('studio_connections')->where('platform', 'openrouter')->value('id');
        $send = fn () => Writers::write($this->brand, $id, self::MODEL['openrouter'], 'Private prompt', [], 'same');
        $send();
        $this->fails('openrouter_repeat', $send);
        Http::assertSentCount(1);
        $this->assertSame(66, Services::used($this->brand->workspace_id, 'openrouter'));
    }

    public function test_claude_code_runs_in_an_empty_home_with_web_tools_only(): void
    {
        Log::spy();
        $names = ['UCCH_TEST', 'ANTHROPIC_API_KEY', 'ANTHROPIC_BASE_URL', 'CLAUDE_CODE_ENTRYPOINT', 'APP_KEY'];
        $before = array_map(fn ($name) => [$name, getenv($name), $_ENV[$name] ?? null, $_SERVER[$name] ?? null], $names);
        foreach ($names as $name) {
            putenv("$name=parent-secret");
            $_ENV[$name] = $_SERVER[$name] = 'parent-secret';
        }
        try {
            $this->fakeClaude(['subtype' => 'success', 'is_error' => false, 'result' => 'The film']);
            $id = $this->connect('claude-code', self::TOKEN);
            $this->assertSame('The film', Writers::write($this->brand, $id, 'claude-opus-5-5', 'Private prompt https://example.com/a http://127.0.0.1/ https://nas.local/x', $this->picture(), 'x'));
        } finally {
            foreach ($before as [$name, $value, $env, $server]) {
                putenv($value === false ? $name : "$name=$value");
                $_ENV[$name] = $env;
                $_SERVER[$name] = $server;
                if ($env === null) {
                    unset($_ENV[$name]);
                }
                if ($server === null) {
                    unset($_SERVER[$name]);
                }
            }
        }
        $seen = $this->seen();
        $argv = implode("\n", $seen['argv']);
        $this->assertSame(self::TOKEN, $seen['env']['CLAUDE_CODE_OAUTH_TOKEN']);
        $this->assertStringNotContainsString('parent-secret', json_encode($seen['env']));
        $this->assertSame([], array_diff(array_keys($seen['env']), ['PATH', 'HOME', 'CLAUDE_CONFIG_DIR', 'TMPDIR', 'LANG', 'CLAUDE_CODE_OAUTH_TOKEN', 'CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC', 'DISABLE_AUTOUPDATER', 'PWD', 'SHLVL', '_', 'OLDPWD', 'LC_CTYPE']));
        $this->assertSame($seen['cwd'], $seen['env']['HOME']);
        $this->assertStringStartsWith($this->root.'/app/private/claude-', $seen['cwd']);
        $this->assertDirectoryDoesNotExist($seen['cwd']);
        $this->assertStringNotContainsString(self::TOKEN, $argv);
        $this->assertStringNotContainsString('Private prompt', $argv);
        $this->assertDoesNotMatchRegularExpression('/Bash|Read|Write|Edit|bypass/', $argv);
        $this->assertSame('WebSearch,WebFetch', $seen['argv'][array_search('--tools', $seen['argv'], true) + 1]);
        $this->assertSame('WebSearch,WebFetch(domain:example.com)', $seen['argv'][array_search('--allowedTools', $seen['argv'], true) + 1]);
        $this->assertSame('', $seen['argv'][array_search('--setting-sources', $seen['argv'], true) + 1]);
        $this->assertContains('--no-session-persistence', $seen['argv']);
        $content = json_decode($seen['input'], true)['message']['content'];
        $this->assertSame(base64_encode('example-picture'), $content[0]['source']['data']);
        Log::shouldNotHaveReceived('error');
    }

    public function test_claude_code_failures_are_explained_safely(): void
    {
        $id = $this->connect('claude-code', self::TOKEN);
        $write = fn () => Writers::write($this->brand, $id, 'claude-opus-5-5', 'Private prompt', [], 'x');
        $failed = ['subtype' => 'success', 'is_error' => true];
        foreach ([[[...$failed, 'result' => 'API Error: 401 raw provider detail', 'api_error_status' => 401], 'claude_login'], [[...$failed, 'result' => 'You have hit your limit'], 'claude_quota'],
            [['subtype' => 'error_during_execution', 'is_error' => true], 'claude_error'], [['subtype' => 'success', 'is_error' => false, 'result' => '', 'stop_reason' => 'refusal'], 'claude_declined'],
            [['subtype' => 'success', 'is_error' => false, 'result' => 'half', 'stop_reason' => 'max_tokens'], 'claude_length'], [['subtype' => 'success', 'is_error' => false, 'result' => ''], 'writer_empty']] as [$result, $reason]) {
            $this->fakeClaude($result, $reason === 'claude_error' ? 1 : 0);
            $this->fails($reason, $write);
        }
        config(['films.writer_wait' => 0]);
        $lock = Cache::lock('claude-profile:'.$id, 60);
        $lock->get();
        $this->fails('writer_busy', $write);
        $lock->release();
        // A worker that died while writing does not keep the account busy.
        $dead = gethostname().':999999999:gone';
        Cache::lock('claude-profile:'.$id, 60, $dead)->get();
        Cache::put('claude-profile:'.$id.':holder', $dead, 60);
        $this->fakeClaude(['subtype' => 'success', 'is_error' => false, 'result' => 'The film']);
        $this->assertSame('The film', $write());
        $this->assertTrue(($free = Cache::lock('claude-profile:'.$id, 60))->get());
        $free->release();
        config(['services.claude.binary' => $this->root.'/none']);
        $this->fails('writer_blocked', $write);
    }

    public function test_codex_writes_with_the_chosen_model_pictures_and_web_search_but_no_other_tool(): void
    {
        $line = fn (array $event) => json_encode($event)."\n";
        $answer = $line(['type' => 'item.completed', 'item' => ['type' => 'agent_message', 'text' => 'The film']]).$line(['type' => 'turn.completed']);
        $id = $this->fakeCodex($line(['type' => 'item.completed', 'item' => ['type' => 'web_search', 'query' => 'x']]).$answer);
        $write = fn () => Writers::write($this->brand, $id, 'gpt-6.3-astra', 'Private prompt', $this->picture(), 'x');
        $this->assertSame('The film', $write());
        $seen = $this->seen();
        $this->assertSame('gpt-6.3-astra', $seen['argv'][array_search('--model', $seen['argv'], true) + 1]);
        $this->assertSame($this->root.'/ref.png', $seen['argv'][array_search('--image', $seen['argv'], true) + 1]);
        $this->assertSame([], array_diff(['web_search="live"', 'read-only', '--ephemeral', '--ignore-user-config', 'shell_tool', 'unified_exec', 'view_image'], $seen['argv']));
        $this->assertSame('Private prompt', $seen['input']);
        $this->assertNotContains('Private prompt', $seen['argv']);
        $this->assertSame($seen['cwd'], $seen['env']['HOME']);

        // Warnings and a connection Codex recovered from do not discard a finished answer.
        DB::table('studio_connections')->where('id', $id)->delete();
        $warnings = $line(['type' => 'item.completed', 'item' => ['type' => 'error', 'message' => 'Model metadata not found. Defaulting to fallback metadata.']])
            .$line(['type' => 'error', 'message' => 'Reconnecting... 2/5 (stream disconnected)']);
        $id = $this->fakeCodex($warnings.$answer);
        $this->assertSame('The film', Writers::write($this->brand, $id, 'gpt-6.3-astra', 'Private prompt', [], 'x'));

        foreach ([[$warnings, 'codex_error'], [$line(['type' => 'item.completed', 'item' => ['type' => 'agent_message', 'text' => 'Half']]).$line(['type' => 'turn.failed', 'error' => ['message' => 'x']]), 'codex_error'],
            [$line(['type' => 'item.started', 'item' => ['type' => 'command_execution']]).$answer, 'codex_error'],
            [$line(['type' => 'turn.failed', 'error' => ['message' => 'usage limit raw provider detail', 'resets_in_seconds' => 60]]), 'codex_quota']] as [$events, $reason]) {
            DB::table('studio_connections')->where('id', $id)->delete();
            $id = $this->fakeCodex($events);
            $this->fails($reason, fn () => Writers::write($this->brand, $id, 'gpt-6.3-astra', 'Private prompt', [], 'x'));
        }
    }

    public function test_the_claude_token_is_checked_encrypted_replaced_and_never_shown(): void
    {
        $this->fakeClaude([]);
        $data = ['brand_id' => $this->brand->id, 'platform' => 'claude-code', 'label' => 'Owner', 'secret' => self::TOKEN];
        $this->post('/studio-connections', [...$data, 'secret' => 'sk-ant-api03-not-a-token'])->assertSessionHasErrors('secret')->assertSessionMissing('_old_input.secret');
        $this->post('/studio-connections', $data)->assertSessionHasNoErrors();
        $row = DB::table('studio_connections')->sole();
        $this->assertStringNotContainsString(self::TOKEN, json_encode($row));
        $this->assertSame(self::TOKEN, Crypt::decryptString($row->secret));
        $this->get('/ai-provider')->assertOk()->assertDontSee(self::TOKEN)->assertDontSee($row->secret)
            ->assertInertia(fn (Assert $page) => $page->where('connectionsList.0.writer', ['reason' => null, 'saved' => true]));

        $this->post('/studio-connections', [...$data, 'replace' => $row->id, 'secret' => ''])->assertSessionHasErrors('secret');
        $this->post('/studio-connections', [...$data, 'replace' => $row->id, 'secret' => self::TOKEN.'2'])->assertSessionHasNoErrors();
        $this->assertSame(self::TOKEN.'2', Crypt::decryptString(DB::table('studio_connections')->sole()->secret));
        $this->assertSame($row->id, DB::table('studio_connections')->sole()->id);
        $this->post('/studio-connections', [...$data, 'platform' => 'openai', 'replace' => $row->id])->assertNotFound();
        $this->post('/studio-connections', [...$data, 'replace' => (string) Str::uuid()])->assertNotFound();
        $this->assertStringNotContainsString(self::TOKEN, json_encode(DB::table('studio_events')->get()));
        $this->delete('/studio-connections/'.$row->id)->assertRedirect();
        $this->assertDatabaseCount('studio_connections', 0);
    }

    public function test_the_provider_page_shows_key_readiness_and_monthly_tokens(): void
    {
        $this->connect('anthropic');
        $this->get('/ai-provider')->assertDontSee(self::KEY)->assertInertia(fn (Assert $page) => $page
            ->where('connectionsList.0.writer', ['reason' => null, 'saved' => true, 'used' => 0, 'cap' => 2000000]));
    }

    private function draftFilm(string $writer, string $model): object
    {
        Process::fake();
        $id = Films::save($this->brand, null, compact('writer', 'model') + [
            'language' => 'en', 'seconds' => 60, 'title' => 'A spare key', 'description' => 'A short story',
            'links' => [], 'template' => 'animated_3d',
        ], []);

        return Films::find($this->brand, $id);
    }

    private function draftJob(object $film, string $state, string $reason = ''): object
    {
        Films::start($this->brand, $film, 'draft');
        $id = DB::table('film_jobs')->where('film_id', $film->id)->orderByDesc('id')->value('id');
        FilmWorker::run($id);
        $job = DB::table('film_jobs')->find($id);
        $this->assertSame($state, $job->state, $job->error ?? '');
        if ($reason !== '') {
            $this->assertStringContainsStringIgnoringCase($reason, $job->error);
        }
        $after = Films::find($this->brand, $film->id);
        if ($state !== 'succeeded') {
            $this->assertSame([$film->plan, $film->version], [$after->plan, $after->version]);
        } else {
            $this->assertNotEmpty(json_decode($after->plan, true)['shots']);
        }

        return $after;
    }

    private function reply(): string
    {
        return json_encode(require base_path('tests/Fixtures/deadline.php'), JSON_THROW_ON_ERROR);
    }

    public function test_saved_writers_route_drafts_to_each_binary_and_http_endpoint(): void
    {
        $reply = $this->reply();
        $codex = $this->fakeCodex(json_encode(['type' => 'item.completed', 'item' => ['type' => 'agent_message', 'text' => $reply]])."\n".'{"type":"turn.completed"}'."\n");
        $this->fakeClaude(['subtype' => 'success', 'is_error' => false, 'result' => $reply]);
        foreach ([['codex', $codex, 'gpt-6.3-astra'], ['claude', $this->connect('claude-code', self::TOKEN), 'claude-haiku-5-5']] as [$tool, $writer, $model]) {
            $film = $this->draftFilm($writer, $model);
            $this->draftJob($film, 'succeeded');
            $args = $this->seen()['argv'];
            $this->assertSame($this->root.'/fake-'.$tool, $args[0]);
            $this->assertSame($film->model, $args[array_search('--model', $args, true) + 1]);
        }
        $urls = ['openai' => 'https://api.openai.com/v1/responses', 'anthropic' => 'https://api.anthropic.com/v1/messages', 'openrouter' => 'https://openrouter.ai/api/v1/chat/completions'];
        Http::fake([
            $urls['openai'] => Http::response(self::openai($reply)),
            $urls['openai'].'/*' => Http::response([]),
            $urls['anthropic'] => Http::response(self::claude([self::text($reply)])),
            $urls['openrouter'] => Http::response(self::router($reply)),
        ]);
        foreach ($urls as $provider => $url) {
            $film = $this->draftFilm($this->connect($provider), self::MODEL[$provider]);
            $this->draftJob($film, 'succeeded');
            Http::assertSent(fn (Request $r) => $r->url() === $url && $r['model'] === $film->model);
        }
    }

    private function assertPrivate(object $film): void
    {
        $status = $this->getJson("/v1/films/$film->id/status")->assertOk()->getContent();
        $page = $this->get("/create/$film->id")->assertOk()->getContent();
        $logs = collect(File::glob(storage_path('logs/*')))->map(fn ($path) => File::get($path))->implode("\n");
        $errors = DB::table('film_jobs')->pluck('error')->implode("\n");
        foreach ([self::KEY, self::TOKEN, 'sk-test-SENTINEL'] as $secret) {
            $this->assertStringNotContainsString($secret, $errors.$status.$page.$logs);
        }
    }

    public function test_missing_credentials_fail_jobs_privately_without_requests(): void
    {
        $this->fakeClaude([]);
        $this->connect('openai', 'sk-test-SENTINEL');
        foreach (self::MODEL + ['claude-code' => 'claude-haiku-5-5', 'codex' => 'gpt-6.3-astra'] as $provider => $model) {
            $film = $this->draftFilm($this->connect($provider, null), $model);
            $this->draftJob($film, 'failed', isset(self::MODEL[$provider]) ? 'key' : 'sign in');
            $this->assertPrivate($film);
        }
        Http::assertNothingSent();
    }

    public function test_repair_sends_validation_error_and_double_failure_preserves_draft(): void
    {
        $film = $this->draftFilm($this->connect('openrouter'), self::MODEL['openrouter']);
        Http::fakeSequence()->push(self::router('broken reply'))->push(self::router($this->reply()))
            ->push(self::router('{}'))->push(self::router('{}'));
        $saved = $this->draftJob($film, 'succeeded');
        $body = Http::recorded()[1][0]->body();
        $this->assertStringContainsString('YOUR PREVIOUS REPLY', $body);
        $this->assertStringContainsString('broken reply', $body);
        $this->assertStringContainsString('The reply is not one complete JSON object.', $body);
        $this->draftJob($saved, 'failed', 'usable reply');
        Http::assertSentCount(4);
    }

    public function test_rate_limited_draft_is_safe_and_retryable(): void
    {
        Http::fake(['*' => Http::response('sk-test-SENTINEL', 429)]);
        $film = $this->draftFilm($this->connect('openrouter'), self::MODEL['openrouter']);
        $this->draftJob($film, 'failed', 'try again');
        $this->assertPrivate($film);
    }

    public function test_cancel_during_transport_discards_the_reply(): void
    {
        $film = $this->draftFilm($this->connect('openrouter'), self::MODEL['openrouter']);
        Films::plan($this->brand, $film, json_decode($this->reply(), true), 0);
        $film = Films::find($this->brand, $film->id);
        Http::fake(function () use ($film) {
            $this->assertSame('running', DB::table('film_jobs')->sole()->state);
            Films::cancel($film);

            return Http::response(self::router($this->reply()));
        });
        $this->draftJob($film, 'cancelled');
        Http::assertSentCount(1);
    }

    public function test_draft_spending_guards_explain_why_no_request_was_sent(): void
    {
        $film = $this->draftFilm($this->connect('openrouter'), self::MODEL['openrouter']);
        Spend::setControls($this->brand->workspace_id, ['paid_enabled' => false]);
        $this->draftJob($film, 'failed', 'paid work');
        Spend::setControls($this->brand->workspace_id, ['paid_enabled' => true]);
        config(['studio.openrouter.monthly_tokens' => 1000]);
        $this->draftJob($film, 'failed', 'monthly limit');
        Http::assertNothingSent();
    }
}
