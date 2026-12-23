<?php

namespace Tests\Feature;

use App\Models\User;
use App\Services\OwnerProvisioner;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Hash;
use Tests\TestCase;

class OwnerTest extends TestCase
{
    use RefreshDatabase;

    private const EMAIL = 'owner@example.test';

    private const PASSWORD = 'test-only-secret';

    public function test_cli_provisions_once_and_reset_revokes_only_owner_sessions(): void
    {
        $this->artisan('owner:create', ['email' => 'Owner@example.test', '--name' => 'Sam'])
            ->expectsQuestion('Password', self::PASSWORD)
            ->expectsQuestion('Confirm password', self::PASSWORD)
            ->assertSuccessful();
        $user = User::sole();
        $this->assertSame(self::EMAIL, $user->email);
        $this->assertTrue(Hash::check(self::PASSWORD, $user->password));
        $this->assertDatabaseHas('workspace_members', [
            'workspace_id' => DB::table('workspaces')->sole()->id,
            'role_id' => DB::table('roles')->where('name', 'owner')->sole()->id,
            'user_id' => $user->id,
        ]);
        $this->assertDatabaseHas('brands', [
            'market' => 'MY', 'timezone' => 'Asia/Kuala_Lumpur', 'locale' => 'ms',
        ]);
        $this->artisan('owner:create', ['email' => self::EMAIL])->assertFailed();
        $this->assertDatabaseCount('workspaces', 1);
        $this->assertDatabaseCount('brands', 1);

        foreach (['active' => $user->id, 'guest' => null] as $id => $userId) {
            DB::table('sessions')->insert([
                'id' => $id, 'user_id' => $userId, 'payload' => '', 'last_activity' => time(),
            ]);
        }
        $this->artisan('owner:reset', ['email' => self::EMAIL])
            ->expectsQuestion('Password', 'replacement-secret')
            ->expectsQuestion('Confirm password', 'replacement-secret')
            ->assertSuccessful();
        $this->assertTrue(Hash::check('replacement-secret', $user->refresh()->password));
        $this->assertDatabaseMissing('sessions', ['id' => 'active']);
        $this->assertDatabaseHas('sessions', ['id' => 'guest']);
    }

    public function test_invalid_cli_credentials_create_nothing(): void
    {
        $this->artisan('owner:create', ['email' => self::EMAIL])
            ->expectsQuestion('Password', 'short')
            ->expectsQuestion('Confirm password', 'short')
            ->assertFailed();
        $this->assertDatabaseCount('users', 0);
        $this->assertDatabaseCount('workspaces', 0);
    }

    public function test_studio_and_draft_mutations_require_authentication(): void
    {
        $this->withoutVite();
        $this->get('/login')->assertOk();
        $this->get('/register')->assertNotFound();
        $this->get('/')->assertRedirect('/login');
        $this->post('/drafts')->assertRedirect('/login');
        $this->delete('/drafts/1')->assertRedirect('/login');
        $this->post('/logout')->assertRedirect('/login');
        $this->assertDatabaseCount('drafts', 0);
    }

    public function test_login_rotates_session_and_logout_invalidates_previous_session(): void
    {
        $owner = OwnerProvisioner::create('Sam', self::EMAIL, self::PASSWORD);
        $this->withSession(['sentinel' => 'private']);
        $old = session()->getId();
        $this->post('/login', ['email' => self::EMAIL, 'password' => self::PASSWORD])->assertRedirect('/');
        $this->assertAuthenticatedAs($owner);
        $authenticated = session()->getId();
        $this->assertNotSame($old, $authenticated);
        $this->assertDatabaseHas('studio_events', ['action' => 'login', 'user_id' => $owner->id]);
        $this->withCookie(config('session.cookie'), $authenticated);
        $this->get('/login')->assertRedirect('/');
        $this->post('/logout')->assertRedirect('/login')->assertSessionMissing('sentinel');
        $this->assertGuest();
        $this->assertNotSame($authenticated, session()->getId());
        $this->app['auth']->forgetGuards();
        $this->withCookie(config('session.cookie'), $authenticated)->get('/')->assertRedirect('/login');
    }

    public function test_inactive_account_has_same_error_as_invalid_password_and_loses_existing_access(): void
    {
        $owner = OwnerProvisioner::create('Sam', self::EMAIL, self::PASSWORD);
        $owner->is_active = false;
        $owner->save();
        foreach ([self::PASSWORD, 'incorrect'] as $password) {
            $this->post('/login', ['email' => self::EMAIL, 'password' => $password])
                ->assertSessionHasErrors(['email' => 'Unable to sign in with those credentials.']);
            $this->assertGuest();
        }
        $this->actingAs($owner)->get('/')->assertRedirect('/login');
        $this->assertGuest();
    }

    public function test_repeated_failures_are_throttled(): void
    {
        $attempt = ['email' => 'unknown@example.test', 'password' => 'incorrect'];
        for ($i = 0; $i < 5; $i++) {
            $this->post('/login', $attempt)->assertSessionHasErrors('email');
        }
        $this->post('/login', $attempt)->assertStatus(429)->assertHeader('Retry-After');
        $this->travel(61)->seconds();
        $this->post('/login', $attempt)->assertSessionHasErrors('email');
    }

    public function test_pages_send_security_headers(): void
    {
        $this->get('/login')->assertOk()->assertHeader('X-Frame-Options', 'SAMEORIGIN')->assertHeader('X-Content-Type-Options', 'nosniff')
            ->assertHeader('Referrer-Policy')->assertHeaderMissing('Strict-Transport-Security');
        $this->get('https://localhost/login')->assertHeader('Strict-Transport-Security');
        $this->get('/missing')->assertNotFound()->assertHeader('X-Frame-Options', 'SAMEORIGIN');
    }
}
