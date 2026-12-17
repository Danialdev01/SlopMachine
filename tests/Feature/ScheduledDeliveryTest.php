<?php

namespace Tests\Feature;

use App\Services\OwnerProvisioner;
use App\Services\PlanAssets;
use App\Services\Production\Episodes;
use App\Services\Publications;
use App\Services\Publishing\Destinations;
use App\Services\Publishing\EpisodeDelivery;
use App\Services\Scheduling;
use App\Services\Scheduling\Deliveries;
use App\Services\Spend;
use App\Services\Templates\Mapper;
use App\Services\Topics;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Storage;
use Symfony\Component\Process\Process;
use Tests\TestCase;

/**
 * PLAN2-26 mode gates end to end with fake adapters: the scheduler, the
 * production handoff (Production\Episodes), the delivery gate
 * (Scheduling\Deliveries) and the destination fixture adapter
 * (Publishing\Destinations::simulate). Review and automatic masters are
 * small ffmpeg fixtures standing in for HyperFrames output, labelled
 * simulated; real master rendering is covered by EpisodeProductionTest.
 */
class ScheduledDeliveryTest extends TestCase
{
    use PlanFixture, RefreshDatabase;

    private object $brand;

    private object $owner;

    private string $revision;

    protected function setUp(): void
    {
        parent::setUp();
        $this->withoutVite();
        $disk = Storage::fake('scheduled-'.getmypid());
        Storage::set('local', $disk);
        $this->beforeApplicationDestroyed(fn () => $disk->deleteDirectory(''));
        $this->owner = OwnerProvisioner::create('Owner', 'owner@example.test', 'fixture-password');
        $this->actingAs($this->owner);
        $this->brand = DB::table('brands')->sole();
        $this->travelTo(Carbon::parse('2027-01-06 05:00', 'Asia/Kuala_Lumpur'));
        $this->revision = $this->approvedRevision($this->brand, $this->owner->id, 'ms')['revision'];
        $revision = DB::table('reference_templates')->find($this->revision);
        $spec = Mapper::fromRevision($revision, ['style' => 'flat_cartoon', 'language' => 'ms']);
        $spec['parameters']['duration_ms'] = [30000, 60000];
        $spec['beats'] = ['Perhatikan', 'Bandingkan', 'Ingat'];
        $json = json_encode($spec, JSON_THROW_ON_ERROR);
        DB::table('template_specs')->where('id', $this->revision)->update(['spec' => $json, 'digest' => hash('sha256', $json)]);
        config(['studio.scheduling.enabled' => true, 'studio.topics.hosts' => ['news.example'], 'studio.outbound_paused' => false]);
    }

    /** The example schedule: YouTube MY by API plus TikTok MY and Instagram MY as manual profiles. */
    private function example(string $mode, array $slots = ['12:00', '20:00'], bool $scoped = false): array
    {
        $youtube = $this->connectedAccount($this->brand, $this->owner->id);
        if ($scoped) {
            DB::table('account_connections')->where('account_id', $youtube)->update(['channel_id' => DB::table('social_accounts')->find($youtube)->external_id,
                'scopes' => json_encode([config('studio.publishing.youtube.scopes')[0]])]);
        }
        $schedule = $this->postJson("/v1/templates/$this->revision/schedules", ['brand_id' => $this->brand->id, 'name' => 'Malaysian Science Explainer', 'timezone' => 'Asia/Kuala_Lumpur',
            'generate_at' => '06:00', 'publish_slots' => $slots, 'weekdays' => range(1, 7), 'daily_count' => count($slots), 'mode' => $mode,
            'topic_policy' => ['manual_first' => false, 'kinds' => ['rss', 'ai']],
            'targets' => [['account_id' => $youtube], ['profile_id' => $this->manualProfile($this->brand, 'tiktok')], ['profile_id' => $this->manualProfile($this->brand, 'instagram')]]])->assertCreated()->json();
        $source = Topics::source($this->brand, 'rss', 'Sains', 'https://news.example/feed', 72, 'ms');
        foreach (array_slice(['Kenapa ais terapung', 'Bagaimana pelangi terbentuk', 'Mengapa langit biru'], 0, count($slots)) as $i => $title) {
            $topic = Topics::ingest($this->brand, $source, [['title' => $title, 'url' => "https://news.example/$i", 'language' => 'ms']])[0];
            DB::transaction(fn () => Topics::review($this->brand, $topic, true));
        }
        $this->artisan('studio:dispatch-schedules')->assertSuccessful();
        $this->travelTo(Carbon::parse('2027-01-06 06:00', 'Asia/Kuala_Lumpur'));
        $this->artisan('studio:dispatch-schedules')->assertSuccessful();
        $today = DB::table('schedule_occurrences')->where('local_date', '2027-01-06')->orderBy('publish_at')->get();
        $this->assertSame(array_fill(0, count($slots), 'reserved'), $today->pluck('state')->all());

        return [$schedule, $youtube, $today];
    }

    /**
     * Simulated master: run the real production handoff in draft mode, then
     * attach an ffmpeg fixture master and cover with a passed QA report.
     */
    private function readyEpisode(object $slot, string $color): object
    {
        $snapshot = $slot->snapshot;
        DB::table('schedule_occurrences')->where('id', $slot->id)->update(['snapshot' => json_encode(['mode' => 'draft'] + json_decode($snapshot, true))]);
        $episode = Episodes::produce($this->brand, $slot->id);
        $dir = sys_get_temp_dir().'/sched-'.bin2hex(random_bytes(4));
        mkdir($dir);
        (new Process(['ffmpeg', '-loglevel', 'error', '-f', 'lavfi', '-i', "color=c=$color:s=36x64:r=10:d=1", '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-movflags', '+faststart', "$dir/m.mp4"]))->mustRun();
        (new Process(['ffmpeg', '-loglevel', 'error', '-f', 'lavfi', '-i', "color=c=$color:s=36x64", '-frames:v', '1', "$dir/c.png"]))->mustRun();
        $master = PlanAssets::store($this->brand, $this->revision, "$dir/m.mp4");
        $cover = PlanAssets::store($this->brand, $this->revision, "$dir/c.png");
        DB::table('episodes')->where('id', $episode->id)->update(['state' => 'ready', 'master_id' => $master, 'cover_id' => $cover, 'master_digest' => hash_file('sha256', "$dir/m.mp4"),
            'qa' => json_encode(['qa' => true, 'profile' => 'master', 'simulated' => true])]);
        DB::table('schedule_occurrences')->where('id', $slot->id)->update(['snapshot' => $snapshot, 'state' => 'ready']);
        array_map('unlink', glob("$dir/*"));
        rmdir($dir);

        return DB::table('episodes')->find($episode->id);
    }

    private function digest(string $delivery): string
    {
        $d = DB::table('occurrence_deliveries')->find($delivery);
        $episode = DB::table('episodes')->where('occurrence_id', $d->occurrence_id)->sole();
        $target = DB::table('schedule_targets')->find($d->target_id);

        return EpisodeDelivery::binding($episode, $target, Destinations::metadata($target->platform, json_decode($episode->metadata, true)[$target->id]));
    }

    private function deliver(string $id, array $body)
    {
        return $this->postJson("/v1/deliveries/$id", ['brand_id' => $this->brand->id] + $body, ['Idempotency-Key' => 'delivery-'.$id.'-'.$body['action']]);
    }

    public function test_draft_only_saves_script_and_storyboard_without_render_or_post(): void
    {
        [, , $today] = $this->example('draft');
        $this->assertSame(['draft' => 6], DB::table('occurrence_deliveries')->get()->countBy('state')->all(), 'draft mode prepares no release on any destination');
        $this->artisan('studio:produce-occurrences')->assertSuccessful();
        $episodes = DB::table('episodes')->get();
        $this->assertCount(2, $episodes);
        $this->assertSame(['draft'], $episodes->pluck('state')->unique()->values()->all());
        $this->assertSame([null], $episodes->pluck('master_id')->unique()->values()->all(), 'no master');
        $this->assertDatabaseCount('plan_render_attempts', 0);
        $this->assertSame(2, DB::table('storyboards')->whereIn('project_id', $episodes->pluck('project_id'))->distinct()->count('project_id'), 'script and storyboard saved');
        $this->assertSame(['draft'], DB::table('schedule_occurrences')->whereIn('id', $today->pluck('id'))->pluck('state')->unique()->values()->all());

        $this->travelTo(Carbon::parse('2027-01-06 12:00', 'Asia/Kuala_Lumpur'));
        $this->artisan('studio:dispatch-schedules')->assertSuccessful();
        foreach (DB::table('occurrence_deliveries')->pluck('id') as $id) {
            // No ready episode exists: every release action is refused (404 or 409) and nothing changes.
            $this->assertContains($this->deliver($id, ['action' => 'approve', 'digest' => str_repeat('a', 64)])->status(), [404, 409]);
            $this->assertContains($this->deliver($id, ['action' => 'simulate'])->status(), [404, 409]);
            $this->assertContains($this->get("/v1/deliveries/$id/package?brand_id={$this->brand->id}")->status(), [404, 409]);
        }
        $this->assertSame(['draft' => 6], DB::table('occurrence_deliveries')->get()->countBy('state')->all());
        $this->assertSame(0, DB::table('occurrence_deliveries')->whereNotNull('receipt')->count());
        $this->assertDatabaseCount('publications', 0);
    }

    public function test_review_mode_requires_each_destination_and_manual_profiles_only_export(): void
    {
        [, , $today] = $this->example('review', ['12:00', '20:00'], true);
        // Without the renderer the handoff fails visibly and the slot stays reserved for retry.
        config(['hyperframes.enabled' => false]);
        $this->artisan('studio:produce-occurrences')->assertFailed();
        $this->assertSame(['reserved'], DB::table('schedule_occurrences')->whereIn('id', $today->pluck('id'))->pluck('state')->unique()->values()->all());
        $this->assertStringStartsWith('Production interrupted', DB::table('schedule_occurrences')->where('id', $today[0]->id)->value('reason'));

        $episodes = [$this->readyEpisode($today[0], 'red'), $this->readyEpisode($today[1], 'blue')];
        $this->assertNotSame($episodes[0]->master_digest, $episodes[1]->master_digest, 'two masters (simulated fixtures)');
        $deliveries = DB::table('occurrence_deliveries')->get();
        $this->assertCount(6, $deliveries, 'six delivery intents');
        $this->assertSame(['awaiting_review' => 2, 'export_ready' => 4], $deliveries->countBy('state')->sortKeys()->all());

        // Review mode never sends on its own, even at release time.
        $this->travelTo(Carbon::parse('2027-01-06 12:00', 'Asia/Kuala_Lumpur'));
        $this->assertSame([], Deliveries::automatic());
        $api = $deliveries->where('channel', 'api')->where('occurrence_id', $today[0]->id)->sole()->id;
        $export = $deliveries->where('channel', 'export')->where('occurrence_id', $today[0]->id)->first()->id;
        // The Calendar offers exactly the binding to approve, for ready episodes only.
        $this->get('/calendar')->assertOk()->assertInertia(fn ($page) => $page->where('calendar.slots.0.episode.state', 'ready')
            ->where('calendar.slots.0.episode.master', true)->where('calendar.slots.0.episode.qa', true)
            ->where('calendar.slots.0.deliveries', fn ($rows) => collect($rows)->firstWhere('id', $api)['digest'] === $this->digest($api)
                && collect($rows)->firstWhere('id', $export)['digest'] === $this->digest($export) && collect($rows)->count() === 3));
        $this->deliver($api, ['action' => 'simulate'])->assertConflict();
        $this->deliver($api, ['action' => 'approve', 'digest' => str_repeat('0', 64)])->assertConflict();
        $this->deliver($api, ['action' => 'approve', 'digest' => $this->digest($api)])->assertOk()->assertJson(['state' => 'approved', 'replayed' => false]);
        $this->deliver($api, ['action' => 'approve', 'digest' => $this->digest($api)])->assertOk()->assertJson(['replayed' => true]);
        $receipt = $this->deliver($api, ['action' => 'simulate'])->assertOk()->json('receipt');
        $this->assertStringStartsWith('fixture-youtube-', $receipt);
        $this->assertSame($receipt, $this->deliver($api, ['action' => 'simulate'])->assertOk()->assertJson(['replayed' => true])->json('receipt'), 'a replayed callback adds no release');
        $this->assertDatabaseHas('occurrence_deliveries', ['id' => $api, 'state' => 'simulated', 'simulated' => true]);

        // Manual connections cannot dispatch: they only receive an export package after approval.
        $this->deliver($export, ['action' => 'simulate'])->assertConflict();
        $this->get("/v1/deliveries/$export/package?brand_id={$this->brand->id}")->assertConflict();
        $this->deliver($export, ['action' => 'approve', 'digest' => $this->digest($export)])->assertOk();
        $this->deliver($export, ['action' => 'simulate'])->assertConflict();
        $this->get("/v1/deliveries/$export/package?brand_id={$this->brand->id}")->assertOk()->assertDownload();
        $this->assertDatabaseHas('occurrence_deliveries', ['id' => $export, 'state' => 'exported', 'receipt' => null]);
        $this->assertSame(1, DB::table('occurrence_deliveries')->whereNotNull('receipt')->count());
        $this->assertSame(0, DB::table('occurrence_deliveries')->where('channel', 'export')->whereNotNull('receipt')->count());
        $this->assertDatabaseCount('publications', 0);
    }

    public function test_automatic_mode_sends_once_in_window_rechecks_gates_and_never_backfills(): void
    {
        config(['studio.scheduling.automatic_delivery' => true]);
        [, $youtube, $today] = $this->example('automatic', ['12:00', '20:00', '21:00'], true);
        $deliveries = DB::table('occurrence_deliveries')->get();
        $this->assertSame(['export_ready' => 6, 'queued' => 3], $deliveries->countBy('state')->sortKeys()->all(), 'API queued only with scope and switch; manual stays export');
        foreach ($today as $i => $slot) {
            $this->readyEpisode($slot, ['red', 'green', 'blue'][$i]);
        }
        $api = fn (int $i) => DB::table('occurrence_deliveries')->where('occurrence_id', $today[$i]->id)->where('channel', 'api')->sole();

        // Not before release time.
        $this->assertSame([], Deliveries::automatic());

        // At 12:00 a spending freeze holds the send with a visible reason; nothing leaves.
        $this->travelTo(Carbon::parse('2027-01-06 12:00', 'Asia/Kuala_Lumpur'));
        Spend::setControls($this->brand->workspace_id, ['spending_frozen' => true]);
        $this->assertSame([$api(0)->id => 'waiting'], Deliveries::automatic());
        $this->assertSame(['queued', null], [$api(0)->state, $api(0)->receipt]);
        $this->assertStringContainsString('spending is paused', $api(0)->reason);
        Spend::setControls($this->brand->workspace_id, ['spending_frozen' => false]);
        config(['studio.outbound_paused' => true]);
        $this->assertSame([$api(0)->id => 'waiting'], Deliveries::automatic());
        config(['studio.outbound_paused' => false]);
        $this->artisan('studio:dispatch-schedules')->expectsOutputToContain('Automatic deliveries 1 (simulated 1)')->assertSuccessful();
        $this->assertSame('simulated', $api(0)->state);
        $this->assertStringStartsWith('fixture-youtube-', $api(0)->receipt);
        $this->assertTrue((bool) $api(0)->simulated);
        $this->assertSame([], Deliveries::automatic(), 'sent once');
        $this->assertSame(1, DB::table('studio_events')->where('action', 'delivery.automatic')->count());

        // At 20:00 the delivery switch is off again: the release waits for review.
        $this->travelTo(Carbon::parse('2027-01-06 20:00', 'Asia/Kuala_Lumpur'));
        config(['studio.scheduling.automatic_delivery' => false]);
        $this->assertSame([$api(1)->id => 'awaiting_review'], Deliveries::automatic());
        $this->assertSame('Automatic delivery is switched off; review before upload.', $api(1)->reason);
        config(['studio.scheduling.automatic_delivery' => true]);

        // 21:00 passes while the scheduler is down: no backfilled release.
        $this->travelTo(Carbon::parse('2027-01-06 21:16', 'Asia/Kuala_Lumpur'));
        $this->assertSame([$api(2)->id => 'missed'], Deliveries::automatic());
        $this->assertStringContainsString('not backfilled', $api(2)->reason);
        $this->assertNull($api(2)->receipt);

        // Manual destinations never received a dispatch in automatic mode.
        $this->assertSame(['export_ready' => 6], DB::table('occurrence_deliveries')->where('channel', 'export')->get()->countBy('state')->all());
        $this->assertSame(1, DB::table('occurrence_deliveries')->whereNotNull('receipt')->count());
        $this->assertDatabaseCount('publications', 0);
        $this->assertSame($youtube, DB::table('schedule_targets')->whereNotNull('account_id')->value('account_id'));
    }

    public function test_automatic_mode_blocks_only_a_disconnected_destination_and_failed_qa_waits_for_review(): void
    {
        config(['studio.scheduling.automatic_delivery' => true]);
        [, $youtube, $today] = $this->example('automatic', ['12:00', '20:00'], true);
        $this->readyEpisode($today[0], 'red');
        $second = $this->readyEpisode($today[1], 'blue');
        DB::table('episodes')->where('id', $second->id)->update(['qa' => json_encode(['qa' => false])]);
        $this->travelTo(Carbon::parse('2027-01-06 12:00', 'Asia/Kuala_Lumpur'));
        DB::table('account_connections')->where('account_id', $youtube)->update(['state' => 'revoked']);
        $first = DB::table('occurrence_deliveries')->where('occurrence_id', $today[0]->id)->where('channel', 'api')->sole();
        $this->assertSame([$first->id => 'blocked'], Deliveries::automatic());
        $this->assertStringContainsString('Reconnect it; other destinations continue', DB::table('occurrence_deliveries')->find($first->id)->reason);
        $this->assertSame(2, DB::table('occurrence_deliveries')->where('occurrence_id', $today[0]->id)->where('state', 'export_ready')->count());

        $this->travelTo(Carbon::parse('2027-01-06 20:00', 'Asia/Kuala_Lumpur'));
        $other = DB::table('occurrence_deliveries')->where('occurrence_id', $today[1]->id)->where('channel', 'api')->sole();
        $this->assertSame([$other->id => 'awaiting_review'], Deliveries::automatic());
        $this->assertSame('Quality checks have not passed; review before upload.', DB::table('occurrence_deliveries')->find($other->id)->reason);
        $this->assertSame(0, DB::table('occurrence_deliveries')->whereNotNull('receipt')->count());
    }

    public function test_approved_review_releases_are_sent_at_publish_time_and_late_approvals_wait_for_the_owner(): void
    {
        [, , $today] = $this->example('review', ['12:00', '20:00', '21:00'], true);
        foreach ($today as $i => $slot) {
            $this->readyEpisode($slot, ['red', 'green', 'blue'][$i]);
        }
        $api = fn (int $i) => DB::table('occurrence_deliveries')->where('occurrence_id', $today[$i]->id)->where('channel', 'api')->sole();
        $approve = fn (int $i) => $this->deliver($api($i)->id, ['action' => 'approve', 'digest' => $this->digest($api($i)->id)])->assertOk();
        $approve(0);
        $approve(1);

        // Approval alone sends nothing early.
        $this->assertSame([], Deliveries::automatic());
        $this->travelTo(Carbon::parse('2027-01-06 12:00', 'Asia/Kuala_Lumpur'));
        Spend::setControls($this->brand->workspace_id, ['spending_frozen' => true]);
        $this->assertSame([$api(0)->id => 'waiting'], Deliveries::automatic());
        $this->assertSame('approved', $api(0)->state, 'the approval survives a freeze');
        Spend::setControls($this->brand->workspace_id, ['spending_frozen' => false]);
        $this->artisan('studio:dispatch-schedules')->expectsOutputToContain('Automatic deliveries 1 (simulated 1)')->assertSuccessful();
        $this->assertSame('simulated', $api(0)->state);
        $this->assertStringStartsWith('fixture-youtube-', $api(0)->receipt);
        $this->assertSame([], Deliveries::automatic(), 'sent once');
        $this->assertDatabaseHas('studio_events', ['action' => 'delivery.approved_release', 'target' => $api(0)->id]);

        // The output changed after approval: nothing is sent and the owner is asked again.
        $this->travelTo(Carbon::parse('2027-01-06 20:00', 'Asia/Kuala_Lumpur'));
        DB::table('occurrence_deliveries')->where('id', $api(1)->id)->update(['approval_digest' => str_repeat('0', 64)]);
        $this->assertSame([$api(1)->id => 'awaiting_review'], Deliveries::automatic());
        $this->assertSame([null, null, 'The approval no longer matches this release. Review it again.'], [$api(1)->approval_digest, $api(1)->receipt, $api(1)->reason]);

        // 21:00 passes unapproved. The owner can still approve, then sends it deliberately.
        DB::table('occurrence_deliveries')->where('id', $api(2)->id)->update(['state' => 'queued']);
        $this->travelTo(Carbon::parse('2027-01-06 21:30', 'Asia/Kuala_Lumpur'));
        $this->assertSame([$api(2)->id => 'missed'], Deliveries::automatic());
        $this->get('/calendar')->assertOk()->assertInertia(fn ($page) => $page->where('calendar.slots', fn ($slots) => collect($slots)->firstWhere('id', $today[2]->id)['late']
            && collect(collect($slots)->firstWhere('id', $today[2]->id)['deliveries'])->firstWhere('id', $api(2)->id)['digest'] === $this->digest($api(2)->id)));
        $approve(2);
        $this->assertSame([], Deliveries::automatic(), 'the scheduler never backfills a late approval');
        $this->assertSame(['approved', null], [$api(2)->state, $api(2)->receipt]);
        $this->deliver($api(2)->id, ['action' => 'simulate'])->assertOk();
        $this->assertSame('simulated', $api(2)->state);
    }

    public function test_publications_holds_every_scheduled_send_gate(): void
    {
        $account = $this->connectedAccount($this->brand, $this->owner->id);
        DB::table('account_connections')->where('account_id', $account)->update(['channel_id' => DB::table('social_accounts')->find($account)->external_id,
            'scopes' => json_encode([config('studio.publishing.youtube.scopes')[0]])]);
        $api = (object) ['account_id' => $account, 'profile_id' => null, 'platform' => 'youtube'];
        $manual = (object) ['account_id' => null, 'profile_id' => 'profile', 'platform' => 'tiktok'];
        $code = fn (object $target, array $meta = [], ?string $approved = 'a', string $current = 'a') => Publications::scheduledBlock($this->brand, $target, $meta, $approved, $current)[0] ?? null;

        $this->assertNull($code($api));
        $this->assertSame('manual', $code($manual), 'manual connections cannot dispatch');
        $this->assertSame('stale', $code($api, current: 'b'), 'a stale approval cannot release a changed output');
        $this->assertSame('stale', $code($api, approved: null));
        $this->assertSame('public_release', $code($api, ['visibility' => 'public']));
        config(['studio.publishing.youtube.public_allowed' => true]);
        $this->assertNull($code($api, ['visibility' => 'public']));
        config(['studio.outbound_paused' => true]);
        $this->assertSame('paused', $code($api));
        config(['studio.outbound_paused' => false]);
        foreach (['work_paused', 'spending_frozen'] as $switch) {
            Spend::setControls($this->brand->workspace_id, [$switch => true]);
            $this->assertSame('paused', $code($api));
            Spend::setControls($this->brand->workspace_id, [$switch => false]);
        }
        DB::table('account_connections')->where('account_id', $account)->update(['state' => 'revoked']);
        $this->assertSame('account', $code($api));
        $this->assertSame('export', Publications::scheduledGate($this->brand, 'automatic', (array) $manual)[0]);
    }
}
