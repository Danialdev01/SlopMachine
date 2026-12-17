<?php

namespace Tests\Feature;

use App\Services\OwnerProvisioner;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Crypt;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Str;
use Inertia\Testing\AssertableInertia as Assert;
use Tests\TestCase;

class StudioConnectionTest extends TestCase
{
    use RefreshDatabase;

    private array $profile;

    protected function setUp(): void
    {
        parent::setUp();
        $this->withoutVite();
        Http::preventStrayRequests();
        $this->actingAs(OwnerProvisioner::create('Owner', 'owner@example.test', 'ExampleOwnerPassword!123'));
        $this->profile = ['brand_id' => DB::table('brands')->value('id'), 'platform' => 'instagram', 'label' => '@studio'];
    }

    public function test_secrets_are_encrypted_and_only_metadata_is_returned(): void
    {
        $data = [...$this->profile, 'platform' => 'openai', 'label' => 'Production', 'secret' => 'test-private-key'];
        $this->postJson('/studio-connections', $data)->assertRedirect();
        $record = DB::table('studio_connections')->sole();
        $this->assertSame($data['secret'], Crypt::decryptString($record->secret));

        foreach (['/accounts', '/ai-provider'] as $url) {
            $this->get($url)->assertOk()->assertDontSee($data['secret'])->assertInertia(fn (Assert $page) => $page
                ->where('connectionsList', fn ($list) => collect($list)->map(fn ($row) => collect($row)->only(['id', 'platform', 'label'])->all())->all() === [['id' => $record->id, 'platform' => 'openai', 'label' => 'Production']]
                    // PLAN2-08: the AI provider page adds non-secret readiness only; a paid API key stays disabled.
                    && collect($list)->every(fn ($row) => array_diff(array_keys(collect($row)->all()), ['id', 'platform', 'label', 'planner', 'writer']) === []
                        && ($url === '/ai-provider' ? $row['planner']['code'] === 'paid_disabled' : ! isset($row['planner']))))
                ->where('delivery', fn ($delivery) => ($delivery === null) === ($url === '/ai-provider')));
        }
        $this->delete('/studio-connections/'.$record->id)->assertRedirect();
        $this->assertDatabaseCount('studio_connections', 0);
    }

    public function test_subscription_profiles_never_accept_secrets_and_require_sign_in_for_generation(): void
    {
        foreach (['codex', 'claude-code'] as $tool) {
            $profile = [...$this->profile, 'platform' => $tool];
            $this->postJson('/studio-connections', [...$profile, 'secret' => 'private'])->assertJsonValidationErrors('secret');
            $this->postJson('/studio-connections', $profile)->assertRedirect();
            $row = DB::table('studio_connections')->where('platform', $tool)->sole();
            $this->assertNull($row->secret);
            $url = '/studio-connections/'.$row->id;
            $this->postJson($url.'/brief', ['brand_id' => $profile['brand_id'], 'confirm' => true])->assertStatus($tool === 'codex' ? 422 : 404);
            $this->get('/ai-provider')->assertInertia(fn (Assert $page) => $page->where('connectionsList.0.platform', $tool)->has('subscriptionPrompt'));
            $this->delete($url)->assertRedirect();
        }
    }

    public function test_validation_does_not_flash_keys_or_accept_incompatible_fields(): void
    {
        $this->post('/studio-connections', [...$this->profile, 'secret' => 'private'])->assertSessionHasErrors('secret')->assertSessionMissing('_old_input.secret');
        $this->post('/studio-connections', [...$this->profile, 'platform' => 'gemini', 'secret' => 'disabled'])->assertSessionHasErrors('platform');
        $this->post('/studio-connections', [...$this->profile, 'platform' => 'unknown'])->assertSessionHasErrors('platform');
        $this->post('/studio-connections', [...$this->profile, 'brand_id' => (string) Str::uuid(), 'platform' => 'anthropic', 'secret' => 'private'])->assertSessionHasErrors('brand_id')->assertSessionMissing('_old_input.secret');
        $this->assertDatabaseCount('studio_connections', 0);
    }

    public function test_profiles_cannot_be_read_or_deleted_by_another_owner(): void
    {
        $this->post('/studio-connections', $this->profile)->assertRedirect();
        $record = DB::table('studio_connections')->sole();
        $this->assertNull($record->secret);
        $this->flushSession();
        $this->actingAs(OwnerProvisioner::create('Other', 'other@example.test', 'ExampleOwnerPassword!123'));
        $this->get('/accounts')->assertInertia(fn (Assert $page) => $page->has('connectionsList', 0));
        $this->delete('/studio-connections/'.$record->id)->assertNotFound();
        $this->assertDatabaseCount('studio_connections', 1);
    }
}
