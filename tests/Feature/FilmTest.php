<?php

namespace Tests\Feature;

use App\Services\Films\FilmContract;
use App\Services\Films\Films;
use App\Services\Films\FilmWorker;
use App\Services\Films\InvalidFilm;
use App\Services\OwnerProvisioner;
use App\Services\Spend;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\Crypt;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\File;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\Process;
use Illuminate\Support\Str;
use Tests\TestCase;

/** The New video page from idea to download, with a stand-in kit and renderer. */
class FilmTest extends TestCase
{
    use RefreshDatabase;

    private string $root;

    private object $brand;

    protected function setUp(): void
    {
        parent::setUp();
        $this->withoutVite();
        Http::preventStrayRequests();
        Process::fake();
        $this->root = sys_get_temp_dir().'/film-test-'.Str::uuid();
        File::makeDirectory("$this->root/kit/references/source/src", 0700, true);
        file_put_contents("$this->root/kit/SKILL.md", "# Kit\n\n## 1. STORY\nSTORY-RULE\n\n## 12. DELIVERY\nDELIVERY-RULE\n");
        file_put_contents("$this->root/kit/references/source/src/draw.ts", '');
        $this->app->useStoragePath("$this->root/storage");
        File::makeDirectory("$this->root/storage/framework/views", 0700, true);
        config(['films.animated_3d' => "$this->root/kit", 'films.renderer' => true, 'films.worker' => base_path('tests/Fixtures/film-worker.py')]);
        $this->actingAs(OwnerProvisioner::create('Owner', 'film@example.test', 'example-password'));
        $this->brand = DB::table('brands')->sole();
    }

    protected function tearDown(): void
    {
        File::deleteDirectory($this->root);
        parent::tearDown();
    }

    private function idea(array $with = []): array
    {
        return $with + ['title' => 'The spare key', 'description' => 'Why a locksmith leaves one tooth uncut.', 'language' => 'en', 'seconds' => 45, 'links' => ['https://example.com/v/1'], 'writer' => 'manual'];
    }

    private function plan(array $with = []): array
    {
        $shot = fn ($i) => ['beat' => "Beat $i", 'line' => "The locksmith stops at tooth number $i.", 'direction' => 'amused', 'visual' => 'A key', 'set' => 'workshop', 'time' => 'day', 'light' => 'lamp',
            'camera' => ['framing' => 'medium', 'move' => 'push_in', 'focus' => 'hero'], 'actors' => [['id' => 'hero', 'at' => [0, 0], 'facing' => 'right', 'mood' => 'smug', 'action' => 'work', 'held' => 'none']],
            'props' => [['kind' => 'table', 'at' => [1, -1]], ['kind' => 'spaceship', 'at' => [0, 0]]], 'effect' => 'none', 'sound' => ''];

        return $with + ['schema' => 'film.v1', 'title' => 'The spare key', 'titles' => ['A', 'B', 'C'], 'story' => 'method', 'idea' => ['summary' => 'A key', 'facts' => [['text' => 'Keys have teeth', 'source' => 'javascript:alert(1)']]],
            'hooks' => array_fill(0, 3, ['formula' => 'stakes', 'text' => 'This key is missing a tooth.']), 'hook' => 0, 'caption' => 'Keys.', 'hashtags' => ['keys', '#lock smith'],
            'cast' => [['id' => 'hero', 'name' => 'Lock', 'outfit' => 'apron']], 'objects' => [], 'shots' => array_map($shot, range(1, 6))];
    }

    private function film(): object
    {
        return DB::table('films')->sole();
    }

    private function create(array $with = []): string
    {
        $this->post('/v1/films', $this->idea($with))->assertSessionHasNoErrors();

        return $this->film()->id;
    }

    private function drafted(): string
    {
        $id = $this->create();
        $this->post("/v1/films/$id/import", ['reply' => "Here it is:\n```json\n".json_encode($this->plan())."\n```"])->assertSessionHasNoErrors();

        return $id;
    }

    private function work(): object
    {
        $job = DB::table('film_jobs')->where('state', 'queued')->sole();
        $writer = DB::table('films')->where('id', $job->film_id)->value('writer');
        $lane = in_array($job->kind, ['draft', 'ask'], true) ? "write-$writer" : $job->kind;
        Process::assertRan(fn ($ran) => str_starts_with($ran->command, 'setsid -f ') && str_contains($ran->command, "'studio:film-worker' '$lane'"));
        $this->artisan('studio:film-worker', ['lane' => $lane])->assertSuccessful();

        return DB::table('film_jobs')->find($job->id);
    }

    private function shown(string $id): array
    {
        return $this->getJson("/v1/films/$id/status")->assertOk()->json('film');
    }

    public function test_a_video_goes_from_idea_to_download(): void
    {
        $this->get('/create')->assertOk()->assertInertia(fn ($page) => $page->where('currentPage', 'Create')->where('create.film', null)->where('create.templates.0.ready', true));
        $id = $this->create(['images' => [UploadedFile::fake()->image('key.png', 2000, 1000)]]);
        $film = $this->shown($id);
        $this->assertSame('draft', $film['step']);
        $this->get($film['images'][0]['url'])->assertOk()->assertHeader('Content-Type', 'image/jpeg')->assertHeader('X-Content-Type-Options', 'nosniff');

        $prompt = $this->getJson("/v1/films/$id/prompt")->assertOk()->json('prompt');
        foreach (['The spare key', 'https://example.com/v/1', 'STORY-RULE', '"schema": "film.v1"', 'attached 1 picture'] as $part) {
            $this->assertStringContainsString($part, $prompt);
        }
        $this->assertStringNotContainsString('DELIVERY-RULE', $prompt);

        $this->post("/v1/films/$id/import", ['reply' => json_encode($this->plan())])->assertSessionHasNoErrors();
        $film = $this->shown($id);
        $this->assertSame(['table'], array_column($film['plan']['shots'][0]['props'], 'kind'));
        $this->assertSame('', $film['plan']['idea']['facts'][0]['source']);
        $this->assertSame(['#keys', '#locksmith'], $film['plan']['hashtags']);
        $this->post("/v1/films/$id/preview")->assertSessionHasErrors('film');
        $this->post("/v1/films/$id/template", ['template' => 'animated_3d'])->assertSessionHasNoErrors();

        $this->post("/v1/films/$id/approve", ['version' => 1])->assertSessionHasErrors('film');
        $this->post("/v1/films/$id/preview")->assertSessionHasNoErrors();
        $this->post("/v1/films/$id/preview")->assertSessionHasErrors('film');
        $this->assertSame('succeeded', $this->work()->state);
        $film = $this->shown($id);
        $this->assertCount(6, $film['previews']);
        $this->assertFalse($film['preview_stale']);
        $this->get($film['previews'][0]['url'])->assertOk();

        $this->post("/v1/films/$id/approve", ['version' => 1])->assertSessionHasNoErrors();
        $this->assertSame('generate', $this->shown($id)['step']);
        $this->assertSame('succeeded', $this->work()->state);
        $film = $this->shown($id);
        $this->assertSame('publish', $film['step']);
        $this->assertSame('Studio voice', $film['video']['voice']);
        $this->get($film['video']['download'])->assertOk()->assertDownload('the-spare-key.mp4');
        $this->assertCount(9, File::files(Films::folder($id)));

        $this->delete("/v1/films/$id")->assertRedirect('/create');
        $this->assertDirectoryDoesNotExist(Films::folder($id));
        $this->assertSame(0, DB::table('film_jobs')->count());
    }

    public function test_saved_work_is_listed_with_the_videos_and_resumes_at_its_step(): void
    {
        $id = $this->create();
        $listed = fn (string $url, int $count) => $this->get($url)->assertOk()->assertInertia(fn ($page) => $page->has('films', $count));
        $listed('/videos', 1)->assertInertia(fn ($page) => $page->where('films.0.id', $id)->where('films.0.step', 'draft')->where('films.0.image', null));
        $this->get("/create/$id")->assertOk()->assertInertia(fn ($page) => $page->where('create.film.step', 'draft')->where('create.film.description', 'Why a locksmith leaves one tooth uncut.'));
        $listed('/', 1);
        $listed('/videos?status=draft&q=spare', 1);
        $listed('/videos?q=nothing', 0);
        $listed('/videos?status=archived', 0);
        $listed('/videos?page=2', 0);

        $this->post("/v1/films/$id/import", ['reply' => json_encode($this->plan())]);
        $this->post("/v1/films/$id/template", ['template' => 'animated_3d']);
        $this->post("/v1/films/$id/preview");
        $listed('/videos', 1)->assertInertia(fn ($page) => $page->where('films.0.step', 'preview')->where('films.0.busy', true));
        $this->work();
        $card = $listed('/videos', 1)->inertiaProps('films.0');
        $this->assertFalse($card['busy']);
        $this->get($card['image'])->assertOk();
        $this->post("/v1/films/$id/approve", ['version' => 1]);
        $this->work();
        $listed('/videos', 1)->assertInertia(fn ($page) => $page->where('films.0.step', 'publish'));
        $listed('/videos?status=draft', 0);

        $this->actingAs(OwnerProvisioner::create('Other', 'other@example.test', 'example-password'));
        $this->flushSession();
        $listed('/videos', 0);
    }

    public function test_edits_need_the_latest_version_and_only_redraw_what_changed(): void
    {
        $id = $this->drafted();
        $this->post("/v1/films/$id/template", ['template' => 'animated_3d']);
        $this->post("/v1/films/$id/preview");
        $this->work();
        $plan = $this->shown($id)['plan'];
        $plan['shots'][2]['set'] = 'castle';
        $this->putJson("/v1/films/$id/plan", ['version' => 1, 'plan' => $plan])->assertRedirect();
        $this->putJson("/v1/films/$id/plan", ['version' => 1, 'plan' => ['title' => 'Old tab'] + $plan])->assertJsonValidationErrors('plan');
        $this->assertSame([2], Films::stale($this->film()));
        $this->post("/v1/films/$id/approve", ['version' => 2])->assertSessionHasErrors('film');
        $this->post("/v1/films/$id/preview");
        $this->assertSame('{"shots":[2]}', DB::table('film_jobs')->where('state', 'queued')->value('input'));
        $this->work();
        $this->assertSame([], Films::stale($this->film()));
        $plan['shots'] = array_slice($plan['shots'], 0, 3);
        $this->putJson("/v1/films/$id/plan", ['version' => 2, 'plan' => $plan])->assertJsonValidationErrors('plan');
    }

    /** A saved Claude profile whose stand-in CLI gives these replies in turn and records each request. */
    private function ai(array ...$replies): array
    {
        foreach ($replies as $i => $reply) {
            file_put_contents("$this->root/reply-$i", json_encode(['type' => 'result', 'subtype' => 'success', 'is_error' => false, 'result' => json_encode($reply)]));
        }
        $root = var_export($this->root, true);
        file_put_contents("$this->root/claude", "#!/usr/bin/env php\n<?php\n\$r=$root; \$n=count(glob(\"\$r/asked-*\")); file_put_contents(\"\$r/asked-\$n\", json_encode([\$argv, stream_get_contents(STDIN)])); readfile(\"\$r/reply-\$n\");\n");
        chmod("$this->root/claude", 0700);
        config(['services.claude.binary' => "$this->root/claude"]);
        if (! $id = DB::table('studio_connections')->value('id')) {
            DB::table('studio_connections')->insert(['id' => $id = (string) Str::uuid(), 'brand_id' => $this->brand->id, 'platform' => 'claude-code', 'label' => 'Main',
                'secret' => Crypt::encryptString('sk-ant-oat01-example-token-example'), 'created_at' => now(), 'updated_at' => now()]);
        }

        return ['writer' => $id, 'model' => 'claude-sonnet-5-5'];
    }

    private function published(): string
    {
        $id = $this->drafted();
        $this->post("/v1/films/$id/template", ['template' => 'animated_3d']);
        $this->post("/v1/films/$id/preview");
        $this->work();
        $this->post("/v1/films/$id/approve", ['version' => 1])->assertSessionHasNoErrors();
        $this->work();

        return $id;
    }

    public function test_each_step_asks_the_chosen_ai_and_changes_only_its_own_fields(): void
    {
        $id = $this->published();
        $before = $this->shown($id)['plan'];
        $sly = ['line' => 'Sneaky words here.', 'title' => 'Sneaky'];
        $ai = $this->ai(
            ['title' => 'New title', 'titles' => ['D', 'E', 'F'], 'caption' => 'New caption', 'hashtags' => ['new'], 'shots' => [['shot' => 1] + $sly]],
            ['shots' => [['shot' => 2, 'direction' => 'hushed'] + $sly]],
            ['title' => 'Sneaky', 'shots' => [['shot' => 1, 'set' => 'castle'], ['shot' => 3, 'camera' => ['move' => 'orbit']] + $sly, ['shot' => 99, 'set' => 'castle']]],
        );
        $ask = fn (string $task, array $with = []) => $this->post("/v1/films/$id/ask", ['task' => $task, 'wish' => 'Make it better'] + $with + $ai);

        $ask('post')->assertSessionHasNoErrors();
        $this->assertSame('Writing the post text', $this->shown($id)['job']['progress']['step']);
        $this->assertSame('succeeded', $this->work()->state);
        $film = $this->shown($id);
        $this->assertSame(['New title', 'New caption', ['#new']], [$film['plan']['title'], $film['plan']['caption'], $film['plan']['hashtags']]);
        $this->assertSame($before['shots'], $film['plan']['shots']);
        $this->assertSame([2, 2, false, 'publish', true], [$film['version'], $film['approved'], $film['video']['stale'], $film['step'], $film['undo']]);
        $this->assertSame([$ai['writer'], $ai['model']], [$film['writer'], $film['model']]);
        [$argv, $sent] = json_decode(file_get_contents("$this->root/asked-0"), true);
        $this->assertContains('claude-sonnet-5-5', $argv);
        $this->assertStringContainsString('Make it better', $sent);

        $ask('voice')->assertSessionHasNoErrors();
        $this->work();
        $film = $this->shown($id);
        $this->assertSame(['hushed', $before['shots'][1]['line']], [$film['plan']['shots'][1]['direction'], $film['plan']['shots'][1]['line']]);
        $this->assertSame([3, 3, true, []], [$film['version'], $film['approved'], $film['video']['stale'], $film['stale_shots']]);

        $ask('look', ['shots' => [2]])->assertSessionHasNoErrors();
        $this->work();
        $film = $this->shown($id);
        $this->assertSame(['New title', $before['shots'][0]['set'], $before['shots'][2]['line']], [$film['plan']['title'], $film['plan']['shots'][0]['set'], $film['plan']['shots'][2]['line']]);
        $this->assertSame(['orbit', $before['shots'][2]['camera']['framing']], [$film['plan']['shots'][2]['camera']['move'], $film['plan']['shots'][2]['camera']['framing']]);
        $this->assertSame([4, null, [2]], [$film['version'], $film['approved'], $film['stale_shots']]);
        $this->assertArrayNotHasKey('input', $film['job']);

        $this->post("/v1/films/$id/undo")->assertSessionHasNoErrors();
        $film = $this->shown($id);
        $this->assertSame([5, [], false], [$film['version'], $film['stale_shots'], $film['undo']]);
        $this->post("/v1/films/$id/undo")->assertSessionHasErrors('film');
    }

    public function test_the_ai_can_improve_the_idea_rewrite_the_script_and_repair_its_reply(): void
    {
        $id = $this->create();
        $ai = $this->ai(['title' => 'Only half'], ['title' => 'Better title', 'description' => 'A better idea.'], $this->plan(), ['title' => 'Rewritten'] + $this->plan(), ['nothing' => 1], ['nothing' => 1]);
        $this->post("/v1/films/$id/ask", ['task' => 'script', 'wish' => 'x'] + $ai)->assertSessionHasErrors('film');
        $this->post("/v1/films/$id/ask", ['task' => 'idea'] + $ai)->assertSessionHasNoErrors();
        $this->assertSame('succeeded', $this->work()->state);
        $film = $this->shown($id);
        $this->assertSame(['Better title', 'A better idea.', 0], [$film['title'], $film['description'], $film['version']]);
        $this->assertSame('The spare key', $film['job']['before']['title']);

        $this->post("/v1/films/$id/draft", $ai)->assertSessionHasNoErrors();
        $this->work();
        $this->assertFalse($this->shown($id)['undo']);
        $this->post("/v1/films/$id/ask", ['task' => 'script', 'wish' => ''] + $ai)->assertSessionHasErrors('wish');
        $this->post("/v1/films/$id/ask", ['task' => 'script', 'wish' => 'Funnier'] + $ai)->assertSessionHasNoErrors();
        $this->work();
        $this->assertSame(['Rewritten', 2, true], [($film = $this->shown($id))['plan']['title'], $film['version'], $film['undo']]);

        $this->post("/v1/films/$id/ask", ['task' => 'post'] + $ai);
        $failed = $this->work();
        $this->assertSame('failed', $failed->state);
        $this->assertStringContainsString('changed nothing', $failed->error);
        $this->assertSame('Rewritten', $this->shown($id)['plan']['title']);

        foreach ([['writer' => 'manual'], ['writer' => 'nobody'], ['model' => 'other'], ['task' => 'other']] as $bad) {
            $this->post("/v1/films/$id/ask", $bad + ['task' => 'post'] + $ai)->assertSessionHasErrors();
        }
        $this->post("/v1/films/$id/writer", ['writer' => 'manual'])->assertSessionHasNoErrors();
        $this->assertSame(['manual', null], [$this->film()->writer, $this->film()->model]);
    }

    public function test_work_starts_by_itself_in_its_own_lane_and_says_so_when_it_cannot(): void
    {
        $id = $this->drafted();
        $ai = $this->ai($this->plan(['title' => 'Second']));
        $this->post("/v1/films/$id/template", ['template' => 'animated_3d']);
        $this->post("/v1/films/$id/preview");
        // A preview being drawn is not in the way of another video's draft, and only blocks other previews.
        DB::table('film_jobs')->update(['state' => 'running', 'lease_until' => now()->addHour()]);
        $this->post('/v1/films', $this->idea(['title' => 'Other']))->assertSessionHasNoErrors();
        $other = DB::table('films')->where('title', 'Other')->value('id');
        $this->post("/v1/films/$other/draft", $ai)->assertSessionHasNoErrors();
        $this->assertSame(['queued', false], [($job = $this->shown($other)['job'])['state'], $job['behind']]);
        $this->assertSame('succeeded', $this->work()->state);
        $this->assertSame('Second', $this->shown($other)['plan']['title']);
        $this->post("/v1/films/$other/template", ['template' => 'animated_3d']);
        $this->post("/v1/films/$other/preview");
        $this->assertTrue($this->shown($other)['job']['behind']);

        // A process already working in the lane is left alone, however long the wait.
        $this->travel(5)->minutes();
        $lock = fopen(storage_path('app/private/film-lanes/preview.lock'), 'c');
        $this->assertTrue(flock($lock, LOCK_EX | LOCK_NB));
        $this->assertSame('queued', $this->shown($other)['job']['state']);
        fclose($lock);
        $this->assertSame(['failed', 'This did not start. Try again.'], [($job = $this->shown($other)['job'])['state'], $job['error']]);
    }

    public function test_cancelling_stops_the_ai_at_once_and_frees_the_account(): void
    {
        $id = $this->create();
        $ai = $this->ai($this->plan());
        $root = var_export($this->root, true);
        $search = json_encode(['type' => 'assistant', 'message' => ['content' => [['type' => 'tool_use', 'name' => 'WebSearch']]]]);
        file_put_contents("$this->root/claude", "#!/usr/bin/env php\n<?php\necho '$search', \"\\n\"; file_put_contents($root.'/pid', getmypid()); sleep(60);\n");
        $this->post("/v1/films/$id/draft", $ai)->assertSessionHasNoErrors();
        $database = DB::connection();
        $steps = [];
        $database->listen(function ($query) use (&$steps) {
            if (str_contains($query->sql, '"progress"') && str_contains(json_encode($query->bindings), 'search 1')) {
                $steps[] = 'search';
                DB::table('film_jobs')->update(['state' => 'cancelled']);
            }
        });
        $start = microtime(true);
        $this->artisan('studio:film-worker', ['lane' => 'write-'.$ai['writer']]);
        $this->assertLessThan(15, microtime(true) - $start);
        $this->assertSame(['search'], $steps);
        $this->assertFalse(posix_kill((int) file_get_contents("$this->root/pid"), 0));
        $this->assertSame(['cancelled', null], [$this->shown($id)['job']['state'], $this->film()->plan]);
        $this->assertTrue(Cache::lock('claude-profile:'.$ai['writer'], 5)->get());
    }

    public function test_the_owner_chooses_the_voice_and_its_model(): void
    {
        $id = $this->published();
        $this->post("/v1/films/$id/video", ['voice' => 'elevenlabs'])->assertSessionHasErrors('voice');
        config(['studio.elevenlabs.enabled' => true]);
        Spend::setControls($this->brand->workspace_id, ['paid_enabled' => true]);
        DB::table('studio_connections')->insert(['id' => (string) Str::uuid(), 'brand_id' => $this->brand->id, 'platform' => 'elevenlabs', 'label' => 'Voice', 'secret' => Crypt::encryptString('key'),
            'settings' => json_encode(['voice_id' => 'abcdefghij12', 'model_id' => 'eleven_v3']), 'created_at' => now(), 'updated_at' => now()]);
        $input = fn () => json_decode(DB::table('film_jobs')->where('state', 'queued')->value('input'), true);
        $this->post("/v1/films/$id/video", ['voice' => 'elevenlabs', 'voice_model' => 'other'])->assertSessionHasErrors('voice_model');
        foreach ([[['voice' => 'elevenlabs', 'voice_model' => 'eleven_v4'], 'eleven_v4'], [['voice' => 'elevenlabs'], 'eleven_v3'], [['voice' => 'studio'], null]] as [$choice, $model]) {
            $this->post("/v1/films/$id/video", $choice)->assertSessionHasNoErrors();
            $this->assertSame($model, $input()['narrator']['model_id'] ?? null);
            $this->post("/v1/films/$id/cancel");
        }
    }

    public function test_failed_cancelled_and_lost_work_leaves_the_film_alone(): void
    {
        $id = $this->drafted();
        $this->post("/v1/films/$id/template", ['template' => 'animated_3d']);
        $this->post("/v1/films/$id/preview");
        $this->post("/v1/films/$id/cancel")->assertSessionHasNoErrors();
        FilmWorker::run(DB::table('film_jobs')->sole()->id);
        $this->assertSame([], $this->shown($id)['previews']);
        $this->assertSame('cancelled', $this->shown($id)['job']['state']);

        DB::table('films')->update(['plan' => json_encode(['title' => 'Break'] + json_decode($this->film()->plan, true))]);
        $this->post("/v1/films/$id/preview");
        $failed = $this->work();
        $this->assertSame('failed', $failed->state);
        $this->assertStringNotContainsString('scene failed', $failed->error);

        $this->post("/v1/films/$id/preview");
        DB::table('film_jobs')->where('state', 'queued')->update(['state' => 'running', 'lease_until' => now()->subMinute()]);
        $this->assertSame('failed', $this->shown($id)['job']['state']);

        Spend::setControls($this->brand->workspace_id, ['work_paused' => true]);
        $this->post("/v1/films/$id/preview")->assertSessionHasErrors('film');
    }

    public function test_input_is_checked_and_private(): void
    {
        foreach ([['links' => ['javascript:alert(1)']], ['seconds' => 600], ['writer' => 'nobody'], ['title' => ''], ['images' => [UploadedFile::fake()->create('x.svg', 4, 'image/svg+xml')]]] as $bad) {
            $this->post('/v1/films', $this->idea($bad))->assertSessionHasErrors();
        }
        $this->assertSame(0, DB::table('films')->count());
        $id = $this->drafted();
        $this->post("/v1/films/$id/draft")->assertSessionHasErrors('film');
        $this->post("/v1/films/$id/import", ['reply' => 'Sorry, no.'])->assertSessionHasErrors('reply');
        $this->get("/v1/films/$id/files/nothing.jpg")->assertNotFound();
        config(['films.animated_3d' => "$this->root/none"]);
        $this->post("/v1/films/$id/template", ['template' => 'animated_3d'])->assertSessionHasNoErrors();
        $this->post("/v1/films/$id/preview")->assertSessionHasErrors('film');
        $this->get("/create/$id")->assertOk()->assertInertia(fn ($page) => $page->where('create.templates.0.ready', false));

        $brand = (array) $this->brand;
        $brand['id'] = (string) Str::uuid();
        $this->actingAs(OwnerProvisioner::create('Other', 'other@example.test', 'example-password'));
        $this->flushSession();
        $this->getJson("/v1/films/$id/status")->assertNotFound();
        $this->get("/create/$id")->assertNotFound();
        $this->delete("/v1/films/$id")->assertNotFound();
        auth()->logout();
        $this->getJson("/v1/films/$id/status")->assertUnauthorized();
    }

    public function test_the_contract_reports_story_problems_and_repairs_the_rest(): void
    {
        $plan = $this->plan();
        $plan['cast'][0]['hat'] = 'sombrero';
        $plan['shots'][0]['camera'] = 'zoom';
        $plan['shots'][0]['actors'][0]['at'] = [999, 'x'];
        $film = FilmContract::check($plan);
        $this->assertSame('none', $film['cast'][0]['hat']);
        $this->assertSame('hero', $film['shots'][0]['camera']['focus']);
        $this->assertLessThanOrEqual(6, $film['shots'][0]['actors'][0]['at'][0]);
        $plan['shots'][1]['line'] = 'No';
        $plan['shots'][2]['actors'][0]['id'] = 'ghost';
        $plan['hooks'] = [];
        try {
            FilmContract::check($plan);
            $this->fail('An unusable plan was accepted.');
        } catch (InvalidFilm $e) {
            $this->assertCount(3, $e->problems);
        }
    }
}
