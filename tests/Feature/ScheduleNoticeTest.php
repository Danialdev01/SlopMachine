<?php

namespace Tests\Feature;

use App\Mail\ScheduleFailureNotice;
use App\Services\OwnerProvisioner;
use App\Services\Scheduling;
use App\Services\Scheduling\Notices;
use App\Services\Spend;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Mail;
use Illuminate\Support\Str;
use Tests\TestCase;

/** Failure notification settings and the studio activity feed (Plan 2 section 8). */
class ScheduleNoticeTest extends TestCase
{
    use PlanFixture, RefreshDatabase;

    private object $brand;

    private object $owner;

    private string $revision;

    protected function setUp(): void
    {
        parent::setUp();
        $this->withoutVite();
        $this->owner = OwnerProvisioner::create('Owner', 'owner@example.test', 'fixture-password');
        $this->actingAs($this->owner);
        $this->brand = DB::table('brands')->sole();
        $this->revision = $this->approvedRevision($this->brand, $this->owner->id, 'ms')['revision'];
        $this->travelTo(Carbon::parse('2027-01-06 05:00', 'UTC'));
    }

    private function schedule(array $extra = []): array
    {
        return $this->postJson("/v1/templates/$this->revision/schedules", $extra + ['brand_id' => $this->brand->id, 'name' => 'Science', 'timezone' => 'UTC', 'generate_at' => '06:00',
            'publish_slots' => ['12:00'], 'weekdays' => range(1, 7), 'daily_count' => 1, 'mode' => 'review', 'targets' => [['profile_id' => $this->manualProfile($this->brand, 'tiktok')]]])->assertCreated()->json();
    }

    private function feed(): array
    {
        return Notices::feed($this->brand);
    }

    public function test_setting_is_saved_validated_and_versioned(): void
    {
        $url = "/v1/templates/$this->revision/schedules";
        $schedule = $this->schedule();
        $this->assertSame(['in_app' => true, 'email' => null], $schedule['notifications'], 'on by default, no email');
        $base = ['brand_id' => $this->brand->id, 'name' => 'x', 'timezone' => 'UTC', 'generate_at' => '06:00', 'publish_slots' => ['12:00'], 'weekdays' => [1], 'daily_count' => 1, 'mode' => 'review', 'targets' => [['profile_id' => $this->manualProfile($this->brand, 'tiktok')]]];
        $this->postJson($url, $base + ['notifications' => ['email' => 'not-an-address']])->assertJsonValidationErrors('notifications.email');
        $this->postJson($url, $base + ['notifications' => ['sms' => true]])->assertJsonValidationErrors('notifications');

        Scheduling::materialize(DB::table('template_schedules')->sole());
        $slots = DB::table('schedule_occurrences')->pluck('id')->sort()->values();
        $patch = "/v1/schedules/{$schedule['id']}";
        $body = ['brand_id' => $this->brand->id, 'action' => 'notify', 'notifications' => ['in_app' => false, 'email' => 'alerts@example.test']];
        $this->patchJson($patch, $body + ['version' => 9])->assertConflict();
        $this->patchJson($patch, ['brand_id' => $this->brand->id, 'action' => 'notify', 'version' => 1])->assertJsonValidationErrors('notifications');
        $this->patchJson($patch, ['brand_id' => (string) Str::uuid()] + $body + ['version' => 1])->assertNotFound();
        $saved = $this->patchJson($patch, $body + ['version' => 1])->assertOk()->json();
        $this->assertSame([2, ['in_app' => false, 'email' => 'alerts@example.test']], [$saved['version'], $saved['notifications']]);
        $this->assertEquals($slots, DB::table('schedule_occurrences')->pluck('id')->sort()->values(), 'a notification change rebuilds nothing');
        $this->assertDatabaseHas('studio_events', ['action' => 'schedule.notify']);
        $this->get('/calendar')->assertOk()->assertInertia(fn ($page) => $page->where('calendar.schedules.0.notifications.email', 'alerts@example.test')->where('calendar.emailEnabled', false));
    }

    public function test_feed_records_each_failure_once_and_shows_pause_reasons(): void
    {
        $schedule = $this->schedule();
        Scheduling::materialize(DB::table('template_schedules')->sole(), now(), 1);
        Spend::setControls($this->brand->workspace_id, ['spending_frozen' => true]);
        $this->travelTo(Carbon::parse('2027-01-06 06:00', 'UTC'));
        Scheduling::dispatch();
        $version = DB::table('schedule_occurrences')->value('version');
        Scheduling::dispatch();
        Scheduling::dispatch();
        $this->assertSame($version, DB::table('schedule_occurrences')->value('version'), 'an unchanged hold keeps its version');
        $this->assertCount(1, $this->feed(), 'one notice per occurrence and reason');
        $this->assertSame(['held', 'Spending is frozen. Unfreeze to continue.', 'Science'], [$this->feed()[0]['kind'], $this->feed()[0]['reason'], $this->feed()[0]['schedule']]);
        $this->assertSame(DB::table('schedule_occurrences')->value('id'), $this->feed()[0]['occurrence']);

        // A new reason on the same slot is a new entry; the list is newest first.
        Spend::setControls($this->brand->workspace_id, ['spending_frozen' => false]);
        Scheduling::dispatch();
        $this->assertSame(['Topic queue is empty. Add or approve a topic.', 'Spending is frozen. Unfreeze to continue.'], array_column($this->feed(), 'reason'));

        $this->patchJson("/v1/schedules/{$schedule['id']}", ['brand_id' => $this->brand->id, 'action' => 'pause', 'version' => 1, 'reason' => 'Holiday'])->assertOk();
        $this->assertSame(['paused', 'Holiday', 'Science', null], [$this->feed()[0]['kind'], $this->feed()[0]['reason'], $this->feed()[0]['schedule'], $this->feed()[0]['occurrence']]);

        $this->travelTo(Carbon::parse('2027-01-06 12:00', 'UTC'));
        Scheduling::dispatch();
        $this->assertSame('missed', $this->feed()[0]['kind']);
        $this->get('/calendar')->assertOk()->assertInertia(fn ($page) => $page->has('calendar.activity', 4)->where('calendar.activity.0.kind', 'missed'));

        // Another brand of the same workspace sees none of it.
        DB::table('brands')->insert([...array_intersect_key((array) $this->brand, array_flip(['workspace_id', 'market', 'locale', 'timezone'])), 'id' => $other = (string) Str::uuid(), 'name' => 'Other']);
        $this->assertSame([], Notices::feed(DB::table('brands')->find($other)));
    }

    public function test_channels_are_honoured_and_email_stays_off_by_default(): void
    {
        Mail::fake();
        $this->schedule(['name' => 'Muted', 'notifications' => ['in_app' => false]]);
        $this->schedule(['name' => 'Mailed', 'notifications' => ['in_app' => true, 'email' => 'alerts@example.test']]);
        DB::table('template_schedules')->eachById(fn ($s) => Scheduling::materialize($s, now(), 3));
        $this->travelTo(Carbon::parse('2027-01-06 06:00', 'UTC'));
        Scheduling::dispatch();
        $this->assertSame(['Mailed'], array_column($this->feed(), 'schedule'), 'a muted schedule records nothing');
        Mail::assertNothingSent();

        config(['studio.scheduling.failure_email' => true, 'studio.outbound_paused' => true]);
        $this->travelTo(Carbon::parse('2027-01-07 06:00', 'UTC'));
        Scheduling::dispatch();
        Mail::assertNothingSent();

        config(['studio.outbound_paused' => false]);
        $this->travelTo(Carbon::parse('2027-01-08 06:00', 'UTC'));
        Scheduling::dispatch();
        // Two new failures today (yesterday's missed release, today's empty queue), one email each.
        Mail::assertSentCount(2);
        Scheduling::dispatch();
        Mail::assertSent(ScheduleFailureNotice::class, fn ($mail) => $mail->hasTo('alerts@example.test') && $mail->schedule === 'Mailed');
        Mail::assertSentCount(2);
    }
}
