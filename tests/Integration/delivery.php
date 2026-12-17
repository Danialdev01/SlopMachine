<?php

// P5.04 and P5.05 concurrency drill on a disposable PostgreSQL cluster. Separate processes
// race one release intent, an expired token refresh, and reconciliation against retries after
// a lost upload response. The YouTube server is the deterministic fake; nothing leaves the host.
use App\Jobs\RunWorkflowStep;
use App\Providers\FakeYouTube\Server;
use App\Services\Accounts;
use App\Services\Catalogue;
use App\Services\Cuts;
use App\Services\OwnerProvisioner;
use App\Services\Projects;
use App\Services\ProjectScripts;
use App\Services\Publications;
use App\Services\Roles;
use App\Services\Workflow;
use App\Services\YouTube;
use Illuminate\Support\Facades\Artisan;
use Illuminate\Support\Facades\Crypt;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\File;
use Illuminate\Support\Str;
use Symfony\Component\HttpKernel\Exception\HttpExceptionInterface;
use Symfony\Component\Process\Process;

require __DIR__.'/support.php';
chdir(dirname(__DIR__, 2));

if (in_array($argv[1] ?? '', ['submit', 'token', 'reconcile'], true)) {
    bootDrill([]);
    $brand = DB::table('brands')->sole();
    usleep(max(0, (int) getenv('DRILL_AT') - (int) (microtime(true) * 1000)) * 1000);
    try {
        echo match ($argv[1]) {
            'submit' => json_encode(Publications::submit($brand, $argv[2], (string) Str::uuid())),
            'token' => Accounts::token($argv[2])['token'],
            'reconcile' => json_encode(Publications::reconcile($brand, $argv[2])),
        };
    } catch (HttpExceptionInterface $e) {
        echo 'refused '.$e->getStatusCode();
    }
    exit(0);
}

$name = drillName();
$config = pgConnection($name);
$env = ['APP_ENV' => 'testing', 'APP_KEY' => 'base64:'.base64_encode(random_bytes(32)),
    'APP_CONFIG_CACHE' => getcwd()."/storage/app/private/$name.config.php", 'CACHE_STORE' => 'database',
    'QUEUE_CONNECTION' => 'sync', 'DB_CONNECTION' => 'pgsql', 'DB_URL' => '', 'DB_HOST' => $config['host'],
    'DB_PORT' => (string) $config['port'], 'DB_DATABASE' => $name, 'DB_USERNAME' => $config['username'], 'DB_PASSWORD' => '',
    'OUTBOUND_PAUSED' => 'false', 'YOUTUBE_DRIVER' => 'fake', 'YOUTUBE_API_PUBLISHING' => 'true', 'YOUTUBE_PUBLIC_RELEASE' => 'true'];
$admin = pgServer()['admin'];
$admin->exec("CREATE DATABASE $name TEMPLATE template0");
$folder = (string) Str::uuid();
try {
    bootDrill($env);
    checkDrill(Artisan::call('migrate', ['--force' => true]) === 0, Artisan::output());
    $user = OwnerProvisioner::create('Owner', 'owner@example.test', Str::random(32))->id;
    $brand = DB::table('brands')->sole();
    DB::table('drafts')->insert(['studio_id' => (string) Str::uuid(), 'title' => 'Oyen', 'platform' => 'YouTube', 'format' => 'AI Pet Comedy',
        'workspace_id' => $brand->workspace_id, 'brand_id' => $brand->id]);
    $project = Projects::promote($brand, DB::table('drafts')->value('id'), 1, 0, 'no_dialogue')['project_id'];
    Catalogue::sync();
    $run = Workflow::start($brand->id, Roles::WORKFLOW, 'delivery-brief', [...Roles::freeze($brand, 'oyen-roti-canai', 'fixture-1', null), 'project_id' => $project], (string) Str::uuid());
    while ($next = DB::table('workflow_steps')->where('run_id', $run->id)->where('state', 'queued')->orderBy('position')->value('id')) {
        (new RunWorkflowStep($next))->handle();
    }
    ProjectScripts::save($brand, $project, ['revision' => 1, 'brief_id' => DB::table('briefs')->sole()->id, 'hook_id' => 'h1', 'hook_text' => 'Flip', 'reason' => 'Action'], $user);
    // A reviewed cut with a private master. Real renders are covered by the encoding drill.
    $dir = storage_path("app/private/fixtures/$folder");
    File::ensureDirectoryExists($dir);
    file_put_contents("$dir/master.mp4", random_bytes(65536));
    file_put_contents("$dir/cover.png", random_bytes(1024));
    $cut = (string) Str::uuid();
    DB::table('fixture_cuts')->insert(['id' => $cut, 'script_id' => DB::table('script_versions')->sole()->id, 'user_id' => $user, 'trace_id' => (string) Str::uuid(),
        'attempt' => 1, 'state' => 'ready', 'folder' => $folder, 'manifest' => json_encode(['master' => ['sha256' => hash_file('sha256', "$dir/master.mp4")],
            'cover_sha256' => hash_file('sha256', "$dir/cover.png"), 'beats' => []]), 'reviewed_at' => now(), 'review' => json_encode(['checks' => Cuts::CHECKS]),
        'created_at' => now(), 'updated_at' => now()]);
    // Bind the fake channel through a real PKCE exchange with the fake server.
    $verifier = Str::random(64);
    $code = Server::issueCode(rtrim(strtr(base64_encode(hash('sha256', $verifier, true)), '+/', '-_'), '='), 'S256', route('youtube.callback'), 'fake-client');
    $tokens = YouTube::exchange($code, $verifier, route('youtube.callback'));
    $channel = YouTube::channel($tokens['access_token']);
    $account = (string) Str::uuid();
    DB::table('social_accounts')->insert(['id' => $account, 'workspace_id' => $brand->workspace_id, 'brand_id' => $brand->id, 'platform' => 'youtube',
        'external_id' => $channel['id'], 'title' => $channel['title'], 'state' => 'connected', 'user_id' => $user, 'created_at' => now(), 'updated_at' => now()]);
    DB::table('account_connections')->insert(['id' => (string) Str::uuid(), 'workspace_id' => $brand->workspace_id, 'brand_id' => $brand->id, 'account_id' => $account,
        'platform' => 'youtube', 'state' => 'active', 'channel_id' => $channel['id'], 'channel_title' => $channel['title'], 'scopes' => json_encode(explode(' ', $tokens['scope'])),
        'access_token' => Crypt::encryptString($tokens['access_token']), 'refresh_token' => Crypt::encryptString($tokens['refresh_token']), 'key_version' => Accounts::KEY_VERSION,
        'expires_at' => now()->subMinute(), 'user_id' => $user, 'created_at' => now(), 'updated_at' => now()]);
    $release = function (string $key, string $privacy) use ($brand, $project, $cut, $account, $user) {
        $id = Publications::create($brand, $project, ['cut_id' => $cut, 'route' => 'youtube', 'account_id' => $account, 'request_key' => $key, 'title' => 'Oyen',
            'description' => 'Drill', 'audience' => 'not_made_for_kids', 'privacy' => $privacy, 'disclosure' => 'synthetic', 'disclosure_notes' => 'Animated'], $user, (string) Str::uuid())['id'];
        $row = DB::table('publications')->find($id);
        Publications::approve($brand, $id, ['metadata_revision' => 1, 'master_digest' => $row->master_digest, 'rights' => true], $user);

        return $id;
    };
    $spawn = function (array $commands) use ($env) {
        $at = (string) ((int) (microtime(true) * 1000) + 1500);
        $processes = array_map(fn ($args) => new Process([PHP_BINARY, __FILE__, ...$args], getcwd(), [...$env, 'DRILL_AT' => $at]), $commands);
        array_map(fn (Process $p) => $p->start(), $processes);

        return array_map(fn (Process $p) => $p->wait() === 0 ? trim($p->getOutput()) : throw new RuntimeException($p->getErrorOutput()), $processes);
    };

    // 1. Five processes find the token expired at once. One refreshes; the rest reuse its token.
    $tokens = $spawn(array_fill(0, 5, ['token', $account]));
    checkDrill(count(array_unique($tokens)) === 1 && Server::count('refreshes') === 1, 'Refresh not serialized: '.Server::count('refreshes').' refreshes, '.count(array_unique($tokens)).' tokens');
    checkDrill(DB::table('account_connections')->value('refresh_count') === 1, 'Refresh count mismatch');

    // 2. Five processes submit the same approved private release. One attempt, one upload.
    $private = $release('drill-private', 'private');
    $results = array_map(fn ($r) => json_decode($r, true), $spawn(array_fill(0, 5, ['submit', $private])));
    $sent = array_filter($results, fn ($r) => ! ($r['replayed'] ?? false));
    checkDrill(count($sent) === 1 && reset($sent)['state'] === 'processing', 'Expected one submit: '.json_encode($results));
    checkDrill(DB::table('publication_attempts')->where('publication_id', $private)->count() === 1 && count(Server::videos()) === 1, 'Duplicate attempt or upload');

    // 3. A public release loses its upload response. Retries race reconciliation; none may post again.
    $public = $release('drill-public', 'public');
    Server::scenario('lost_response');
    $lost = Publications::submit($brand, $public, (string) Str::uuid());
    checkDrill($lost['state'] === 'unknown' && count(Server::videos()) === 2, 'Lost response not recorded as unknown');
    $race = $spawn([['submit', $public], ['submit', $public], ['reconcile', $public], ['reconcile', $public], ['reconcile', $public], ['submit', $public]]);
    $public = DB::table('publications')->find($public);
    checkDrill(in_array($public->state, ['processing', 'confirmed'], true) && $public->external_id === Server::videos()[1]['id'], 'Reconciliation did not bind the uploaded video: '.json_encode($race));
    checkDrill(DB::table('publication_attempts')->where('publication_id', $public->id)->count() === 1, 'A retry created another attempt');
    checkDrill(count(Server::videos()) === 2 && count(array_filter(Server::videos(), fn ($v) => $v['privacy'] === 'public')) === 1, 'A retry created another public post');
    $refused = count(array_filter($race, fn ($r) => str_starts_with($r, 'refused 409') || str_contains($r, '"replayed":true')));
    checkDrill($refused === 3, 'Submits were not refused or replayed: '.json_encode($race));
    echo 'PASS PostgreSQL delivery drill. 5 concurrent token reads made 1 refresh. 5 concurrent submits made 1 attempt and 1 private upload. '
        ."A lost public upload was reconciled from session evidence while 3 racing retries were refused or replayed: 1 public video, 1 attempt. Fake YouTube server only.\n";
} finally {
    File::deleteDirectory(storage_path("app/private/fixtures/$folder"));
    @unlink(getcwd()."/storage/app/private/$name.config.php");
    DB::purge();
    $admin->exec("DROP DATABASE $name WITH (FORCE)");
}
