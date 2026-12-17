<?php

namespace Tests\Feature;

use App\Services\OwnerProvisioner;
use App\Services\PlanAssets;
use App\Services\Production\Episodes;
use App\Services\Publishing\Destinations;
use App\Services\Publishing\EpisodeDelivery;
use App\Services\Scheduling;
use App\Services\Topics;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Storage;

/**
 * The section 8 example: one approved Malay revision, a review-mode schedule at 12:00 and 20:00
 * Asia/Kuala_Lumpur to YouTube MY (API account), TikTok MY and Instagram MY (manual profiles).
 * Dispatch reserves two topics and six delivery intents. Episodes are produced through
 * Episodes::produce; the HyperFrames render itself (verified in PLAN2-17..21) is replaced by a
 * small ffmpeg master and cover stored through PlanAssets, so the master digest is real.
 */
trait EpisodeDeliveryFixture
{
    use PlanFixture;

    protected object $brand;

    protected object $owner;

    protected array $template;

    protected string $youtube;

    protected array $profiles = [];

    protected string $schedule;

    /** Local date of the example. The browser seed moves it into the recent past. */
    protected string $day = '2027-01-06';

    protected function setUpExample(): void
    {
        $this->withoutVite();
        $disk = Storage::fake('delivery-'.getmypid());
        Storage::set('local', $disk);
        $this->beforeApplicationDestroyed(fn () => $disk->deleteDirectory(''));
        $this->owner = OwnerProvisioner::create('Owner', 'owner@example.test', 'fixture-password');
        $this->actingAs($this->owner);
        $this->brand = DB::table('brands')->sole();
        $this->travelTo(Carbon::parse($this->day.' 05:00', 'Asia/Kuala_Lumpur'));
        $this->template = $this->approvedRevision($this->brand, $this->owner->id, 'ms');
        $this->youtube = $this->authorizedYouTube();
        foreach (['tiktok', 'instagram'] as $platform) {
            $this->profiles[$platform] = $this->manualProfile($this->brand, $platform);
        }
    }

    /** A connected YouTube account whose active grant controls the same channel with the upload scope. */
    protected function authorizedYouTube(): string
    {
        $id = $this->connectedAccount($this->brand, $this->owner->id);
        $channel = 'UC'.str_repeat('a', 22);
        DB::table('social_accounts')->where('id', $id)->update(['external_id' => $channel]);
        DB::table('account_connections')->where('account_id', $id)->update(['channel_id' => $channel, 'scopes' => json_encode(config('studio.publishing.youtube.scopes'))]);

        return $id;
    }

    /** Create the schedule, dispatch at 06:00 and produce both episodes with a stored master. */
    protected function example(array $targets = []): array
    {
        $targets = $targets ?: [['account_id' => $this->youtube], ['profile_id' => $this->profiles['tiktok']], ['profile_id' => $this->profiles['instagram']]];
        $this->schedule = Scheduling::create($this->brand, $this->owner->id, $this->template['revision'], ['name' => 'Malaysian Science Explainer',
            'timezone' => 'Asia/Kuala_Lumpur', 'generate_at' => '06:00', 'publish_slots' => ['12:00', '20:00'], 'weekdays' => range(1, 7),
            'daily_count' => 2, 'mode' => 'review', 'topic_policy' => ['manual_first' => false, 'kinds' => ['news']], 'targets' => $targets]);
        Scheduling::materialize(DB::table('template_schedules')->find($this->schedule), now(), 1);
        config(['studio.topics.hosts' => ['sains.example']]);
        $source = Topics::source($this->brand, 'news', 'Sains', 'https://sains.example/feed', 48, 'ms');
        foreach (['Kenapa ais terapung di air', 'Bagaimana pelangi terbentuk'] as $i => $title) {
            $topic = Topics::ingest($this->brand, $source, [['title' => $title, 'url' => 'https://sains.example/'.$i, 'language' => 'ms']])[0];
            DB::transaction(fn () => Topics::review($this->brand, $topic, true));
        }
        $this->travelTo(Carbon::parse($this->day.' 06:00', 'Asia/Kuala_Lumpur'));
        $this->assertSame(['reserved', 'reserved'], array_values(Scheduling::dispatch()));
        $episodes = [];
        foreach (DB::table('schedule_occurrences')->where('state', 'reserved')->orderBy('publish_at')->get() as $slot) {
            $episodes[] = $this->produce($slot);
        }

        return $episodes;
    }

    private function produce(object $slot): object
    {
        $snapshot = json_decode($slot->snapshot, true);
        DB::table('schedule_occurrences')->where('id', $slot->id)->update(['snapshot' => json_encode(['mode' => 'draft'] + $snapshot)]);
        $episode = Episodes::produce($this->brand, $slot->id);
        DB::table('schedule_occurrences')->where('id', $slot->id)->update(['snapshot' => $slot->snapshot]);
        $dir = sys_get_temp_dir().'/delivery-'.$slot->id;
        @mkdir($dir);
        $color = $slot->slot === 0 ? 'navy' : 'teal';
        exec('ffmpeg -v error -y -f lavfi -i color=c='.$color.':s=108x192:d=1 -c:v libx264 -pix_fmt yuv420p '.escapeshellarg("$dir/master.mp4").' 2>&1', $out, $code);
        $this->assertSame(0, $code, implode("\n", $out));
        exec('ffmpeg -v error -y -f lavfi -i color=c='.$color.':s=108x192 -frames:v 1 '.escapeshellarg("$dir/cover.png").' 2>&1', $out, $code);
        $this->assertSame(0, $code);
        $master = PlanAssets::store($this->brand, $episode->revision_id, "$dir/master.mp4");
        $cover = PlanAssets::store($this->brand, $episode->revision_id, "$dir/cover.png");
        DB::table('episodes')->where('id', $episode->id)->update(['state' => 'ready', 'master_id' => $master, 'cover_id' => $cover,
            'master_digest' => hash_file('sha256', "$dir/master.mp4"), 'qa' => json_encode(['qa' => true, 'profile' => 'master'])]);
        DB::table('schedule_occurrences')->where('id', $slot->id)->update(['state' => 'ready']);
        array_map('unlink', glob("$dir/*"));
        rmdir($dir);

        return DB::table('episodes')->find($episode->id);
    }

    protected function intent(string $platform, int $slot = 0): object
    {
        return DB::table('occurrence_deliveries as d')->join('schedule_targets as t', 't.id', '=', 'd.target_id')
            ->join('schedule_occurrences as o', 'o.id', '=', 'd.occurrence_id')->where('t.platform', $platform)->where('o.slot', $slot)
            ->select('d.*', 't.platform')->sole();
    }

    protected function digest(object $intent): string
    {
        $episode = DB::table('episodes')->where('occurrence_id', $intent->occurrence_id)->sole();
        $target = DB::table('schedule_targets')->find($intent->target_id);
        $meta = Destinations::metadata($target->platform, json_decode($episode->metadata, true)[$target->id]);

        return EpisodeDelivery::binding($episode, $target, $meta);
    }
}
