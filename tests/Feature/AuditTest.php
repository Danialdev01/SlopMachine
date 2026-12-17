<?php

namespace Tests\Feature;

use App\Models\User;
use App\Services\OwnerProvisioner;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Tests\TestCase;

final class AuditTest extends TestCase
{
    use RefreshDatabase;

    private const PASSWORD = 'audit-secret-password';

    protected function setUp(): void
    {
        parent::setUp();
        $this->withoutVite();
    }

    private function events(string $action): array
    {
        return DB::table('studio_events')->where('action', $action)->orderBy('id')->get()->all();
    }

    public function test_sign_in_failures_and_logout_are_recorded_without_private_values(): void
    {
        $owner = OwnerProvisioner::create('Owner', 'owner@example.test', self::PASSWORD);
        OwnerProvisioner::create('Former', 'former@example.test', self::PASSWORD)->forceFill(['is_active' => false])->save();
        $this->post('/login', ['email' => 'owner@example.test', 'password' => 'wrong-password'])->assertSessionHasErrors('email');
        $this->post('/login', ['email' => 'former@example.test', 'password' => self::PASSWORD])->assertSessionHasErrors('email');
        $this->post('/login', ['email' => 'Owner@Example.test', 'password' => self::PASSWORD])->assertRedirect('/');
        $this->post('/logout')->assertRedirect('/login');

        [$failed, $denied, $success] = $this->events('login');
        $this->assertSame(['failed', null], [$failed->result, $failed->user_id]);
        $this->assertSame(['denied', null], [$denied->result, $denied->user_id]);
        $this->assertStringStartsWith('email:', $failed->target);
        $this->assertNotSame($failed->target, $denied->target);
        $this->assertSame(['success', $owner->id], [$success->result, $success->user_id]);
        [$logout] = $this->events('logout');
        $this->assertSame(['success', $owner->id], [$logout->result, $logout->user_id]);

        foreach (range(1, 7) as $attempt) {
            $this->post('/login', ['email' => 'owner@example.test', 'password' => 'wrong-'.$attempt]);
        }
        $this->assertCount(1, array_filter($this->events('login'), fn ($e) => $e->result === 'throttled'));
        $log = DB::table('studio_events')->get()->toJson();
        foreach (['owner@example.test', 'former@example', self::PASSWORD, 'wrong-'] as $secret) {
            $this->assertStringNotContainsStringIgnoringCase($secret, $log);
        }
    }

    public function test_refused_mutations_are_recorded_after_rollback(): void
    {
        $owner = OwnerProvisioner::create('Owner', 'owner@example.test', self::PASSWORD);
        $other = OwnerProvisioner::create('Other', 'other@example.test', self::PASSWORD);
        $brand = DB::table('brands')->join('workspace_members as m', 'm.workspace_id', '=', 'brands.workspace_id')
            ->where('m.user_id', $other->id)->value('brands.id');
        $this->actingAs($other)->post('/drafts', ['title' => 'Private idea', 'format' => 'AI Pet Comedy', 'platform' => 'YouTube']);
        $foreign = DB::table('drafts')->sole()->id;
        $this->flushSession();

        $this->actingAs($owner)->post('/drafts', ['title' => 'Mine', 'format' => 'AI Pet Comedy', 'platform' => 'YouTube']);
        $mine = DB::table('drafts')->where('title', 'Mine')->value('id');
        $this->patch("/drafts/$foreign", ['title' => 'Taken', 'format' => 'AI Pet Comedy', 'platform' => 'YouTube', 'revision' => 1])->assertNotFound();
        $this->patch("/drafts/$mine", ['title' => 'Stale', 'format' => 'AI Pet Comedy', 'platform' => 'YouTube', 'revision' => 9])->assertSessionHasErrors('revision');
        $this->post('/switch', ['brand_id' => $brand])->assertNotFound();
        $this->assertSame(1, DB::table('drafts')->where('title', 'Private idea')->count());

        $refusals = DB::table('studio_events')->where('result', '!=', 'success')->orderBy('id')->get();
        $this->assertSame([['draft.update', 'denied', (string) $foreign], ['draft.update', 'conflict', (string) $mine], ['brand.switch', 'denied', $brand]],
            $refusals->map(fn ($e) => [$e->action, $e->result, $e->target])->all());
        $this->assertSame([$owner->id], $refusals->pluck('user_id')->unique()->values()->all());
        $this->assertSame([0], $refusals->pluck('affected')->unique()->values()->all());

        DB::table('workspace_members')->where('user_id', $owner->id)->delete();
        $this->delete("/drafts/$mine")->assertForbidden();
        $this->assertDatabaseHas('studio_events', ['action' => 'draft.delete', 'result' => 'denied', 'workspace_id' => null]);
        $this->assertStringNotContainsString('Private idea', DB::table('studio_events')->get()->toJson());
    }

    public function test_deactivated_session_is_logged_out_as_denied(): void
    {
        $owner = OwnerProvisioner::create('Owner', 'owner@example.test', self::PASSWORD);
        $owner->forceFill(['is_active' => false])->save();
        $this->actingAs(User::sole())->get('/')->assertRedirect('/login');
        $this->assertDatabaseHas('studio_events', ['action' => 'logout', 'result' => 'denied', 'user_id' => $owner->id]);
    }

    public function test_one_request_shares_one_trace(): void
    {
        $owner = OwnerProvisioner::create('Owner', 'owner@example.test', self::PASSWORD);
        $legacy = (string) Str::uuid();
        DB::table('drafts')->insert(['studio_id' => $legacy, 'title' => 'Legacy', 'format' => 'AI Pet Comedy', 'platform' => 'YouTube']);
        $this->withSession(['studio_id' => $legacy])->post('/login', ['email' => 'owner@example.test', 'password' => self::PASSWORD]);
        $this->post('/claim', ['brand_id' => DB::table('brands')->sole()->id]);
        $traces = DB::table('studio_events')->orderBy('id')->pluck('trace_id');
        $this->assertCount(2, $traces);
        $this->assertNotSame($traces[0], $traces[1]);
        $this->assertTrue(Str::isUuid($traces[1]));
        $this->assertSame($owner->id, DB::table('studio_events')->where('action', 'claim.import')->value('user_id'));
    }
}
