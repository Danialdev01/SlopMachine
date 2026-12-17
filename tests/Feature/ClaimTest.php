<?php

namespace Tests\Feature;

use App\Services\OwnerProvisioner;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Inertia\Testing\AssertableInertia as Assert;
use Tests\TestCase;

class ClaimTest extends TestCase
{
    use RefreshDatabase;

    private const LOGIN = ['email' => 'owner@example.test', 'password' => 'local-test-password'];

    private string $brand;

    private string $foreign;

    protected function setUp(): void
    {
        parent::setUp();
        $this->withoutVite();
        OwnerProvisioner::create('Owner', ...array_values(self::LOGIN));
        $this->brand = DB::table('brands')->sole()->id;
        $legacy = (string) Str::uuid();
        $this->foreign = (string) Str::uuid();
        foreach ([$legacy, $legacy, $this->foreign] as $id) {
            DB::table('drafts')->insert(['studio_id' => $id, 'title' => 'Same title', 'format' => 'Retired', 'platform' => 'Unknown']);
        }
        $this->withSession(['studio_id' => $legacy])->post('/login', self::LOGIN)
            ->assertRedirect('/')->assertSessionMissing('studio_id')->assertSessionHas('claim_token');
    }

    public function test_single_use_claim_survives_rotation_and_rows_survive_new_login(): void
    {
        $token = session('claim_token');
        $this->get('/')->assertInertia(fn (Assert $page) => $page->where('claimCount', 2)->has('drafts', 0));
        $this->post('/claim', ['brand_id' => $this->foreign])->assertSessionHasErrors('brand_id');
        $this->post('/claim', ['brand_id' => $this->brand, 'studio_id' => $this->foreign, 'ids' => [3]])->assertRedirect('/');
        $this->withSession(['claim_token' => $token])->post('/claim', ['brand_id' => $this->brand])->assertRedirect('/');
        $this->assertSame(1, DB::table('studio_events')->where('action', 'claim.import')->where('affected', 2)->count());
        $this->assertDatabaseHas('drafts', ['studio_id' => $this->foreign, 'brand_id' => null]);
        $this->assertDatabaseCount('drafts', 3);
        $this->post('/logout');
        $this->flushSession();
        $this->post('/login', self::LOGIN)->assertRedirect('/');
        $this->get('/')->assertInertia(fn (Assert $page) => $page->has('drafts', 2)->where('claimCount', 0)->where('drafts.0.format', 'Retired'));
        $this->assertStringNotContainsString('Same title', DB::table('studio_events')->get()->toJson());
    }

    public function test_cancel_consumes_claim_without_import(): void
    {
        $this->delete('/claim', ['brand_id' => $this->brand])->assertRedirect('/');
        $this->assertDatabaseCount('draft_claims', 0);
        $this->post('/claim', ['brand_id' => $this->brand])->assertRedirect('/');
        $this->assertSame(3, DB::table('drafts')->whereNull('brand_id')->count());
    }

    public function test_expired_claim_is_inert(): void
    {
        $this->travel(16)->minutes();
        $this->get('/')->assertInertia(fn (Assert $page) => $page->where('claimCount', 0));
        $this->post('/claim', ['brand_id' => $this->brand])->assertRedirect('/');
        $this->assertSame(3, DB::table('drafts')->whereNull('brand_id')->count());
    }

    public function test_revocation_prevents_claim(): void
    {
        DB::table('workspace_members')->delete();
        $this->post('/claim', ['brand_id' => $this->brand])->assertForbidden();
        $this->assertSame(3, DB::table('drafts')->whereNull('brand_id')->count());
    }
}
