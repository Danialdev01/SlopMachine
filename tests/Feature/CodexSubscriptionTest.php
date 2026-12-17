<?php

namespace Tests\Feature;

use App\Services\CodexSubscription;
use App\Services\OwnerProvisioner;
use DomainException;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\File;
use Illuminate\Support\Str;
use Tests\TestCase;

class CodexSubscriptionTest extends TestCase
{
    use RefreshDatabase;

    private string $id;

    private string $root;

    protected function setUp(): void
    {
        parent::setUp();
        $this->id = (string) Str::uuid();
        $this->root = sys_get_temp_dir().'/studio-test-'.$this->id;
        File::makeDirectory($this->root, 0700);
        $this->app->useStoragePath($this->root);
        $binary = $this->root.'/fake-codex';
        config(['services.codex.binary' => $binary]);
        file_put_contents($binary, <<<'SCRIPT'
#!/usr/bin/env php
<?php
$home = getenv('CODEX_HOME');
if (getenv('OPENAI_API_KEY') || getenv('CODEX_API_KEY') || getenv('UCCH_TEST') || getenv('HOME') !== getcwd()) exit(1);
if (!in_array('forced_login_method="chatgpt"', $argv) || !in_array('cli_auth_credentials_store="file"', $argv)) exit(2);
if (in_array('--device-auth', $argv)) {
    file_put_contents("$home/auth.json", 'Logged in using ChatGPT');
    exit(0);
}
if (in_array('status', $argv)) {
    fwrite(STDERR, file_get_contents("$home/auth.json")."\n");
    exit(0);
}
if (array_diff(['exec', '--ephemeral', '--ignore-user-config', 'read-only', 'shell_tool', 'web_search="disabled"', '-'], $argv)) exit(3);
file_put_contents("$home/work", getcwd());
$prompt = stream_get_contents(STDIN);
if (in_array($prompt, $argv)) exit(4);
if ($prompt === 'failure') {
    fwrite(STDERR, 'secret');
    exit(5);
}
if ($prompt === 'tool') echo '{"type":"item.started","item":{"type":"command_execution"}}'."\n";
echo json_encode(['type'=>'item.completed','item'=>['type'=>'agent_message','text'=>$prompt]])."\n";
echo '{"type":"turn.completed"}'."\n";
SCRIPT);
        chmod($binary, 0700);
    }

    protected function tearDown(): void
    {
        File::deleteDirectory($this->root);
        parent::tearDown();
    }

    public function test_only_a_codex_connection_can_sign_in_and_run_with_isolated_credentials(): void
    {
        $this->actingAs(OwnerProvisioner::create('Owner', 'test@example.test', 'ExampleOwnerPassword!123'));
        DB::table('studio_connections')->insert(['id' => $this->id, 'brand_id' => DB::table('brands')->value('id'), 'platform' => 'openai', 'label' => 'Example']);
        $command = 'studio:codex-login '.$this->id;
        $this->artisan($command)->assertFailed();
        DB::table('studio_connections')->update(['platform' => 'codex']);
        Cache::lock('codex-profile:'.$this->id, 10)->get(function () use ($command) {
            $this->artisan($command)->assertFailed();
        });
        $this->assertFalse(CodexSubscription::connected($this->id));
        $env = $_ENV;
        try {
            $_ENV = ['OPENAI_API_KEY' => 'fake', 'CODEX_API_KEY' => 'fake', 'UCCH_TEST' => 'fake'] + $_ENV;
            $this->artisan($command)->assertSuccessful();
            $this->assertTrue(CodexSubscription::connected($this->id));
            $this->assertFalse(CodexSubscription::connected((string) Str::uuid()));
            $this->assertSame('private prompt', CodexSubscription::generate($this->id, 'private prompt'));
        } finally {
            $_ENV = $env;
        }
        $url = '/studio-connections/'.$this->id.'/brief';
        $input = ['brand_id' => DB::table('brands')->value('id'), 'direction' => 'A funny twist'];
        $this->postJson($url, $input)->assertJsonValidationErrors('confirm');
        $input['confirm'] = true;
        $this->patchJson('/v1/controls', ['work_paused' => true])->assertOk();
        $this->postJson($url, $input)->assertJsonValidationErrors('connection');
        $this->patchJson('/v1/controls', ['work_paused' => false])->assertOk();
        $response = $this->postJson($url, $input)->assertOk()->json('document');
        $this->assertStringEndsWith('A funny twist', $response);
        $this->assertDatabaseCount('briefs', 0);
        $json = collect(explode("\n", $response))->first(fn ($line) => str_starts_with($line, '{'));
        $this->postJson('/v1/briefs', ['tool' => 'codex', 'document' => $json])->assertCreated()->assertJsonPath('brief.state', 'accepted');

        $home = storage_path('app/private/codex/'.$this->id);
        $this->assertSame(0700, fileperms($home) & 0777);
        $this->assertDirectoryDoesNotExist(file_get_contents($home.'/work'));
        CodexSubscription::forget($this->id);
        $this->assertDirectoryDoesNotExist($home);
    }

    public function test_errors_tool_events_and_api_auth_fail_closed(): void
    {
        $this->assertTrue(CodexSubscription::login($this->id, fn () => null));
        foreach (['failure', 'tool', 'api'] as $prompt) {
            if ($prompt === 'api') {
                file_put_contents(storage_path('app/private/codex/'.$this->id.'/auth.json'), 'Logged in using an API key: secret');
                $this->assertFalse(CodexSubscription::connected($this->id));
            }
            try {
                CodexSubscription::generate($this->id, $prompt);
                $this->fail('Expected generation to fail.');
            } catch (DomainException $error) {
                $this->assertStringNotContainsString('secret', $error->getMessage());
                $this->assertNull($error->getPrevious());
            }
        }
    }
}
