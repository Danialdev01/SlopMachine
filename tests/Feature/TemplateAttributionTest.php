<?php

namespace Tests\Feature;

use App\Services\Metrics;
use App\Services\Publishing\Destinations;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Inertia\Testing\AssertableInertia as Assert;
use Tests\TestCase;

/** PLAN2-30: delivery reports by revision, topic, account and age; two masters, six intents; no false profit. */
class TemplateAttributionTest extends TestCase
{
    use EpisodeDeliveryFixture, RefreshDatabase;

    protected function setUp(): void
    {
        parent::setUp();
        $this->setUpExample();
    }

    private function approve(object $d): void
    {
        $this->postJson('/v1/deliveries/'.$d->id, ['brand_id' => $this->brand->id, 'action' => 'approve', 'digest' => $this->digest($d)])->assertOk();
    }

    private function report(object $d, string $source, array $data)
    {
        return $this->postJson('/v1/deliveries/'.$d->id.'/metrics', ['brand_id' => $this->brand->id, 'source' => $source] + $data);
    }

    /** Release slot 0 to all three destinations: two manual exports and one simulated API release. */
    private function release(): array
    {
        [$tiktok, $instagram, $youtube] = [$this->intent('tiktok'), $this->intent('instagram'), $this->intent('youtube')];
        foreach ([$tiktok, $instagram] as $d) {
            $this->approve($d);
            $this->get('/v1/deliveries/'.$d->id.'/package')->assertOk();
        }
        $this->approve($youtube);
        $this->postJson('/v1/deliveries/'.$youtube->id, ['brand_id' => $this->brand->id, 'action' => 'simulate'], ['Idempotency-Key' => 'attr-simulate'])->assertOk();

        return [$tiktok, $instagram, $youtube];
    }

    private function at(int $minutes): string
    {
        return Carbon::parse('2027-01-06 04:00', 'UTC')->addMinutes($minutes)->toIso8601ZuluString();
    }

    public function test_two_masters_and_six_delivery_intents_reconcile(): void
    {
        $episodes = $this->example();
        $r = Metrics::reconcile($this->brand);
        $this->assertSame([2, 6, 6, 0, 4], [$r['masters'], $r['intents'], $r['produced_intents'], $r['unproduced_intents'], $r['manual']]);
        $this->assertSame(['api' => 2, 'export' => 4], $r['by_channel']);
        $this->assertSame(['awaiting_review' => 2, 'export_ready' => 4], $r['by_state']);
        $this->assertSame(['one_master_per_occurrence' => true, 'intent_per_target' => true, 'distinct_masters' => true, 'reports_match_episode' => true], $r['checks']);
        $this->assertTrue($r['balanced']);
        $this->assertSame(array_map(fn ($e) => $e->master_id, $episodes), array_column($r['detail'], 'master_id'));
        foreach ($r['detail'] as $master) {
            $this->assertSame(3, $master['intents']);
            $this->assertSame(['instagram', 'tiktok', 'youtube'], $master['platforms']);
        }
        $this->assertNotSame($r['detail'][0]['master'], $r['detail'][1]['master'], 'two distinct masters');

        // A missing intent or a shared master breaks reconciliation instead of being hidden.
        DB::table('occurrence_deliveries')->where('id', $this->intent('instagram', 1)->id)->delete();
        $broken = Metrics::reconcile($this->brand);
        $this->assertSame([5, false, false], [$broken['intents'], $broken['checks']['intent_per_target'], $broken['balanced']]);
        DB::table('episodes')->where('id', $episodes[1]->id)->update(['master_digest' => $episodes[0]->master_digest]);
        $this->assertFalse(Metrics::reconcile($this->brand)['checks']['distinct_masters']);
    }

    public function test_reports_are_attributed_by_revision_topic_account_and_age_and_validated(): void
    {
        $episodes = $this->example();
        [$tiktok, $instagram, $youtube] = $this->release();
        $this->travelTo(Carbon::parse('2027-01-08 12:00', 'UTC'));
        $money = ['currency' => 'MYR', 'cost_minor' => 1250, 'revenue_minor' => 4000];
        $owner = ['published_at' => $this->at(0), 'provenance' => 'TikTok Studio screenshot, owner checked'];

        // Validation and eligibility before anything is stored.
        $this->report($tiktok, 'owner_reported', $owner + ['observed_at' => $this->at(1440), 'metrics' => ['views' => -1]])->assertJsonValidationErrors('metrics.views');
        $this->report($tiktok, 'owner_reported', $owner + ['observed_at' => $this->at(1440), 'metrics' => ['completion_bp' => 12000]])->assertJsonValidationErrors('metrics.completion_bp');
        $this->report($tiktok, 'owner_reported', $owner + ['observed_at' => $this->at(1440), 'metrics' => ['reach' => 3]])->assertJsonValidationErrors('metrics');
        $this->report($tiktok, 'owner_reported', $owner + ['observed_at' => $this->at(1440), 'metrics' => ['views' => 3], 'cost_minor' => 5])->assertJsonValidationErrors('currency');
        $this->report($tiktok, 'owner_reported', ['published_at' => $this->at(0), 'observed_at' => $this->at(1440), 'metrics' => ['views' => 3]])->assertJsonValidationErrors('provenance');
        $this->report($tiktok, 'owner_reported', $owner + ['observed_at' => now()->addDay()->toIso8601ZuluString(), 'metrics' => ['views' => 3]])->assertJsonValidationErrors('observed_at');
        $this->report($youtube, 'owner_reported', $owner + ['observed_at' => $this->at(180), 'metrics' => ['views' => 3]])->assertStatus(409);
        $this->report($tiktok, 'simulated', ['published_at' => $this->at(0), 'observed_at' => $this->at(180), 'metrics' => ['views' => 3]])->assertStatus(409);
        $this->report($this->intent('instagram', 1), 'owner_reported', $owner + ['observed_at' => $this->at(180), 'metrics' => ['views' => 3]])->assertStatus(409);
        $this->postJson('/v1/deliveries/'.$tiktok->id.'/metrics', ['brand_id' => (string) Str::uuid(), 'source' => 'owner_reported'])->assertNotFound();
        $this->assertSame(0, DB::table('delivery_reports')->count());

        $first = $this->report($tiktok, 'owner_reported', $owner + $money + ['observed_at' => $this->at(1440), 'metrics' => ['views' => 1200, 'likes' => 80, 'completion_bp' => 4100, 'watch_time_s' => null]])->assertCreated()->json();
        $this->assertSame([$first['id'], true], array_values($this->report($tiktok, 'owner_reported', $owner + $money + ['observed_at' => $this->at(1440), 'metrics' => ['views' => 1200, 'likes' => 80, 'completion_bp' => 4100, 'watch_time_s' => null]])->assertOk()->json()));
        $this->report($instagram, 'owner_reported', $owner + ['observed_at' => $this->at(60), 'metrics' => ['views' => 300, 'likes' => 12]])->assertCreated();
        $this->report($youtube, 'simulated', ['published_at' => $this->at(0), 'observed_at' => $this->at(200), 'metrics' => ['views' => 999999, 'likes' => 5000]] + $money)->assertCreated();
        $stored = DB::table('delivery_reports')->where('delivery_id', $tiktok->id)->sole();
        $this->assertSame([$episodes[0]->id, $episodes[0]->revision_id, $episodes[0]->family_id, $episodes[0]->topic_id, 1440, 0],
            [$stored->episode_id, $stored->revision_id, $stored->family_id, $stored->topic_id, $stored->age_minutes, (int) $stored->simulated]);
        $this->assertNull(json_decode($stored->metrics, true)['watch_time_s'], 'missing stays unknown');

        $a = $this->getJson('/v1/analytics/attribution?brand_id='.$this->brand->id)->assertOk()->json();
        $this->assertSame(['revision', 'topic', 'account', 'age'], $a['dimensions']);
        $this->assertCount(6, $a['rows']);
        // Revision: both episodes come from the one approved revision.
        $this->assertCount(1, $a['groups']['revision']);
        $rev = $a['groups']['revision'][0];
        $this->assertSame([$episodes[0]->revision_id, 6, 3, 1, 2, 3], [$rev['key'], $rev['intents'], $rev['reported'], $rev['simulated'], $rev['real'], $rev['missing']]);
        $this->assertStringStartsWith('Revision 1', $rev['label']);
        // Topic: two topics, three intents each; only slot 0 has reports.
        $topics = collect($a['groups']['topic'])->keyBy('key');
        $this->assertSame([3, 3], [$topics[$episodes[0]->topic_id]['intents'], $topics[$episodes[1]->topic_id]['intents']]);
        $this->assertSame([3, 0], [$topics[$episodes[0]->topic_id]['reported'], $topics[$episodes[1]->topic_id]['reported']]);
        // Account: the YouTube account and two manual profiles, two intents each.
        $accounts = collect($a['groups']['account'])->keyBy('key');
        $this->assertSame([2, 2, 2], [$accounts[$this->youtube]['intents'], $accounts[$this->profiles['tiktok']]['intents'], $accounts[$this->profiles['instagram']]['intents']]);
        $this->assertStringContainsString('(manual)', $accounts[$this->profiles['tiktok']]['label']);
        // Age: 24 h, 1 h, 3 h (simulated at 200 min) and no report.
        $ages = collect($a['groups']['age'])->pluck('intents', 'label')->all();
        $this->assertSame(['1 h' => 1, '24 h' => 1, '3 h' => 1, 'No report' => 3], collect($ages)->sortKeys()->all());
        // Totals: real counts over known values only, simulated totals kept apart; unreported stays unknown.
        $this->assertSame(['known' => 2, 'value' => 1500], $a['total']['totals']['views']);
        $this->assertSame(['known' => 1, 'value' => 999999], $a['total']['simulated_totals']['views']);
        $this->assertSame(['known' => 0, 'value' => null], $a['total']['totals']['watch_time_s']);
        $this->assertSame(['known' => 1, 'value' => null], $a['total']['totals']['completion_bp'], 'rates are never summed');

        // Profit: missing and simulated reports never produce a real claim.
        $this->assertSame([false, 'missing_reports', null], [$a['total']['profit']['real'], $a['total']['profit']['reason'], $a['total']['profit']['value_minor']]);
        $this->assertSame('simulated', $topics[$episodes[0]->topic_id]['profit']['reason']);
        $this->assertNull($topics[$episodes[0]->topic_id]['profit']['value_minor']);
        $this->assertSame('missing_reports', $accounts[$this->profiles['tiktok']]['profit']['reason']);
        $sim = $this->getJson('/v1/analytics/attribution?brand_id='.$this->brand->id.'&destination=youtube&topic='.$episodes[0]->topic_id)->json('total.profit');
        $this->assertSame([false, 'simulated', null], [$sim['real'], $sim['reason'], $sim['value_minor']], 'complete but simulated money is not a profit claim');
        $real = $this->getJson('/v1/analytics/attribution?brand_id='.$this->brand->id.'&destination=tiktok&topic='.$episodes[0]->topic_id)->json('total.profit');
        $this->assertSame([true, null, 'MYR', '2750'], [$real['real'], $real['reason'], $real['currency'], $real['value_minor']]);
        $incomplete = $this->getJson('/v1/analytics/attribution?brand_id='.$this->brand->id.'&destination=instagram&topic='.$episodes[0]->topic_id)->json('total.profit');
        $this->assertSame([false, 'incomplete'], [$incomplete['real'], $incomplete['reason']]);
        $this->assertSame('mixed_currency', Metrics::profit([
            ['report' => ['simulated' => false, 'currency' => 'MYR', 'cost_minor' => 1, 'revenue_minor' => 2]],
            ['report' => ['simulated' => false, 'currency' => 'USD', 'cost_minor' => 1, 'revenue_minor' => 2]],
        ])['reason']);

        // Age filter: as of 1 h the 24 h TikTok report is not yet observed.
        $early = collect($this->getJson('/v1/analytics/attribution?brand_id='.$this->brand->id.'&age=60')->json('rows'))->keyBy('id');
        $this->assertNull($early[$tiktok->id]['report']);
        $this->assertSame(60, $early[$instagram->id]['report']['age_minutes']);
        // Revision filter scopes everything, including reconciliation.
        $this->assertSame(0, $this->getJson('/v1/analytics/attribution?brand_id='.$this->brand->id.'&revision='.Str::uuid())->json('reconciliation.intents'));

        // The Analytics page receives the same attribution and readiness.
        $this->get('/analytics?destination=tiktok')->assertOk()->assertInertia(fn (Assert $p) => $p
            ->where('analytics.attribution.reconciliation.intents', 2)->has('analytics.attribution.groups.age')
            ->where('analytics.attribution.readiness.tiktok.real.state', 'not_ready'));
        $this->assertSame(3, DB::table('studio_events')->where('action', 'delivery.report')->where('result', 'success')->count());
        $this->assertArrayHasKey('youtube', Destinations::readiness($this->brand));
    }
}
