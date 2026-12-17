<?php

namespace Tests\Feature;

use App\Jobs\Films\RunFilmJob;
use App\Services\Films\FilmContract;
use App\Services\Films\Films;
use App\Services\Films\FilmWorker;
use App\Services\Films\InvalidFilm;
use App\Services\OwnerProvisioner;
use App\Services\Spend;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\File;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\Queue;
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
        Queue::fake();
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
        Queue::assertPushed(RunFilmJob::class, fn ($pushed) => $pushed->id === $job->id);
        FilmWorker::run($job->id);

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
