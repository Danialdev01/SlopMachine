<?php

namespace Tests\Feature;

use App\Jobs\References\AnalyzeClone;
use App\Services\ClonePlanner;
use App\Services\OwnerProvisioner;
use App\Services\RemoteReference;
use App\Services\Research;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Str;
use Inertia\Testing\AssertableInertia as Assert;
use Symfony\Component\Process\Process;
use Tests\TestCase;

/** PLAN2-09 (analysis completion → one Not refined family; six views, filters, empty states) and PLAN2-10 (card read model). */
class TemplateLibraryTest extends TestCase
{
    use RefreshDatabase;
    use TemplateFixtures;

    private object $brand;

    private object $owner;

    protected function setUp(): void
    {
        parent::setUp();
        $this->withoutVite();
        Storage::fake('local');
        $this->owner = OwnerProvisioner::create('Owner', 'owner@example.test', 'fixture-password');
        $this->actingAs($this->owner);
        $this->brand = DB::table('brands')->sole();
    }

    private function library(array $query = []): array
    {
        $props = null;
        $this->get('/templates?'.http_build_query($query))->assertOk()->assertInertia(function (Assert $page) use (&$props) {
            $page->component('Studio', false)->where('currentPage', 'Templates');
            $props = $page->toArray()['props']['templates'];
        });

        return $props;
    }

    private function ids(array $query): array
    {
        return collect($this->library($query)['families'])->pluck('id')->sort()->values()->all();
    }

    private function clip(): UploadedFile
    {
        $path = Storage::disk('local')->path('clip-'.Str::random(6).'.mp4');
        (new Process(['ffmpeg', '-loglevel', 'error', '-f', 'lavfi', '-i', 'color=c=black:s=48x64:r=30:d=2', '-c:v', 'libx264', '-movflags', '+faststart', $path]))->mustRun();

        return new UploadedFile($path, 'demo.mp4', 'video/mp4', null, true);
    }

    public function test_replaying_analysis_completion_creates_exactly_one_not_refined_family(): void
    {
        $scope = ['brand_id' => $this->brand->id];
        $data = $scope + ['authorized' => true, 'mode' => 'formula', 'style' => 'auto', 'language' => 'en', 'permission' => ['basis' => 'owner', 'expires_on' => today()->addDays(3)->toDateString(), 'allow_external_analysis' => false], 'planner' => ['kind' => 'manual']];
        $id = $this->withHeader('Idempotency-Key', (string) Str::uuid())->withHeader('Accept', 'application/json')->post('/v1/clone', $data + ['clip' => $this->clip()])->assertAccepted()->json('id');
        (new AnalyzeClone($id, 1))->handle(new RemoteReference);
        $this->assertSame([], $this->library(['view' => 'not_refined'])['families'], 'Nothing is listed before analysis completes');

        $result = $this->postJson("/v1/clone/$id/import", $scope + ['analysis' => $this->cloneAnalysis()])->assertOk()->assertJsonPath('state', 'succeeded')->json('result');
        // Replays: the same import again, the worker job again, and the completion service with the finished request.
        $this->postJson("/v1/clone/$id/import", $scope + ['analysis' => $this->cloneAnalysis()])->assertOk()->assertJsonPath('result', $result);
        (new AnalyzeClone($id, 1))->handle(new RemoteReference);
        $revision = DB::table('reference_templates')->sole()->id;
        $this->assertSame($revision, ClonePlanner::register($this->brand, DB::table('clone_requests')->find($id), $this->cloneAnalysis()));
        $this->assertSame("/templates/$revision/refine", $result);

        $this->assertSame([1, 1, 1, 1], [DB::table('template_families')->count(), DB::table('reference_templates')->count(), DB::table('template_specs')->count(), DB::table('reference_analyses')->count()]);
        $library = $this->library(['view' => 'not_refined']);
        $this->assertCount(1, $library['families']);
        $card = $library['families'][0];
        $this->assertSame([$revision, 1, 'not_refined', ['all', 'not_refined'], 'flat_cartoon', 'en', 'Science cartoon explainer'],
            [$card['working']['id'], $card['working']['version'], $card['stage'], $card['views'], $card['style'], $card['language'], $card['name']]);
        $this->assertSame(['all' => 1, 'not_refined' => 1, 'refining' => 0, 'ready' => 0, 'scheduled' => 0, 'archived' => 0], $library['counts']);
        $this->assertSame('template.v1', DB::table('template_specs')->sole()->schema);
        // The completion link opens that family.
        $this->get($result)->assertOk()->assertInertia(fn (Assert $page) => $page->where('templates.detail.selected', $revision)->where('templates.editor', true)
            ->where('templates.detail.family.stage', 'not_refined')->has('templates.detail.versions', 1));
    }

    public function test_six_views_filters_query_string_and_revocation(): void
    {
        $user = $this->owner->id;
        $notRefined = $this->family($this->brand, $user, 'Salt crystals growing');
        $refining = $this->family($this->brand, $user, 'Why bridges hum');
        $ready = $this->family($this->brand, $user, 'Sungai yang berubah warna', ['language' => 'ms', 'style' => 'flat_cartoon']);
        $scheduled = $this->family($this->brand, $user, 'Kite physics today', ['style' => 'generative']);
        $archived = $this->family($this->brand, $user, 'Old lighthouse lamps');
        $revoked = $this->family($this->brand, $user, 'Volcano glass shards');
        // Refining: archive, then restore appends version 2 as the working revision.
        $this->postJson('/v1/templates/'.$refining['revision'].'/archive', ['brand_id' => $this->brand->id])->assertOk();
        $this->withHeader('Idempotency-Key', 'restore-refining')->postJson('/v1/templates/'.$refining['revision'].'/restore', ['brand_id' => $this->brand->id, 'base_id' => $refining['revision']])->assertCreated();
        $this->approve($ready['revision']);
        $this->approve($scheduled['revision']);
        $this->schedule($this->brand, $user, $scheduled['revision']);
        $this->schedule($this->brand, $user, $ready['revision'], 'paused');
        $this->postJson('/v1/templates/'.$archived['revision'].'/archive', ['brand_id' => $this->brand->id])->assertOk();
        $this->deleteJson('/v1/research/'.$revoked['source'], ['brand_id' => $this->brand->id])->assertNoContent();

        $sorted = fn (array $list) => collect($list)->sort()->values()->all();
        $all = [$notRefined, $refining, $ready, $scheduled, $archived, $revoked];
        $this->assertSame($sorted(array_column($all, 'family')), $this->ids([]));
        $this->assertSame($sorted(array_column($all, 'family')), $this->ids(['view' => 'all']));
        $this->assertSame([$notRefined['family']], $this->ids(['view' => 'not_refined']));
        $this->assertSame([$refining['family']], $this->ids(['view' => 'refining']));
        $this->assertSame($sorted([$ready['family'], $scheduled['family']]), $this->ids(['view' => 'ready']));
        $this->assertSame([$scheduled['family']], $this->ids(['view' => 'scheduled']));
        $this->assertSame([$archived['family']], $this->ids(['view' => 'archived']));
        $library = $this->library(['view' => 'unknown']);
        $this->assertSame(['view' => 'all', 'q' => '', 'style' => '', 'language' => ''], $library['filters']);
        $this->assertSame(['all' => 6, 'not_refined' => 1, 'refining' => 1, 'ready' => 2, 'scheduled' => 1, 'archived' => 1], $library['counts']);

        // Revocation overrides every view: only a minimal record in All.
        $gone = collect($library['families'])->firstWhere('id', $revoked['family']);
        $this->assertSame(['id', 'name', 'revoked', 'revoked_at', 'versions', 'views', 'actions', 'notice'], array_keys($gone));
        $this->assertSame([true, ['all'], []], [$gone['revoked'], $gone['views'], $gone['actions']]);

        // Filters are read from the query string and echoed back; search is case-insensitive and combines with view, style and language.
        $this->assertSame([$ready['family']], $this->ids(['q' => 'SUNGAI']));
        $this->assertSame([$ready['family']], $this->ids(['language' => 'ms']));
        $this->assertSame([$scheduled['family']], $this->ids(['style' => 'generative', 'view' => 'ready']));
        $this->assertSame([], $this->ids(['style' => 'generative', 'view' => 'not_refined']));
        $filtered = $this->library(['view' => 'ready', 'q' => 'kite', 'style' => 'generative', 'language' => 'en']);
        $this->assertSame(['view' => 'ready', 'q' => 'kite', 'style' => 'generative', 'language' => 'en'], $filtered['filters']);
        $this->assertSame(['all' => 1, 'not_refined' => 0, 'refining' => 0, 'ready' => 1, 'scheduled' => 1, 'archived' => 0], $filtered['counts']);
        $this->assertSame(1, $this->getJson('/v1/templates?'.http_build_query(['brand_id' => $this->brand->id, 'view' => 'scheduled']))->assertOk()->json('counts.scheduled'));
    }

    public function test_every_view_has_an_empty_state_and_the_library_is_tenant_scoped(): void
    {
        foreach (['all', 'not_refined', 'refining', 'ready', 'scheduled', 'archived'] as $view) {
            $library = $this->library(['view' => $view]);
            $this->assertSame([[], 0, $view], [$library['families'], $library['total'], $library['filters']['view']]);
        }
        $mine = $this->family($this->brand, $this->owner->id, 'Tide pool snails');
        $this->getJson('/v1/templates?brand_id='.Str::uuid())->assertUnprocessable();
        $this->flushSession();
        $other = OwnerProvisioner::create('Other', 'other@example.test', 'fixture-password');
        $this->actingAs($other);
        $this->assertSame([], $this->library()['families']);
        $this->get('/templates/'.$mine['revision'])->assertNotFound();
        $this->getJson('/v1/templates/'.$mine['revision'].'/history?brand_id='.DB::table('brands')->where('id', '!=', $this->brand->id)->value('id'))->assertNotFound();
    }

    public function test_cards_expose_placeholders_missing_metrics_long_titles_eligibility_and_revoked_sources(): void
    {
        $user = $this->owner->id;
        $long = 'Mengapakah ais terapung di permukaan air walaupun ia pepejal: penjelasan saintifik ringkas untuk pelajar sekolah rendah';
        $malay = $this->family($this->brand, $user, $long, ['language' => 'ms', 'style' => 'flat_cartoon']);
        $ready = $this->family($this->brand, $user, 'Paper boats sinking');
        $expired = $this->family($this->brand, $user, 'Glacier ice cores');
        $this->approve($ready['revision']);
        $cards = collect($this->library()['families'])->keyBy('id');

        // Long Malay titles are kept whole (the client wraps them); no cover before approval: the client shows a style poster.
        $card = $cards[$malay['family']];
        $this->assertSame([$long, null, 'flat_cartoon', 'ms', [30000, 45000]], [$card['name'], $card['cover'], $card['style'], $card['language'], $card['duration_ms']]);
        // Missing metrics stay unknown, not zero, for performance; counts are real counts.
        $this->assertSame(['generated' => 0, 'destinations' => 0, 'next_run' => null, 'performance' => null], $card['metrics']);
        $this->assertSame(['refine', 'duplicate', 'archive'], array_column($card['actions'], 'key'));
        $this->assertSame([true, true, true], array_column($card['actions'], 'enabled'));

        // Ready: generate and schedule from the approved revision.
        $this->assertSame(['generate', 'schedule', 'duplicate', 'archive'], array_column($cards[$ready['family']]['actions'], 'key'));
        $this->assertSame(['all', 'ready'], $cards[$ready['family']]['views']);
        // An originality hold is a separate state from the stage: still Not refined, flagged as held.
        DB::table('reference_templates')->where('id', $malay['revision'])->update(['status' => 'too_similar']);
        $held = collect($this->library()['families'])->firstWhere('id', $malay['family']);
        $this->assertSame([true, 'not_refined', 'too_similar'], [$held['held'], $held['stage'], $held['working']['status']]);
        DB::table('template_families')->where('id', $ready['family'])->update(['cover_id' => (string) Str::uuid()]);
        $withCover = collect($this->library()['families'])->firstWhere('id', $ready['family']);
        $this->assertStringStartsWith('/v1/plan-assets/', $withCover['cover']);

        // Expired rights: reuse actions disabled with a reason, archived restore disabled until renewed.
        DB::table('research_sources')->where('id', $expired['source'])->update(['expires_on' => today()->toDateString()]);
        $stale = collect($this->library()['families'])->firstWhere('id', $expired['family']);
        $this->assertSame([false, false, true], array_column($stale['actions'], 'enabled'));
        $this->assertStringContainsString('expired', $stale['actions'][0]['reason']);
        $this->assertNull($stale['cover']);
        DB::table('template_families')->where('id', $expired['family'])->update(['archived_at' => now(), 'stage' => 'archived']);
        $archived = collect($this->library(['view' => 'archived'])['families'])->firstWhere('id', $expired['family']);
        $this->assertSame([['key' => 'restore', 'label' => 'Restore', 'enabled' => false]], array_map(fn ($a) => array_intersect_key($a, array_flip(['key', 'label', 'enabled'])), $archived['actions']));

        // Revoked source: cover hidden, no actions, minimal record only.
        Research::remove(DB::table('research_sources')->find($ready['source']));
        $revoked = collect($this->library()['families'])->firstWhere('id', $ready['family']);
        $this->assertSame([true, [], 'Paper boats sinking'], [$revoked['revoked'], $revoked['actions'], $revoked['name']]);
        $this->assertArrayNotHasKey('cover', $revoked);
    }
}
