<?php

namespace Tests\Feature;

use App\Services\OwnerProvisioner;
use App\Services\PlanTemplates;
use App\Services\ReferenceTemplates;
use App\Services\Templates\Families;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Str;
use Inertia\Testing\AssertableInertia as Assert;
use Symfony\Component\HttpKernel\Exception\HttpException;
use Tests\TestCase;

/** PLAN2-12: family locking, history, diff, restore, duplicate, archive and revocation. */
class TemplateRevisionTest extends TestCase
{
    use RefreshDatabase;
    use TemplateFixtures;

    private object $brand;

    private object $owner;

    private array $scope;

    protected function setUp(): void
    {
        parent::setUp();
        $this->withoutVite();
        Storage::fake('local');
        $this->owner = OwnerProvisioner::create('Owner', 'owner@example.test', 'fixture-password');
        $this->actingAs($this->owner);
        $this->brand = DB::table('brands')->sole();
        $this->scope = ['brand_id' => $this->brand->id];
    }

    /** Family with v1 (analysis) and v2 (a second authored version), working on v2. */
    private function twoVersions(string $title = 'Frost on windows'): array
    {
        $f = $this->family($this->brand, $this->owner->id, $title);
        $v2 = ReferenceTemplates::create($this->brand, $this->owner->id, $f['analysis'], ['family_id' => $f['family'], 'hook' => 'Open on a close-up of '.$title,
            'audience' => 'Curious teenagers', 'format' => 'AI Pet Comedy', 'platform' => 'YouTube', 'beats' => ['Close-up', 'Question', 'Experiment', 'Answer'],
            'parameters' => ['duration_ms' => [30000, 60000], 'shots' => [4, 8], 'hook_ms' => [200, 1200]]]);
        PlanTemplates::register($this->brand, $v2['id'], ['name' => $title]);

        return [...$f, 'v1' => $f['revision'], 'v2' => $v2['id']];
    }

    private function restore(string $id, string $base, ?string $key = null)
    {
        return $this->withHeader('Idempotency-Key', $key ?? (string) Str::uuid())->postJson("/v1/templates/$id/restore", $this->scope + ['base_id' => $base]);
    }

    private function snapshot(string $family): array
    {
        return DB::table('reference_templates as r')->join('template_specs as s', 's.id', '=', 'r.id')->where('r.family_id', $family)
            ->orderBy('r.version')->get(['r.id', 'r.version', 'r.status', 'r.hook', 'r.beats', 's.spec', 's.digest'])->map(fn ($r) => (array) $r)->all();
    }

    public function test_history_diff_and_restore_append_a_version_without_mutating_any(): void
    {
        $f = $this->twoVersions();
        $this->approve($f['v1']);
        $before = $this->snapshot($f['family']);
        $history = $this->getJson("/v1/templates/{$f['v2']}/history?".http_build_query($this->scope))->assertOk()->json();
        $this->assertSame([[1, 'analysis', false, true], [2, 'analysis', true, false]], array_map(fn ($v) => [$v['version'], $v['origin'], $v['working'], $v['approved']], $history['versions']));
        $diff = $this->getJson("/v1/templates/{$f['v2']}/diff?".http_build_query($this->scope + ['against' => $f['v1']]))->assertOk()->json();
        $paths = array_column($diff['changes'], 'path');
        $this->assertContains('hook', $paths);
        $this->assertContains('parameters.duration_ms.1', $paths);
        $this->assertNotContains('style', $paths);
        $this->assertSame(['Close-up', 'Experiment'], $diff['beats']['added']);
        $this->assertSame(['Demonstrate'], $diff['beats']['removed']);

        // Restore v1 from base v2: one new version with v1's content; v1 and v2 unchanged; approved pointer kept.
        $key = (string) Str::uuid();
        $v3 = $this->restore($f['v1'], $f['v2'], $key)->assertCreated()->assertJsonPath('version', 3)->json('id');
        $this->assertSame($before, array_slice($this->snapshot($f['family']), 0, 2));
        $rows = $this->snapshot($f['family']);
        $this->assertSame([$rows[0]['spec'], $rows[0]['digest']], [$rows[2]['spec'], $rows[2]['digest']]);
        $restored = DB::table('reference_templates')->find($v3);
        $this->assertSame(['restore', $f['v1'], 'pending_review'], [$restored->origin, $restored->based_on_id, $restored->status]);
        $family = DB::table('template_families')->find($f['family']);
        $this->assertSame([$v3, $f['v1'], 'refining'], [$family->working_id, $family->approved_id, $family->stage]);
        // Same key and payload: same result. Same key, different payload: conflict. No key: 422.
        $this->restore($f['v1'], $f['v2'], $key)->assertOk()->assertJsonPath('id', $v3)->assertJsonPath('replayed', true);
        $this->restore($f['v2'], $v3, $key)->assertConflict();
        $this->flushHeaders()->postJson("/v1/templates/{$f['v1']}/restore", $this->scope + ['base_id' => $v3])->assertUnprocessable();
        $this->restore($v3, $v3)->assertConflict();
        $this->assertSame(3, DB::table('reference_templates')->where('family_id', $f['family'])->count());
        // The detail page shows history and the comparison with the previous version.
        $this->get("/templates/$v3?compare={$f['v2']}")->assertOk()->assertInertia(fn (Assert $page) => $page
            ->where('templates.detail.selected', $v3)->has('templates.detail.versions', 3)->where('templates.detail.diff.from.id', $f['v2']));
    }

    public function test_concurrent_edits_from_one_base_return_exactly_one_conflict(): void
    {
        $f = $this->twoVersions();
        $lock = DB::table('template_families')->find($f['family'])->lock_version;
        // Two owners' tabs restore from the same base. The first appends; the second is stale.
        $first = $this->restore($f['v1'], $f['v2'])->assertCreated()->json('id');
        $second = $this->restore($f['v1'], $f['v2'])->assertConflict()->json();
        $this->assertSame(['stale_base', $first, $f['v2'], "/templates/$first?compare={$f['v2']}"], [$second['code'], $second['working_id'], $second['base_id'], $second['compare']]);
        $this->assertSame(3, DB::table('reference_templates')->where('family_id', $f['family'])->count());
        $this->assertSame($lock + 1, (int) DB::table('template_families')->find($f['family'])->lock_version);
        $this->assertSame(1, DB::table('studio_events')->where('action', 'template.restore')->where('result', 'conflict')->count());
        // A writer holding an outdated family snapshot cannot append even without the row lock.
        $stale = DB::table('template_families')->find($f['family']);
        $stale->lock_version--;
        try {
            DB::transaction(fn () => Families::append($this->brand, $this->owner->id, $stale, DB::table('reference_templates')->find($f['v1']), json_decode(DB::table('template_specs')->find($f['v1'])->spec, true), 'refinement'));
            $this->fail('Stale append accepted');
        } catch (HttpException $e) {
            $this->assertSame(409, $e->getStatusCode());
        }
        $this->assertSame(3, DB::table('reference_templates')->where('family_id', $f['family'])->count());
    }

    public function test_duplicate_creates_an_unscheduled_draft_family_that_keeps_source_restrictions(): void
    {
        $f = $this->twoVersions();
        $this->approve($f['v2']);
        $this->schedule($this->brand, $this->owner->id, $f['v2']);
        $key = (string) Str::uuid();
        $copy = $this->withHeader('Idempotency-Key', $key)->postJson("/v1/templates/{$f['v2']}/duplicate", $this->scope + ['name' => 'Frost for kids'])->assertCreated()->json();
        $this->withHeader('Idempotency-Key', $key)->postJson("/v1/templates/{$f['v2']}/duplicate", $this->scope + ['name' => 'Frost for kids'])->assertOk()->assertJsonPath('id', $copy['id']);
        $this->withHeader('Idempotency-Key', $key)->postJson("/v1/templates/{$f['v2']}/duplicate", $this->scope + ['name' => 'Other name'])->assertConflict();
        $this->flushHeaders()->postJson("/v1/templates/{$f['v2']}/duplicate", $this->scope)->assertUnprocessable();
        $family = DB::table('template_families')->find($copy['family_id']);
        $row = DB::table('reference_templates')->find($copy['id']);
        $this->assertSame(['Frost for kids', 'not_refined', null, $f['v2'], $f['source']], [$family->name, $family->stage, $family->approved_id, $family->duplicated_from_id, $family->source_id]);
        $this->assertSame([1, 'duplicate', $f['source'], $f['analysis'], 'pending_review'], [$row->version, $row->origin, $row->source_id, $row->analysis_id, $row->status]);
        $this->assertSame(0, DB::table('template_schedules')->where('revision_id', $copy['id'])->count());
        $spec = json_decode(DB::table('template_specs')->find($copy['id'])->spec, true);
        $original = json_decode(DB::table('template_specs')->find($f['v2'])->spec, true);
        $this->assertSame([...$original, 'name' => 'Frost for kids'], $spec);
        $this->assertSame(2, DB::table('template_families')->count());
        // Revoking the shared source revokes the duplicate too.
        $this->deleteJson("/v1/research/{$f['source']}", $this->scope)->assertNoContent();
        $this->assertSame(2, DB::table('template_families')->whereNotNull('revoked_at')->count());
    }

    public function test_archive_pauses_schedules_and_restore_rechecks_rights_then_appends(): void
    {
        $f = $this->twoVersions();
        $this->approve($f['v2']);
        $schedule = $this->schedule($this->brand, $this->owner->id, $f['v2']);
        $this->postJson("/v1/templates/{$f['v2']}/archive", $this->scope)->assertOk()->assertJsonPath('paused', 1);
        $this->postJson("/v1/templates/{$f['v2']}/archive", $this->scope)->assertOk()->assertJsonPath('replayed', true);
        $this->assertSame(['paused', 'Template archived.'], array_values((array) DB::table('template_schedules')->where('id', $schedule)->first(['state', 'pause_reason'])));
        $this->assertNotNull(DB::table('template_families')->find($f['family'])->archived_at);
        // Expired rights: restore is refused and the family stays archived.
        DB::table('research_sources')->where('id', $f['source'])->update(['expires_on' => today()->toDateString()]);
        $this->restore($f['v2'], $f['v2'])->assertUnprocessable()->assertJsonValidationErrors('source');
        $this->assertNotNull(DB::table('template_families')->find($f['family'])->archived_at);
        DB::table('research_sources')->where('id', $f['source'])->update(['expires_on' => today()->addMonth()->toDateString()]);
        $v3 = $this->restore($f['v2'], $f['v2'])->assertCreated()->assertJsonPath('version', 3)->json('id');
        $family = DB::table('template_families')->find($f['family']);
        $this->assertSame([null, $v3, $f['v2'], 'refining'], [$family->archived_at, $family->working_id, $family->approved_id, $family->stage]);
        // Schedules stay paused and pinned to the approved revision until the owner changes them.
        $this->assertSame(['paused', $f['v2']], array_values((array) DB::table('template_schedules')->where('id', $schedule)->first(['state', 'revision_id'])));
    }

    public function test_revocation_removes_access_without_breaking_historical_audit(): void
    {
        $f = $this->twoVersions();
        $v3 = $this->restore($f['v1'], $f['v2'])->assertCreated()->json('id');
        $this->postJson("/v1/templates/$v3/archive", $this->scope)->assertOk();
        $audit = DB::table('studio_events')->where('action', 'like', 'template.%')->orderBy('id')->get(['action', 'target', 'trace_id', 'result'])->map(fn ($e) => (array) $e)->all();
        $this->assertSame(['template.restore', 'template.archive'], array_column($audit, 'action'));
        $this->assertTrue(collect($audit)->every(fn ($e) => Str::isUuid($e['trace_id'])));

        $this->deleteJson("/v1/research/{$f['source']}", $this->scope)->assertNoContent();
        foreach ([$f['v1'], $f['v2'], $v3] as $id) {
            $this->get("/templates/$id")->assertNotFound();
            $this->get("/templates/$id/refine")->assertNotFound();
            $this->getJson("/v1/templates/$id/history?".http_build_query($this->scope))->assertNotFound();
            $this->restore($id, $v3)->assertNotFound();
            $this->withHeader('Idempotency-Key', (string) Str::uuid())->postJson("/v1/templates/$id/duplicate", $this->scope)->assertNotFound();
            $this->postJson("/v1/templates/$id/archive", $this->scope)->assertNotFound();
        }
        $this->getJson("/v1/templates/$v3/diff?".http_build_query($this->scope + ['against' => $f['v1']]))->assertNotFound();
        // Audit history and the version rows it points to survive; derived specs and analyses are gone.
        $this->assertSame($audit, DB::table('studio_events')->where('action', 'like', 'template.%')->where('result', '!=', 'denied')->orderBy('id')->get(['action', 'target', 'trace_id', 'result'])->map(fn ($e) => (array) $e)->all());
        $this->assertSame(['revoked', 'revoked', 'revoked'], DB::table('reference_templates')->where('family_id', $f['family'])->orderBy('version')->pluck('status')->all());
        $this->assertTrue(DB::table('reference_templates')->where('id', $audit[0]['target'])->exists());
        $this->assertSame(1, DB::table('template_operations')->count());
        $this->assertSame(0, DB::table('template_specs')->count());
        $this->assertSame(0, DB::table('reference_analyses')->count());
        $this->assertNotNull(DB::table('template_families')->find($f['family'])->revoked_at);
        $denied = DB::table('studio_events')->where('action', 'template.archive')->where('result', 'denied')->count();
        $this->assertSame(3, $denied);
    }

    public function test_other_brands_and_owners_cannot_reach_a_family(): void
    {
        $f = $this->twoVersions();
        $other = (array) $this->brand;
        $other['id'] = (string) Str::uuid();
        $other['name'] = 'Global';
        DB::table('brands')->insert($other);
        // A stale brand_id is a 422; missing fields are 422; another brand of the same workspace does not see this family (404).
        $this->post('/switch', $this->scope);
        $this->postJson("/v1/templates/{$f['v2']}/archive", $this->scope)->assertOk();
        DB::table('template_families')->update(['archived_at' => null, 'stage' => 'refining']);
        $this->postJson("/v1/templates/{$f['v2']}/archive", ['brand_id' => $other['id']])->assertJsonValidationErrors('brand_id');
        $this->postJson("/v1/templates/{$f['v2']}/archive", [])->assertUnprocessable();
        $this->withHeader('Idempotency-Key', (string) Str::uuid())->postJson("/v1/templates/{$f['v1']}/restore", $this->scope)->assertJsonValidationErrors('base_id');
        $this->post('/switch', ['brand_id' => $other['id']]);
        $this->postJson("/v1/templates/{$f['v2']}/archive", ['brand_id' => $other['id']])->assertNotFound();
        $this->get("/templates/{$f['v2']}")->assertNotFound();
        $this->flushSession();
        $this->actingAs(OwnerProvisioner::create('Other', 'other@example.test', 'fixture-password'));
        $foreign = ['brand_id' => DB::table('brands')->whereNotIn('id', [$this->brand->id, $other['id']])->value('id')];
        $this->postJson("/v1/templates/{$f['v2']}/archive", $foreign)->assertNotFound();
        $this->withHeader('Idempotency-Key', (string) Str::uuid())->postJson("/v1/templates/{$f['v1']}/restore", $foreign + ['base_id' => $f['v2']])->assertNotFound();
        $this->withHeader('Idempotency-Key', (string) Str::uuid())->postJson("/v1/templates/{$f['v1']}/duplicate", $foreign)->assertNotFound();
        $this->assertNull(DB::table('template_families')->find($f['family'])->archived_at);
    }
}
