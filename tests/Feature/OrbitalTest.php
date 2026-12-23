<?php

namespace Tests\Feature;

use App\Services\Films\InvalidFilm;
use App\Services\Films\Orbital;
use App\Services\OwnerProvisioner;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\File;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\Process;
use Illuminate\Support\Str;
use Tests\TestCase;

/** The Orbital skill: words only, four spoken beats, the fixed cast and the shared steps, with a stand-in kit and renderer. */
class OrbitalTest extends TestCase
{
    use RefreshDatabase;

    private string $root;

    protected function setUp(): void
    {
        parent::setUp();
        $this->withoutVite();
        Http::preventStrayRequests();
        Process::fake();
        $this->root = sys_get_temp_dir().'/orbital-test-'.Str::uuid();
        File::makeDirectory("$this->root/orbital/assets", 0700, true);
        foreach (['film.js', 'music.mp3', 'inter.ttf', 'Anton-Regular.ttf'] as $file) {
            file_put_contents("$this->root/orbital/assets/$file", 'x');
        }
        File::makeDirectory("$this->root/kit/references/source/src", 0700, true);
        file_put_contents("$this->root/kit/SKILL.md", "# Kit\n");
        file_put_contents("$this->root/kit/references/source/src/draw.ts", '');
        $this->app->useStoragePath("$this->root/storage");
        File::makeDirectory("$this->root/storage/framework/views", 0700, true);
        config(['films.orbital' => "$this->root/orbital", 'films.animated_3d' => "$this->root/kit", 'films.renderer' => true, 'films.worker' => base_path('tests/Fixtures/film-worker.py')]);
        $this->actingAs(OwnerProvisioner::create('Owner', 'orbital@example.test', 'example-password'));
    }

    protected function tearDown(): void
    {
        File::deleteDirectory($this->root);
        parent::tearDown();
    }

    private function reply(array $with = []): array
    {
        return $with + ['title' => 'Why cats love boxes', 'titles' => ['A', 'B', 'C'], 'idea' => ['summary' => 'Cats and boxes.', 'facts' => [['text' => 'Cats like warmth', 'source' => 'https://example.com/cats']]],
            'words' => ['hook' => ['why', 'do', 'cats', 'love', 'boxes'], 'questions' => ['SAFETY?', 'WARMTH?', 'CURIOSITY?', 'ALL.'], 'win' => ['ONE|BOX', 'HIDE', 'NAP', 'POUNCE'], 'action' => 'FOLLOW', 'keyword' => 'meow'],
            'lines' => [['line' => 'Why do cats love boxes?', 'direction' => 'curious'], ['line' => 'Safety? Warmth? All of it.', 'direction' => 'quick'],
                ['line' => 'One box is a hideout, a bed and a hunting blind.', 'direction' => 'warm'], ['line' => 'Follow for more cats.', 'direction' => 'bright']],
            'caption' => 'Boxes.', 'hashtags' => ['cats', '#pet life']];
    }

    private function film(): object
    {
        return DB::table('films')->sole();
    }

    private function create(string $template = Orbital::ID): string
    {
        $this->post('/v1/films', ['title' => 'Cats and boxes', 'description' => 'Why cats sit in boxes.', 'language' => 'en', 'seconds' => 30, 'writer' => 'manual', 'template' => $template])->assertSessionHasNoErrors();

        return $this->film()->id;
    }

    private function work(): object
    {
        $job = DB::table('film_jobs')->where('state', 'queued')->sole();
        $lane = $job->kind === 'designs' ? 'preview' : $job->kind;
        $this->artisan('studio:film-worker', ['lane' => $lane])->assertSuccessful();

        return DB::table('film_jobs')->find($job->id);
    }

    private function shown(string $id): array
    {
        return $this->getJson("/v1/films/$id/status")->assertOk()->json('film');
    }

    public function test_the_words_and_lines_are_checked_against_the_film(): void
    {
        $plan = Orbital::check($this->reply());
        $this->assertSame('orbital.v1', $plan['schema']);
        $this->assertSame(['WHY', 'DO', 'CATS', 'LOVE', 'BOXES'], $plan['words']['hook']);
        $this->assertSame('MEOW', $plan['words']['keyword']);
        $this->assertSame(['#cats', '#petlife'], $plan['hashtags']);
        $this->assertSame([[0.0, 2.52], [2.52, 5.1], [5.1, 10.5], [10.5, 12.7]], array_map(fn ($s) => [$s['from'], $s['to']], $plan['shots']));
        $this->assertSame([[], [], []], [$plan['cast'], $plan['objects'], $plan['sets']]);

        $bad = function (array $words, array $lines, string $expect) {
            try {
                Orbital::check(['words' => $words + $this->reply()['words'], 'lines' => $lines ?: $this->reply()['lines']] + $this->reply());
                $this->fail("Expected: $expect");
            } catch (InvalidFilm $e) {
                $this->assertStringContainsString($expect, implode(' ', $e->problems));
            }
        };
        $bad(['keyword' => 'CAT'], [], 'exactly four letters');
        $bad(['hook' => ['ONE', 'TWO']], [], 'exactly 5 "hook" words');
        $bad(['win' => ['A|B|C', 'X', 'Y', 'Z']], [], 'at most one "|"');
        $bad(['action' => 'FOLLOW|NOW'], [], 'on one line');
        $bad(['questions' => ['A VERY LONG QUESTION?', 'B', 'C', 'D']], [], 'at most 14 characters');
        $long = $this->reply()['lines'];
        $long[0]['line'] = str_repeat('Why ', 12);
        $bad([], $long, 'Line 1 (Hook) is too long for its beat: at most 35 characters.');
    }

    public function test_an_ai_change_touches_only_its_own_fields(): void
    {
        $plan = Orbital::check($this->reply());
        $voiced = Orbital::apply($plan, 'voice', json_encode(['lines' => [['direction' => 'whisper', 'line' => 'IGNORED']]]));
        $this->assertSame('whisper', $voiced['shots'][0]['direction']);
        $this->assertSame($plan['shots'][0]['line'], $voiced['shots'][0]['line']);
        $this->assertSame($plan['words'], $voiced['words']);

        $posted = Orbital::apply($plan, 'post', json_encode(['caption' => 'New caption', 'words' => ['keyword' => 'WOOF']]));
        $this->assertSame(['New caption', 'MEOW'], [$posted['caption'], $posted['words']['keyword']]);

        $this->expectException(InvalidFilm::class);
        Orbital::apply($plan, 'script', json_encode(['words' => $plan['words']]));
    }

    public function test_an_orbital_video_goes_from_idea_to_download(): void
    {
        $this->get('/create')->assertInertia(fn ($page) => $page->where('create.templates.2.id', 'orbital')->where('create.templates.2.ready', true)->where('create.lastTemplate', null));
        $id = $this->create();
        $this->get('/create')->assertInertia(fn ($page) => $page->where('create.lastTemplate', 'orbital'));
        $this->assertStringContainsString('fixed 12.7-second vertical 3D film', $this->getJson("/v1/films/$id/prompt")->json('prompt'));

        $this->post("/v1/films/$id/import", ['reply' => json_encode($this->reply())])->assertSessionHasNoErrors();
        $film = $this->shown($id);
        $this->assertSame('orbital.v1', $film['plan']['schema']);

        // The fixed cast, drawn with the words; only the parts showing changed words are drawn again.
        $this->post("/v1/films/$id/designs")->assertSessionHasNoErrors();
        $job = $this->work();
        $this->assertSame('succeeded', $job->state, (string) $job->error);
        $this->assertSame(['tvs', 'relay', 'astronaut', 'finale'], array_column($this->shown($id)['designs'], 'id'));
        $plan = $this->shown($id)['plan'];
        $plan['words']['keyword'] = 'PURR';
        $plan['shots'][0]['line'] = 'Why do cats sit in boxes?';
        $this->put("/v1/films/$id/plan", ['version' => $this->film()->version, 'plan' => $plan])->assertSessionHasNoErrors();
        $this->assertSame([false, false, false, true], array_column($this->shown($id)['designs'], 'stale'));
        $this->assertSame('Why do cats sit in boxes?', $this->shown($id)['plan']['shots'][0]['line']);
        $plan['words']['keyword'] = 'PURRS';
        $this->put("/v1/films/$id/plan", ['version' => $this->film()->version, 'plan' => $plan])->assertSessionHasErrors('plan');

        $this->post("/v1/films/$id/preview")->assertSessionHasNoErrors();
        $this->assertSame('succeeded', $this->work()->state);
        $this->assertCount(4, $this->shown($id)['previews']);
        $this->post("/v1/films/$id/approve", ['version' => $this->film()->version])->assertSessionHasNoErrors();
        $job = $this->work();
        $this->assertSame('succeeded', $job->state, (string) $job->error);
        $film = $this->shown($id);
        $this->assertSame('publish', $film['step']);
        $this->get($film['video']['download'])->assertOk();
    }

    public function test_switching_to_or_from_orbital_clears_the_draft(): void
    {
        $id = $this->create('animated_3d');
        DB::table('films')->where('id', $id)->update(['plan' => json_encode(['schema' => 'film.v1', 'title' => 'x', 'shots' => []]), 'scene' => '{}']);
        $this->post("/v1/films/$id/idea", ['title' => 'Cats and boxes', 'description' => 'Why cats sit in boxes.', 'language' => 'en', 'seconds' => 30, 'writer' => 'manual', 'template' => 'orbital'])->assertSessionHasNoErrors();
        $this->assertSame(['orbital', null, null], [$this->film()->template, $this->film()->plan, $this->film()->scene]);

        File::delete("$this->root/orbital/assets/film.js");
        $idea = fn (string $template) => $this->post("/v1/films/$id/idea", ['title' => 'Cats and boxes', 'description' => 'Why cats sit in boxes.', 'language' => 'en', 'seconds' => 30, 'writer' => 'manual', 'template' => $template]);
        $idea('animated_3d')->assertSessionHasNoErrors();
        $this->assertSame('animated_3d', $this->film()->template);
        $idea('orbital')->assertSessionHasErrors('template');
        $this->get('/create')->assertInertia(fn ($page) => $page->where('create.templates.2.ready', false)->where('create.templates.2.reason', fn ($r) => str_contains($r, 'ORBITAL_KIT')));
    }
}
