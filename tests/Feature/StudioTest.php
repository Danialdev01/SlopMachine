<?php

namespace Tests\Feature;

use App\Models\User;
use App\Services\OwnerProvisioner;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Inertia\Testing\AssertableInertia as Assert;
use Tests\TestCase;

class StudioTest extends TestCase
{
    use RefreshDatabase;

    private const DRAFT = [
        'title' => 'Oyen flips roti',
        'format' => 'AI Pet Comedy',
        'platform' => 'YouTube',
    ];

    protected function setUp(): void
    {
        parent::setUp();
        $this->withoutVite();
    }

    private function owner(string $email = 'owner@example.test'): User
    {
        return OwnerProvisioner::create('Owner', $email, 'ExampleOwnerPassword!123');
    }

    public function test_studio_paths_select_the_page_and_legacy_links_preserve_filters(): void
    {
        $this->actingAs($this->owner());
        $pages = [
            '/' => 'Overview',
            '/settings' => 'Settings',
            '/analytics' => 'Analytics',
            '/calendar' => 'Calendar',
            '/videos' => 'Videos',
            '/research' => 'Research',
            '/templates' => 'Templates',
            '/accounts' => 'Accounts',
            '/ai-provider' => 'AI providers',
        ];

        foreach ($pages as $path => $label) {
            $this->get($path)->assertOk()->assertInertia(fn (Assert $page) => $page
                ->component('Studio', false)
                ->where('currentPage', $label));

            $this->get('/?view='.rawurlencode($label).'&age=60&page=2')
                ->assertRedirect($path.'?age=60&page=2');
        }
    }

    public function test_studio_persists_drafts_newest_first_and_allows_deletion(): void
    {
        $this->actingAs($this->owner())->get('/')->assertOk()->assertInertia(fn (Assert $page) => $page
            ->component('Studio', false)
            ->has('drafts', 0));

        $this->post('/drafts', self::DRAFT)->assertRedirect('/');
        $this->post('/drafts', [...self::DRAFT, 'title' => 'Teh tarik'])->assertRedirect('/');

        $this->get('/')->assertInertia(fn (Assert $page) => $page
            ->has('drafts', 2)
            ->where('drafts.0.title', 'Teh tarik')
            ->where('drafts.1.title', self::DRAFT['title'])
            ->where('drafts.1.platform', self::DRAFT['platform'])
            ->has('drafts.1.created_at')
            ->where('drafts.1.revision', 1)
            ->missing('drafts.1.studio_id'));

        $id = DB::table('drafts')->where('title', 'Teh tarik')->value('id');
        $this->delete("/drafts/{$id}")->assertRedirect();
        $this->assertDatabaseCount('drafts', 1);
        $this->assertDatabaseHas('drafts', self::DRAFT);
    }

    public function test_foreign_workspace_is_hidden_and_cannot_be_injected(): void
    {
        $other = $this->owner('other@example.test');
        $this->actingAs($other)->post('/drafts', self::DRAFT)->assertRedirect();
        $foreign = DB::table('drafts')->sole();
        $url = '/drafts/'.$foreign->id;

        $this->flushSession();
        $owner = $this->owner();
        $this->actingAs($owner)->get('/')->assertInertia(fn (Assert $page) => $page->has('drafts', 0));
        $this->get('/videos?brand='.$foreign->brand_id)->assertNotFound();
        $this->patch($url, [...self::DRAFT, 'title' => 'Changed', 'revision' => 1])->assertNotFound();
        $this->post($url.'/archive', ['revision' => 1])->assertNotFound();
        $this->delete($url)->assertNotFound();
        $this->post('/switch', ['brand_id' => $foreign->brand_id])->assertNotFound();
        $this->post('/drafts', [...self::DRAFT, 'brand_id' => $foreign->brand_id])
            ->assertSessionHasErrors('brand_id');
        $this->assertDatabaseCount('drafts', 1);
        $this->post('/drafts', [
            ...self::DRAFT,
            'studio_id' => $foreign->studio_id,
            'workspace_id' => $foreign->workspace_id,
            'user_id' => $other->id,
            'revision' => 8,
        ])->assertRedirect();

        $this->assertDatabaseHas('drafts', [
            'id' => $foreign->id,
            ...self::DRAFT,
            'revision' => 1,
            'archived_at' => null,
        ]);
        $workspace = DB::table('workspace_members')->where('user_id', $owner->id)->value('workspace_id');
        $this->assertDatabaseHas('drafts', [
            ...self::DRAFT,
            'workspace_id' => $workspace,
            'brand_id' => DB::table('brands')->where('workspace_id', $workspace)->value('id'),
            'revision' => 1,
        ]);
        $this->assertDatabaseCount('drafts', 2);
    }

    public function test_revision_conflicts_cannot_overwrite_edits_or_archive_changes(): void
    {
        $this->actingAs($this->owner())->post('/drafts', self::DRAFT)->assertRedirect();
        $id = DB::table('drafts')->value('id');
        $url = '/drafts/'.$id;
        $this->patch($url, self::DRAFT)->assertSessionHasErrors('revision');
        $this->patch($url, [
            'title' => '   New title   ',
            'format' => 'Impossible ASMR',
            'platform' => 'Instagram',
            'revision' => 1,
        ])->assertSessionHasNoErrors();
        $this->patch($url, [...self::DRAFT, 'revision' => 1])->assertSessionHasErrors('revision');
        $this->post($url.'/archive', ['revision' => 1])->assertSessionHasErrors('revision');
        $this->assertDatabaseHas('drafts', [
            'id' => $id,
            'title' => 'New title',
            'format' => 'Impossible ASMR',
            'platform' => 'Instagram',
            'revision' => 2,
            'archived_at' => null,
        ]);
        $this->post($url.'/archive', ['revision' => 2])->assertRedirect();
        $this->get('/videos?status=draft')->assertInertia(fn (Assert $page) => $page->has('drafts', 0));
        $this->get('/videos?status=archived')->assertInertia(fn (Assert $page) => $page
            ->where('drafts.0.id', $id)->where('drafts.0.revision', 3));
        $this->post($url.'/archive', ['revision' => 3])->assertRedirect();
        $this->assertDatabaseHas('drafts', ['id' => $id, 'revision' => 4, 'archived_at' => null]);
    }

    public function test_search_applies_before_pagination_and_preserves_newest_first_order(): void
    {
        $this->actingAs($this->owner());
        for ($i = 1; $i <= 21; $i++) {
            $this->post('/drafts', [...self::DRAFT, 'title' => "Oyen episode {$i}"])->assertRedirect();
        }
        $this->post('/drafts', [...self::DRAFT, 'title' => 'Glass durian'])->assertRedirect();

        $this->get('/videos?q=Oyen&status=draft')->assertInertia(fn (Assert $page) => $page
            ->has('drafts', 20)
            ->where('drafts.0.title', 'Oyen episode 21')
            ->where('pagination.total', 21)
            ->where('pagination.last', 2));
        $this->get('/videos?q=Oyen&status=draft&page=2')->assertInertia(fn (Assert $page) => $page
            ->has('drafts', 1)
            ->where('drafts.0.title', 'Oyen episode 1')
            ->where('pagination.page', 2));
    }

    public function test_invalid_input_never_creates_a_draft(): void
    {
        $this->actingAs($this->owner())->post('/drafts', [
            ...self::DRAFT, 'format' => 'Pet Comedy', 'platform' => 'Legacy Channel',
        ])->assertSessionHasErrors(['format', 'platform']);

        $this->post('/drafts', ['title' => '  '])
            ->assertSessionHasErrors(['title', 'platform', 'format']);

        $this->post('/drafts', [
            'title' => str_repeat('a', 101),
            'platform' => str_repeat('a', 51),
            'format' => str_repeat('a', 51),
        ])->assertSessionHasErrors(['title', 'platform', 'format']);

        $this->assertDatabaseCount('drafts', 0);
    }

    private function legacyRows(): array
    {
        $a = (string) Str::uuid();
        $b = (string) Str::uuid();
        $expired = (string) Str::uuid();
        foreach ([$a, $b, $expired] as $key) {
            DB::table('drafts')->insert([...self::DRAFT, 'format' => 'Pet Comedy', 'studio_id' => $key]);
        }
        $latest = DB::table('drafts')->insertGetId([...self::DRAFT, 'studio_id' => $a, 'platform' => 'Legacy Channel']);

        return [$a, $b, $latest];
    }

    public function test_migration_preserves_legacy_groups_timestamps_and_identifiers(): void
    {
        config(['database.connections.legacy' => [
            'driver' => 'sqlite', 'database' => ':memory:', 'foreign_key_constraints' => true,
        ]]);
        DB::usingConnection('legacy', function () {
            $migration = fn (string $file) => require database_path("migrations/{$file}.php");
            $migration('0001_01_01_000000_create_users_table')->up();
            $migration('2026_12_12_000000_create_drafts_table')->up();
            [$a, $b, $latest] = $this->legacyRows();
            $columns = ['id', 'title', 'studio_id', 'created_at', 'format', 'platform'];
            $snapshot = fn () => DB::table('drafts')->orderByDesc('id')->get($columns)->all();
            $before = $snapshot();

            $migration('2026_12_13_000000_create_studio_identity')->up();
            $migration('2026_12_13_000100_scope_drafts')->up();
            $this->assertEquals($before, $snapshot());
            $this->assertSame($latest, $snapshot()[0]->id);
            $this->assertSame(4, DB::table('drafts')->whereNull('workspace_id')
                ->whereNull('brand_id')->where('revision', 1)->count());
            $this->assertSame(2, DB::table('drafts')->where('studio_id', $a)->count());
            $this->assertSame(1, DB::table('drafts')->where('studio_id', $b)->count());
            $this->assertSame(1, DB::table('drafts')->whereNotIn('studio_id', [$a, $b])->count());
        });
    }

    public function test_switching_brands_isolates_drafts_and_validates_settings(): void
    {
        $this->actingAs($this->owner())->post('/drafts', self::DRAFT)->assertRedirect();
        $first = DB::table('brands')->sole();
        $draft = DB::table('drafts')->sole();
        $second = (string) Str::uuid();
        DB::table('brands')->insert([
            'id' => $second, 'workspace_id' => $first->workspace_id, 'name' => 'Global',
            'market' => 'GLOBAL', 'locale' => 'en', 'timezone' => 'UTC',
        ]);
        $this->post('/switch', ['brand_id' => $second])->assertRedirect();
        $this->get('/')->assertInertia(fn (Assert $page) => $page
            ->has('brands', 2)->where('brand.id', $second)->has('drafts', 0));
        $this->delete('/drafts/'.$draft->id)->assertNotFound();
        $this->patch('/brand', [
            'name' => $first->name, 'locale' => 'unknown', 'timezone' => 'invalid',
        ])->assertSessionHasErrors(['name', 'locale', 'timezone']);
        $settings = ['name' => 'Channel Two', 'locale' => 'ms', 'timezone' => 'Asia/Kuala_Lumpur'];
        $this->patch('/brand', [...$settings, 'brand_id' => $first->id])->assertSessionHasErrors('brand_id');
        $this->patch('/brand', [...$settings, 'brand_id' => $second])->assertRedirect();
        $this->assertDatabaseHas('brands', ['id' => $second, ...$settings]);
        $this->assertDatabaseHas('brands', ['id' => $first->id, 'name' => $first->name]);
        $this->post('/switch', ['brand_id' => $first->id])->assertRedirect();
        $this->get('/')->assertInertia(fn (Assert $page) => $page->where('drafts.0.id', $draft->id));
    }

    public function test_revoked_membership_blocks_further_access(): void
    {
        $this->flushSession();
        $owner = $this->owner();
        $this->actingAs($owner)->get('/')->assertOk();
        DB::table('workspace_members')->where('user_id', $owner->id)->delete();
        $this->post('/drafts', self::DRAFT)->assertForbidden();
        $this->get('/')->assertForbidden();
        $this->assertDatabaseCount('drafts', 0);
    }
}
