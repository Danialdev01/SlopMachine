<?php

namespace Tests\Feature;

use App\Services\OwnerProvisioner;
use App\Services\PlanAssets;
use App\Services\Production\Episodes;
use App\Services\Production\Subtitles;
use App\Services\Publishing\Destinations;
use App\Services\Publishing\EpisodeDelivery;
use App\Services\Scheduling;
use App\Services\Spend;
use App\Services\Storyboards;
use App\Services\Templates\Mapper;
use App\Services\Topics;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Storage;
use PHPUnit\Framework\Attributes\DataProvider;
use Symfony\Component\HttpKernel\Exception\HttpException;
use Tests\TestCase;
use ZipArchive;

/**
 * PLAN2-24: scheduled slot → reviewed topic → original script with alternative hooks → storyboard →
 * HyperFrames master → QA → per-destination metadata, handed off as a content project. The master
 * matrix renders offline with the pinned local worker (HYPERFRAMES_MATRIX=1).
 */
class EpisodeProductionTest extends TestCase
{
    use PlanFixture, RefreshDatabase;

    private object $brand;

    private int $user;

    private int $slots = 0;

    protected function setUp(): void
    {
        parent::setUp();
        $this->withoutVite();
        $disk = Storage::fake('episodes-'.getmypid());
        Storage::set('local', $disk);
        $this->beforeApplicationDestroyed(fn () => $disk->deleteDirectory(''));
        $owner = OwnerProvisioner::create('Studio', 'episodes@example.test', 'example-password');
        $this->actingAs($owner);
        $this->user = $owner->id;
        $this->brand = DB::table('brands')->sole();
        $this->travelTo(today()->setHour(7));
        config(['studio.topics.hosts' => ['stories.example']]);
    }

    /** An approved revision in the style and language, scheduled for one slot today with three manual destinations. */
    private function schedule(string $style, string $language, string $mode): string
    {
        $id = $this->approvedRevision($this->brand, $this->user, $language)['revision'];
        $revision = DB::table('reference_templates')->find($id);
        $spec = Mapper::fromRevision($revision, compact('style', 'language'));
        $spec['parameters']['duration_ms'] = [15000, 30000];
        $spec['beats'] = $language === 'ms' ? ['Perhatikan', 'Bandingkan', 'Ingat'] : ['Observe', 'Compare', 'Remember'];
        $json = json_encode($spec, JSON_THROW_ON_ERROR);
        DB::table('template_specs')->where('id', $id)->update(['spec' => $json, 'digest' => hash('sha256', $json)]);
        $n = ++$this->slots;
        $s = Scheduling::create($this->brand, $this->user, $id, ['name' => "Sample $n", 'timezone' => 'UTC', 'generate_at' => '06:00', 'publish_slots' => ['15:00'],
            'weekdays' => range(1, 7), 'daily_count' => 1, 'mode' => $mode,
            'targets' => array_map(fn ($p) => ['profile_id' => $this->manualProfile($this->brand, $p)], ['youtube', 'instagram', 'tiktok'])]);
        Scheduling::materialize(DB::table('template_schedules')->find($s), now(), 1);

        return $s;
    }

    /** A cited current-event topic the owner reviewed, reserved by the scheduler for a fresh slot. */
    private function slot(string $style, string $language, string $title, string $mode, ?Carbon $published = null): object
    {
        $s = $this->schedule($style, $language, $mode);
        $source = Topics::source($this->brand, 'news', 'Stories', 'https://stories.example/feed', 48, $language);
        $topic = Topics::ingest($this->brand, $source, [compact('title', 'language') + ['url' => 'https://stories.example/'.md5($title), 'published_at' => $published?->toIso8601String()]])[0];
        DB::transaction(fn () => Topics::review($this->brand, $topic, true));
        $this->assertSame(['reserved'], array_values(Scheduling::dispatch()));

        return DB::table('schedule_occurrences')->where('schedule_id', $s)->sole();
    }

    private function held(callable $produce): void
    {
        $projects = DB::table('content_projects')->count();
        try {
            $produce();
            $this->fail('Expected a hold');
        } catch (HttpException $e) {
            $this->assertSame(409, $e->getStatusCode());
        }
        $this->assertDatabaseCount('content_projects', $projects);
    }

    public function test_draft_handoff_is_idempotent_and_checks_frozen_spending_changed_inputs_and_permissions(): void
    {
        $slot = $this->slot('faceless', 'en', 'Folding a paper boat', 'draft');
        $check = fn () => $this->held(fn () => Episodes::produce($this->brand, $slot->id));
        Spend::setControls($this->brand->workspace_id, ['spending_frozen' => true]);
        $check();
        Spend::setControls($this->brand->workspace_id, ['spending_frozen' => false]);
        $snapshot = json_decode($slot->snapshot, true);
        DB::table('schedule_occurrences')->update(['snapshot' => json_encode(['digest' => str_repeat('0', 64)] + $snapshot)]);
        $check();
        DB::table('schedule_occurrences')->update(['snapshot' => $slot->snapshot]);
        config(['studio.topics.hosts' => []]);
        $check();
        $this->assertNull(Topics::reservedFor($this->brand, $slot->id), 'an unapproved citation releases the reservation');
        $this->assertDatabaseHas('topic_candidates', ['title' => 'Folding a paper boat', 'state' => 'available', 'release_count' => 1,
            'release_reason' => 'The topic needs review before production.']);
        // Once the host is approved again the slot re-reserves under its pinned policy and hands off once.
        config(['studio.topics.hosts' => ['stories.example']]);
        $e = Episodes::produce($this->brand, $slot->id);
        $this->assertSame('Folding a paper boat', DB::table('topic_candidates')->find($e->topic_id)->title);
        $vtt = file_get_contents(PlanAssets::path($this->brand, $e->subtitle_id));
        $replay = Episodes::produce($this->brand, $slot->id);
        $this->assertSame([$e->id, $e->subtitle_id], [$replay->id, $replay->subtitle_id]);
        $this->assertSame($vtt, file_get_contents(PlanAssets::path($this->brand, $replay->subtitle_id)));
        $this->assertSame(1, DB::table('plan_assets')->where('mime', 'text/vtt')->count());
        $this->assertSame('draft', $e->state);
        $this->assertNull($e->master_id);
        $this->assertDatabaseCount('content_projects', 1);
        $this->assertDatabaseCount('plan_render_attempts', 0);
        $this->assertDatabaseCount('publications', 0);
        $this->assertEpisode($e, 'Folding a paper boat');
        $this->assertSame('Draft only', json_decode($e->qa, true)['reason']);
    }

    public function test_review_separates_checked_facts_from_invented_details(): void
    {
        $cited = json_decode(Episodes::produce($this->brand, $this->slot('faceless', 'en', 'Folding a paper boat', 'draft')->id)->review, true);
        $this->assertSame([['text' => 'Folding a paper boat', 'source' => 'https://stories.example/'.md5('Folding a paper boat')]], $cited['honesty']['facts']);
        $this->assertSame([[], [], 'sourced'], [$cited['honesty']['invented'], $cited['checks'], $cited['honesty']['kind']]);
        $this->assertNotEmpty($cited['honesty']['storytelling']);

        $s = $this->schedule('generative', 'en', 'draft');
        $this->postJson('/v1/topics', ['brand_id' => $this->brand->id, 'title' => 'A kettle that dreams', 'language' => 'en', 'invented' => ['The kettle talks']])->assertCreated();
        $this->assertSame(['The kettle talks'], json_decode(DB::table('topic_candidates')->where('title', 'A kettle that dreams')->value('invented'), true));
        Scheduling::dispatch();
        $episode = Episodes::produce($this->brand, DB::table('schedule_occurrences')->where('schedule_id', $s)->sole()->id);
        $review = json_decode($episode->review, true);
        $this->assertSame(['imagined', ['The kettle talks']], [$review['honesty']['kind'], $review['honesty']['invented']]);
        $this->assertContains('frame_imagined', array_column($review['checks'], 'code'));
        foreach (json_decode($episode->metadata, true) as $target) {
            $this->assertStringEndsWith('This story includes invented details.', $target['description']);
        }
        $this->get('/calendar')->assertInertia(fn ($page) => $page->where('calendar.slots', fn ($slots) => collect($slots)->pluck('episode.honesty.kind')->filter()->sort()->values()->all() === ['imagined', 'sourced']));
    }

    public function test_empty_queue_and_unreviewed_claims_hold_the_slot_for_owner_input(): void
    {
        $s = $this->schedule('faceless', 'ms', 'draft');
        // An unreviewed current-event claim is not eligible, so the queue is effectively empty.
        Topics::ingest($this->brand, Topics::source($this->brand, 'news', 'More', 'https://stories.example/more', 48, 'ms'), [['title' => 'Jambatan ditutup untuk dibaiki', 'url' => 'https://stories.example/bridge']]);
        $this->assertSame(['held'], array_values(Scheduling::dispatch()));
        $this->assertDatabaseHas('schedule_occurrences', ['schedule_id' => $s, 'state' => 'held', 'reason' => 'Topic queue is empty. Add or approve a topic.', 'topic_id' => null]);
        $this->assertDatabaseHas('topic_candidates', ['title' => 'Jambatan ditutup untuk dibaiki', 'state' => 'available', 'reserved_for' => null]);
        $this->assertDatabaseCount('episodes', 0);
        $this->assertDatabaseCount('content_projects', 0);
    }

    public function test_a_story_that_goes_stale_after_reservation_is_released_expired_and_not_produced(): void
    {
        $slot = $this->slot('faceless', 'ms', 'Air pasang', 'draft', now()->subHours(47));
        $this->travel(2)->hours();
        $this->held(fn () => Episodes::produce($this->brand, $slot->id));
        $this->assertDatabaseHas('topic_candidates', ['title' => 'Air pasang', 'state' => 'expired', 'reserved_for' => null, 'release_reason' => 'The story went stale before production.']);
        $this->assertDatabaseCount('episodes', 0);
        // A fresh reviewed topic in the slot's language is picked up on the next attempt.
        $fresh = Topics::ingest($this->brand, null, [['title' => 'Pasir pantai', 'language' => 'ms']], 'owner')[0];
        $episode = Episodes::produce($this->brand, $slot->id);
        $this->assertSame($fresh, $episode->topic_id);
        $this->assertSame([], json_decode($episode->review, true)['citations']);
    }

    public function test_a_topic_too_long_for_the_hook_window_is_refused_before_rendering(): void
    {
        $slot = $this->slot('faceless', 'en', 'Comparing every single kind of folded paper boat', 'review');
        config(['hyperframes.enabled' => true]);
        $this->held(fn () => Episodes::produce($this->brand, $slot->id));
        $this->assertDatabaseCount('plan_render_attempts', 0);
        $this->assertDatabaseCount('episodes', 0);
        $this->assertDatabaseHas('topic_candidates', ['id' => $slot->topic_id, 'state' => 'reserved']);
    }

    private function assertEpisode(object $e, string $title): void
    {
        $review = json_decode($e->review, true);
        $script = json_decode($e->script, true);
        // Source review: every claim reviewed and linked to its dated citation.
        $this->assertSame($title, $review['claims'][0]['text']);
        $this->assertTrue($review['claims'][0]['reviewed']);
        $this->assertSame(1, $review['claims'][0]['citation']);
        $this->assertSame('https://stories.example/'.md5($title), $review['citations'][0]['url']);
        $this->assertNotEmpty($review['citations'][0]['retrieved_at']);
        $this->assertTrue($review['original']);
        $this->assertSame(DB::table('template_specs')->find($e->revision_id)->digest, $review['revision_digest']);
        // Asset provenance: font and composition by hash with licence, generated narration, no music or external media.
        $this->assertSame(['font_default', $e->style === 'flat_cartoon' ? 'guide01' : $e->style, 'narration', 'music', 'subtitles'], array_column($review['provenance'], 'id'));
        $this->assertSame(['OFL-1.1', 'studio-original', 'generated-locally', 'none', 'studio-original'], array_column($review['provenance'], 'license'));
        $this->assertSame(array_column($review['assets'], 'sha256'), array_slice(array_column($review['provenance'], 'sha256'), 0, 2));
        $this->assertCount(2, array_filter(array_column($review['assets'], 'sha256'), fn ($h) => preg_match('/^[0-9a-f]{64}$/', $h)));
        // Alternative hooks: four distinct lines; the opening scene speaks the first that fits the hook window.
        $this->assertCount(4, array_unique($script['hooks']));
        $this->assertSame($script['hooks'][$script['hook_choice']], $script['scenes'][0]['narration']);
        $this->assertLessThanOrEqual(34, mb_strlen($script['scenes'][0]['narration']));
        foreach ($script['hooks'] as $hook) {
            $this->assertStringContainsString($script['subject'], $hook);
        }
        // Subtitles: contiguous from 0 to the full duration, matching storyboard narration.
        $board = Storyboards::read($this->brand, $e->project_id);
        $this->assertSame(15000, $board->duration_ms);
        $this->assertSame(0, $script['subtitles'][0]['start_ms']);
        $this->assertSame(15000, end($script['subtitles'])['end_ms']);
        foreach (array_slice($script['subtitles'], 1) as $i => $cue) {
            $this->assertSame($script['subtitles'][$i]['end_ms'], $cue['start_ms']);
        }
        $this->assertSame(array_column($script['subtitles'], 'text'), array_column($board->scenes, 'sound'));
        $this->assertSubtitles($e, $script, $review);
        // Metadata: one private, language-matched package per destination with title, description and hashtags.
        $metadata = json_decode($e->metadata, true);
        $targets = DB::table('schedule_targets')->where('schedule_id', DB::table('schedule_occurrences')->find($e->occurrence_id)->schedule_id)->pluck('id')->sort()->values()->all();
        $this->assertSame($targets, collect(array_keys($metadata))->sort()->values()->all());
        $this->assertEqualsCanonicalizing(['youtube', 'instagram', 'tiktok'], array_column($metadata, 'platform'));
        foreach ($metadata as $m) {
            $this->assertSame([$script['subject'], 'private', $e->language], [$m['title'], $m['privacy'], $m['language']]);
            $this->assertContains($m['description'], $script['hooks']);
            $this->assertCount(2, $m['hashtags']);
        }
        $this->assertContains('#Shorts', array_merge(...array_column($metadata, 'hashtags')));
        $this->assertSame($e->language === 'ms' ? '#Belajar' : '#Learn', $metadata[array_key_first($metadata)]['hashtags'][0]);
        // Project handoff and topic consumption.
        $this->assertDatabaseHas('topic_candidates', ['id' => $e->topic_id, 'state' => 'consumed']);
        $this->assertDatabaseHas('schedule_occurrences', ['id' => $e->occurrence_id, 'project_id' => $e->project_id, 'state' => $e->state]);
        $this->assertDatabaseHas('content_projects', ['id' => $e->project_id, 'locale' => $e->language, 'duration_ms' => 15000]);
    }

    /** The private WebVTT file: language tag, one ordered cue per narration cue inside the duration, hash in provenance. */
    private function assertSubtitles(object $e, array $script, array $review): void
    {
        $path = PlanAssets::path($this->brand, $e->subtitle_id);
        $vtt = file_get_contents($path);
        $this->assertStringStartsWith("WEBVTT\nKind: captions\nLanguage: {$e->language}\n\n", $vtt);
        $this->assertSame([$e->subtitle_digest, $e->subtitle_digest], [hash('sha256', $vtt), end($review['provenance'])['sha256']]);
        $this->assertDatabaseHas('plan_assets', ['id' => $e->subtitle_id, 'mime' => 'text/vtt', 'digest' => $e->subtitle_digest, 'brand_id' => $this->brand->id]);
        preg_match_all('/^(\d+)\n(\d\d):(\d\d):(\d\d)\.(\d{3}) --> (\d\d):(\d\d):(\d\d)\.(\d{3})\n(.+)$/m', $vtt, $cues, PREG_SET_ORDER);
        $report = json_decode($e->qa, true, flags: JSON_THROW_ON_ERROR);
        $expected = ($report['audio'] ?? false) ? Subtitles::renderedCues($report['captions']) : $script['subtitles'];
        $this->assertCount(count($expected), $cues);
        $ms = fn (array $p) => (($p[0] * 60 + $p[1]) * 60 + $p[2]) * 1000 + $p[3];
        $end = 0;
        foreach ($cues as $i => $cue) {
            $this->assertSame($i + 1, (int) $cue[1]);
            [$start, $stop] = [$ms(array_slice($cue, 2, 4)), $ms(array_slice($cue, 6, 4))];
            $this->assertSame($end, $start);
            $this->assertGreaterThan($start, $stop);
            $this->assertSame([$expected[$i]['start_ms'], $expected[$i]['end_ms']], [$start, $stop]);
            $this->assertSame($expected[$i]['text'], htmlspecialchars_decode($cue[10]));
            $end = $stop;
        }
        $this->assertSame(end($expected)['end_ms'], $end);
        $this->assertSame($vtt, Subtitles::vtt($expected, $e->language), 'the same cues give the same bytes');
    }

    /** What the worker painted, from its signed report, is the spoken narration inside each narration cue. */
    private function assertBurnedCaptions(object $e, array $qa): void
    {
        $cues = json_decode($e->script, true)['subtitles'];
        $manifest = json_decode(DB::table('plan_render_attempts')->where('asset_id', $e->master_id)->value('manifest'), true);
        $this->assertSame(array_column($cues, 'text'), array_column($manifest['scenes'], 'text'));
        $this->assertSame(array_map(fn ($c) => $c['end_ms'] - $c['start_ms'], $cues), array_column($manifest['scenes'], 'duration_ms'));
        $frame = 0;
        $words = array_fill(0, count($cues), []);
        foreach ($qa['captions'] as $caption) {
            $this->assertSame($frame, $caption['start'], 'captions are contiguous');
            $this->assertGreaterThan($caption['start'], $caption['end']);
            $cue = $cues[$caption['scene']];
            $this->assertGreaterThanOrEqual((int) round($cue['start_ms'] * .03), $caption['start']);
            $this->assertLessThanOrEqual((int) round($cue['end_ms'] * .03), $caption['end']);
            array_push($words[$caption['scene']], ...preg_split('/\s+/u', $caption['text']));
            $frame = $caption['end'];
        }
        $this->assertSame($qa['frames'], $frame);
        $this->assertSame(array_map(fn ($c) => preg_split('/\s+/u', $c['text']), $cues), $words, 'every spoken word is shown once, in order, in its own cue');
    }

    /** A manual destination's export package carries the episode's subtitle file under its language tag. */
    private function assertPackagedSubtitles(object $e): void
    {
        $delivery = DB::table('occurrence_deliveries')->where('occurrence_id', $e->occurrence_id)->where('state', 'export_ready')->orderBy('id')->first();
        $target = DB::table('schedule_targets')->find($delivery->target_id);
        $meta = Destinations::metadata($target->platform, json_decode($e->metadata, true)[$target->id]);
        EpisodeDelivery::approve($this->brand, $delivery->id, EpisodeDelivery::binding($e, $target, $meta));
        $path = EpisodeDelivery::package($this->brand, $delivery->id);
        $zip = new ZipArchive;
        $this->assertTrue($zip->open($path));
        $this->assertSame(file_get_contents(PlanAssets::path($this->brand, $e->subtitle_id)), $zip->getFromName("subtitles.{$e->language}.vtt"));
        $zip->close();
        unlink($path);
    }

    public static function matrix(): array
    {
        return [
            'faceless' => ['faceless', [['en', 'Paper boats'], ['ms', 'Kapal kertas']]],
            'cartoon' => ['flat_cartoon', [['en', 'A lost pencil'], ['ms', 'Pensel hilang']]],
            'generative' => ['generative', [['en', 'Ripples in sand'], ['ms', 'Corak pasir']]],
        ];
    }

    /** Two unique topics per style, one in each language, each produced as a verified private master. */
    #[DataProvider('matrix')]
    public function test_verified_masters(string $style, array $topics): void
    {
        if (! getenv('HYPERFRAMES_MATRIX')) {
            $this->markTestSkipped('Set HYPERFRAMES_MATRIX=1 for local master rendering.');
        }
        config(['hyperframes.enabled' => true]);
        $episodes = [];
        foreach ($topics as [$language, $title]) {
            $slot = $this->slot($style, $language, $title, 'review');
            $episode = Episodes::produce($this->brand, $slot->id);
            $this->assertEpisode($episode, $title);
            $this->assertSame([$style, $language, 'ready'], [$episode->style, $episode->language, $episode->state]);
            // QA: the signed worker report passed and describes a 1080x1920 voiced 15 s master of this revision.
            $qa = json_decode($episode->qa, true);
            $this->assertSame([true, 'master', 1080, 1920, 450, true], [$qa['qa'], $qa['profile'], $qa['width'], $qa['height'], $qa['frames'], $qa['audio']]);
            $this->assertSame(DB::table('template_specs')->find($episode->revision_id)->digest, $qa['digest']);
            // Master identity: the episode's master is the render attempt's private asset, its digest is the file's hash.
            $attempt = DB::table('plan_render_attempts')->where('request_key', hash('sha256', 'master:episode:'.$slot->id))->sole();
            $this->assertSame(['succeeded', 'master'], [$attempt->state, $attempt->scope]);
            $this->assertSame([$attempt->asset_id, $attempt->cover_id], [$episode->master_id, $episode->cover_id]);
            $this->assertSame($episode->master_digest, hash_file('sha256', PlanAssets::path($this->brand, $episode->master_id)));
            $this->assertSame($qa['video'], $episode->master_digest);
            $this->assertSame($qa['cover'], hash_file('sha256', PlanAssets::path($this->brand, $episode->cover_id)));
            $this->assertBurnedCaptions($episode, $qa);
            $this->assertPackagedSubtitles($episode);
            // Replays return the same episode and master without another render.
            $vtt = file_get_contents(PlanAssets::path($this->brand, $episode->subtitle_id));
            $replay = Episodes::produce($this->brand, $slot->id);
            $this->assertSame([$episode->id, $episode->master_id, $episode->subtitle_id], [$replay->id, $replay->master_id, $replay->subtitle_id]);
            $this->assertSame($vtt, file_get_contents(PlanAssets::path($this->brand, $replay->subtitle_id)));
            $episodes[] = $episode;
        }
        $this->assertCount(2, array_unique(array_column($episodes, 'topic_id')));
        $this->assertCount(2, array_unique(array_column($episodes, 'master_digest')));
        $this->assertCount(2, array_unique(array_column($episodes, 'project_id')));
        $this->assertDatabaseCount('plan_render_attempts', 2);
        $this->assertDatabaseCount('occurrence_deliveries', 6);
        $this->assertDatabaseCount('publications', 0);
    }
}
