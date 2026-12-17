<?php

namespace Tests\Browser;

use App\Models\User;
use App\Services\Metrics;
use App\Services\OwnerProvisioner;
use App\Services\Publishing\EpisodeDelivery;
use App\Services\Scheduling;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Tests\Feature\EpisodeDeliveryFixture;
use Tests\TestCase;

/**
 * Seeds the disposable database used by tests/Browser/delivery.mjs with the section 8 example:
 * two masters and six delivery intents, three days in the past. Not part of the test suite; the
 * browser script runs it with its own database and storage path and refuses anything else.
 */
final class DeliverySeed extends TestCase
{
    use EpisodeDeliveryFixture, \Tests\Feature\RevisionApprovalFixture;

    /** Originality review and a stand-in full sample for version B, as the owner's editor would leave them. */
    public function test_sample(): void
    {
        $this->assertSame(getenv('DB_DATABASE'), DB::connection()->getDatabaseName());
        $this->withoutVite();
        $this->actingAs(User::sole());
        $brand = DB::table('brands')->sole();
        $candidate = DB::table('template_recommendations')->whereNotNull('candidate_revision_id')->sole()->candidate_revision_id;
        $this->clearOriginality($brand, $candidate);
        $this->fullSample($brand, $candidate);
    }

    public function test_seed(): void
    {
        $this->assertNotSame('', (string) getenv('DELIVERY_SEED'), 'Only tests/Browser/delivery.mjs runs this.');
        $this->assertSame(getenv('DB_DATABASE'), DB::connection()->getDatabaseName());
        $this->assertSame(0, DB::table('users')->count());
        $this->withoutVite();
        $this->day = Carbon::now('Asia/Kuala_Lumpur')->subDays(3)->toDateString();
        $this->travelTo(Carbon::parse($this->day.' 05:00', 'Asia/Kuala_Lumpur'));
        $this->owner = OwnerProvisioner::create('Studio Owner', 'test@example.test', (string) getenv('BROWSER_PASSWORD'));
        $this->actingAs($this->owner);
        $this->brand = DB::table('brands')->sole();
        $this->template = $this->approvedRevision($this->brand, $this->owner->id, 'ms');
        $this->youtube = $this->authorizedYouTube();
        foreach (['tiktok', 'instagram'] as $platform) {
            $this->profiles[$platform] = $this->manualProfile($this->brand, $platform);
        }
        $this->example();
        foreach ([0, 1] as $slot) {
            foreach (['tiktok', 'instagram'] as $platform) {
                $d = $this->intent($platform, $slot);
                EpisodeDelivery::approve($this->brand, $d->id, $this->digest($d));
                EpisodeDelivery::package($this->brand, $d->id);
            }
        }
        $youtube = $this->intent('youtube');
        EpisodeDelivery::approve($this->brand, $youtube->id, $this->digest($youtube));
        EpisodeDelivery::simulate($this->brand, $youtube->id);
        $this->travelBack();
        $published = fn (int $hour) => Carbon::parse($this->day.' '.$hour.':00', 'Asia/Kuala_Lumpur')->utc();
        Metrics::recordDelivery($this->brand, $youtube->id, ['published_at' => $published(12)->toIso8601ZuluString(), 'observed_at' => $published(12)->addDays(2)->toIso8601ZuluString(),
            'metrics' => ['views' => 999999, 'likes' => 5000, 'completion_bp' => 9000]], 'simulated', $this->owner->id, (string) Str::uuid());
        Metrics::recordDelivery($this->brand, $this->intent('instagram', 1)->id, ['published_at' => $published(20)->toIso8601ZuluString(), 'observed_at' => $published(20)->addDays(2)->toIso8601ZuluString(),
            'provenance' => 'Instagram insights, owner checked', 'metrics' => ['views' => 300, 'likes' => 12, 'completion_bp' => 2200]], 'owner_reported', $this->owner->id, (string) Str::uuid());
        // Future occurrences for paired assignment.
        Scheduling::materialize(DB::table('template_schedules')->find($this->schedule), now(), 6);
        file_put_contents(storage_path('seed.json'), json_encode(['revision' => $this->template['revision']]));
    }
}
