<?php

namespace Tests\Feature;

use App\Models\User;
use App\Providers\FakeYouTube\Server;
use App\Services\Learning;
use App\Services\Metrics;
use App\Services\OwnerProvisioner;
use DomainException;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Tests\TestCase;

/**
 * Phase 6 with synthetic data, owner-reported fixtures and the simulated YouTube Analytics server.
 * No real platform data is used or claimed.
 */
class MetricsTest extends TestCase
{
    use LearningFixture, RefreshDatabase;

    protected function setUp(): void
    {
        parent::setUp();
        $this->setUpLearning();
    }

    protected function tearDown(): void
    {
        Carbon::setTestNow();
        $this->tearDownDelivery();
        parent::tearDown();
    }

    private function apiRelease(int $ageMinutes = 0): string
    {
        $project = $this->episode('Oyen API episode '.$ageMinutes);

        return $this->publish($project, ['route' => 'youtube', 'account_id' => $this->account, 'published_at' => now()->subMinutes($ageMinutes)->startOfMinute()]);
    }

    private function collect(): array
    {
        return $this->postJson('/v1/metrics/collect', ['brand_id' => $this->brand->id])->assertOk()->json();
    }

    private function video(string $publication): string
    {
        return DB::table('publications')->find($publication)->external_id;
    }

    public function test_p6_01_versioned_definitions_record_identity_and_gate_each_use(): void
    {
        $definitions = Metrics::definitions();
        $this->assertSame(['comments', 'engaged_views', 'likes', 'qualifying_views', 'share_rate', 'shares', 'starts', 'subscribers_gained'], collect($definitions)->keys()->sort()->values()->all());
        $share = $definitions['share_rate'];
        $this->assertSame(['shares', 'starts', 'percent', 'ratio_of_cumulative', 'since_publication', 24, 30], [$share->numerator, $share->denominator,
            $share->unit, $share->aggregation, $share->window, (int) $share->refresh_hours, (int) $share->retention_days]);
        $this->assertSame('delete_with_publication_or_revoked_grant', $definitions['starts']->deletion);
        // Display and calculation are permitted; pooling, export and model use are denied separately.
        $this->assertSame([true, true, false, false, false], array_map(fn ($u) => Metrics::allowed($definitions['starts'], $u), Metrics::USES));
        // A change of meaning is a new version and never an edit of version 1.
        DB::table('metric_definitions')->insert([...(array) DB::table('metric_definitions')->find($definitions['starts']->id),
            'id' => Metrics::definitionId('youtube', 'starts', 2), 'version' => 2, 'meaning' => 'Hypothetical future semantics']);
        $this->assertSame('YouTube Shorts views: every start or replay counted since publication', Metrics::definitions()['starts']->meaning);
        $this->assertSame(['starts'], array_keys(Metrics::definitions(2)));

        $publication = $this->publish($this->episode('Identity check'));
        $id = $this->report($publication, ['starts' => 1200, 'shares' => 24], 1452, 1440)->assertCreated()->json('id');
        $p = DB::table('publications')->find($publication);
        $r = DB::table('metric_reports')->find($id);
        $this->assertSame([$p->external_channel, $p->external_id, $p->published_at, 'owner_reported', 1452, 1440],
            [$r->external_channel, $r->external_id, $r->published_at, $r->source, (int) $r->observed_minutes, (int) $r->requested_minutes]);
        $this->assertNotNull($r->fetched_at);
        $this->assertSame(now()->parse($p->published_at)->addMinutes(1452)->toDateTimeString(), $r->observed_at);

        // Pooling across two accounts is refused for every count, while one account totals normally.
        $this->assertSame(1200, $this->props()['analytics']['totals']['starts']['value']);
        $other = $this->publish($this->episode('Second channel'), ['external_channel' => 'UCsimOyenSecond000000002']);
        $this->report($other, ['starts' => 10, 'shares' => 1], 1452, 1440)->assertCreated();
        $totals = $this->props()['analytics']['totals'];
        $this->assertSame([null, 'pooling across accounts is not permitted'], [$totals['starts']['value'], $totals['starts']['reason']]);
        DB::table('metric_definitions')->where('key', 'starts')->where('version', 1)->update(['uses' => json_encode([...$definitions['starts']->uses, 'pool' => true])]);
        $this->assertSame(1210, $this->props()['analytics']['totals']['starts']['value']);
    }

    public function test_p6_02_owner_and_api_reports_are_validated_deduplicated_and_corrected(): void
    {
        $publication = $this->publish($this->episode('Owner reported'));
        $this->report($publication, ['starts' => 1200], extra: ['provenance' => null])->assertJsonValidationErrors('provenance');
        $this->report($publication, ['starts' => 1200], extra: ['channel_id' => 'UCsimOyenSecond000000002'])->assertJsonValidationErrors('channel_id');
        $this->report($publication, ['starts' => 1200], extra: ['video_id' => 'ZZZZZZZZZZZ'])->assertJsonValidationErrors('video_id');
        $p = DB::table('publications')->find($publication);
        $published = now()->parse($p->published_at.' UTC');
        // A daily window that starts after publication is not a cumulative report.
        $this->report($publication, ['starts' => 1200], extra: ['period_start' => $published->copy()->addDay()->toIso8601String()])->assertJsonValidationErrors('period_start');
        $this->report($publication, ['starts' => 1200], extra: ['period_end' => now()->addHour()->toIso8601String()])->assertJsonValidationErrors('period_start');
        $this->report($publication, ['starts' => 1200], age: -10)->assertJsonValidationErrors('period_start');
        $this->report($publication, ['likes' => -1])->assertJsonValidationErrors('metrics.likes');
        $this->report($publication, ['saves' => 3])->assertJsonValidationErrors('metrics.saves');
        $this->report($publication, ['starts' => 1.5])->assertJsonValidationErrors('metrics.starts');
        $this->assertSame(0, DB::table('metric_reports')->count());
        $this->assertSame(9, DB::table('studio_events')->where('action', 'metrics.report')->where('result', 'invalid')->count());

        $first = $this->report($publication, ['starts' => 1200, 'shares' => 24, 'qualifying_views' => null])->assertCreated()->json();
        $this->report($publication, ['starts' => 1200, 'shares' => 24, 'qualifying_views' => null])->assertOk()->assertJson(['id' => $first['id'], 'duplicate' => true]);
        $this->assertSame([1, 3], [DB::table('metric_reports')->count(), DB::table('metric_observations')->count()]);
        // A corrected count for the same key appends a superseding revision. History is kept.
        $this->report($publication, ['starts' => 1200, 'shares' => 25, 'qualifying_views' => null])->assertCreated()->assertJson(['corrected' => 1]);
        $shares = DB::table('metric_observations')->where('definition_id', Metrics::definitionId('youtube', 'shares', 1))->orderBy('revision')->get();
        $this->assertSame([[24, 1, null], [25, 2, $shares[0]->id]], $shares->map(fn ($o) => [(int) $o->value, (int) $o->revision, $o->supersedes_id])->all());
        $this->assertNotNull($shares[0]->superseded_at);
        $row = $this->props()['analytics']['rows'][0];
        $this->assertSame([1200, 25, null], [$row['values']['starts'], $row['values']['shares'], $row['values']['qualifying_views']]);
        $this->assertSame(['2.08', 25, 1200], [$row['share_rate']['percent'], $row['share_rate']['numerator'], $row['share_rate']['denominator']]);

        // Another owner cannot report on this publication.
        $this->actingAs(OwnerProvisioner::create('Other', 'other@example.test', 'fixture-password'))->flushSession();
        $this->get('/')->assertOk();
        $this->postJson("/v1/publications/$publication/reports", ['brand_id' => DB::table('brands')->where('id', '!=', $this->brand->id)->value('id'),
            'video_id' => $p->external_id, 'channel_id' => $p->external_channel, 'metrics' => ['starts' => 1]])->assertNotFound();
        $this->actingAs(User::find(1))->flushSession();
        $this->get('/')->assertOk();

        // The authorized API report from the simulated analytics server, with its own provenance.
        Carbon::setTestNow(now()->startOfMinute());
        $api = $this->apiRelease(30);
        Server::metrics($this->video($api), ['views' => 40, 'engagedViews' => 31, 'likes' => 3, 'comments' => 1, 'shares' => 2, 'subscribersGained' => 1]);
        $this->collect();
        $report = DB::table('metric_reports')->where('publication_id', $api)->sole();
        $this->assertSame(['youtube_api', 'v2', 'YouTube Analytics API v2 (simulated server)', 15], [$report->source, $report->api_version, $report->provenance, (int) $report->requested_minutes]);
        // A repeated fetch of the same snapshot leaves totals unchanged.
        DB::table('metric_checkpoints')->where('publication_id', $api)->where('requested_minutes', 15)->update(['state' => 'pending']);
        $this->collect();
        $this->assertSame(1, DB::table('metric_reports')->where('publication_id', $api)->count());
        // A report for a video the grant's channel does not own is refused and nothing is stored.
        $foreign = $this->apiRelease(20);
        Server::metrics($this->video($foreign), ['views' => 5], 'UCsimOyenSecond000000002');
        $this->collect();
        $this->assertSame(0, DB::table('metric_reports')->where('publication_id', $foreign)->count());
        $this->assertStringContainsString('refused', DB::table('metric_checkpoints')->where('publication_id', $foreign)->where('requested_minutes', 15)->value('reason'));
    }

    public function test_p6_03_checkpoints_follow_publication_age_coalesce_and_never_reconstruct(): void
    {
        Carbon::setTestNow(now()->startOfMinute());
        $start = now()->copy();
        $publication = $this->apiRelease(0);
        $video = $this->video($publication);
        $counts = fn () => Server::count('reports');
        Server::metrics($video, ['views' => 10, 'engagedViews' => 8, 'likes' => 1, 'comments' => 0, 'shares' => 0, 'subscribersGained' => 0]);
        $this->collect();
        $this->assertSame(Metrics::CHECKPOINTS, DB::table('metric_checkpoints')->where('publication_id', $publication)->orderBy('requested_minutes')->pluck('requested_minutes')->map(fn ($m) => (int) $m)->all());
        $this->assertSame(0, $counts(), 'Nothing is due at publication');
        $due = DB::table('metric_checkpoints')->where('publication_id', $publication)->orderBy('requested_minutes')->pluck('due_at')->all();
        $this->assertSame([$start->copy()->addMinutes(15)->toDateTimeString(), $start->copy()->addDays(90)->toDateTimeString()], [$due[0], $due[11]]);

        Carbon::setTestNow($start->copy()->addMinutes(20));
        $this->collect();
        $this->assertSame(1, $counts());
        $this->assertSame(['collected', 20], [DB::table('metric_checkpoints')->where('requested_minutes', 15)->value('state'), (int) DB::table('metric_checkpoints')->where('requested_minutes', 15)->value('observed_minutes')]);

        // Seven hours later three checkpoints are due. One request serves the latest; the others are coalesced.
        Carbon::setTestNow($start->copy()->addHours(7));
        Server::metrics($video, ['views' => 900, 'engagedViews' => 700, 'likes' => 50, 'comments' => 4, 'shares' => 18, 'subscribersGained' => 3]);
        $summary = $this->collect();
        $this->assertSame([1, 1, 2], [$summary['requests'], $summary['collected'], $summary['coalesced']]);
        $this->assertSame(2, $counts());
        $states = DB::table('metric_checkpoints')->where('publication_id', $publication)->pluck('state', 'requested_minutes')->all();
        $this->assertSame(['collected', 'coalesced', 'coalesced', 'collected', 'pending'], [$states[15], $states[60], $states[180], $states[360], $states[720]]);
        $this->assertStringContainsString('Not reconstructed', DB::table('metric_checkpoints')->where('requested_minutes', 60)->value('reason'));
        // The 1-hour view stays empty rather than being derived from the 7-hour cumulative count.
        $row = $this->props('?age=60')['analytics']['rows'][0];
        $this->assertSame([null, null], [$row['report'], $row['values']['starts']]);
        $six = $this->props('?age=360')['analytics']['rows'][0];
        $this->assertSame([360, 420, 900], [$six['report']['requested_minutes'], $six['report']['observed_minutes'], $six['values']['starts']]);

        // Reporting delay: a checkpoint is not requested until the source is expected to have it.
        config(['studio.metrics.report_delay_minutes' => 120]);
        Carbon::setTestNow($start->copy()->addHours(13));
        $this->collect();
        $this->assertSame(2, $counts());
        Carbon::setTestNow($start->copy()->addHours(14));
        // Quota: scheduled runs keep the owner reserve and defer; the owner refresh can use it.
        config(['studio.metrics.quota_per_run' => 2, 'studio.metrics.owner_reserve' => 2]);
        $this->artisan('studio:collect-metrics')->expectsOutputToContain('deferred 1')->assertSuccessful();
        $this->assertSame(2, $counts());
        $this->assertSame('Deferred to respect the request quota.', DB::table('metric_checkpoints')->where('requested_minutes', 720)->value('reason'));
        $this->collect();
        $this->assertSame([3, 'collected'], [$counts(), DB::table('metric_checkpoints')->where('requested_minutes', 720)->value('state')]);

        // A source that has not reported yet leaves the checkpoint waiting, then fills it at its actual age.
        config(['studio.metrics.report_delay_minutes' => 0]);
        Server::metrics($video, null);
        Carbon::setTestNow($start->copy()->addHours(25));
        $this->assertSame(1, $this->collect()['waiting']);
        $this->assertSame(['pending', 1], [DB::table('metric_checkpoints')->where('requested_minutes', 1440)->value('state'), (int) DB::table('metric_checkpoints')->where('requested_minutes', 1440)->value('attempts')]);
        Server::metrics($video, ['views' => 1200, 'engagedViews' => 950, 'likes' => 70, 'comments' => 5, 'shares' => 24, 'subscribersGained' => 4]);
        Carbon::setTestNow($start->copy()->addHours(27));
        $this->collect();
        $this->assertSame(1620, (int) DB::table('metric_checkpoints')->where('requested_minutes', 1440)->value('observed_minutes'));
    }

    public function test_p6_04_dashboard_props_are_scoped_distinct_and_keep_unknowns(): void
    {
        $api = $this->apiRelease(60 * 24 * 6);
        Server::metrics($this->video($api), ['views' => 1500, 'engagedViews' => 1100, 'likes' => 90, 'comments' => 6, 'shares' => 30, 'subscribersGained' => 5]);
        $this->collect();
        $manual = $this->publish($this->episode('Manual upload', ['template' => 'Talking Objects']), ['published_at' => now()->subDays(3)->startOfMinute()]);
        $this->report($manual, ['starts' => 800, 'engaged_views' => 500, 'qualifying_views' => 420, 'shares' => 4], 60 * 49, 2880)->assertCreated();
        $silent = $this->publish($this->episode('No report yet'), ['published_at' => now()->subHours(2)->startOfMinute()]);
        // Another brand's release never appears.
        $global = (array) $this->brand;
        DB::table('brands')->insert([...array_intersect_key($global, array_flip(['workspace_id', 'market', 'locale', 'timezone'])), 'id' => $otherBrand = (string) Str::uuid(), 'name' => 'Global']);

        $props = $this->props();
        $board = $props['analytics'];
        $rows = collect($board['rows'])->keyBy('id');
        $this->assertSame([$silent, $manual, $api], $rows->keys()->all());
        // Public starts, engaged views and qualifying views remain separate fields.
        $views = fn ($row) => [$row['values']['starts'], $row['values']['engaged_views'], $row['values']['qualifying_views']];
        $this->assertSame([1500, 1100, null], $views($rows[$api]));
        $this->assertSame([800, 500, 420], $views($rows[$manual]));
        $this->assertSame(['qualifying_views'], $rows[$api]['missing']);
        $this->assertContains('likes', $rows[$manual]['missing']);
        $this->assertSame([null, []], [$rows[$silent]['report'], $rows[$silent]['missing']]);
        $this->assertSame([3, 2, 0], [$board['summary']['publications'], $board['summary']['sample'], $board['summary']['stale']]);
        $this->assertNotNull($board['summary']['last_refresh']);
        $this->assertEquals(['qualifying_views' => 1, 'likes' => 1, 'comments' => 1, 'subscribers_gained' => 1], $board['summary']['missing']);
        $this->assertSame([2300, 2, 2], [$board['totals']['starts']['value'], $board['totals']['starts']['known'], $board['totals']['starts']['sample']]);
        $this->assertSame([90, 1], [$board['totals']['likes']['value'], $board['totals']['likes']['known']]);
        $figures = collect($props['figures'])->keyBy('key');
        $this->assertSame(2300, $figures['starts']['value']);
        $this->assertStringContainsString('Owner reported', $figures['starts']['source'].' '.$figures['likes']['source']);
        $this->assertStringContainsString('YouTube Analytics (simulated)', $figures['starts']['source']);

        // Filters: family, publication date, age and account.
        $this->assertSame([$manual], array_column($this->props('?family=Talking+Objects')['analytics']['rows'], 'id'));
        $this->assertSame([$silent, $manual], array_column($this->props('?from='.now()->subDays(4)->toDateString())['analytics']['rows'], 'id'));
        $this->assertSame([$api], array_column($this->props('?to='.now()->subDays(5)->toDateString())['analytics']['rows'], 'id'));
        $aged = collect($this->props('?age=2880')['analytics']['rows'])->keyBy('id');
        $this->assertSame([2880, null], [$aged[$manual]['report']['requested_minutes'], $aged[$api]['report']]);
        $this->assertSame(4320, collect($this->props('?age=4320')['analytics']['rows'])->firstWhere('id', $api)['report']['requested_minutes']);
        $this->assertCount(3, $this->props('?account='.$this->account)['analytics']['rows']);
        $this->assertSame([], $this->props('?account='.(string) Str::uuid())['analytics']['rows']);
        $this->assertSame(3, count($this->props('?age=7')['analytics']['rows']), 'An invalid filter is ignored, not trusted');

        // A quota failure keeps the last values, labelled stale.
        Server::scenario('analytics_quota');
        DB::table('metric_checkpoints')->where('publication_id', $api)->where('requested_minutes', 4320)->update(['state' => 'pending']);
        $this->collect();
        $row = collect($this->props()['analytics']['rows'])->firstWhere('id', $api);
        $this->assertSame([true, 1500], [$row['stale'], $row['values']['starts']]);
        $this->assertSame(2, $this->props()['analytics']['summary']['stale']);

        // The other brand sees nothing from this one.
        $this->post('/switch', ['brand_id' => $otherBrand])->assertRedirect();
        $other = $this->props();
        $this->assertSame([[], null], [$other['analytics']['rows'], $other['figures'][1]['value']]);
        $this->assertSame('No connected account', $other['figures'][1]['source']);
    }

    public function test_p6_05_reconciliation_drill_on_the_simulated_interface(): void
    {
        Carbon::setTestNow(now()->startOfMinute());
        $api = $this->apiRelease(60 * 24 + 10);
        $video = $this->video($api);
        // Zero denominator and absent shares: the rate is unknown with a reason, never zero.
        Server::metrics($video, ['views' => 0, 'engagedViews' => 0, 'likes' => 0, 'comments' => 0, 'subscribersGained' => 0]);
        $this->collect();
        $row = $this->props()['analytics']['rows'][0];
        $this->assertSame([0, null, 'missing numerator', null], [$row['values']['starts'], $row['values']['shares'], $row['share_rate']['reason'], $row['share_rate']['percent']]);
        $this->assertSame([null, 'zero denominator'], [Metrics::ratio(0, 0)['percent'], Metrics::ratio(0, 0)['reason']]);

        // An owner snapshot of the same period is compared with the provider report field by field.
        $snapshot = DB::table('metric_reports')->where('publication_id', $api)->sole();
        $owner = $this->report($api, ['starts' => 0, 'engaged_views' => 0, 'likes' => 0, 'comments' => 0, 'subscribers_gained' => 0, 'shares' => null],
            (int) $snapshot->observed_minutes, null)->assertCreated()->json('id');
        $this->assertSame(['comparable' => true, 'differences' => []], Metrics::compare($snapshot->id, $owner));
        $this->assertFalse(Metrics::compare($snapshot->id, $this->report($api, ['starts' => 0], 60, null)->json('id'))['comparable']);

        // A corrected count for the same snapshot becomes a superseding revision, and a later lower count is flagged.
        DB::table('metric_checkpoints')->where('publication_id', $api)->where('requested_minutes', 1440)->update(['state' => 'pending']);
        Server::metrics($video, ['views' => 7, 'engagedViews' => 0, 'likes' => 0, 'comments' => 0, 'subscribersGained' => 0]);
        $this->collect();
        $this->assertSame(2, DB::table('metric_observations')->where('publication_id', $api)->where('source', 'youtube_api')->where('definition_id', Metrics::definitionId('youtube', 'starts', 1))->count());
        $this->assertSame(7, $this->props()['analytics']['rows'][0]['values']['starts'], 'The platform report wins a tie with the owner snapshot');
        $drop = Metrics::increment(['publication' => $api, 'key' => 'starts', 'version' => 1, 'source' => 'youtube_api', 'period_start' => 'p', 'effective_at' => '2026-12-12 00:00:00', 'value' => 7],
            ['publication' => $api, 'key' => 'starts', 'version' => 1, 'source' => 'youtube_api', 'period_start' => 'p', 'effective_at' => '2026-12-12 01:00:00', 'value' => 5]);
        $this->assertSame([-2, true], [$drop['delta'], $drop['downward']]);

        // Delayed results wait; revoked access blocks collection and leaves the last values stale.
        Server::metrics($video, null);
        Carbon::setTestNow(now()->addDays(2));
        $this->assertSame(1, $this->collect()['waiting']);
        Server::scenario('revoked');
        Carbon::setTestNow(now()->addDay());
        $this->collect();
        $row = $this->props()['analytics']['rows'][0];
        $this->assertSame([true, 7], [$row['stale'], $row['values']['starts']]);
        $this->assertSame('reconnect_required', DB::table('social_accounts')->find($this->account)->state);
        // Platform data from the revoked grant now expires within 30 days; owner reports do not.
        $this->assertSame(0, DB::table('metric_reports')->where('source', 'youtube_api')->where(fn ($q) => $q->whereNull('expires_at')->orWhere('expires_at', '>', now()->addDays(30)))->count());
        $this->assertNull(DB::table('metric_reports')->where('id', $owner)->value('expires_at'));
        Server::scenario(null);

        // Permitted deletion reaches observations, checkpoints, frozen baselines and recommendation evidence.
        $base = $this->publish($this->episode('Baseline episode'));
        $this->report($base, ['starts' => 1000, 'shares' => 10])->assertCreated();
        DB::table('social_accounts')->where('id', $this->account)->update(['state' => 'connected']);
        $exp = Learning::register($this->brand, $this->hypothesis(), 1, 'trace');
        $this->assertSame(1, json_decode($exp->baseline, true)['count']);
        DB::table('strategy_versions')->insert(['id' => $v1 = (string) Str::uuid(), 'workspace_id' => $this->brand->workspace_id, 'brand_id' => $this->brand->id,
            'version' => 1, 'instructions' => '{}', 'note' => 'fixture', 'trace_id' => (string) Str::uuid(), 'created_at' => now()]);
        $baseReport = DB::table('metric_reports')->where('publication_id', $base)->value('id');
        DB::table('recommendations')->insert(['id' => $rec = (string) Str::uuid(), 'workspace_id' => $this->brand->workspace_id, 'brand_id' => $this->brand->id,
            'experiment_id' => $exp->id, 'evidence' => json_encode(['experiments' => [$exp->id], 'assignments' => [], 'reports' => [$baseReport]]), 'effect' => '{}',
            'proposed_change' => 'x', 'audience' => 'y', 'alternative' => 'z', 'confidence' => 'low', 'review_on' => now()->addWeek()->toDateString(),
            'rollback_version_id' => $v1, 'state' => 'proposed', 'user_id' => 1, 'trace_id' => (string) Str::uuid(), 'created_at' => now(), 'updated_at' => now()]);
        $this->deleteJson("/v1/publications/$base/metrics", ['brand_id' => $this->brand->id])->assertOk()->assertJson(['reports' => 1, 'observations' => 2, 'recommendations' => 1, 'baselines' => 1]);
        $this->assertSame(0, DB::table('metric_observations')->where('publication_id', $base)->count());
        $baseline = json_decode(DB::table('experiments')->find($exp->id)->baseline, true);
        $this->assertSame([0, 1], [$baseline['count'], $baseline['deleted']]);
        $this->assertSame(['invalidated', []], [DB::table('recommendations')->find($rec)->state, json_decode(DB::table('recommendations')->find($rec)->evidence, true)['reports']]);
        $this->assertSame(0, DB::table('metric_checkpoints')->where('publication_id', $base)->where('state', 'pending')->count());
        // At the deadline the expired platform data is deleted; the owner's own report remains.
        Carbon::setTestNow(now()->addDays(31));
        $this->artisan('studio:collect-metrics')->assertSuccessful();
        $this->assertSame(['owner_reported'], DB::table('metric_reports')->where('publication_id', $api)->distinct()->pluck('source')->all());
        $this->assertSame(0, DB::table('metric_observations')->where('source', 'youtube_api')->count());
        $this->deleteJson('/v1/publications/'.(string) Str::uuid().'/metrics', ['brand_id' => $this->brand->id])->assertNotFound();
    }

    public function test_p6_06_synthetic_arithmetic_fixture(): void
    {
        $publication = $this->publish($this->episode('Arithmetic fixture'));
        $day = $this->report($publication, ['starts' => 1200, 'shares' => 24], 1440, 1440)->assertCreated()->json('id');
        $two = $this->report($publication, ['starts' => 1800, 'shares' => 27], 2880, 2880)->assertCreated()->json('id');
        $this->assertSame(['numerator' => 24, 'denominator' => 1200, 'reason' => null, 'percent' => '2.00'], Metrics::ratio(24, 1200));
        $this->assertSame(['numerator' => 27, 'denominator' => 1800, 'reason' => null, 'percent' => '1.50'], Metrics::ratio(27, 1800));
        $rows = fn (int $age) => $this->props('?age='.$age)['analytics']['rows'][0];
        $this->assertSame(['2.00', '1.50'], [$rows(1440)['share_rate']['percent'], $rows(2880)['share_rate']['percent']]);
        $obs = fn (string $report, string $key, int $value) => ['publication' => $publication, 'key' => $key, 'version' => 1, 'source' => 'owner_reported',
            'period_start' => DB::table('metric_reports')->find($report)->period_start, 'effective_at' => DB::table('metric_reports')->find($report)->observed_at, 'value' => $value];
        $starts = Metrics::increment($obs($day, 'starts', 1200), $obs($two, 'starts', 1800));
        $shares = Metrics::increment($obs($day, 'shares', 24), $obs($two, 'shares', 27));
        $this->assertSame([600, 3, '24.00', false], [$starts['delta'], $shares['delta'], $starts['hours'], $starts['downward']]);
        $this->assertSame('0.50', Metrics::ratio($shares['delta'], $starts['delta'])['percent']);
        // The two cumulative windows are never summed: 3,000 is refused, and the dashboard total is 1,800.
        $this->assertSame(1800, $this->props()['analytics']['totals']['starts']['value']);
        try {
            Metrics::total([$obs($day, 'starts', 1200), $obs($two, 'starts', 1800)]);
            $this->fail('Two cumulative windows were summed');
        } catch (DomainException $e) {
            $this->assertSame('Cumulative windows of one publication cannot be summed.', $e->getMessage());
        }
    }

    private function hypothesis(array $overrides = []): array
    {
        return ['key' => 'E1', 'question' => 'Does an action-first opening raise the share rate against a character introduction?',
            'variants' => ['A' => 'Character introduction before the action', 'B' => 'Roti flip within the first second'],
            'primary_metric' => 'share_rate', 'account_id' => $this->account, 'duration_min_ms' => 10000, 'duration_max_ms' => 15000,
            'matching' => ['Same template and character version', 'Paired by posting slot'], 'observation_minutes' => self::WEEK,
            'min_effect_bp' => 10, 'cost_ceiling_minor' => 5000, 'currency' => 'MYR', 'stop_rules' => ['Rights issue', 'Cost ceiling breached'],
            'decision_on' => now()->addDays(30)->toDateString(), ...$overrides];
    }
}
