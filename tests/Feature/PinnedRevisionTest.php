<?php

namespace Tests\Feature;

use App\Services\PlanTemplates;
use App\Services\Production\Episodes;
use App\Services\Research;
use App\Services\Scheduling;
use App\Services\Topics;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Queue;
use Illuminate\Validation\ValidationException;
use Symfony\Component\HttpKernel\Exception\HttpException;
use Tests\TestCase;

/** PLAN2-15: an older schedule stays pinned to its revision and still produces after a newer approval. */
class PinnedRevisionTest extends TestCase
{
    use EpisodeDeliveryFixture, RefreshDatabase, RevisionApprovalFixture;

    protected function setUp(): void
    {
        parent::setUp();
        $this->setUpExample();
        Queue::fake();
    }

    /** vN approved for real, a schedule pinned to it, two reserved slots, then vN+1 approved. */
    private function pinned(): array
    {
        $old = $this->template['revision'];
        DB::table('reference_templates')->where('id', $old)->update(['status' => 'pending_review']);
        DB::table('template_families')->where('id', $this->template['family'])->update(['approved_id' => null, 'stage' => 'refining']);
        // The shortest allowed duration keeps the one real render of this test brief.
        $spec = json_decode(DB::table('template_specs')->find($old)->spec, true);
        $spec['parameters']['duration_ms'] = [15000, 30000];
        DB::table('template_specs')->where('id', $old)->update(['spec' => json_encode($spec), 'digest' => hash('sha256', json_encode($spec))]);
        $this->approveForProduction($this->brand, $old);
        $this->schedule = Scheduling::create($this->brand, $this->owner->id, $old, ['name' => 'Pinned', 'timezone' => 'Asia/Kuala_Lumpur', 'generate_at' => '06:00',
            'publish_slots' => ['12:00', '20:00'], 'weekdays' => range(1, 7), 'daily_count' => 2, 'mode' => 'draft',
            'targets' => [['profile_id' => $this->profiles['tiktok']]]]);
        Scheduling::materialize(DB::table('template_schedules')->find($this->schedule), now(), 1);
        foreach (['Kenapa ais terapung di air', 'Bagaimana pelangi terbentuk'] as $title) {
            Topics::ingest($this->brand, null, [['title' => $title, 'language' => 'ms']], 'owner');
        }
        $this->travelTo(Carbon::parse($this->day.' 06:00', 'Asia/Kuala_Lumpur'));
        Scheduling::dispatch();
        $new = $this->newerRevision($this->brand, $this->owner->id, $old, 'Ask why {topic} surprises people');
        $this->approveForProduction($this->brand, $new);
        $slots = DB::table('schedule_occurrences')->where('state', 'reserved')->orderBy('publish_at')->pluck('id')->all();
        $this->assertCount(2, $slots);
        $this->assertSame($new, DB::table('template_families')->find($this->template['family'])->approved_id);

        return [$old, $new, $slots];
    }

    private function refused(string $slot, int $status = 409): void
    {
        try {
            Episodes::produce($this->brand, $slot);
            $this->fail('Production should be refused.');
        } catch (HttpException $e) {
            $this->assertSame($status, $e->getStatusCode(), $e->getMessage());
        }
    }

    public function test_an_older_schedule_still_produces_its_pinned_revision_after_a_newer_approval(): void
    {
        [$old, $new, $slots] = $this->pinned();
        $episode = Episodes::produce($this->brand, $slots[0]);
        $this->assertSame([$old, 'draft'], [$episode->revision_id, $episode->state]);
        $this->assertSame($new, DB::table('template_families')->find($this->template['family'])->approved_id, 'production never moves the active pointer');

        // The rendered master path applies the same rule (a real HyperFrames render).
        config(['hyperframes.enabled' => true]);
        $snapshot = json_decode(DB::table('schedule_occurrences')->find($slots[1])->snapshot, true);
        DB::table('schedule_occurrences')->where('id', $slots[1])->update(['snapshot' => json_encode(['mode' => 'review'] + $snapshot)]);
        $master = Episodes::produce($this->brand, $slots[1]);
        $this->assertSame([$old, 'ready'], [$master->revision_id, $master->state]);
        $this->assertNotNull($master->master_digest);
    }

    public function test_a_pinned_revision_is_still_refused_without_review_or_current_rights(): void
    {
        [$old, $new, $slots] = $this->pinned();
        $review = (array) DB::table('template_reviews')->where('revision_id', $old)->sole();
        DB::table('template_reviews')->where('revision_id', $old)->delete();
        $this->refused($slots[0]);
        DB::table('template_reviews')->insert($review);

        // An unapproved newer draft cannot be produced either.
        $draft = $this->newerRevision($this->brand, $this->owner->id, $new, 'Untested opening about {topic}');
        try {
            PlanTemplates::producible($this->brand, $draft);
            $this->fail('An untested revision is not producible.');
        } catch (HttpException $e) {
            $this->assertSame(409, $e->getStatusCode());
        }

        $expires = DB::table('research_sources')->where('id', $this->template['source'])->value('expires_on');
        DB::table('research_sources')->where('id', $this->template['source'])->update(['expires_on' => today()->subDay()->toDateString()]);
        try {
            Episodes::produce($this->brand, $slots[0]);
            $this->fail('Expired rights must refuse production.');
        } catch (ValidationException $e) {
            $this->assertArrayHasKey('source', $e->errors());
        }
        DB::table('research_sources')->where('id', $this->template['source'])->update(['expires_on' => $expires]);

        Research::remove(Research::scoped($this->brand)->find($this->template['source']));
        $this->refused($slots[0]);
        $this->assertSame(0, DB::table('episodes')->count());
    }
}
