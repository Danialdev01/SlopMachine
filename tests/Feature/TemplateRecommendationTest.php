<?php

namespace Tests\Feature;

use App\Jobs\Rendering\SelectTemplateCover;
use App\Services\Learning;
use App\Services\PlanTemplates;
use App\Services\Production\Episodes;
use App\Services\Publishing\Destinations;
use App\Services\Publishing\EpisodeDelivery;
use App\Services\Scheduling;
use App\Services\Topics;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Carbon;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Queue;
use Illuminate\Support\Str;
use Symfony\Component\HttpKernel\Exception\HttpException;
use Tests\TestCase;

/**
 * PLAN2-31: a recommendation is tested with a frozen Learning experiment whose arms are the active
 * version A and a test-approved candidate B. Scheduled slots render their arm's version, real owner
 * reports feed the paired evidence and only an explicit owner approval changes the active version.
 */
class TemplateRecommendationTest extends TestCase
{
    use EpisodeDeliveryFixture, RefreshDatabase, RevisionApprovalFixture;

    private string $test;

    protected function setUp(): void
    {
        parent::setUp();
        $this->setUpExample();
        // The shortest allowed duration keeps the one real render brief.
        $spec = ['parameters' => ['duration_ms' => [15000, 30000]] + $this->template['spec']['parameters']] + $this->template['spec'];
        DB::table('template_specs')->where('id', $this->template['revision'])->update(['spec' => json_encode($spec), 'digest' => hash('sha256', json_encode($spec))]);
        $this->template['spec'] = $spec;
    }

    /** Export both manual releases of both episodes and simulate the YouTube releases. */
    private function release(): void
    {
        foreach ([0, 1] as $slot) {
            foreach (['tiktok', 'instagram', 'youtube'] as $platform) {
                $d = $this->intent($platform, $slot);
                $this->postJson('/v1/deliveries/'.$d->id, ['brand_id' => $this->brand->id, 'action' => 'approve', 'digest' => $this->digest($d)])->assertOk();
                $platform === 'youtube'
                    ? $this->postJson('/v1/deliveries/'.$d->id, ['brand_id' => $this->brand->id, 'action' => 'simulate'], ['Idempotency-Key' => "rec-simulate-$slot"])->assertOk()
                    : $this->get('/v1/deliveries/'.$d->id.'/package')->assertOk();
            }
        }
        $this->travelTo(Carbon::parse('2027-01-08 12:00', 'UTC'));
    }

    private function report(string $platform, int $slot, int $completion, int $age = 1440): void
    {
        $published = Carbon::parse($slot ? '2027-01-06 12:00' : '2027-01-06 04:00', 'UTC');
        $this->metrics($this->intent($platform, $slot)->id, $published, ['completion_bp' => $completion], $age, $platform === 'youtube');
    }

    private function metrics(string $delivery, Carbon $published, array $metrics, int $age = 1440, bool $simulated = false): void
    {
        $this->postJson('/v1/deliveries/'.$delivery.'/metrics', ['brand_id' => $this->brand->id, 'source' => $simulated ? 'simulated' : 'owner_reported',
            'published_at' => $published->toIso8601ZuluString(), 'observed_at' => $published->copy()->addMinutes($age)->toIso8601ZuluString(),
            'provenance' => 'Owner checked the platform studio', 'metrics' => $metrics])->assertCreated();
    }

    private function propose(array $input = [], ?string $key = null)
    {
        return $this->postJson('/v1/families/'.$this->template['family'].'/recommendations', ['brand_id' => $this->brand->id] + $input + [
            'dimension' => 'hook', 'metric' => 'completion_bp', 'value' => 'Open with a surprising measurement about {topic}',
            'rationale' => 'Completion is low; test a more concrete opening.'], ['Idempotency-Key' => $key ?? Str::random(20)]);
    }

    private function step(string $id, string $path, array $data = [], ?string $key = null)
    {
        return $this->postJson("/v1/template-recommendations/$id/$path", ['brand_id' => $this->brand->id] + $data, ['Idempotency-Key' => $key ?? Str::random(20)]);
    }

    private function act(string $id, string $decision, ?string $key = null)
    {
        return $this->step($id, 'decision', ['decision' => $decision, 'reason' => 'Owner decision'], $key);
    }

    private function family(): object
    {
        return DB::table('template_families')->find($this->template['family']);
    }

    private function digestOf(string $revision): string
    {
        return DB::table('template_specs')->find($revision)->digest;
    }

    private function versions(): int
    {
        return DB::table('reference_templates')->where('family_id', $this->template['family'])->count();
    }

    /** Two released episodes of the active version with mature real completion figures. */
    private function evidenced(): void
    {
        $this->example();
        $this->release();
        foreach ([['tiktok', 0, 3000], ['instagram', 0, 4000], ['tiktok', 1, 2000], ['instagram', 1, 2400]] as [$platform, $slot, $value]) {
            $this->report($platform, $slot, $value);
        }
    }

    /** Create B, clear its originality and approve it for testing with a passed full sample. */
    private function candidateApprovedForTest(string $id): string
    {
        $candidate = $this->step($id, 'candidate')->assertOk()->json('candidate_revision_id');
        $this->clearOriginality($this->brand, $candidate);
        $this->step($id, 'test-approval', $this->fullSample($this->brand, $candidate))->assertOk();

        return $candidate;
    }

    /** A second schedule of the active version with three days of two unstarted slots. */
    private function scheduleExperimentSlots(): void
    {
        $this->travelTo(Carbon::parse('2027-01-09 05:00', 'Asia/Kuala_Lumpur'));
        $this->test = Scheduling::create($this->brand, $this->owner->id, $this->template['revision'], ['name' => 'Opening test', 'timezone' => 'Asia/Kuala_Lumpur',
            'generate_at' => '06:00', 'publish_slots' => ['12:00', '20:00'], 'weekdays' => range(1, 7), 'daily_count' => 2, 'mode' => 'review',
            'targets' => [['account_id' => $this->youtube], ['profile_id' => $this->profiles['tiktok']]]]);
        Scheduling::materialize(DB::table('template_schedules')->find($this->test), now(), 3);
        foreach (['Kenapa bulan berubah bentuk', 'Bagaimana awan menurunkan hujan', 'Kenapa garam mencairkan ais', 'Bagaimana benih mula bercambah', 'Kenapa langit kelihatan biru', 'Bagaimana lebah mencari bunga'] as $title) {
            Topics::ingest($this->brand, null, [['title' => $title, 'language' => 'ms']], 'owner');
        }
    }

    private function experimentSlots(): Collection
    {
        return DB::table('schedule_occurrences')->where('schedule_id', $this->test)->orderBy('publish_at')->get();
    }

    private function reserve(object $slot): object
    {
        $this->travelTo(Carbon::parse($slot->due_at, 'UTC')->addMinute());
        Scheduling::dispatch();
        $slot = DB::table('schedule_occurrences')->find($slot->id);
        $this->assertSame('reserved', $slot->state, (string) $slot->reason);

        return $slot;
    }

    private function deliveryOf(string $occurrence, string $platform): object
    {
        return DB::table('occurrence_deliveries as d')->join('schedule_targets as t', 't.id', '=', 'd.target_id')
            ->where('d.occurrence_id', $occurrence)->where('t.platform', $platform)->select('d.*', 't.platform')->sole();
    }

    private function refused(callable $call): void
    {
        try {
            $call();
            $this->fail('Should be refused.');
        } catch (HttpException $e) {
            $this->assertSame(409, $e->getStatusCode(), $e->getMessage());
        }
    }

    public function test_tested_in_a_frozen_experiment_then_adopted_only_by_explicit_approval_and_rolled_back(): void
    {
        $this->example();
        $this->release();
        $base = $this->template['revision'];
        $digest = $this->digestOf($base);

        // Insufficient data: nothing at all, then only simulated or immature numbers, then two of three episodes.
        $this->assertStringContainsString('Insufficient data: 0 of 3', $this->propose()->assertStatus(422)->json('errors.evidence.0'));
        $this->report('youtube', 0, 9000);
        $this->report('youtube', 1, 9000);
        $this->report('tiktok', 0, 9000, 60);
        $this->assertStringContainsString('0 of 3', $this->propose()->assertStatus(422)->json('errors.evidence.0'));
        foreach ([['tiktok', 0, 3000], ['instagram', 0, 4000], ['tiktok', 1, 2000], ['instagram', 1, 2400]] as [$platform, $slot, $value]) {
            $this->report($platform, $slot, $value);
        }
        $this->assertStringContainsString('2 of 3', $this->propose()->assertStatus(422)->json('errors.evidence.0'));
        $this->assertSame([0, 1], [DB::table('template_recommendations')->count(), $this->versions()]);

        config(['studio.learning.min_episodes' => 2]);
        $this->propose(['value' => $this->template['spec']['hook']])->assertStatus(422)->assertJsonValidationErrors('value');
        $this->propose(['value' => str_repeat('x', 201)])->assertStatus(422);
        $this->propose(['dimension' => 'pacing', 'field' => 'hook'])->assertStatus(422)->assertJsonValidationErrors('field');
        $first = $this->propose([], 'rec-key-hook-1')->assertCreated()->json();
        $this->assertSame(['proposed', 2, 'low', 1, null, 1, true], [$first['state'], $first['sample_size'], $first['confidence'], $first['base_version'], $first['candidate_version'], $first['active_version'], $first['testable']]);
        $this->assertCount(4, $first['evidence']['reports']);
        // One value per episode: means of 3000/4000 and 2000/2400.
        $this->assertSame([2850, 2200, 3500], [$first['evidence']['median'], $first['evidence']['low'], $first['evidence']['high']]);
        $this->assertSame(2, $first['evidence']['excluded']['simulated']);
        $this->assertSame($first['id'], $this->propose([], 'rec-key-hook-1')->assertOk()->json('id'));
        $this->propose(['value' => 'Another opening about {topic}'], 'rec-key-hook-1')->assertStatus(409);
        $this->propose()->assertStatus(409);
        $id = $first['id'];

        // No test, no adoption and no experiment.
        $this->act($id, 'accept')->assertStatus(422)->assertJsonValidationErrors('decision');
        $this->step($id, 'experiment')->assertStatus(409);
        $this->assertSame([1, $base, $base], [$this->versions(), $this->family()->approved_id, $this->family()->working_id]);

        // Version B passes originality, rights and a full QA sample as a test revision only.
        Queue::fake();
        $candidate = $this->step($id, 'candidate', [], 'rec-cand-1')->assertOk()->json('candidate_revision_id');
        $this->assertSame($candidate, $this->step($id, 'candidate', [], 'rec-cand-1')->assertOk()->json('candidate_revision_id'));
        $sample = $this->fullSample($this->brand, $candidate);
        $this->step($id, 'test-approval', $sample)->assertStatus(409);
        $this->clearOriginality($this->brand, $candidate);
        $this->step($id, 'test-approval', ['playback_reviewed' => false] + $sample)->assertStatus(422);
        $job = DB::table('plan_render_attempts')->where('id', $sample['job_id']);
        $report = $job->value('report');
        $job->update(['report' => json_encode(['qa' => false] + json_decode($report, true))]);
        $this->step($id, 'test-approval', $sample)->assertStatus(409);
        $job->update(['report' => $report]);
        $approved = $this->step($id, 'test-approval', $sample)->assertOk()->json();
        $this->assertSame([true, false, 1], [$approved['test_approved'], $approved['candidate_approved'], $approved['active_version']]);
        $this->assertSame([$base, $candidate, $digest], [$this->family()->approved_id, $this->family()->working_id, $this->digestOf($base)]);
        $this->assertSame('test', DB::table('template_reviews')->where('revision_id', $candidate)->value('purpose'));
        Queue::assertNotPushed(SelectTemplateCover::class);
        // A test approval alone does not make B producible, and it cannot start a schedule.
        $this->refused(fn () => PlanTemplates::producible($this->brand, $candidate));
        $this->refused(fn () => PlanTemplates::approved($this->brand, $candidate));

        // The frozen Learning experiment with seeded pairs on future slots of the active version.
        $this->step($id, 'experiment')->assertStatus(422)->assertJsonValidationErrors('experiment');
        $this->scheduleExperimentSlots();
        $snapshots = $this->experimentSlots()->pluck('snapshot', 'id')->all();
        $tested = $this->step($id, 'experiment', [], 'rec-assign-1')->assertOk()->json();
        $this->assertSame($tested['assignments'], $this->step($id, 'experiment', [], 'rec-assign-1')->assertOk()->json('assignments'));
        $this->step($id, 'experiment')->assertStatus(409);
        $experiment = DB::table('experiments')->sole();
        $this->assertSame([$tested['experiment']['id'], 'registered', 'share_rate', 1440, $this->youtube],
            [$experiment->id, $experiment->state, $experiment->primary_metric, $experiment->observation_minutes, $experiment->account_id]);
        $this->assertStringStartsWith('Version 1: ', json_decode($experiment->variants, true)['A']);
        $this->assertStringStartsWith('Version 2: ', json_decode($experiment->variants, true)['B']);
        $this->assertSame(64, strlen($experiment->frozen_digest));
        $this->assertCount(6, $tested['assignments']);
        $slots = $this->experimentSlots();
        $arms = [];
        foreach ($slots as $i => $slot) {
            $arm = Learning::arm($experiment->seed, intdiv($i, 2) + 1, $i % 2);
            $assigned = DB::table('template_experiment_assignments')->where('occurrence_id', $slot->id)->sole();
            $this->assertSame([intdiv($i, 2) + 1, $arm, $arm === 'A' ? $base : $candidate], [$assigned->pair, $assigned->arm, $assigned->revision_id]);
            $arms[$slot->id] = $arm;
        }
        $this->assertSame($snapshots, $slots->pluck('snapshot', 'id')->all(), 'the schedule pin is not rewritten');
        $this->assertSame(['A' => 3, 'B' => 3], collect($arms)->countBy()->sortKeys()->all());

        // Plan 1 manual assignment, revision and strategy promotion are closed for a template test.
        $this->postJson("/v1/experiments/$experiment->id/assignments", ['brand_id' => $this->brand->id, 'project_id' => DB::table('episodes')->value('project_id')])->assertStatus(409);
        $this->postJson("/v1/experiments/$experiment->id/recommendations", ['brand_id' => $this->brand->id, 'instruction' => 'opening', 'proposed_change' => 'Act first',
            'audience' => 'Everyone', 'alternative' => 'Posting slot', 'review_on' => today()->addDays(9)->toDateString()])->assertStatus(409);

        // Every slot renders its arm's version. The first B slot goes through the real HyperFrames renderer.
        $episodes = [];
        $rendered = false;
        foreach ($slots as $i => $slot) {
            $slot = $this->reserve($slot);
            if (! $rendered && $arms[$slot->id] === 'B') {
                config(['hyperframes.enabled' => true]);
                $episodes[$slot->id] = Episodes::produce($this->brand, $slot->id);
                config(['hyperframes.enabled' => false]);
                $this->assertSame('ready', $episodes[$slot->id]->state);
                $this->assertSame($candidate, DB::table('plan_render_attempts')->where('scope', 'master')->sole()->revision_id);
                $rendered = true;
            } else {
                $episodes[$slot->id] = $this->produce($slot);
            }
            foreach (['youtube', 'tiktok'] as $platform) {
                $d = $this->deliveryOf($slot->id, $platform);
                EpisodeDelivery::approve($this->brand, $d->id, EpisodeDelivery::binding($episodes[$slot->id], DB::table('schedule_targets')->find($d->target_id),
                    Destinations::metadata($platform, json_decode($episodes[$slot->id]->metadata, true)[$d->target_id])));
                $platform === 'tiktok' ? EpisodeDelivery::package($this->brand, $d->id) : EpisodeDelivery::simulate($this->brand, $d->id);
            }
        }
        $this->assertTrue($rendered);
        foreach ($slots as $slot) {
            $expected = $arms[$slot->id] === 'A' ? [$base, 1] : [$candidate, 2];
            $e = $episodes[$slot->id];
            $this->assertSame($expected, [$e->revision_id, (int) DB::table('content_projects')->where('id', $e->project_id)->value('template_version')]);
            $this->assertSame($this->digestOf($expected[0]), json_decode($e->review, true)['revision_digest']);
            $joined = DB::table('experiment_assignments')->where('project_id', $e->project_id)->sole();
            $this->assertSame([$experiment->id, $arms[$slot->id], 'active'], [$joined->experiment_id, $joined->variant, $joined->state]);
        }
        $this->assertSame($base, $this->family()->approved_id);

        // Evidence: nothing yet, then real owner reports. A simulated number changes nothing.
        $this->travelTo(Carbon::parse('2027-01-14 12:00', 'UTC'));
        $this->assertSame('no_evidence', Learning::evidence($this->brand, $experiment->id)['status']);
        $this->assertStringContainsString('0 of 3', $this->act($id, 'accept')->assertStatus(422)->json('errors.decision.0'));
        foreach ($slots as $i => $slot) {
            $published = Carbon::parse($slot->publish_at, 'UTC');
            $this->metrics($this->deliveryOf($slot->id, 'youtube')->id, $published, ['views' => 999999, 'shares' => 999999], 1440, true);
            $shares = $arms[$slot->id] === 'A' ? 10 : 20 + intdiv($i, 2);
            $this->metrics($this->deliveryOf($slot->id, 'tiktok')->id, $published, ['views' => 1000, 'shares' => $shares]);
            if (intdiv($i, 2) === 0) {
                $this->assertContains(Learning::evidence($this->brand, $experiment->id)['status'], ['no_evidence', 'exploratory']);
            }
        }
        $evidence = Learning::evidence($this->brand, $experiment->id);
        $this->assertSame(['actionable', 3, 6], [$evidence['status'], $evidence['estimate']['n'], $evidence['coverage']['eligible']]);
        $this->assertNotNull($evidence['estimate']['low_pp']);
        $this->assertSame(1, bccomp($evidence['estimate']['mean_pp'], '1', 2));
        $this->assertTrue(bccomp($evidence['estimate']['low_pp'], $evidence['estimate']['high_pp'], 2) < 0, 'an interval, not a point');
        $this->assertCount(6, $evidence['ids']['reports']);
        $shown = $this->getJson('/v1/families/'.$this->template['family'].'/recommendations?brand_id='.$this->brand->id)->assertOk()->json('items.0.experiment');
        $this->assertSame([3, 'actionable', 3], [$shown['estimate']['n'], $shown['status'], $shown['coverage']['complete_pairs']]);
        $this->assertSame($base, $this->family()->approved_id, 'evidence alone adopts nothing');

        // Accepting records the decision; only the separate owner approval changes the active version.
        $accepted = $this->act($id, 'accept', 'rec-accept-1')->assertOk()->json();
        $this->assertSame(['accepted', 1, false, 'stopped'], [$accepted['state'], $accepted['active_version'], $accepted['candidate_approved'], $accepted['experiment']['state']]);
        $this->assertSame('accepted', $this->act($id, 'accept', 'rec-accept-1')->assertOk()->json('state'));
        $this->act($id, 'reject')->assertStatus(409);
        $this->assertSame($base, $this->family()->approved_id);
        $this->postJson("/v1/templates/$candidate/approve", $this->fullSample($this->brand, $candidate), ['Idempotency-Key' => 'owner-adopts-b'])->assertOk();
        $this->assertSame([$candidate, 'release'], [$this->family()->approved_id, DB::table('template_reviews')->where('revision_id', $candidate)->value('purpose')]);

        // Rollback appends a copy of A. The owner still approves it before it replaces B.
        $rolled = $this->act($id, 'rollback')->assertOk()->json();
        $this->assertSame(['rolled_back', 3, 2], [$rolled['state'], $rolled['rollback_version'], $rolled['active_version']]);
        $this->assertSame($digest, $this->digestOf($rolled['rollback_revision_id']));
        $this->assertSame([$candidate, $rolled['rollback_revision_id'], $digest], [$this->family()->approved_id, $this->family()->working_id, $this->digestOf($base)]);
        $this->act($id, 'rollback')->assertStatus(409);

        foreach (['propose', 'candidate', 'test_approval', 'assign', 'accepted', 'rolled_back'] as $action) {
            $this->assertTrue(DB::table('studio_events')->where('action', 'template_recommendation.'.$action)->where('result', 'success')->exists(), $action);
        }
    }

    public function test_rejection_returns_unproduced_slots_to_the_active_version(): void
    {
        config(['studio.learning.min_episodes' => 2]);
        $this->evidenced();
        $base = $this->template['revision'];
        $id = $this->propose()->assertCreated()->json('id');
        $candidate = $this->candidateApprovedForTest($id);
        $this->scheduleExperimentSlots();
        $this->step($id, 'experiment')->assertOk();
        $slots = $this->experimentSlots();
        $arms = DB::table('template_experiment_assignments')->pluck('arm', 'occurrence_id');
        $b = $slots->filter(fn ($s) => $arms[$s->id] === 'B')->values();

        // One B episode is produced before the rejection; its history stays.
        $made = $this->produce($this->reserve($b[0]));
        $this->assertSame($candidate, $made->revision_id);

        $rejected = $this->act($id, 'reject')->assertOk()->json();
        $this->assertSame(['rejected', 1, 'stopped'], [$rejected['state'], $rejected['active_version'], $rejected['experiment']['state']]);
        $states = collect($rejected['assignments'])->countBy('state')->sortKeys()->all();
        $this->assertSame(['assigned' => 1, 'withdrawn' => 5], $states);
        $later = $this->produce($this->reserve($b[1]));
        $this->assertSame($base, $later->revision_id);
        $this->assertSame(0, DB::table('experiment_assignments')->where('project_id', $later->project_id)->count());
        $this->refused(fn () => PlanTemplates::producible($this->brand, $candidate));
        $this->assertSame($base, $this->family()->approved_id);
        $this->assertSame($this->digestOf($base), $this->digestOf($this->family()->working_id));
        $this->assertNotSame($candidate, $this->family()->working_id);
    }

    public function test_advice_conflicts_and_scope(): void
    {
        config(['studio.learning.min_episodes' => 2]);
        $this->evidenced();
        $base = $this->template['revision'];

        // Rejecting an untested recommendation creates nothing.
        $plain = $this->propose()->assertCreated()->json();
        $this->assertSame('rejected', $this->act($plain['id'], 'reject')->assertOk()->json('state'));
        $this->assertSame([1, $base, $base], [$this->versions(), $this->family()->approved_id, $this->family()->working_id]);
        $this->act($plain['id'], 'accept')->assertStatus(409);

        // Schedule advice is decided without a new revision and cannot be tested.
        $advice = $this->propose(['dimension' => 'posting_time', 'value' => 'Publish the second slot at 19:00'])->assertCreated()->json();
        $this->step($advice['id'], 'experiment')->assertStatus(409);
        $this->step($advice['id'], 'candidate')->assertStatus(409);
        $this->assertSame('accepted', $this->act($advice['id'], 'accept')->assertOk()->json('state'));
        $this->assertSame([1, $base], [$this->versions(), $this->family()->approved_id]);

        // A newer edit blocks creating version B instead of being overwritten.
        $stale = $this->propose()->assertCreated()->json();
        $newer = $this->newerRevision($this->brand, $this->owner->id, $base, 'My own opening about {topic}');
        $this->step($stale['id'], 'candidate')->assertStatus(409);
        $this->assertSame([2, $base, $newer], [$this->versions(), $this->family()->approved_id, $this->family()->working_id]);

        // Foreign or unknown records are not found; decisions need a reason and a key.
        $this->getJson('/v1/families/'.Str::uuid().'/recommendations?brand_id='.$this->brand->id)->assertNotFound();
        $this->act((string) Str::uuid(), 'reject')->assertNotFound();
        $this->postJson('/v1/template-recommendations/'.$stale['id'].'/decision', ['brand_id' => $this->brand->id, 'decision' => 'reject'], ['Idempotency-Key' => 'rec-noreason'])->assertStatus(422);
        $this->postJson('/v1/template-recommendations/'.$stale['id'].'/decision', ['brand_id' => $this->brand->id, 'decision' => 'reject', 'reason' => 'No key'])->assertStatus(422);
        $list = $this->getJson('/v1/families/'.$this->template['family'].'/recommendations?brand_id='.$this->brand->id)->assertOk()->json();
        $this->assertSame([1, 2, 3], [$list['active_version'], $list['required_episodes'], count($list['items'])]);
        $this->assertTrue(collect($list['readiness'])->firstWhere('metric', 'completion_bp')['sufficient']);
        $this->assertFalse(collect($list['readiness'])->firstWhere('metric', 'views')['sufficient']);
    }
}
