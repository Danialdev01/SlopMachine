<?php

namespace Tests\Feature;

use App\Services\OwnerProvisioner;
use App\Services\Scheduling;
use App\Services\Spend;
use App\Services\Topics;
use Illuminate\Database\QueryException;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Tests\TestCase;

class ScheduleOccurrenceTest extends TestCase
{
    use PlanFixture, RefreshDatabase;

    private object $brand;

    private object $owner;

    private array $template;

    protected function setUp(): void
    {
        parent::setUp();
        $this->withoutVite();
        $this->owner = OwnerProvisioner::create('Owner', 'owner@example.test', 'fixture-password');
        $this->actingAs($this->owner);
        $this->brand = DB::table('brands')->sole();
        $this->template = $this->approvedRevision($this->brand, $this->owner->id, 'ms');
    }

    private function example(array $override = []): array
    {
        $youtube = $this->connectedAccount($this->brand, $this->owner->id);
        $data = array_replace(['brand_id' => $this->brand->id, 'name' => 'Malaysian Science Explainer', 'timezone' => 'Asia/Kuala_Lumpur', 'generate_at' => '06:00',
            'publish_slots' => ['12:00', '20:00'], 'weekdays' => [1, 2, 3, 4, 5, 6, 7], 'daily_count' => 2, 'mode' => 'review',
            'topic_policy' => ['manual_first' => false, 'kinds' => ['rss', 'ai']],
            'targets' => [['account_id' => $youtube], ['profile_id' => $this->manualProfile($this->brand, 'tiktok')], ['profile_id' => $this->manualProfile($this->brand, 'instagram')]]], $override);
        $schedule = $this->postJson("/v1/templates/{$this->template['revision']}/schedules", $data)->assertCreated()->json();

        return [$schedule, $youtube];
    }

    private function topics(int $count = 2): void
    {
        config(['studio.topics.hosts' => ['news.example']]);
        $rss = Topics::source($this->brand, 'rss', 'Sains', 'https://news.example/feed', 72);
        Topics::ingest($this->brand, $rss, [['title' => 'Kenapa air mengembang bila beku', 'url' => 'https://news.example/a', 'language' => 'ms']]);
        for ($i = 1; $i < $count; $i++) {
            Topics::ingest($this->brand, null, [['title' => "Cadangan sains nombor $i", 'language' => 'ms']], 'ai');
        }
    }

    public function test_example_schedule_yields_two_episodes_and_six_delivery_intents(): void
    {
        $this->travelTo(Carbon::parse('2027-01-06 05:00', 'Asia/Kuala_Lumpur'));
        [$schedule] = $this->example();
        $this->topics();
        $slots = $this->getJson("/v1/schedules/{$schedule['id']}/preview?brand_id={$this->brand->id}&days=1")->assertOk()->json('slots');
        $this->assertSame([['12:00', '2027-01-06T04:00:00Z', '2027-01-05T22:00:00Z'], ['20:00', '2027-01-06T12:00:00Z', '2027-01-05T22:00:00Z']], array_map(fn ($s) => [$s['local'], $s['publish_at'], $s['due_at']], $slots));

        $this->artisan('studio:dispatch-schedules')->expectsOutput('Scheduled generation is switched off.');
        $this->artisan('studio:dispatch-schedules --force')->assertSuccessful();
        $this->assertSame(4, DB::table('schedule_occurrences')->count(), 'today and tomorrow, two slots each');
        $this->assertSame(0, Scheduling::materialize(DB::table('template_schedules')->sole()), 'expansion is idempotent');

        $this->travelTo(Carbon::parse('2027-01-06 06:00', 'Asia/Kuala_Lumpur'));
        $results = Scheduling::dispatch();
        $this->assertSame(['reserved', 'reserved'], array_values($results));
        $this->assertSame([], Scheduling::dispatch(), 'a second scheduler finds nothing to claim');
        $today = DB::table('schedule_occurrences')->where('local_date', '2027-01-06')->get();
        $this->assertCount(2, $today->pluck('topic_id')->unique(), 'two different topics');
        $deliveries = DB::table('occurrence_deliveries')->get();
        $this->assertCount(6, $deliveries);
        $this->assertSame(['api' => 2, 'export' => 4], $deliveries->countBy('channel')->sort()->all());
        $this->assertSame(['awaiting_review' => 2, 'export_ready' => 4], $deliveries->countBy('state')->sortKeys()->all());
        $this->assertSame(4, $deliveries->where('reason', 'Manual destination: download the export package and post it yourself.')->count());
        $snapshot = json_decode($today->first()->snapshot, true);
        $this->assertSame($this->template['revision'], $snapshot['revision_id']);
        $this->assertCount(3, $snapshot['targets']);
        $this->assertSame(2, DB::table('studio_events')->where('action', 'schedule.reserved')->count());
    }

    public function test_daylight_saving_count_limits_and_validation(): void
    {
        $row = (object) ['timezone' => 'America/New_York', 'weekdays' => '[1,2,3,4,5,6,7]', 'publish_slots' => '["02:30","01:30","09:00"]', 'daily_count' => 3, 'generate_at' => '00:15'];
        $spring = collect(Scheduling::expand($row, '2027-03-14', 1));
        $this->assertTrue($spring->firstWhere('local', '02:30')['skipped']);
        $this->assertStringContainsString('does not exist', $spring->firstWhere('local', '02:30')['notice']);
        $this->assertSame('2027-03-14T13:00:00Z', $spring->firstWhere('local', '09:00')['publish_at']->toIso8601ZuluString());
        $autumn = collect(Scheduling::expand($row, '2027-11-07', 1));
        $repeat = $autumn->firstWhere('local', '01:30');
        $this->assertSame('2027-11-07T05:30:00Z', $repeat['publish_at']->toIso8601ZuluString(), 'first of the repeated hour');
        $this->assertStringContainsString('first one is used', $repeat['notice']);
        $this->assertCount(3, $autumn, 'a repeated hour is used once');
        $row->daily_count = 1;
        $row->weekdays = '[1]';
        $this->assertCount(1, Scheduling::expand($row, '2027-11-01', 7), 'weekdays and daily count limit the slots');

        $account = $this->connectedAccount($this->brand, $this->owner->id);
        $url = "/v1/templates/{$this->template['revision']}/schedules";
        $base = ['brand_id' => $this->brand->id, 'name' => 'x', 'timezone' => 'Asia/Kuala_Lumpur', 'generate_at' => '06:00', 'publish_slots' => ['12:00'], 'weekdays' => [1], 'daily_count' => 2, 'mode' => 'review', 'targets' => [['account_id' => $account]]];
        $this->postJson($url, $base)->assertJsonValidationErrors('daily_count');
        $this->postJson($url, ['daily_count' => 1, 'generate_at' => '13:00'] + $base)->assertJsonValidationErrors('generate_at');
        $this->postJson($url, ['daily_count' => 1, 'targets' => [['account_id' => $account], ['account_id' => $account]]] + $base)->assertJsonValidationErrors('targets');
        $this->postJson($url, ['daily_count' => 1, 'targets' => [['account_id' => $account, 'profile_id' => $this->manualProfile($this->brand, 'tiktok')]]] + $base)->assertJsonValidationErrors('targets.0');
        $this->postJson($url, ['daily_count' => 1, 'targets' => [['account_id' => (string) Str::uuid()]]] + $base)->assertNotFound();
        DB::table('template_families')->update(['approved_id' => null]);
        $this->postJson($url, ['daily_count' => 1] + $base)->assertConflict();
        $this->assertSame(0, DB::table('template_schedules')->count());
    }

    public function test_freeze_missed_release_disconnected_account_and_empty_queue(): void
    {
        $this->travelTo(Carbon::parse('2027-01-06 05:00', 'Asia/Kuala_Lumpur'));
        [$schedule, $youtube] = $this->example(['publish_slots' => ['12:00', '20:00']]);
        $this->topics(1);
        Scheduling::materialize(DB::table('template_schedules')->sole());
        Spend::setControls($this->brand->workspace_id, ['spending_frozen' => true]);
        $this->travelTo(Carbon::parse('2027-01-06 06:01', 'Asia/Kuala_Lumpur'));
        $this->assertSame(['held', 'held'], array_values(Scheduling::dispatch()));
        $this->assertSame('Spending is frozen. Unfreeze to continue.', DB::table('schedule_occurrences')->where('local_date', '2027-01-06')->value('reason'));
        $this->assertSame(0, DB::table('topic_candidates')->where('state', 'reserved')->count(), 'a freeze reserves nothing');

        Spend::setControls($this->brand->workspace_id, ['spending_frozen' => false]);
        DB::table('social_accounts')->where('id', $youtube)->update(['state' => 'disconnected']);
        $results = array_values(Scheduling::dispatch());
        sort($results);
        $this->assertSame(['held', 'reserved'], $results, 'one topic: the second slot waits for owner input');
        $this->assertSame('Topic queue is empty. Add or approve a topic.', DB::table('schedule_occurrences')->where('state', 'held')->value('reason'));
        $blocked = DB::table('occurrence_deliveries')->where('state', 'blocked')->sole();
        $this->assertStringContainsString('disconnected', $blocked->reason);
        $this->assertSame(2, DB::table('occurrence_deliveries')->where('state', 'export_ready')->count(), 'other destinations continue');

        // The held slot is not backfilled once its release time passes.
        $this->travelTo(Carbon::parse('2027-01-06 20:00', 'Asia/Kuala_Lumpur'));
        Topics::ingest($this->brand, null, [['title' => 'Topik lewat', 'language' => 'ms']], 'ai');
        $this->assertSame(['skipped'], array_values(Scheduling::dispatch()));
        $this->assertStringContainsString('not backfilled', DB::table('schedule_occurrences')->where('state', 'skipped')->value('reason'));
        $this->assertSame('available', DB::table('topic_candidates')->where('title', 'Topik lewat')->value('state'));
    }

    public function test_mode_gates_owner_changes_pinning_and_revocation(): void
    {
        $this->travelTo(Carbon::parse('2027-01-06 05:00', 'Asia/Kuala_Lumpur'));
        $account = $this->connectedAccount($this->brand, $this->owner->id);
        $target = ['id' => 't', 'account_id' => $account, 'profile_id' => null];
        $this->assertSame('draft', Scheduling::deliveryGate($this->brand, 'draft', $target)[1]);
        $this->assertSame('awaiting_review', Scheduling::deliveryGate($this->brand, 'automatic', $target)[1], 'automatic delivery switch is off');
        config(['studio.scheduling.automatic_delivery' => true]);
        $this->assertSame('awaiting_review', Scheduling::deliveryGate($this->brand, 'automatic', $target)[1], 'missing scope');
        DB::table('account_connections')->where('account_id', $account)->update(['channel_id' => DB::table('social_accounts')->find($account)->external_id, 'scopes' => json_encode([config('studio.publishing.youtube.scopes')[0]])]);
        $this->assertSame('queued', Scheduling::deliveryGate($this->brand, 'automatic', $target)[1]);
        config(['studio.outbound_paused' => true]);
        $this->assertSame('awaiting_review', Scheduling::deliveryGate($this->brand, 'automatic', $target)[1]);
        $this->assertSame('export', Scheduling::deliveryGate($this->brand, 'automatic', ['id' => 't', 'account_id' => null, 'profile_id' => 'p'])[0], 'manual connections never dispatch');

        [$schedule] = $this->example();
        $this->topics();
        Scheduling::materialize(DB::table('template_schedules')->sole());
        $first = DB::table('schedule_occurrences')->orderBy('publish_at')->first();
        $url = "/v1/occurrences/$first->id";
        $this->patchJson($url, ['brand_id' => $this->brand->id, 'action' => 'skip', 'version' => 9])->assertConflict();
        $moved = $this->patchJson($url, ['brand_id' => $this->brand->id, 'action' => 'reschedule', 'version' => 1, 'publish_at' => '2027-01-06T05:30:00Z'])->assertOk()->json();
        $this->assertSame('rescheduled', DB::table('schedule_occurrences')->find($first->id)->state, 'history is kept');
        $this->assertStringStartsWith('Rescheduled from', $moved['notice']);
        $this->patchJson("/v1/occurrences/{$moved['id']}", ['brand_id' => $this->brand->id, 'action' => 'cancel', 'version' => 1])->assertOk()->assertJsonPath('state', 'cancelled');
        $this->patchJson($url, ['brand_id' => $this->brand->id, 'action' => 'skip', 'version' => 2])->assertConflict();
        $this->patchJson($url, ['brand_id' => (string) Str::uuid(), 'action' => 'skip', 'version' => 2])->assertNotFound();

        // Pause and resume with optimistic locking.
        $patch = "/v1/schedules/{$schedule['id']}";
        $this->patchJson($patch, ['brand_id' => $this->brand->id, 'action' => 'pause', 'version' => 1, 'reason' => 'Holiday'])->assertOk()->assertJsonPath('state', 'paused');
        $this->patchJson($patch, ['brand_id' => $this->brand->id, 'action' => 'resume', 'version' => 1])->assertConflict();
        $this->travelTo(Carbon::parse('2027-01-06 06:00', 'Asia/Kuala_Lumpur'));
        $this->assertContains('held', Scheduling::dispatch());
        $this->assertSame('Holiday', DB::table('schedule_occurrences')->where('state', 'held')->value('reason'));
        $this->patchJson($patch, ['brand_id' => $this->brand->id, 'action' => 'resume', 'version' => 2])->assertOk()->assertJsonPath('state', 'active');

        // A newer approved revision does not move the schedule; it stays pinned.
        $newer = DB::table('reference_templates')->find($this->template['revision']);
        DB::table('template_families')->where('id', $this->template['family'])->update(['approved_id' => (string) Str::uuid()]);
        $this->assertSame($newer->id, DB::table('template_schedules')->sole()->revision_id);
        $this->assertContains('reserved', Scheduling::dispatch());

        // Revoking the source pauses the schedule and cancels pending work.
        $this->deleteJson("/v1/research/{$this->template['source']}", ['brand_id' => $this->brand->id])->assertNoContent();
        $s = DB::table('template_schedules')->sole();
        $this->assertSame(['paused', 'Source permission was revoked or expired.'], [$s->state, $s->pause_reason]);
        $this->assertSame(0, DB::table('schedule_occurrences')->whereIn('state', ['pending', 'held', 'reserved'])->count());
        $this->assertSame(0, DB::table('topic_candidates')->where('state', 'reserved')->count());
        $this->assertSame(['rescheduled', 'cancelled'], [DB::table('schedule_occurrences')->find($first->id)->state, DB::table('schedule_occurrences')->find($moved['id'])->state]);
        $this->patchJson($patch, ['brand_id' => $this->brand->id, 'action' => 'resume', 'version' => DB::table('template_schedules')->sole()->version])->assertStatus(409);
    }

    public function test_multiple_accounts_weekly_limit_planner_and_local_utc_preview_across_clock_changes(): void
    {
        $this->travelTo(Carbon::parse('2027-01-04 05:00', 'Asia/Kuala_Lumpur'));
        $url = "/v1/templates/{$this->template['revision']}/schedules";
        $base = ['brand_id' => $this->brand->id, 'timezone' => 'Asia/Kuala_Lumpur', 'generate_at' => '06:00', 'publish_slots' => ['12:00'], 'weekdays' => range(1, 7), 'daily_count' => 1, 'mode' => 'review',
            'topic_policy' => ['manual_first' => false, 'kinds' => ['owner', 'ai']]];

        // Two independently managed accounts on two schedules, plus a foreign brand's account.
        $first = $this->connectedAccount($this->brand, $this->owner->id);
        $second = $this->connectedAccount($this->brand, $this->owner->id, 'tiktok');
        $global = (array) $this->brand;
        DB::table('brands')->insert([...array_intersect_key($global, array_flip(['workspace_id', 'market', 'locale', 'timezone'])), 'id' => $otherBrand = (string) Str::uuid(), 'name' => 'Other']);
        $foreign = $this->connectedAccount(DB::table('brands')->find($otherBrand), $this->owner->id);
        $this->postJson($url, ['name' => 'Foreign', 'targets' => [['account_id' => $foreign]]] + $base)->assertNotFound();
        $a = $this->postJson($url, ['name' => 'Channel A', 'targets' => [['account_id' => $first], ['profile_id' => $this->manualProfile($this->brand, 'instagram')]]] + $base)->assertCreated()->json();
        $b = $this->postJson($url, ['name' => 'Channel B', 'targets' => [['account_id' => $second]]] + $base)->assertCreated()->json();
        $this->assertSame(['local_script', null], [$a['planner']['kind'], $a['weekly_count']], 'default planner is the local script writer');
        foreach (['ia', 'ib', 'ic'] as $title) {
            Topics::ingest($this->brand, null, [['title' => "Topik $title", 'language' => 'ms']], 'ai');
        }
        DB::table('social_accounts')->where('id', $first)->update(['state' => 'disconnected']);
        DB::table('template_schedules')->eachById(fn ($s) => Scheduling::materialize($s, now(), 1));
        $this->travelTo(Carbon::parse('2027-01-04 06:00', 'Asia/Kuala_Lumpur'));
        $this->assertSame(['reserved', 'reserved'], array_values(Scheduling::dispatch()));
        $byTarget = DB::table('occurrence_deliveries as d')->join('schedule_targets as t', 't.id', '=', 'd.target_id')->get(['t.schedule_id', 't.account_id', 't.profile_id', 'd.state']);
        $this->assertCount(3, $byTarget, 'each schedule gets intents for its own destinations only');
        $this->assertSame('blocked', $byTarget->firstWhere('account_id', $first)->state, 'disconnected account A blocks only its own delivery');
        $this->assertSame('awaiting_review', $byTarget->firstWhere('account_id', $second)->state, 'account B is unaffected');
        $this->assertSame('export_ready', $byTarget->whereNotNull('profile_id')->first()->state);
        $this->assertSame(collect([$a['id'] => 2, $b['id'] => 1])->sortKeys()->all(), $byTarget->countBy('schedule_id')->sortKeys()->all());

        // Weekly limit counts from Monday of each local ISO week; preview shows local and UTC times.
        $limited = $this->postJson($url, ['name' => 'Weekly', 'publish_slots' => ['12:00', '20:00'], 'daily_count' => 2, 'weekly_count' => 3, 'targets' => [['account_id' => $second]]] + $base)->assertCreated()->json();
        $this->assertSame(3, $limited['weekly_count']);
        $this->postJson($url, ['name' => 'Too many', 'weekly_count' => 0, 'targets' => [['account_id' => $second]]] + $base)->assertJsonValidationErrors('weekly_count');
        $week = collect($this->getJson("/v1/schedules/{$limited['id']}/preview?brand_id={$this->brand->id}&from=2027-01-06&days=7")->assertOk()->json('slots'));
        $this->assertCount(14, $week, 'every slot is listed, including skipped ones');
        $this->assertSame([['2027-01-11', '12:00', '2027-01-11T04:00:00Z'], ['2027-01-11', '20:00', '2027-01-11T12:00:00Z'], ['2027-01-12', '12:00', '2027-01-12T04:00:00Z']],
            $week->where('skipped', false)->map(fn ($s) => [$s['local_date'], $s['local'], $s['publish_at']])->values()->all(), 'Mon and Tue of the first week used the limit');
        $this->assertSame(['Weekly limit of 3 releases reached.'], $week->where('skipped', true)->pluck('notice')->unique()->values()->all());
        $this->assertSame(3, Scheduling::materialize(DB::table('template_schedules')->find($limited['id']), now(), 7), 'Mon 2 + Tue 1 this week; the rest exceed the limit');

        // Without an explicit start date the preview lists only releases that are still ahead.
        $this->travelTo(Carbon::parse('2027-01-04 13:00', 'Asia/Kuala_Lumpur'));
        $ahead = $this->getJson("/v1/schedules/{$a['id']}/preview?brand_id={$this->brand->id}&days=2")->assertOk()->json('slots');
        $this->assertSame([['2027-01-05', '12:00']], array_map(fn ($s) => [$s['local_date'], $s['local']], $ahead), "today's 12:00 has passed");
        $this->travelTo(Carbon::parse('2027-01-04 06:00', 'Asia/Kuala_Lumpur'));

        // Clock changes: a nonexistent wall time is skipped with notice; a repeated one is used once (first instant).
        $london = $this->postJson($url, ['name' => 'London', 'timezone' => 'Europe/London', 'generate_at' => '00:30', 'publish_slots' => ['01:30'], 'targets' => [['account_id' => $second]]] + $base)->assertCreated()->json();
        $preview = fn (string $from, int $days) => collect($this->getJson("/v1/schedules/{$london['id']}/preview?brand_id={$this->brand->id}&from=$from&days=$days")->assertOk()->json('slots'))->keyBy('local_date');
        $spring = $preview('2027-03-27', 3);
        $this->assertSame(['2027-03-27T01:30:00Z', null, '2027-03-29T00:30:00Z'], $spring->pluck('publish_at')->values()->all());
        $this->assertTrue($spring['2027-03-28']['skipped']);
        $this->assertStringContainsString('does not exist on 2027-03-28 in Europe/London', $spring['2027-03-28']['notice']);
        $autumn = $preview('2027-10-30', 3);
        $this->assertSame(['2027-10-30T00:30:00Z', '2027-10-31T00:30:00Z', '2027-11-01T01:30:00Z'], $autumn->pluck('publish_at')->values()->all(), 'BST, first of the repeated hour, then GMT');
        $this->assertStringContainsString('first one is used', $autumn['2027-10-31']['notice']);
        $this->assertSame(['01:30'], $autumn->pluck('local')->unique()->values()->all());

        // Drag-free rescheduling takes a wall time in the schedule's zone with the same clock-change rules.
        Scheduling::materialize(DB::table('template_schedules')->find($london['id']), now(), 2);
        $slot = DB::table('schedule_occurrences')->where('schedule_id', $london['id'])->orderBy('publish_at')->first();
        $move = fn (string $local) => $this->patchJson("/v1/occurrences/$slot->id", ['brand_id' => $this->brand->id, 'action' => 'reschedule', 'version' => $slot->version, 'publish_local' => $local]);
        $move('2027-03-28T01:30')->assertJsonValidationErrors(['publish_local' => 'does not exist']);
        $move('28/03/2027 01:30')->assertJsonValidationErrors('publish_local');
        $this->assertSame('2027-10-31T00:30:00Z', Carbon::parse($move('2027-10-31T01:30')->assertOk()->json('publish_at'))->toIso8601ZuluString(), 'first of the repeated hour');
        $this->assertSame('rescheduled', DB::table('schedule_occurrences')->find($slot->id)->state);

        // A planner profile must belong to the brand; a non-local planner holds the slot with a visible reason.
        $this->postJson($url, ['name' => 'Codex', 'planner' => ['kind' => 'codex', 'profile_id' => (string) Str::uuid()], 'targets' => [['account_id' => $second]]] + $base)->assertNotFound();
        $codex = (string) Str::uuid();
        DB::table('studio_connections')->insert(['id' => $codex, 'brand_id' => $this->brand->id, 'platform' => 'codex', 'label' => 'Codex', 'created_at' => now(), 'updated_at' => now()]);
        $planned = $this->postJson($url, ['name' => 'Codex', 'generate_at' => '07:00', 'publish_slots' => ['13:00'], 'planner' => ['kind' => 'codex', 'profile_id' => $codex], 'targets' => [['account_id' => $second]]] + $base)->assertCreated()->json();
        Scheduling::materialize(DB::table('template_schedules')->find($planned['id']), now(), 1);
        $this->travelTo(Carbon::parse('2027-01-04 07:00', 'Asia/Kuala_Lumpur'));
        Scheduling::dispatch();
        $held = DB::table('schedule_occurrences')->where('schedule_id', $planned['id'])->sole();
        $this->assertSame(['held', 'The selected planner cannot write scheduled episodes yet. Switch this schedule to the local script writer.'], [$held->state, $held->reason]);
        $this->assertSame(['kind' => 'codex', 'profile_id' => $codex], json_decode($held->snapshot, true)['planner']);
        $this->assertNull($held->topic_id, 'a held slot reserves no topic');
    }

    public function test_failed_dispatch_retries_without_duplicate_reservations(): void
    {
        $this->travelTo(Carbon::parse('2027-01-06 06:01', 'Asia/Kuala_Lumpur'));
        $this->example();
        $this->topics();
        Scheduling::materialize(DB::table('template_schedules')->sole(), now(), 1);
        DB::statement("CREATE TRIGGER interrupt BEFORE INSERT ON occurrence_deliveries BEGIN SELECT RAISE(ABORT, 'interrupted'); END");
        try {
            Scheduling::dispatch();
            $this->fail('Missing failure');
        } catch (QueryException $e) {
            $this->assertStringContainsString('interrupted', $e->getMessage());
        }
        DB::statement('DROP TRIGGER interrupt');
        $this->assertDatabaseMissing('schedule_occurrences', ['state' => 'claimed']);
        $this->assertDatabaseMissing('topic_candidates', ['state' => 'reserved']);
        // One poisoned slot raises, but the other due slot is still reserved.
        [$poisoned, $healthy] = DB::table('schedule_occurrences')->where('due_at', '<=', now())->orderBy('id')->pluck('id')->all();
        DB::statement("CREATE TRIGGER poison BEFORE INSERT ON occurrence_deliveries WHEN NEW.occurrence_id = '$poisoned' BEGIN SELECT RAISE(ABORT, 'poisoned'); END");
        try {
            Scheduling::dispatch();
            $this->fail('Missing failure');
        } catch (QueryException $e) {
            $this->assertStringContainsString('poisoned', $e->getMessage());
        }
        DB::statement('DROP TRIGGER poison');
        $this->assertSame(['reserved', 'pending'], [DB::table('schedule_occurrences')->find($healthy)->state, DB::table('schedule_occurrences')->find($poisoned)->state]);
        $this->assertCount(1, Scheduling::dispatch());
        $this->assertDatabaseCount('occurrence_deliveries', 6);
        $this->get('/calendar')->assertOk()->assertInertia(fn ($page) => $page->has('calendar.slots', 2)->has('calendar.slots.0.deliveries', 3)->where('calendar.slots.0.snapshot.revision_id', $this->template['revision']));
    }
}
