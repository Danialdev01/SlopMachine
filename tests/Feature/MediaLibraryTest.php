<?php

namespace Tests\Feature;

use App\Services\OwnerProvisioner;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Str;
use Symfony\Component\Process\Process;
use Tests\TestCase;

class MediaLibraryTest extends TestCase
{
    use RefreshDatabase;

    private string $url;

    private array $data;

    private UploadedFile $file;

    protected function setUp(): void
    {
        parent::setUp();
        Storage::fake('local');
        $this->actingAs(OwnerProvisioner::create('Owner', 'owner@example.test', 'fixture-password'));
        $this->post('/drafts', ['title' => 'Oyen', 'format' => 'AI Pet Comedy', 'platform' => 'TikTok']);
        $id = $this->postJson('/v1/drafts/1/promote', ['brand_id' => DB::table('brands')->sole()->id, 'revision' => 1, 'budget_limit_minor' => 0])->json('project_id');
        $this->url = "/v1/projects/$id/media";
        $this->file = UploadedFile::fake()->image('frame.png', 48, 64);
        $path = $this->file->getRealPath();
        $this->data = ['kind' => 'reference', 'source_ref' => 'owner drawing', 'rights_ref' => 'owner attestation A', 'permitted_use' => 'reference', 'cleared' => true,
            'mime' => 'image/png', 'bytes' => filesize($path), 'width' => 48, 'height' => 64, 'digest' => hash_file('sha256', $path)];
    }

    public function test_signed_links_are_scoped_single_upload_expiring_and_revocable(): void
    {
        $grant = $this->postJson($this->url, $this->data)->assertCreated()->json();
        $id = $grant['id'];
        $this->post("/v1/media/$id/upload", ['file' => $this->file])->assertForbidden();
        $this->post($grant['upload_url'], ['file' => $this->file])->assertCreated();
        $this->post($grant['upload_url'], ['file' => $this->file])->assertConflict();
        $url = $this->postJson("/v1/media/$id/link")->json('download_url');
        $this->get($url)->assertDownload("$id.png");
        $this->get("/v1/media/$id")->assertForbidden();
        $this->travel(3)->minutes();
        $this->get($url)->assertForbidden();
        $link = $this->postJson("/v1/media/$id/link")->json('download_url');
        $this->deleteJson("/v1/media/$id")->assertNoContent();
        $this->get($link)->assertNotFound();
        $this->assertDatabaseHas('media_assets', ['id' => $id, 'state' => 'revoked', 'rights_ref' => 'owner attestation A']);
    }

    public function test_rejected_attempts_keep_rights_and_never_store_untrusted_bytes(): void
    {
        foreach (['cleared' => false, 'rights_ref' => '', 'bytes' => 52428801, 'width' => 4097] as $field => $value) {
            $this->postJson($this->url, [...$this->data, $field => $value])->assertUnprocessable();
        }
        foreach (['mime' => 'image/jpeg', 'width' => 32, 'bytes' => 5, 'digest' => str_repeat('a', 64)] as $field => $value) {
            $grant = $this->postJson($this->url, [...$this->data, $field => $value])->assertCreated()->json();
            $this->post($grant['upload_url'], ['file' => $this->file])->assertUnprocessable();
            $this->assertDatabaseHas('media_assets', ['id' => $grant['id'], 'state' => 'rejected', 'rights_ref' => 'owner attestation A']);
        }
        $this->assertEmpty(Storage::disk('local')->allFiles());
        $grant = $this->postJson($this->url, $this->data)->json();
        $this->travel(6)->minutes();
        $this->post($grant['upload_url'], ['file' => $this->file])->assertForbidden();
    }

    public function test_other_owner_cannot_use_a_copied_grant(): void
    {
        $grant = $this->postJson($this->url, $this->data)->json();
        $this->actingAs(OwnerProvisioner::create('Second', 'other@example.test', 'fixture-password'))->flushSession();
        $this->post($grant['upload_url'], ['file' => $this->file])->assertNotFound();
        $this->postJson($this->url, $this->data)->assertNotFound();
    }

    public function test_private_generated_clip_is_probed_and_tampered_bytes_are_blocked(): void
    {
        $path = storage_path('app/private/'.Str::uuid().'.mp4');
        try {
            (new Process(['ffmpeg', '-loglevel', 'error', '-f', 'lavfi', '-i', 'color=s=48x64:d=0.2', '-c:v', 'libx264', $path]))->mustRun();
            $grant = $this->postJson($this->url, [...$this->data, 'mime' => 'video/mp4', 'kind' => 'generated', 'permitted_use' => 'production',
                'source_ref' => 'fixture render', 'bytes' => filesize($path), 'digest' => hash_file('sha256', $path)])->assertCreated()->json();
            $this->post($grant['upload_url'], ['file' => new UploadedFile($path, 'clip.mp4', test: true)])->assertCreated();
            $url = $this->postJson('/v1/media/'.$grant['id'].'/link')->json('download_url');
            $this->get($url)->assertOk();
            $disk = Storage::disk('local');
            $disk->put($disk->allFiles()[0], 'changed');
            $this->get($url)->assertNotFound();
        } finally {
            if (is_file($path)) {
                unlink($path);
            }
        }
    }
}
