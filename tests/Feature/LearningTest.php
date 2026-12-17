<?php

namespace Tests\Feature;

use App\Models\User;
use App\Services\Learning;
use App\Services\Metrics;
use App\Services\OwnerProvisioner;
use App\Services\Publications;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Tests\TestCase;

/**
 * Phase 7 with synthetic owner-reported fixtures only. Every rate, cost and audience figure
 * here is invented; nothing is real audience evidence.
 */
class LearningTest extends TestCase
{
    use LearningFixture, PlanFixture, RefreshDatabase;

    protected function setUp(): void
    {
        parent::setUp();
        Carbon::setTestNow(now()->startOfMinute());
        $this->setUpLearning();
    }

    protected function tearDown(): void
    {
        Carbon::setTestNow();
        $this->tearDownDelivery();
        parent::tearDown();
    }

    private function hypothesis(array $overrides = []): array
    {
        return ['brand_id' => $this->brand->id, 'key' => 'E1', 'question' => 'Does an action-first opening raise the share rate against a character introduction?',
            'variants' => ['A' => 'Character introduction before the action', 'B' => 'Roti flip within the first second'],
            'primary_metric' => 'share_rate', 'account_id' => $this->account, 'duration_min_ms' => 10000, 'duration_max_ms' => 15000,
            'matching' => ['Same template and character version', 'Paired by posting slot'], 'observation_minutes' => self::WEEK,
            'min_effect_bp' => 10, 'cost_ceiling_minor' => 5000, 'currency' => 'MYR', 'stop_rules' => ['Rights issue', 'Cost ceiling breached'],
            'decision_on' => now()->addDays(30)->toDateString(), ...$overrides];
    }

    private function register(array $overrides = []): string
    {
        return $this->postJson('/v1/experiments', $this->hypothesis($overrides))->assertCreated()->json('id');
    }

    private function assign(string $experiment, string $project)
    {
        return $this->postJson("/v1/experiments/$experiment/assignments", ['brand_id' => $this->brand->id, 'project_id' => $project]);
    }

    /** Earlier organic releases on the registered channel, observed at seven days. */
    private function baselineOf(array $shares): void
    {
        foreach ($shares as $i => $s) {
            $this->episodeWithRate("Earlier episode $i", $s);
        }
    }

    /**
     * Register an experiment, assign fresh pairs, let nine days pass, then publish every episode
     * and record a seven-day owner snapshot. Each pair's B arm differs from A by the given basis
     * points; with 1,000 starts one share is 10 basis points. Returns the experiment and its units.
     */
    private function trial(string $key, array $differences, array $overrides = [], int $shares = 10): array
    {
        $experiment = $this->register(['key' => $key, ...$overrides]);
        $units = [];
        foreach ($differences as $i => $difference) {
            foreach ([0, 1] as $j) {
                $project = $this->episode("$key pair $i episode $j");
                $variant = $this->assign($experiment, $project)->assertCreated()->json('variant');
                $units[] = ['project' => $project, 'variant' => $variant, 'shares' => $variant === 'A' ? $shares : $shares + intdiv($difference, 10)];
            }
        }
        Carbon::setTestNow(now()->addDays(9));
        foreach ($units as &$unit) {
            $unit['publication'] = $this->publish($unit['project']);
            $this->report($unit['publication'], ['starts' => 1000, 'shares' => $unit['shares']])->assertCreated();
        }

        return [$experiment, $units];
    }

    private function evidence(string $experiment): array
    {
        return Learning::evidence($this->brand, $experiment);
    }

    private function recommendation(string $experiment, array $overrides = [])
    {
        return $this->postJson("/v1/experiments/$experiment/recommendations", ['brand_id' => $this->brand->id, 'instruction' => 'opening',
            'proposed_change' => 'Open on the roti flip within the first second', 'audience' => 'Malaysian YouTube Shorts viewers of AI Pet Comedy',
            'alternative' => 'The posting slot or the season, not the opening, explains the difference',
            'review_on' => now()->addDays(14)->toDateString(), ...$overrides]);
    }

    private function decide(string $recommendation, string $decision)
    {
        return $this->postJson("/v1/recommendations/$recommendation/decision", ['brand_id' => $this->brand->id, 'decision' => $decision, 'reason' => 'Owner review of the evidence']);
    }

    private function costs(string $project, array $entries): void
    {
        $provider = DB::table('ai_providers')->where('name', 'fake')->value('id');
        foreach ($entries as [$currency, $minor]) {
            DB::table('cost_entries')->insert(['id' => (string) Str::uuid(), 'workspace_id' => $this->brand->workspace_id, 'brand_id' => $this->brand->id,
                'provider_id' => $provider, 'receipt_ref' => (string) Str::uuid(), 'operation_key' => (string) Str::uuid(), 'project_id' => $project,
                'currency' => $currency, 'amount_minor' => $minor, 'simulated' => true, 'charged_at' => now()]);
        }
    }

    public function test_p7_01_hypothesis_is_registered_and_frozen_before_production(): void
    {
        $this->baselineOf([15, 25]);
        // Too young for the seven-day baseline: excluded, not back-dated.
        $young = $this->publish($this->episode('Young episode'), ['published_at' => now()->subDays(2)]);
        $this->report($young, ['starts' => 500, 'shares' => 50], 60 * 24, 1440)->assertCreated();

        $url = '/v1/experiments';
        $this->postJson($url, $this->hypothesis(['observation_minutes' => 60]))->assertJsonValidationErrors('observation_minutes');
        $this->postJson($url, $this->hypothesis(['primary_metric' => 'starts']))->assertJsonValidationErrors('primary_metric');
        $this->postJson($url, $this->hypothesis(['variants' => ['A' => 'Same', 'B' => 'Same']]))->assertJsonValidationErrors('variants.B');
        $this->postJson($url, $this->hypothesis(['decision_on' => now()->subDay()->toDateString()]))->assertJsonValidationErrors('decision_on');
        $this->postJson($url, $this->hypothesis(['stop_rules' => []]))->assertJsonValidationErrors('stop_rules');
        $this->postJson($url, $this->hypothesis(['account_id' => (string) Str::uuid()]))->assertNotFound();
        $this->assertSame(0, DB::table('experiments')->count());

        $response = $this->postJson($url, $this->hypothesis())->assertCreated();
        $row = DB::table('experiments')->find($response->json('id'));
        $this->assertSame([1, 'registered', 'MY', 'share_rate', 1, self::WEEK, 10, 5000, 'MYR', $this->account],
            [(int) $row->revision, $row->state, $row->market, $row->primary_metric, (int) $row->primary_version, (int) $row->observation_minutes,
                (int) $row->min_effect_bp, (int) $row->cost_ceiling_minor, $row->currency, $row->account_id]);
        $this->assertSame(['Rights issue', 'Cost ceiling breached'], json_decode($row->stop_rules, true));
        $frozen = [...(array) $row, 'variants' => json_decode($row->variants, true), 'matching' => json_decode($row->matching, true),
            'stop_rules' => json_decode($row->stop_rules, true), 'duration_min_ms' => (int) $row->duration_min_ms, 'duration_max_ms' => (int) $row->duration_max_ms,
            'observation_minutes' => (int) $row->observation_minutes, 'min_effect_bp' => (int) $row->min_effect_bp, 'cost_ceiling_minor' => (int) $row->cost_ceiling_minor,
            'primary_version' => (int) $row->primary_version];
        $this->assertSame($response->json('frozen_digest'), Learning::digest($frozen));
        $this->assertSame($row->frozen_digest, $response->json('frozen_digest'));
        // The baseline is frozen at registration from mature earlier releases only.
        $baseline = json_decode($row->baseline, true);
        $this->assertSame([2, true, '2.00', '1000.00'], [$baseline['count'], $baseline['exploratory'], $baseline['median_percent'], $baseline['median_starts']]);
        $this->assertNotContains($young, array_column($baseline['entries'], 'publication_id'));

        // The key is unique. A change is a new revision; an identical revision changes nothing.
        $this->postJson($url, $this->hypothesis())->assertJsonValidationErrors('key');
        $revise = "/v1/experiments/$row->id/revisions";
        $this->postJson($revise, $this->hypothesis())->assertJsonValidationErrors('key');
        $this->postJson($revise, $this->hypothesis(['key' => 'E9', 'min_effect_bp' => 20]))->assertJsonValidationErrors('key');
        $second = $this->postJson($revise, $this->hypothesis(['min_effect_bp' => 20]))->assertCreated()->assertJson(['revision' => 2])->json('id');
        $this->assertSame(['superseded', $row->frozen_digest, 10], [DB::table('experiments')->find($row->id)->state,
            DB::table('experiments')->find($row->id)->frozen_digest, (int) DB::table('experiments')->find($row->id)->min_effect_bp]);
        $this->postJson($revise, $this->hypothesis(['min_effect_bp' => 30]))->assertConflict();
        $this->assign($row->id, $this->episode('Too late'))->assertConflict();
        $this->assertSame([1, 1], [DB::table('studio_events')->where('action', 'experiment.register')->where('result', 'success')->count(),
            DB::table('studio_events')->where('action', 'experiment.revise')->where('result', 'success')->count()]);

        // Stop only for a registered rule.
        $stop = "/v1/experiments/$second/stop";
        $this->postJson($stop, ['brand_id' => $this->brand->id, 'reason' => 'Disappointing results'])->assertJsonValidationErrors('reason');
        $this->postJson($stop, ['brand_id' => $this->brand->id, 'reason' => 'Rights issue'])->assertOk()->assertJson(['state' => 'stopped']);
        $this->assign($second, $this->episode('After stop'))->assertConflict();

        // A disconnected account cannot be registered against.
        DB::table('social_accounts')->where('id', $this->account)->update(['state' => 'reconnect_required']);
        $this->postJson($url, $this->hypothesis(['key' => 'E2']))->assertJsonValidationErrors('account_id');
        DB::table('social_accounts')->where('id', $this->account)->update(['state' => 'connected']);

        // Another owner cannot see or touch the experiment.
        $this->actingAs(OwnerProvisioner::create('Other', 'other@example.test', 'fixture-password'))->flushSession();
        $otherBrand = DB::table('brands')->where('id', '!=', $this->brand->id)->value('id');
        $this->postJson("/v1/experiments/$second/stop", ['brand_id' => $otherBrand, 'reason' => 'Rights issue'])->assertNotFound();
        $this->postJson("/v1/experiments/$row->id/revisions", [...$this->hypothesis(['min_effect_bp' => 40]), 'brand_id' => $otherBrand])->assertNotFound();
        $this->get('/analytics')->assertInertia(fn ($p) => $p->has('analytics.learning.experiments', 0));
        $this->actingAs(User::find(1))->flushSession();
    }

    public function test_p7_02_fresh_episodes_are_paired_one_creative_unit_and_exclusions_explained(): void
    {
        $experiment = $this->register();
        $projects = array_map(fn ($i) => $this->episode("Fresh $i"), range(1, 6));
        $assigned = array_map(fn ($p) => $this->assign($experiment, $p)->assertCreated()->json(), $projects);
        $this->assertSame([1, 1, 2, 2, 3, 3], array_column($assigned, 'pair'));
        foreach (array_chunk($assigned, 2) as $pair) {
            $this->assertEqualsCanonicalizing(['A', 'B'], array_column($pair, 'variant'));
        }
        // Replays return the same slot; one episode belongs to one experiment.
        $this->assign($experiment, $projects[0])->assertOk()->assertJson(['id' => $assigned[0]['id'], 'replayed' => true]);
        $other = $this->register(['key' => 'E2']);
        $this->assign($other, $projects[0])->assertConflict();
        // Produced episodes and episodes outside the frozen duration band or market are refused.
        $produced = $this->episode('Already produced');
        $this->produce($produced);
        $this->assign($experiment, $produced)->assertJsonValidationErrors('project_id');
        $this->assign($experiment, $this->episode('Too long', ['duration_ms' => 30000]))->assertJsonValidationErrors('project_id');
        $this->assign($experiment, $this->episode('Global audience', ['audience' => 'GLOBAL']))->assertJsonValidationErrors('project_id');
        $this->assertSame(6, DB::table('experiment_assignments')->where('experiment_id', $experiment)->count());

        // Withdrawal keeps the row; a later assignment adds history rather than rewriting it.
        $this->postJson('/v1/assignments/'.$assigned[5]['id'].'/withdraw', ['brand_id' => $this->brand->id, 'reason' => 'Continuity defect'])->assertOk();
        $this->postJson('/v1/assignments/'.$assigned[5]['id'].'/withdraw', ['brand_id' => $this->brand->id, 'reason' => 'Again'])->assertConflict();
        $again = $this->assign($experiment, $projects[5])->assertCreated()->json();
        $this->assertSame(4, $again['pair']);
        $this->assertSame(['withdrawn', 'active'], DB::table('experiment_assignments')->where('project_id', $projects[5])->orderBy('assigned_at')->orderBy('pair')->pluck('state')->all());

        Carbon::setTestNow(now()->addDays(9));
        // Episode 1: one creative unit with an organic post, a cross-post and a sponsored run.
        $primary = $this->publish($projects[0]);
        $cross = $this->publish($projects[0], ['external_channel' => 'UCsimOyenSecond000000002']);
        $sponsored = $this->publish($projects[0], ['distribution' => 'sponsored']);
        foreach ([$primary => 20, $cross => 90, $sponsored => 70] as $publication => $shares) {
            $this->report($publication, ['starts' => 1000, 'shares' => $shares])->assertCreated();
        }
        $this->report($this->publish($projects[1], ['distribution' => 'sponsored']), ['starts' => 1000, 'shares' => 30])->assertCreated();
        $this->report($this->publish($projects[2], ['external_channel' => 'UCsimOyenSecond000000002']), ['starts' => 1000, 'shares' => 30])->assertCreated();
        $young = $this->publish($projects[3], ['published_at' => now()->subDays(2)]);
        $this->report($young, ['starts' => 1000, 'shares' => 30], 60 * 24, 1440)->assertCreated();

        $evidence = $this->evidence($experiment);
        $units = collect($evidence['units'])->keyBy('assignment_id');
        $unit = $units[$assigned[0]['id']];
        $this->assertSame([$primary, 20, 1000, '2.00'], [$unit['publication_id'], $unit['numerator'], $unit['denominator'], $unit['percent']]);
        $this->assertEqualsCanonicalizing([$cross, $sponsored], array_column($unit['linked'], 'id'));
        $this->assertSame('Sponsored: analysed separately', collect($unit['linked'])->firstWhere('id', $sponsored)['note']);
        $this->assertSame(7, $evidence['coverage']['assigned']);
        $this->assertSame(1, $evidence['coverage']['eligible']);
        $reasons = collect($evidence['units'])->pluck('excluded', 'assignment_id');
        $this->assertSame('Only sponsored distribution on the registered account', $reasons[$assigned[1]['id']]);
        $this->assertSame('Published only on another account', $reasons[$assigned[2]['id']]);
        $this->assertSame('Immature: younger than 7 d', $reasons[$assigned[3]['id']]);
        $this->assertSame('Not published yet', $reasons[$assigned[4]['id']]);
        $this->assertSame('Withdrawn: Continuity defect', $reasons[$assigned[5]['id']]);
        $this->assertSame('Not published yet', $reasons[$again['id']]);
        $this->assertCount(6, $evidence['excluded']);
        $this->assertSame('no_evidence', $evidence['status']);

        // Withdrawing a definition's calculation permission excludes it, with the reason.
        $shares = Metrics::definitions()['shares'];
        DB::table('metric_definitions')->where('id', $shares->id)->update(['uses' => json_encode([...$shares->uses, 'calculate' => false])]);
        $this->assertSame('Not authorized for calculation (shares)', collect($this->evidence($experiment)['units'])->firstWhere('assignment_id', $assigned[0]['id'])['excluded']);
        // A report under another definition version is incompatible rather than reinterpreted.
        DB::table('metric_definitions')->where('id', $shares->id)->update(['uses' => json_encode($shares->uses)]);
        DB::table('metric_reports')->where('publication_id', $primary)->update(['definition_version' => 2]);
        $this->assertSame('Incompatible metric definition version', collect($this->evidence($experiment)['units'])->firstWhere('assignment_id', $assigned[0]['id'])['excluded']);
    }

    public function test_p7_03_evidence_shows_raw_values_baseline_uncertainty_cost_and_the_scoring_guide(): void
    {
        $this->baselineOf([15, 25]);
        [$experiment, $units] = $this->trial('E1', [100, 110, 90]);
        $a = collect($units)->where('variant', 'A')->pluck('project')->all();
        $b = collect($units)->where('variant', 'B')->pluck('project')->all();
        // Settled costs including one failed attempt, in their original currencies.
        $this->costs($a[0], [['MYR', 120], ['MYR', 60]]);
        $this->costs($a[1], [['MYR', 120]]);
        $this->costs($a[2], [['MYR', 0]]);
        foreach ($b as $project) {
            $this->costs($project, [['MYR', 150]]);
        }
        $this->costs($b[0], [['USD', 99]]);
        // A missing numerator stays null and is excluded, never zero.
        $extra = $this->episode('Unreported shares');
        $extraArm = $this->assign($experiment, $extra)->assertCreated()->json('variant');
        $publication = $this->publish($extra);
        $this->report($publication, ['starts' => 900, 'shares' => null])->assertCreated();

        $evidence = $this->evidence($experiment);
        $this->assertSame('actionable', $evidence['status']);
        $this->assertSame(['n' => 3, 'mean_pp' => '1.00', 'median_pp' => '1.00', 'low_pp' => '0.75', 'high_pp' => '1.25', 'min_effect_pp' => '0.10'],
            array_diff_key($evidence['estimate'], ['mean_bp' => 1]));
        $this->assertSame(['eligible' => 6, 'assigned' => 7, 'complete_pairs' => 3], $evidence['coverage']);
        $this->assertSame([], $evidence['counterexamples']);
        $missing = collect($evidence['units'])->firstWhere('project_id', $extra);
        $this->assertSame(['Missing numerator', null], [$missing['excluded'], $missing['percent'] ?? null]);
        $raw = collect($evidence['units'])->firstWhere('variant', 'A');
        $this->assertSame([10, 1000, '1.00', 1000, 'typical'], [$raw['numerator'], $raw['denominator'], $raw['percent'], $raw['starts'], $raw['breakout']]);
        $this->assertSame([2, '2.00'], [$evidence['baseline']['count'], $evidence['baseline']['median_percent']]);
        $this->assertCount(6, $evidence['ids']['reports']);
        // The unreported episode is an accepted master in whichever arm it was assigned to.
        $this->assertSame(['totals_minor' => ['MYR' => 300], 'accepted_masters' => $extraArm === 'A' ? 4 : 3,
            'per_master_minor' => ['MYR' => $extraArm === 'A' ? '75.00' : '100.00']], $evidence['cost']['A']);
        $this->assertSame(['MYR' => 450, 'USD' => 99], $evidence['cost']['B']['totals_minor']);
        $this->assertSame($extraArm === 'B' ? ['MYR' => '112.50', 'USD' => '24.75'] : ['MYR' => '150.00', 'USD' => '33.00'], $evidence['cost']['B']['per_master_minor']);
        $this->assertSame(['currency' => 'MYR', 'limit_minor' => 5000, 'spent_minor' => 750, 'breached' => false], $evidence['cost']['ceiling']);

        // The same evidence reaches the studio.
        $props = $this->props()['analytics']['learning'];
        $this->assertSame('actionable', $props['experiments'][0]['evidence']['status']);

        // The scoring guide: 60 weighted points at 85% coverage normalise to 70.59.
        $guide = [[15, 80], [20, 70], [15, 60], [15, 90], [15, 50], [10, null], [5, null], [5, 80]];
        $this->assertSame(['weighted' => '60.00', 'coverage_percent' => 85, 'index' => '70.59', 'display' => 'index'], Learning::creativeIndex($guide));
        $this->assertSame(['weighted' => '24.50', 'coverage_percent' => 35, 'index' => null, 'display' => 'components'], Learning::creativeIndex([[15, 80], [20, 62.5]]));
        $this->assertSame(['weighted' => null, 'coverage_percent' => 0, 'index' => null, 'display' => 'none'], Learning::creativeIndex([[15, null]]));
        // Midrank: above six of ten and tied with two scores 70.
        $this->assertSame('70.00', Learning::percentile(5, [1, 2, 3, 4, 4, 4, 5, 5, 9, 9]));
    }

    public function test_p7_04_recommendation_cites_evidence_and_acceptance_writes_a_new_strategy_version(): void
    {
        $this->baselineOf([15, 25]);
        $empty = $this->register(['key' => 'E0']);
        $this->recommendation($empty)->assertJsonValidationErrors('experiment');
        [$experiment, $units] = $this->trial('E1', [100, 110, 90]);
        $this->recommendation($experiment, ['alternative' => ''])->assertJsonValidationErrors('alternative');
        $this->recommendation($experiment, ['instruction' => 'title'])->assertJsonValidationErrors('instruction');

        $created = $this->recommendation($experiment)->assertCreated()->assertJson(['confidence' => 'low'])->json();
        $rec = DB::table('recommendations')->find($created['id']);
        $v1 = Learning::current($this->brand);
        $this->assertSame([1, $v1->id, $v1->id], [(int) $v1->version, $rec->rollback_version_id, $created['rollback_version_id']]);
        $evidence = json_decode($rec->evidence, true);
        $this->assertEqualsCanonicalizing(DB::table('metric_reports')->whereIn('publication_id', array_column($units, 'publication'))->pluck('id')->all(), $evidence['reports']);
        $this->assertSame([[$experiment], 6], [$evidence['experiments'], count($evidence['assignments'])]);
        $effect = json_decode($rec->effect, true);
        $this->assertSame(['actionable', 'opening', 'share_rate', '2.00', null, '1.00'], [$effect['status'], $effect['instruction'], $effect['metric'], $effect['floor_percent'], $effect['replication'], $effect['mean_pp']]);
        $this->assertSame(['Malaysian YouTube Shorts viewers of AI Pet Comedy', 'The posting slot or the season, not the opening, explains the difference', 'proposed'],
            [$rec->audience, $rec->alternative, $rec->state]);
        $this->assertSame(now()->addDays(14)->toDateString(), $rec->review_on);

        // Without an independent replication acceptance is refused; the other decisions are recorded.
        $this->decide($rec->id, 'accept')->assertJsonValidationErrors('decision');
        $this->decide($rec->id, 'more_evidence')->assertOk()->assertJson(['state' => 'needs_evidence']);
        $this->assertSame(1, Learning::strategies($this->brand)->count());

        // A linked replication on new episodes agrees in direction.
        $snapshot = fn () => [DB::table('content_projects')->orderBy('id')->get()->toArray(), DB::table('script_versions')->orderBy('id')->get()->toArray()];
        [$replica] = $this->trial('E1R', [80, 120, 100], ['replicates_id' => $experiment]);
        $this->assertSame('actionable', $this->evidence($replica)['status']);
        $template = $this->approvedRevision($this->brand, auth()->id());
        DB::table('reference_templates')->where('id', $template['revision'])->update(['launches' => json_encode([['project_id' => $units[0]['project']]])]);
        $family = DB::table('template_families')->find($template['family']);
        $before = $snapshot();
        $this->decide($rec->id, 'accept')->assertOk()->assertJson(['state' => 'accepted', 'strategy_version' => 2]);
        $v2 = Learning::current($this->brand);
        $this->assertSame([2, $rec->id, ['opening' => 'Open on the roti flip within the first second', 'ending' => 'Template default']],
            [(int) $v2->version, $v2->recommendation_id, json_decode($v2->instructions, true)]);
        $this->assertSame('Template defaults before any learning', DB::table('strategy_versions')->find($v1->id)->note, 'Version 1 is not modified');
        $this->getJson('/v1/families/'.$family->id.'/learning?brand_id='.$this->brand->id)->assertOk()->assertJsonPath('0.id', $rec->id)->assertJsonPath('0.state', 'accepted')->assertJsonPath('0.versions.0', 1);
        $this->assertEquals($family, DB::table('template_families')->find($family->id));
        $this->assertEquals($before, $snapshot(), 'Historic projects and scripts are untouched');
        $this->decide($rec->id, 'reject')->assertConflict();
        $this->assertSame(1, DB::table('studio_events')->where('action', 'recommendation.accepted')->count());

        // A recommendation made against the earlier version cannot be accepted after the strategy moved on.
        $late = $this->recommendation($replica, ['instruction' => 'ending', 'proposed_change' => 'End on a surprise reversal'])->assertCreated()->assertJson(['confidence' => 'medium'])->json('id');
        $this->assertSame($v2->id, DB::table('recommendations')->find($late)->rollback_version_id);
        $stale = $this->recommendation($experiment)->assertCreated()->json('id');
        $this->decide($late, 'accept')->assertOk()->assertJson(['strategy_version' => 3]);
        $this->decide($stale, 'accept')->assertJsonValidationErrors('decision');
        $this->decide($stale, 'reject')->assertOk()->assertJson(['state' => 'rejected']);

        // Another brand's owner cannot decide.
        $this->actingAs(OwnerProvisioner::create('Other', 'other@example.test', 'fixture-password'))->flushSession();
        $this->postJson("/v1/recommendations/$stale/decision", ['brand_id' => DB::table('brands')->where('id', '!=', $this->brand->id)->value('id'),
            'decision' => 'accept', 'reason' => 'Not mine'])->assertNotFound();
        $this->actingAs(User::find(1))->flushSession();
    }

    public function test_p7_05_outliers_missing_denominators_pilots_delays_and_regression_with_restore(): void
    {
        $this->baselineOf([15, 25]);
        // An exceptional outlier is flagged and cannot make the result actionable on its own.
        [$outlier, $units] = $this->trial('E1', [100, 110, 90, 900]);
        $evidence = $this->evidence($outlier);
        $this->assertSame([[4], 'inconclusive'], [$evidence['outliers'], $evidence['status']]);
        $big = collect($units)->firstWhere('variant', 'B');
        DB::table('metric_observations')->where('report_id', DB::table('metric_reports')->where('publication_id', $big['publication'])->value('id'))
            ->where('definition_id', Metrics::definitionId('youtube', 'starts', 1))->update(['value' => 10000]);
        $this->assertSame('exceptional', collect($this->evidence($outlier)['units'])->firstWhere('project_id', $big['project'])['breakout']);

        // Missing and zero denominators are excluded with the reason.
        $none = $this->episode('No starts');
        $zero = $this->episode('Zero starts');
        $pilot = $this->register(['key' => 'P1']);
        $this->assign($pilot, $none)->assertCreated();
        $this->assign($pilot, $zero)->assertCreated();
        $late = [$this->episode('Late pair A'), $this->episode('Late pair B')];
        foreach ($late as $project) {
            $this->assign($pilot, $project)->assertCreated();
        }
        Carbon::setTestNow(now()->addDays(9));
        $this->report($this->publish($none), ['shares' => 4])->assertCreated();
        $this->report($this->publish($zero), ['starts' => 0, 'shares' => 0])->assertCreated();
        // Delayed performance: published three days ago, so still immature at seven days.
        $published = [];
        foreach ($late as $project) {
            $published[$project] = $this->publish($project, ['published_at' => now()->subDays(3)]);
            $this->report($published[$project], ['starts' => 400, 'shares' => 4], 60 * 48, 2880)->assertCreated();
        }
        $reasons = collect($this->evidence($pilot)['units'])->pluck('excluded', 'project_id');
        $this->assertSame(['Missing denominator', 'Zero denominator', 'Immature: younger than 7 d', 'Immature: younger than 7 d'],
            [$reasons[$none], $reasons[$zero], $reasons[$late[0]], $reasons[$late[1]]]);
        $this->assertSame('no_evidence', $this->evidence($pilot)['status']);
        // Once mature, the delayed pair is observed at its actual age and forms a low-sample pilot.
        Carbon::setTestNow(now()->addDays(5));
        $variants = DB::table('experiment_assignments')->whereIn('project_id', $late)->pluck('variant', 'project_id');
        foreach ($late as $project) {
            $this->report($published[$project], ['starts' => 1000, 'shares' => $variants[$project] === 'B' ? 40 : 10], self::WEEK + 60)->assertCreated();
        }
        $pilotEvidence = $this->evidence($pilot);
        $this->assertSame(['exploratory', 1, '3.00'], [$pilotEvidence['status'], $pilotEvidence['estimate']['n'], $pilotEvidence['estimate']['mean_pp']]);
        $this->assertSame(self::WEEK + 60, collect($pilotEvidence['units'])->firstWhere('project_id', $late[0])['observed_minutes']);
        $pilotRec = $this->recommendation($pilot)->assertCreated()->json('id');
        $this->decide($pilotRec, 'accept')->assertJsonValidationErrors('decision');

        // Replication before promotion, then a regression after promotion restores the last approved version.
        [$first] = $this->trial('E2', [100, 110, 90]);
        $rec = $this->recommendation($first)->assertCreated()->json('id');
        $this->decide($rec, 'accept')->assertJsonValidationErrors('decision');
        $this->trial('E2R', [90, 100, 120], ['replicates_id' => $first]);
        $this->decide($rec, 'accept')->assertOk()->assertJson(['strategy_version' => 2]);
        $v1 = DB::table('strategy_versions')->where('brand_id', $this->brand->id)->where('version', 1)->first();
        $this->assertSame(['observations' => 0, 'regression' => false], array_intersect_key(Learning::monitor($this->brand, $rec), ['observations' => 1, 'regression' => 1]));
        Carbon::setTestNow(now()->addSecond());
        foreach ([5, 8, 6] as $i => $shares) {
            $this->episodeWithRate("Under the new opening $i", $shares);
        }
        $floor = json_decode(DB::table('recommendations')->find($rec)->effect, true)['floor_percent'];
        $monitor = Learning::monitor($this->brand, $rec);
        $this->assertSame(['observations' => 3, 'median_percent' => '0.60', 'floor_percent' => $floor, 'regression' => true, 'restore' => $v1->id], $monitor);
        $this->assertSame($monitor, collect($this->props()['analytics']['learning']['recommendations'])->firstWhere('id', $rec)['monitor']);
        $restored = $this->postJson("/v1/strategies/$v1->id/restore", ['brand_id' => $this->brand->id])->assertCreated()->assertJson(['version' => 3])->json('id');
        $row = DB::table('strategy_versions')->find($restored);
        $this->assertSame([$v1->id, $v1->instructions, 'Restored version 1'], [$row->restored_from_id, $row->instructions, $row->note]);
        $this->assertSame([1, 2, 3], Learning::strategies($this->brand)->orderBy('version')->pluck('version')->map(fn ($v) => (int) $v)->all());
        $this->postJson("/v1/strategies/$restored/restore", ['brand_id' => $this->brand->id])->assertConflict();
        $this->postJson('/v1/strategies/'.(string) Str::uuid().'/restore', ['brand_id' => $this->brand->id])->assertNotFound();
    }

    /**
     * Simulated walkthrough of the eighteen MVP steps on the fixture project. Steps 6 to 12 use
     * the reviewed stand-in cut; the storyboard, render, repair and decode checks have their own
     * tests and the browser drill. Audience figures are synthetic, so the live learning gate stays open.
     */
    public function test_p7_06_simulated_walkthrough_ends_with_one_actionable_and_one_inconclusive_result(): void
    {
        // 1–3. Project tied to the owner and brand with a frozen audience, duration and format.
        $project = DB::table('content_projects')->find($this->project);
        $this->assertSame([$this->brand->id, 'MY', 12000, '9:16'], [$project->brand_id, $project->audience, (int) $project->duration_ms, $project->aspect_ratio]);
        // 4–5. Three hooks from the fake provider, one selected with a versioned reason.
        $this->assertCount(3, json_decode(DB::table('briefs')->sole()->envelope, true)['payload']['hooks']);
        $script = DB::table('script_versions')->where('project_id', $this->project)->sole();
        $this->assertSame(['h2', 'Fast', 1], [$script->hook_id, $script->reason, (int) $script->version]);
        // 6–12. A storyboard and a reviewed master with a digest.
        $this->assertNotNull($script->storyboard_id);
        $this->assertNotNull(DB::table('fixture_cuts')->find($this->cut)->reviewed_at);
        // 13–14. Owner approval pinned to the digest, a private hand-off and one confirmed post ID.
        $release = $this->release();
        $this->approve($release)->assertOk();
        unlink($this->get("/v1/publications/$release/package")->assertOk()->baseResponse->getFile()->getPathname());
        $this->postJson("/v1/publications/$release/confirm", ['brand_id' => $this->brand->id, 'url' => 'https://youtube.com/shorts/OyenRoti001',
            'channel_id' => self::CHANNEL, 'video_id' => 'OyenRoti001', 'visibility' => 'private', 'published_at' => now()->toIso8601String(),
            'verification' => 'owner_checked_studio', 'checklist' => Publications::HANDOFF])->assertOk()->assertJson(['state' => 'confirmed']);
        $this->assertSame(1, DB::table('publications')->where('project_id', $this->project)->where('state', 'confirmed')->count());

        // 15. Permitted observations at their actual ages: the synthetic 24 h and 48 h figures, then day seven.
        Carbon::setTestNow(now()->addDays(8));
        $this->report($release, ['starts' => 1200, 'shares' => 24], 1440, 1440)->assertCreated();
        $this->report($release, ['starts' => 1800, 'shares' => 27], 2880, 2880)->assertCreated();
        $this->report($release, ['starts' => 2600, 'engaged_views' => 1900, 'shares' => 31, 'likes' => 140])->assertCreated();
        // 16. Cost per accepted master, failed attempt included, in the original currency.
        $this->costs($this->project, [['MYR', 180], ['MYR', 45]]);
        // 17. The day-seven report shows eligible data only and marks unknown fields.
        $row = collect($this->props('?age='.self::WEEK)['analytics']['rows'])->firstWhere('id', $release);
        $this->assertSame([self::WEEK, 'owner_reported', 2600, null, '1.19'], [$row['report']['requested_minutes'], $row['report']['source'],
            $row['values']['starts'], $row['values']['qualifying_views'], $row['share_rate']['percent']]);
        $this->assertEqualsCanonicalizing(['qualifying_views', 'comments', 'subscribers_gained'], $row['missing']);
        $day = collect($this->props('?age=1440')['analytics']['rows'])->firstWhere('id', $release);
        $two = collect($this->props('?age=2880')['analytics']['rows'])->firstWhere('id', $release);
        $this->assertSame(['2.00', '1.50'], [$day['share_rate']['percent'], $two['share_rate']['percent']]);

        // 18. A follow-up hypothesis keeps the opening action and tests a different ending, frozen before production.
        $followUp = $this->register(['key' => 'END1', 'question' => 'With the roti flip kept, does a surprise reversal ending beat a silent refusal?',
            'variants' => ['A' => 'Silent refusal ending', 'B' => 'Surprise reversal ending'], 'matching' => ['Same roti flip opening', 'Same duration band']]);
        $this->assertSame('registered', DB::table('experiments')->find($followUp)->state);
        $this->assertSame(1, json_decode(DB::table('experiments')->find($followUp)->baseline, true)['count'], 'The walkthrough episode is the only mature baseline');

        // One actionable follow-up and one inconclusive result, both labelled simulated by their provenance.
        [$actionable] = $this->trial('OPEN1', [100, 110, 90]);
        [$inconclusive] = $this->trial('END2', [100, -80, 50]);
        $this->assertSame(['actionable', 'inconclusive'], [$this->evidence($actionable)['status'], $this->evidence($inconclusive)['status']]);
        $inconclusiveEvidence = $this->evidence($inconclusive);
        $this->assertNotEmpty($inconclusiveEvidence['counterexamples']);
        $this->recommendation($actionable, ['proposed_change' => 'Keep the roti flip in the first second'])->assertCreated()->assertJson(['confidence' => 'low']);
        $this->assertSame('Synthetic fixture typed from a fictional Studio report', DB::table('metric_reports')->where('publication_id', $release)->value('provenance'));
        $this->assertSame(0, DB::table('metric_reports')->where('source', 'youtube_api')->count(), 'No platform report was used');
    }
}
