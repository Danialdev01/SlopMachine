<?php

namespace Tests\Feature;

use App\Services\OwnerProvisioner;
use App\Services\RenderJobs;
use App\Services\Storyboards;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Str;
use Symfony\Component\Process\Process;
use Tests\TestCase;

class RenderJobTest extends TestCase
{
    use RefreshDatabase;

    private array $manifest;

    private string $key;

    private string $endpoint = '/internal/v1/jobs';

    protected function setUp(): void
    {
        parent::setUp();
        $this->key = bin2hex(random_bytes(32));
        config(['studio.worker_key' => $this->key]);
        Storage::fake('local');
        $this->actingAs(OwnerProvisioner::create('Owner', 'owner@example.test', 'fixture-password'));
        $this->post('/drafts', ['title' => 'Oyen', 'format' => 'AI Pet Comedy', 'platform' => 'TikTok']);
        $brand = DB::table('brands')->sole();
        $id = $this->postJson('/v1/drafts/1/promote', ['brand_id' => $brand->id, 'revision' => 1, 'budget_limit_minor' => 0])->json('project_id');
        $this->postJson("/v1/projects/$id/runs", ['request_key' => 'render-test', 'revision' => 1, 'template_version' => 1, 'budget_limit_minor' => 0])->assertAccepted();
        $this->post("/v1/projects/$id/scripts", ['brand_id' => $brand->id, 'revision' => 1, 'brief_id' => DB::table('briefs')->sole()->id, 'hook_id' => 'h2', 'hook_text' => 'Sizzle', 'reason' => 'Fast'])->assertRedirect();
        $this->manifest = ['schema' => 'render.v1', 'workspace' => $brand->workspace_id, 'project' => $id, 'scene' => Storyboards::read($brand, $id)->scenes[0]->id,
            'attempt' => (string) Str::uuid(), 'trace' => (string) Str::uuid(), 'fence' => 1, 'inputs' => [], 'limits' => RenderJobs::MAX];
    }

    private function signed(string $url, array $data = [], ?string $nonce = null, string $method = 'POST', int $offset = 0)
    {
        $body = $method === 'GET' ? '' : json_encode($data);
        $time = (string) (now()->timestamp + $offset);
        $nonce ??= bin2hex(random_bytes(16));
        $signature = hash_hmac('sha256', implode("\n", [$method, $url, $time, $nonce, hash('sha256', $body)]), $this->key);

        return $this->call($method, $url, [], [], [], ['CONTENT_TYPE' => 'application/json', 'HTTP_ACCEPT' => 'application/json',
            'HTTP_X_WORKER_TIME' => $time, 'HTTP_X_WORKER_NONCE' => $nonce, 'HTTP_X_WORKER_SIGNATURE' => $signature], $body);
    }

    private function upload(UploadedFile $file, string $mime): array
    {
        $path = $file->getRealPath();
        $data = ['kind' => $mime === 'video/mp4' ? 'generated' : 'reference', 'source_ref' => 'attempt:'.$this->manifest['attempt'], 'rights_ref' => 'owner fixture',
            'permitted_use' => 'production', 'cleared' => true, 'mime' => $mime, 'bytes' => filesize($path), 'width' => 48, 'height' => 64, 'digest' => hash_file('sha256', $path)];
        $grant = $this->postJson('/v1/projects/'.$this->manifest['project'].'/media', $data)->assertCreated()->json();
        $this->post($grant['upload_url'], ['file' => $file])->assertCreated();

        return ['asset' => $grant['id'], 'digest' => $data['digest']];
    }

    public function test_signed_identity_replay_and_bounded_manifests(): void
    {
        $this->postJson($this->endpoint, $this->manifest)->assertUnauthorized();
        $this->signed($this->endpoint, $this->manifest, offset: -61)->assertUnauthorized();
        $bad = $this->manifest;
        unset($bad['limits']['output_bytes']);
        $this->signed($this->endpoint, $bad)->assertUnprocessable();
        $this->signed($this->endpoint, [...$this->manifest, 'secret' => 'forbidden'])->assertUnprocessable();
        foreach (RenderJobs::MAX as $key => $limit) {
            $bad = $this->manifest;
            $bad['limits'][$key] = $limit + 1;
            $this->signed($this->endpoint, $bad)->assertUnprocessable();
        }
        $nonce = bin2hex(random_bytes(16));
        $id = $this->signed($this->endpoint, $this->manifest, $nonce)->assertAccepted()->json('id');
        $this->signed($this->endpoint, $this->manifest, $nonce)->assertConflict();
        $this->signed($this->endpoint, $this->manifest)->assertJsonPath('id', $id);
        $this->signed($this->endpoint, [...$this->manifest, 'trace' => (string) Str::uuid()])->assertConflict();
        $this->getJson("$this->endpoint/$id")->assertUnauthorized();
        $this->signed("$this->endpoint/$id", method: 'GET')->assertJsonPath('state', 'running');
        $this->signed('/internal/v1/results', ['job' => $id])->assertUnprocessable();
        config(['studio.worker_key' => null]);
        $this->signed($this->endpoint, $this->manifest)->assertStatus(503);
    }

    public function test_short_lived_input_access_revocation_and_scratch_cleanup(): void
    {
        $asset = $this->upload(UploadedFile::fake()->image('image.png', 48, 64), 'image/png')['asset'];
        $this->manifest['inputs'] = [$asset];
        $result = $this->signed($this->endpoint, $this->manifest)->assertAccepted()->json();
        $url = $result['inputs'][$asset];
        $this->get($url)->assertOk();
        $job = DB::table('render_jobs')->sole();
        $dir = null;
        try {
            RenderJobs::scratch($job, function ($path) use (&$dir) {
                $dir = $path;
                file_put_contents("$path/partial", 'not a master');
                throw new \RuntimeException('encoder stopped');
            });
        } catch (\RuntimeException $e) {
            $this->assertSame('encoder stopped', $e->getMessage());
        }
        $this->assertDirectoryDoesNotExist($dir);
        $this->travel(31)->seconds();
        $this->get($url)->assertForbidden();
        $fresh = $this->signed($this->endpoint.'/'.$job->id, method: 'GET')->json('inputs')[$asset];
        $this->deleteJson('/v1/media/'.$asset)->assertNoContent();
        $this->get($fresh)->assertNotFound();
        $this->assertNull($job->result_id);
    }

    public function test_missing_private_input_blocks_dispatch_and_retrieval(): void
    {
        $asset = $this->upload(UploadedFile::fake()->image('source.png', 48, 64), 'image/png')['asset'];
        $this->manifest['inputs'] = [$asset];
        $result = $this->signed($this->endpoint, $this->manifest)->assertAccepted()->json();
        $disk = Storage::disk('local');
        $disk->delete($disk->allFiles()[0]);
        $this->get($result['inputs'][$asset])->assertNotFound();
        $this->travel(46)->seconds();
        $this->signed($this->endpoint, [...$this->manifest, 'attempt' => (string) Str::uuid(), 'fence' => 2])->assertUnprocessable();
        $this->assertDatabaseCount('render_jobs', 1);
        $this->assertDatabaseHas('render_jobs', ['id' => $result['id'], 'result_id' => null]);
    }

    public function test_heartbeat_cannot_extend_deadline_or_resurrect_an_old_attempt(): void
    {
        $this->manifest['limits']['seconds'] = 55;
        $id = $this->signed($this->endpoint, $this->manifest)->json('id');
        $next = [...$this->manifest, 'fence' => 2, 'attempt' => (string) Str::uuid()];
        $this->signed($this->endpoint, $next)->assertConflict();
        $this->travel(35)->seconds();
        $this->signed("$this->endpoint/$id/heartbeat", ['attempt' => $this->manifest['attempt'], 'fence' => 1])->assertOk();
        $this->travel(21)->seconds();
        $this->signed("$this->endpoint/$id", method: 'GET')->assertJsonPath('state', 'expired');
        $this->signed($this->endpoint, $next)->assertAccepted();
        $this->signed('/internal/v1/results', ['job' => $id, 'attempt' => $this->manifest['attempt'], 'fence' => 1, 'asset' => (string) Str::uuid(), 'digest' => str_repeat('a', 64)])->assertConflict();
        $this->assertSame(0, DB::table('render_jobs')->whereNotNull('result_id')->count());
    }

    public function test_cancelled_job_cannot_attach_a_result(): void
    {
        $id = $this->signed($this->endpoint, $this->manifest)->json('id');
        $identity = ['attempt' => $this->manifest['attempt'], 'fence' => 1];
        $this->signed("$this->endpoint/$id/cancel", $identity)->assertNoContent();
        $this->signed('/internal/v1/results', [...$identity, 'job' => $id, 'asset' => (string) Str::uuid(), 'digest' => str_repeat('0', 64)])->assertConflict();
        $this->assertDatabaseHas('render_jobs', ['state' => 'cancelled', 'result_id' => null]);
    }

    public function test_result_verifies_the_immutable_object_once(): void
    {
        $id = $this->signed($this->endpoint, $this->manifest)->json('id');
        $path = storage_path('app/private/'.Str::uuid().'.mp4');
        try {
            (new Process(['ffmpeg', '-loglevel', 'error', '-f', 'lavfi', '-i', 'color=s=48x64:r=30:d=2', '-c:v', 'libx264', $path]))->mustRun();
            $asset = $this->upload(new UploadedFile($path, 'clip.mp4', test: true), 'video/mp4');
        } finally {
            if (is_file($path)) {
                unlink($path);
            }
        }
        $result = ['job' => $id, 'attempt' => $this->manifest['attempt'], 'fence' => 1, ...$asset];
        $url = '/internal/v1/results';
        $this->signed($url, [...$result, 'digest' => str_repeat('0', 64)])->assertConflict();
        $this->signed($url, $result)->assertJsonPath('replayed', false);
        $this->signed($url, $result)->assertJsonPath('replayed', true);
        $this->signed($url, [...$result, 'asset' => (string) Str::uuid()])->assertConflict();
        $this->assertDatabaseHas('render_jobs', ['result_id' => $asset['asset'], 'state' => 'accepted']);
    }
}
