<?php

namespace Tests\Feature;

use App\Services\ClaudeSubscription;
use App\Services\CodexSubscription;
use App\Services\Films\Writers;
use App\Services\OwnerProvisioner;
use App\Services\SubscriptionLogin;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\Crypt;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\File;
use Illuminate\Support\Facades\Process;
use Illuminate\Support\Str;
use Symfony\Component\HttpKernel\Exception\NotFoundHttpException;
use Symfony\Component\Process\Process as Cli;
use Tests\TestCase;

/** Browser sign-in with stand-in CLIs. No live login is ever started. */
class SubscriptionLoginTest extends TestCase
{
    use RefreshDatabase;

    private const CODE = 'abcDEF_123-x#st4te_XYZ';

    private string $root;

    private string $brand;

    protected function setUp(): void
    {
        parent::setUp();
        $this->withoutVite();
        Process::fake();
        $this->root = sys_get_temp_dir().'/login-test-'.Str::uuid();
        File::makeDirectory("$this->root/storage/app/private", 0700, true);
        File::makeDirectory("$this->root/storage/framework/views", 0700, true);
        $this->app->useStoragePath("$this->root/storage");
        $this->fake('claude', <<<'PHP'
$home = getenv('CLAUDE_CONFIG_DIR');
if (in_array('status', $argv)) { echo file_get_contents("$home/.credentials.json"); exit(0); }
if (!in_array('login', $argv)) {
    file_put_contents(dirname(__FILE__).'/ran.json', json_encode(getenv()));
    echo json_encode(['type'=>'result','subtype'=>'success','is_error'=>false,'result'=>'The film'])."\n"; exit(0);
}
if (!posix_isatty(0)) exit(9);
echo "Opening browser\r\nIf the browser didn't open, visit: \e]8;;https://claude.com/cai/oauth/authorize?code=true&state=abc\x07https://claude.com/cai/oauth/auth\r\norize?code=true\e]8;;\x07\r\n";
while (true) {
    echo 'Paste code here if prompted > ';
    $code = trim(fgets(STDIN));
    if ($code === 'wrong#code') { echo "Invalid code.\r\n"; continue; }
    if ($code === 'dead#code') { echo "Login failed: $code\r\n"; exit(1); }
    file_put_contents("$home/.credentials.json", json_encode(['loggedIn'=>true,'authMethod'=>$code === 'console#code' ? 'console' : 'claude.ai','token'=>$code]));
    echo "Login successful\r\n"; exit(0);
}
PHP);
        $this->fake('codex', <<<'PHP'
$home = getenv('CODEX_HOME');
if (in_array('status', $argv)) { fwrite(STDERR, file_get_contents("$home/auth.json")); exit(0); }
echo "1. Open this link\r\n   \e[94mhttps://auth.openai.com/codex/device\e[0m\r\n\r\n2. Enter this one-time code \e[90m(expires in 15 minutes)\e[0m\r\n   \e[94mABCD-12345\e[0m\r\n";
while (!is_file(dirname(__FILE__).'/approved')) usleep(20000);
file_put_contents("$home/auth.json", 'Logged in using ChatGPT');
PHP);
        $this->actingAs(OwnerProvisioner::create('Owner', 'owner@example.test', 'ExampleOwnerPassword!123'));
        $this->brand = DB::table('brands')->value('id');
    }

    protected function tearDown(): void
    {
        File::deleteDirectory($this->root);
        parent::tearDown();
    }

    private function fake(string $tool, string $code): void
    {
        file_put_contents("$this->root/$tool", "#!/usr/bin/env php\n<?php\nif (getenv('ANTHROPIC_API_KEY') || getenv('OPENAI_API_KEY') || getenv('APP_KEY')) exit(8);\n$code");
        chmod("$this->root/$tool", 0700);
        config(["services.$tool.binary" => "$this->root/$tool"]);
    }

    private function profile(string $platform, ?string $secret = null): string
    {
        DB::table('studio_connections')->insert(['id' => $id = (string) Str::uuid(), 'brand_id' => $this->brand, 'platform' => $platform, 'label' => 'Owner',
            'secret' => $secret ? Crypt::encryptString($secret) : null, 'created_at' => now(), 'updated_at' => now()]);

        return $id;
    }

    private function begin(string $id): string
    {
        return $this->postJson("/studio-connections/$id/login", ['brand_id' => $this->brand])->assertOk()->assertJsonPath('login.state', 'starting')->json('login.id');
    }

    /** Runs the detached side in this process while a child plays the browser: it types codes and approves. */
    private function drive(string $id, string $attempt, string $browser): bool
    {
        $folder = "$this->root/storage/app/private/logins/$id/$attempt";
        $script = '$f='.var_export($folder, true).'; $root='.var_export($this->root, true).';
            $until=function(callable $ok){$s=microtime(true);while(!$ok()&&microtime(true)-$s<10)usleep(20000);};
            $state=fn()=>json_decode((string)@file_get_contents("$f/state.json"),true);
            $type=function($c)use($f){file_put_contents("$f/input.new",$c);rename("$f/input.new","$f/input");};'.$browser;
        $child = new Cli([PHP_BINARY, '-r', $script]);
        $child->start();
        $done = SubscriptionLogin::run($id, $attempt);
        $child->wait();
        $this->assertSame('', $child->getErrorOutput());

        return $done;
    }

    private const WAIT = '$until(fn()=>($state()["state"]??"")==="waiting"); copy("$f/state.json","$root/waiting.json");';

    private function waiting(): array
    {
        return json_decode(file_get_contents("$this->root/waiting.json"), true);
    }

    public function test_claude_signs_in_with_a_pasted_code_and_writes_on_that_sign_in(): void
    {
        $id = $this->profile('claude-code', 'sk-ant-oat-old-token-old-token');
        $attempt = $this->begin($id);
        Process::assertRan(fn ($p) => str_contains($p->command, "'studio:subscription-login' '$id' '$attempt'") && str_starts_with($p->command, 'setsid -f '));
        $url = "/studio-connections/$id/login/$attempt";
        $this->postJson($url, ['brand_id' => $this->brand, 'code' => 'only-half'])->assertJsonValidationErrors('code');
        $this->postJson($url, ['brand_id' => $this->brand, 'code' => "abcd#ef\x03gh"])->assertJsonValidationErrors('code');
        $this->postJson($url, ['brand_id' => $this->brand, 'code' => self::CODE])->assertJsonValidationErrors('code');

        $this->assertTrue($this->drive($id, $attempt, self::WAIT.'$type("wrong#code"); $until(fn()=>!empty($state()["message"])); copy("$f/state.json","$root/again.json"); $type("'.self::CODE.'");'));
        $this->assertSame('https://claude.com/cai/oauth/authorize?code=true&state=abc', $this->waiting()['link']);
        $this->assertStringContainsString('did not accept', file_get_contents("$this->root/again.json"));
        $this->getJson($url)->assertOk()->assertHeader('Cache-Control', 'no-store, private')->assertExactJson(['login' => ['id' => $attempt, 'state' => 'done', 'link' => null, 'code' => null, 'message' => null]]);

        $home = "$this->root/storage/app/private/claude/$id";
        $this->assertSame(0700, fileperms($home) & 0777);
        $this->assertNull(DB::table('studio_connections')->value('secret'));
        $this->assertTrue(ClaudeSubscription::ready($id));
        $this->get('/ai-provider')->assertInertia(fn ($page) => $page->where('connectionsList.0.connected', true));
        $this->assertSame('The film', Writers::write(DB::table('brands')->first(), $id, 'claude-opus-5-5', 'Prompt', [], 'x'));
        $ran = json_decode(file_get_contents("$this->root/ran.json"), true);
        $this->assertSame($home, $ran['CLAUDE_CONFIG_DIR']);
        $this->assertArrayNotHasKey('CLAUDE_CODE_OAUTH_TOKEN', $ran);
        foreach (DB::table('cache')->pluck('value')->push(json_encode(DB::table('studio_events')->get())) as $stored) {
            $this->assertStringNotContainsString(self::CODE, $stored);
        }

        $this->post("/studio-connections/$id/logout", ['brand_id' => $this->brand])->assertSessionHasNoErrors();
        $this->assertDirectoryDoesNotExist($home);
        $this->assertDirectoryDoesNotExist("$this->root/storage/app/private/logins/$id");
        $this->assertFalse(ClaudeSubscription::ready($id));
        $this->assertDatabaseCount('studio_connections', 1);
    }

    public function test_codex_shows_a_device_code_and_finishes_on_approval(): void
    {
        $id = $this->profile('codex');
        $attempt = $this->begin($id);
        $this->postJson("/studio-connections/$id/login/$attempt", ['brand_id' => $this->brand, 'code' => self::CODE])->assertJsonValidationErrors('code');
        $this->assertTrue($this->drive($id, $attempt, self::WAIT.'touch("$root/approved");'));
        $this->assertSame(['https://auth.openai.com/codex/device', 'ABCD-12345'], [$this->waiting()['link'], $this->waiting()['code']]);
        $this->assertTrue(CodexSubscription::connected($id));
        $this->delete("/studio-connections/$id", ['brand_id' => $this->brand])->assertRedirect();
        $this->assertDirectoryDoesNotExist("$this->root/storage/app/private/codex/$id");
    }

    public function test_a_failed_cancelled_or_paid_sign_in_keeps_the_old_one(): void
    {
        $id = $this->profile('claude-code');
        $this->assertTrue($this->drive($id, $this->begin($id), self::WAIT.'$type("'.self::CODE.'");'));
        foreach (['dead#code', 'console#code'] as $code) {
            $attempt = $this->begin($id);
            $this->assertFalse($this->drive($id, $attempt, self::WAIT.'$type("'.$code.'");'));
            $message = $this->getJson("/studio-connections/$id/login/$attempt")->assertJsonPath('login.state', 'failed')->json('login.message');
            $this->assertStringNotContainsString($code, $message);
            $this->assertDirectoryDoesNotExist("$this->root/storage/app/private/logins/$id/$attempt/home");
        }
        $attempt = $this->begin($id);
        $this->assertFalse($this->drive($id, $attempt, self::WAIT.'usleep(500000); array_map("unlink",glob("$f/*.json"));'));
        $this->getJson("/studio-connections/$id/login/$attempt")->assertNotFound();
        $this->deleteJson("/studio-connections/$id/login/$attempt", ['brand_id' => $this->brand])->assertNotFound();

        $attempt = $this->begin($id);
        $this->deleteJson("/studio-connections/$id/login/$attempt", ['brand_id' => $this->brand])->assertNoContent();
        $this->assertFalse(SubscriptionLogin::run($id, $attempt));
        $attempt = $this->begin($id);
        $this->travel(2)->minutes();
        $this->assertTrue(ClaudeSubscription::connected($id));
        $this->assertSame([], glob("$this->root/storage/app/private/login-*"));
    }

    public function test_only_the_person_who_started_it_can_use_a_sign_in(): void
    {
        $id = $this->profile('claude-code');
        $attempt = $this->begin($id);
        $lock = Cache::lock('claude-profile:'.$id, 10);
        $lock->get();
        $this->postJson("/studio-connections/$id/login", ['brand_id' => $this->brand])->assertJsonValidationErrors('connection');
        $lock->release();
        $openai = $this->profile('openai', 'key');
        $this->postJson("/studio-connections/$openai/login", ['brand_id' => $this->brand])->assertNotFound();
        config(['studio.outbound_paused' => true]);
        $this->postJson("/studio-connections/$id/login", ['brand_id' => $this->brand])->assertJsonValidationErrors('connection');
        config(['studio.outbound_paused' => false, 'services.claude.binary' => "$this->root/none"]);
        $this->postJson("/studio-connections/$id/login", ['brand_id' => $this->brand])->assertJsonValidationErrors('connection');

        $row = DB::table('studio_connections')->find($id);
        $this->assertSame('starting', SubscriptionLogin::read($row, $attempt, auth()->id())['state']);
        $this->flushSession();
        $this->actingAs(OwnerProvisioner::create('Other', 'other@example.test', 'ExampleOwnerPassword!123'));
        foreach ([['getJson', "/login/$attempt"], ['postJson', '/login'], ['postJson', "/login/$attempt"], ['deleteJson', "/login/$attempt"], ['postJson', '/logout']] as [$method, $path]) {
            $this->$method("/studio-connections/$id$path", $method === 'getJson' ? [] : ['code' => self::CODE])->assertNotFound();
        }
        $this->expectException(NotFoundHttpException::class);
        SubscriptionLogin::read($row, $attempt, auth()->id());
    }
}
