<?php

namespace Tests\Feature;

use App\Services\Films\Explainer;
use App\Services\Films\FilmContract;
use App\Services\Films\FilmPrompt;
use App\Services\Films\FilmRevision;
use App\Services\Films\Films;
use App\Services\Films\FilmWorker;
use App\Services\Films\InvalidFilm;
use App\Services\Films\PreviewBudget;
use App\Services\Films\Progress;
use App\Services\Films\Writers;
use App\Services\OwnerProvisioner;
use App\Services\Rendering\HyperFrames;
use App\Services\Spend;
use App\Support\ServiceFailed;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\Client\Request;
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
        $lane = in_array($job->kind, ['draft', 'ask'], true) ? "write-$writer" : ($job->kind === 'designs' ? 'preview' : $job->kind);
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
    /** A stand-in Claude Code CLI that answers with these replies in turn: arrays as JSON, strings as they are. */
    private function ai(array|string ...$replies): array
    {
        foreach ($replies as $i => $reply) {
            file_put_contents("$this->root/reply-$i", json_encode(['type' => 'result', 'subtype' => 'success', 'is_error' => false, 'result' => is_string($reply) ? $reply : json_encode($reply)]));
        }
        $root = var_export($this->root, true);
        file_put_contents("$this->root/claude", "#!/usr/bin/env php\n<?php\n\$r=$root; \$n=count(glob(\"\$r/asked-*\")); file_put_contents(\"\$r/asked-\$n\", json_encode([\$argv, stream_get_contents(STDIN)])); readfile(\"\$r/reply-\$n\");\n");
        chmod("$this->root/claude", 0700);
        config(['services.claude.binary' => "$this->root/claude"]);
        if (! $id = DB::table('studio_connections')->where('platform', 'claude-code')->value('id')) {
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

    public function test_the_owner_chooses_a_style_or_the_ai_picks_one_on_auto(): void
    {
        $this->get('/create')->assertOk()->assertInertia(fn ($page) => $page->has('create.styles.styles', 132)->has('create.styles.collections', 8)
            ->where('create.styles.styles.0.image', '/styles/macbook-3d-showcase.webp'));
        $this->assertFileExists(public_path('styles/macbook-3d-showcase.webp'));
        $this->post('/v1/films', $this->idea(['style' => 'not-a-style']))->assertSessionHasErrors('style');
        $id = $this->create();
        $this->assertNull($this->film()->style);
        $prompt = fn (int $n) => json_decode(json_decode(file_get_contents("$this->root/asked-$n"), true)[1], true)['message']['content'][0]['text'];
        $ai = $this->ai(
            ['title' => 'Better', 'description' => 'A better idea.', 'style' => 'made-up'],
            ['title' => 'Better', 'description' => 'A better idea.', 'style' => 'kurzgesagt-cosmos'],
            ['title' => 'Mine kept', 'description' => 'Still mine.', 'style' => 'kurzgesagt-cosmos'],
            ['style' => '3d-globe-network'] + $this->plan(),
        );

        // On Auto, Improve with AI picks a style; an unknown id goes back to the AI once.
        $this->post("/v1/films/$id/ask", ['task' => 'idea'] + $ai)->assertSessionHasNoErrors();
        $this->assertSame('succeeded', $this->work()->state);
        $film = $this->shown($id);
        $this->assertSame(['Better', 'kurzgesagt-cosmos', null], [$film['title'], $film['style'], $film['job']['before']['style']]);
        $this->assertStringContainsString('VIDEO STYLES', $prompt(0));
        $this->assertStringContainsString('stick-qa-history: Stick-Figure History Q&A.', $prompt(0));
        $this->assertStringContainsString('"style" must be one of the style ids', $prompt(1));

        // A style the owner chose is kept and steers the AI.
        $this->post("/v1/films/$id/idea", $this->idea(['style' => 'stick-qa-history']) + $ai)->assertSessionHasNoErrors();
        $this->post("/v1/films/$id/ask", ['task' => 'idea'] + $ai)->assertSessionHasNoErrors();
        $this->work();
        $film = $this->shown($id);
        $this->assertSame(['Mine kept', 'stick-qa-history', 'stick-qa-history'], [$film['title'], $film['style'], $film['job']['before']['style']]);
        $this->assertStringContainsString('VIDEO STYLE: Stick-Figure History Q&A.', $prompt(2));
        $this->assertStringNotContainsString('VIDEO STYLES', $prompt(2));

        // Back on Auto, the draft picks one, and it is not part of the plan.
        $this->post("/v1/films/$id/idea", $this->idea() + $ai)->assertSessionHasNoErrors();
        $this->assertNull($this->film()->style);
        $this->post("/v1/films/$id/draft", $ai)->assertSessionHasNoErrors();
        $this->assertSame('succeeded', $this->work()->state);
        $film = $this->shown($id);
        $this->assertSame(['3d-globe-network', 1], [$film['style'], $film['version']]);
        $this->assertArrayNotHasKey('style', $film['plan']);
        $this->assertStringContainsString('Add a top-level "style"', $prompt(3));
        $this->assertStringContainsString('VIDEO STYLE: 3D Subsea & Orbital Network.', FilmPrompt::draft($this->film(), 0));

        // A pasted reply can pick one too, while on Auto.
        $this->post("/v1/films/$id/idea", $this->idea())->assertSessionHasNoErrors();
        $this->post("/v1/films/$id/import", ['reply' => json_encode(['style' => 'nope'] + $this->plan())])->assertSessionHasErrors('reply');
        $this->post("/v1/films/$id/import", ['reply' => json_encode(['style' => 'cgpgrey-stick-logic'] + $this->plan(['title' => 'Pasted']))])->assertSessionHasNoErrors();
        $this->assertSame('cgpgrey-stick-logic', $this->film()->style);
    }

    /** A stand-in explainer-video engine with one style. */
    private function engine(): string
    {
        $engine = "$this->root/engine";
        foreach (['core/runtime/stage.js' => '', 'core/runtime/motion.js' => '', 'node_modules/three/build/three.module.js' => '',
            'styles/stick-qa-history/STYLE.md' => "# Stick\nINK-RULE", 'styles/stick-qa-history/demo/index.html' => '<script>DEMO-CODE</script>'] as $file => $text) {
            File::ensureDirectoryExists(dirname("$engine/$file"));
            file_put_contents("$engine/$file", $text);
        }

        return $engine;
    }

    /** An AI reply with a scene module, marked so a test can tell scenes apart. */
    private function sceneReply(string $marker): string
    {
        return "Here:\n```js\nimport * as THREE from 'three';\nimport { ExplainerStage } from '/core/runtime/stage.js';\n// $marker\n".str_repeat("// a line that pads the module\n", 8)
            ."const st = new ExplainerStage({ captions: FILM.captions });\nst.start((t, s) => s.drawCaptions(t));\n```";
    }

    /** What the fake Claude was sent in call $n: the prompt and how many pictures came with it. */
    private function asked(int $n): array
    {
        $content = json_decode(json_decode(file_get_contents("$this->root/asked-$n"), true)[1], true)['message']['content'];

        return [implode("\n", array_column(array_filter($content, fn ($c) => $c['type'] === 'text'), 'text')), count(array_filter($content, fn ($c) => $c['type'] === 'image'))];
    }

    public function test_preview_deadline_saves_one_fallback_for_stills_and_video(): void
    {
        $ai = $this->ai($this->sceneReply('UNUSED'));
        $id = $this->drafted();
        $cli = "$this->root/claude";
        file_put_contents($cli, str_replace('readfile(', 'sleep(20); readfile(', file_get_contents($cli)));
        config(['films.explainer' => $this->engine(), 'films.preview_writer_seconds' => 1]);
        $this->post("/v1/films/$id/idea", $this->idea(['style' => 'stick-qa-history'] + $ai))->assertSessionHasNoErrors();
        $this->post("/v1/films/$id/template", ['template' => 'explainer'])->assertSessionHasNoErrors();
        foreach ([[], ['shots' => [1]]] as $selection) {
            $this->post("/v1/films/$id/preview", $selection)->assertSessionHasNoErrors();
            $job = $this->work();
            $this->assertSame('succeeded', $job->state, (string) $job->error);
            $saved = json_decode($this->film()->scene, true);
            $this->assertTrue($this->shown($id)['caption_preview']);
            $this->assertSame(Explainer::fallback(), $saved['code']);
            $this->assertCount(6, $this->shown($id)['previews']);
        }
        $this->post("/v1/films/$id/approve", ['version' => 1])->assertSessionHasNoErrors();
        $this->assertSame('succeeded', $this->work()->state);
        $this->assertNotNull($this->shown($id)['video']);
        $this->assertCount(1, glob("$this->root/asked-*"));
    }

    public function test_design_writer_has_its_own_clock_and_reserves_drawing_time(): void
    {
        config(['films.preview_writer_seconds' => 1, 'films.design_writer_seconds' => 150]);
        try {
            // Queue time counts against drawing, not against the writer, as long as a minute of drawing is left.
            PreviewBudget::start(45, true);
            $this->assertEqualsWithDelta(150, PreviewBudget::remaining(true), 1);
            PreviewBudget::start(110, true);
            $this->assertEqualsWithDelta(150, PreviewBudget::remaining(true), 1);
            PreviewBudget::start(245, true);
            $this->assertLessThanOrEqual(0, PreviewBudget::remaining(true), 'less than a minute of drawing left');

            try {
                PreviewBudget::check(true);
                $this->fail('The writer must leave enough time for drawing.');
            } catch (ServiceFailed $e) {
                $this->assertSame('design_timeout', $e->reason);
                $this->assertStringContainsString('queue left less', $e->getMessage());
            }

            // While the AI writes, the drawing clock waits; the writer clock runs.
            PreviewBudget::start(200, true);
            PreviewBudget::writing();
            // The scheduler may resume us late during a concurrent render.
            $started = hrtime(true);
            usleep(1_200_000);
            $writerLeft = 150 - (hrtime(true) - $started) / 1e9;
            $this->assertEqualsWithDelta(100, PreviewBudget::remaining(), 0.2);
            $this->assertEqualsWithDelta($writerLeft, PreviewBudget::remaining(true), 0.3);
            $this->assertGreaterThanOrEqual(floor($writerLeft) + 100, PreviewBudget::leaseSeconds());
            PreviewBudget::written();
            $drawing = hrtime(true);
            usleep(500_000);
            $this->assertEqualsWithDelta(100 - (hrtime(true) - $drawing) / 1e9, PreviewBudget::remaining(), 0.3);
            $this->assertEqualsWithDelta($writerLeft, PreviewBudget::remaining(true), 0.3, 'repairs share what is left of the writer clock');

            // The default fits the slowest observed scene writers (about nine minutes) inside the subscription cap.
            config(['films.design_writer_seconds' => 5000]);
            $this->assertSame(840, PreviewBudget::designWriterSeconds());
        } finally {
            PreviewBudget::clear();
        }
    }

    /** A 16-shot plan with two characters, six sets and two objects: ten designs, like a long Explainer film. */
    /** A long Explainer film on Cast and sets, with a writer that takes $seconds to answer. */
    private function longFilm(int $seconds, string $reply): string
    {
        $ai = $this->ai($reply);
        $cli = "$this->root/claude";
        file_put_contents($cli, str_replace('readfile(', "sleep($seconds); readfile(", file_get_contents($cli)));
        $id = $this->create();
        $this->post("/v1/films/$id/import", ['reply' => json_encode((require base_path('tests/Fixtures/deadline.php')))])->assertSessionHasNoErrors();
        config(['films.explainer' => $this->engine()]);
        $this->post("/v1/films/$id/idea", $this->idea(['style' => 'stick-qa-history'] + $ai))->assertSessionHasNoErrors();
        $this->post("/v1/films/$id/template", ['template' => 'explainer'])->assertSessionHasNoErrors();
        $this->assertCount(10, Films::sheet(json_decode($this->film()->plan, true)), json_encode(array_column(Films::sheet(json_decode($this->film()->plan, true)), 'id')));

        return $id;
    }

    public function test_a_slow_scene_writer_still_draws_custom_designs_for_a_long_film(): void
    {
        // Regression: the writer clock used to end 240 s after the job was queued, so a model that needs longer
        // than what was left could never finish ("The scene writer took too long").
        $id = $this->longFilm(3, $this->sceneReply('CUSTOM'));
        $this->post("/v1/films/$id/designs")->assertSessionHasNoErrors();
        DB::table('film_jobs')->where('state', 'queued')->update(['created_at' => now()->subSeconds(238)]);
        $polls = 0;
        DB::listen(function ($query) use ($id, &$polls) {
            if ($polls || ! str_contains($query->sql, 'update "film_jobs"') || ! str_contains($query->sql, 'lease_until')) {
                return;
            }
            $row = DB::table('film_jobs')->sole();
            if ($row->lease_until < now()->addSeconds(500)->toDateTimeString()) {
                return;
            }
            DB::table('film_jobs')->update(['created_at' => now()->subSeconds(301)]);
            foreach ([1, 2] as $poll) {
                $status = $this->shown($id)['job'];
                $this->assertSame('running', $status['state']);
                $this->assertNull($status['error']);
                $this->assertGreaterThan(now()->toDateTimeString(), DB::table('film_jobs')->sole()->lease_until);
                $polls++;
            }
        });
        $job = $this->work();
        $this->assertSame('succeeded', $job->state, (string) $job->error);
        $code = json_decode($this->film()->scene, true)['code'];
        $this->assertSame(2, $polls);
        $this->assertSame([substr(hash('sha256', $code), 0, 16)], array_values(array_unique(array_column(json_decode($this->film()->designs, true)['images'], 'scene'))));
        $this->assertStringContainsString('// CUSTOM', $code);
        $this->assertNotSame(Explainer::fallback(), $code);
        $designs = $this->shown($id)['designs'];
        $this->assertCount(10, $designs);
        $this->assertCount(1, glob("$this->root/asked-*"));
        [$prompt] = $this->asked(0);
        $this->assertStringContainsString('FILM.mode === "sheet"', $prompt);
        $this->assertStringContainsString('Enamel bowl', $prompt);
    }

    private function failedDesign(string $id, string $message): void
    {
        $job = $this->shown($id)['job'];
        $this->assertSame(['designs', 'failed', $message], [$job['kind'], $job['state'], $job['error']]);
        $this->post("/v1/films/$id/designs")->assertSessionHasNoErrors();
        $this->assertSame('queued', $this->shown($id)['job']['state']);
    }

    public function test_design_queue_leaves_too_little_drawing_time(): void
    {
        $id = $this->longFilm(0, $this->sceneReply('UNUSED'));
        $this->post("/v1/films/$id/designs");
        DB::table('film_jobs')->update(['created_at' => now()->subSeconds(245)]);
        $this->work();
        $this->assertCount(0, glob("$this->root/asked-*"));
        $this->failedDesign($id, 'The queue left less than a minute for drawing. Try again. Your saved designs are unchanged.');
    }

    public function test_a_scene_writer_over_its_own_limit_fails_without_any_fallback(): void
    {
        $id = $this->longFilm(0, $this->sceneReply('FIRST'));
        $this->post("/v1/films/$id/designs");
        $this->assertSame('succeeded', $this->work()->state);
        $before = $this->film()->designs;
        DB::table('films')->update(['scene' => null]);
        config(['films.design_writer_seconds' => 1]);
        $cli = "$this->root/claude";
        file_put_contents($cli, str_replace('sleep(0)', 'sleep(3)', file_get_contents($cli)));
        copy("$this->root/reply-0", "$this->root/reply-1");
        $this->post("/v1/films/$id/designs")->assertSessionHasNoErrors();
        $job = $this->work();
        $this->assertSame('failed', $job->state);
        $this->assertSame('The scene writer took more than 1 second. Choose a faster model and try again. Your saved designs are unchanged.', $job->error);
        $this->assertNull($this->film()->scene);
        $this->assertSame($before, $this->film()->designs);
        $this->failedDesign($id, $job->error);
    }

    public function test_a_written_scene_is_kept_when_drawing_stops_and_the_next_try_skips_the_writer(): void
    {
        $id = $this->longFilm(0, $this->sceneReply('KEPT'));
        // The engine disappears while the AI writes, so drawing stops for a reason that is not the scene's fault.
        $stage = "$this->root/engine/core/runtime/stage.js";
        $cli = "$this->root/claude";
        file_put_contents($cli, str_replace('readfile(', 'unlink('.var_export($stage, true).'); readfile(', file_get_contents($cli)));
        $this->post("/v1/films/$id/designs")->assertSessionHasNoErrors();
        $job = $this->work();
        $this->assertSame('failed', $job->state);
        file_put_contents($stage, '');
        $this->failedDesign($id, 'Drawing stopped. Install the explainer-video engine on this server first (scripts/fetch-explainer-video.sh).');
        $this->assertStringContainsString('// KEPT', json_decode($this->film()->scene, true)['code']);
        $this->assertCount(0, $this->shown($id)['designs']);

        $job = $this->work();
        $this->assertSame('succeeded', $job->state, (string) $job->error);
        $this->assertSame('Drawing the designs', json_decode($job->progress, true)['step']);
        $this->assertCount(10, $this->shown($id)['designs']);
        $this->assertCount(1, glob("$this->root/asked-*"), 'the saved scene was reused');
    }

    public function test_a_running_design_job_with_a_live_lease_outlasts_five_minutes(): void
    {
        $id = $this->longFilm(0, $this->sceneReply('UNUSED'));
        $this->post("/v1/films/$id/designs")->assertSessionHasNoErrors();
        DB::table('film_jobs')->update(['state' => 'running', 'created_at' => now()->subMinutes(9), 'started_at' => now()->subMinutes(9), 'lease_until' => now()->addMinutes(2)]);
        $this->assertSame('running', $this->shown($id)['job']['state']);
        DB::table('film_jobs')->update(['lease_until' => now()->subSecond()]);
        $this->assertSame(['failed', 'The work stopped unexpectedly. Try again.'], [($job = $this->shown($id)['job'])['state'], $job['error']]);
    }

    public function test_a_poll_cannot_expire_a_job_claimed_or_renewed_after_the_read(): void
    {
        $id = $this->longFilm(0, $this->sceneReply('UNUSED'));
        $this->post("/v1/films/$id/designs")->assertSessionHasNoErrors();
        $armed = false;
        DB::listen(function ($query) use (&$armed) {
            if ($armed && str_starts_with($query->sql, 'select') && str_contains($query->sql, 'film_jobs')) {
                $armed = false;
                DB::table('film_jobs')->update(['state' => 'running', 'lease_until' => now()->addMinute()]);
            }
        });
        foreach (['queued', 'running'] as $state) {
            DB::table('film_jobs')->update(['state' => $state, 'created_at' => now()->subMinutes(9), 'lease_until' => now()->subMinute()]);
            $armed = true;
            $this->assertSame('running', Films::job($id)->state);
            $this->assertFalse($armed);
        }
    }

    public function test_scene_writers_do_not_search_the_web(): void
    {
        $this->assertFalse(Writers::searches('film:abc:scene:1'));
        $this->assertFalse(Writers::searches('film:abc:scene:2:b'));
        $this->assertTrue(Writers::searches('film:abc:1'));
        $this->assertTrue(Writers::searches('film:abc:voices:1'));
    }

    public function test_design_writer_deadline_never_saves_a_caption_as_a_character(): void
    {
        $ai = $this->ai($this->sceneReply('UNUSED'));
        $id = $this->drafted();
        config(['films.explainer' => $this->engine()]);
        $this->post("/v1/films/$id/idea", $this->idea(['style' => 'stick-qa-history'] + $ai))->assertSessionHasNoErrors();
        $this->post("/v1/films/$id/template", ['template' => 'explainer'])->assertSessionHasNoErrors();
        $this->post("/v1/films/$id/designs")->assertSessionHasNoErrors();
        DB::table('film_jobs')->where('state', 'queued')->update(['created_at' => now()->subSeconds(241)]);
        $job = $this->work();
        $this->assertSame('failed', $job->state, (string) $job->error);
        $this->assertNull($this->film()->scene);
        $this->assertCount(0, $this->shown($id)['designs']);
        $this->assertCount(0, glob("$this->root/asked-*"));
    }

    public function test_mystery_uses_custom_artwork(): void
    {
        $ai = $this->ai($this->sceneReply('CUSTOM'));
        $id = $this->drafted();
        config(['films.explainer' => $this->engine()]);
        $this->post("/v1/films/$id/idea", $this->idea(['style' => 'macmave-3d-mystery'] + $ai))->assertSessionHasNoErrors();
        $this->post("/v1/films/$id/template", ['template' => 'explainer'])->assertSessionHasNoErrors();
        $this->post("/v1/films/$id/designs")->assertSessionHasNoErrors();
        $job = $this->work();
        $this->assertSame('succeeded', $job->state, (string) $job->error);
        $this->assertStringContainsString('// CUSTOM', json_decode($this->film()->scene, true)['code']);
        $this->assertCount(2, $this->shown($id)['designs']);
        $this->assertCount(1, glob("$this->root/asked-*"));
    }

    public function test_noir_designs_replace_caption_fallback_with_custom_artwork(): void
    {
        $ai = $this->ai($this->sceneReply('CUSTOM'));
        $id = $this->drafted();
        config(['films.explainer' => $this->engine()]);
        $this->post("/v1/films/$id/idea", $this->idea(['style' => 'lemmino-noir-dossier'] + $ai))->assertSessionHasNoErrors();
        $this->post("/v1/films/$id/template", ['template' => 'explainer'])->assertSessionHasNoErrors();
        DB::table('films')->where('id', $id)->update(['scene' => json_encode([
            'code' => Explainer::fallback(), 'style' => 'lemmino-noir-dossier', 'version' => $this->film()->version,
        ])]);
        foreach (['designs', 'preview'] as $step) {
            $this->post("/v1/films/$id/$step")->assertSessionHasNoErrors();
            $job = $this->work();
            $this->assertSame('succeeded', $job->state, (string) $job->error);
            $this->assertStringContainsString('// CUSTOM', json_decode($this->film()->scene, true)['code']);
        }
        $this->assertCount(2, $this->shown($id)['designs']);
        $this->assertCount(1, glob("$this->root/asked-*"));
    }

    public function test_the_explainer_scene_is_written_once_for_the_designs_the_stills_and_the_video(): void
    {
        $engine = $this->engine();
        $ai = $this->ai($this->sceneReply('FIRST'), $this->sceneReply('SECOND'));
        $id = $this->drafted();
        config(['films.explainer' => $engine]);
        $this->post("/v1/films/$id/idea", $this->idea(['style' => 'stick-qa-history'] + $ai))->assertSessionHasNoErrors();
        $this->post("/v1/films/$id/template", ['template' => 'explainer'])->assertSessionHasNoErrors();
        $calls = fn () => count(glob("$this->root/asked-*"));

        // The design sheet writes the film's scene and draws every item with it, in sheet mode.
        $this->post("/v1/films/$id/designs")->assertSessionHasNoErrors();
        $job = $this->work();
        $this->assertSame('succeeded', $job->state, (string) $job->error);
        $this->assertSame(1, $calls());
        [$prompt, $pictures] = $this->asked(0);
        $this->assertStringContainsString('FILM.mode === "sheet"', $prompt);
        $this->assertStringContainsString('"id":"workshop:day:lamp"', $prompt);
        $this->assertStringContainsString('"setId":"workshop:day:lamp"', $prompt);
        $this->assertStringContainsString('Descriptions override generic categories', $prompt);
        $this->assertSame(0, $pictures);
        $scene = json_decode($this->film()->scene, true);
        $this->assertStringContainsString('// FIRST', $scene['code']);
        $this->assertSame([(int) $this->film()->version, 'stick-qa-history'], [$scene['version'], $scene['style']]);
        $designs = array_column(json_decode($this->film()->designs, true)['images'], 'file');
        $this->assertCount(2, $designs);

        // The preview reuses that scene: no AI call, and every shot is drawn with it.
        $this->post("/v1/films/$id/preview")->assertSessionHasNoErrors();
        $job = $this->work();
        $this->assertSame('succeeded', $job->state, (string) $job->error);
        $this->assertSame(1, $calls());
        $this->assertSame([2, 'Drawing the stills'], [json_decode($job->progress, true)['steps'], json_decode($job->progress, true)['step']], 'no writing step');
        $this->assertCount(6, $this->shown($id)['previews']);

        // Nothing changed: the design sheet keeps every picture.
        $this->post("/v1/films/$id/designs")->assertSessionHasNoErrors();
        $this->assertSame('succeeded', $this->work()->state);
        $this->assertSame($designs, array_column(json_decode($this->film()->designs, true)['images'], 'file'));
        $this->assertSame(1, $calls());

        // A new plan version: the next preview writes a new scene from the last one, seeing the designs still current.
        $plan = $this->shown($id)['plan'];
        $plan['cast'][0]['description'] = 'Taller now.';
        $this->put("/v1/films/$id/plan", ['version' => $this->film()->version, 'plan' => $plan])->assertSessionHasNoErrors();
        $this->post("/v1/films/$id/preview")->assertSessionHasNoErrors();
        $job = $this->work();
        $this->assertSame('succeeded', $job->state, (string) $job->error);
        $this->assertSame(2, $calls());
        [$prompt, $pictures] = $this->asked(1);
        $this->assertStringContainsString('<last_module>', $prompt);
        $this->assertStringContainsString('// FIRST', $prompt);
        $this->assertSame(1, $pictures, 'the set design is current, the changed character is not');
        $this->assertStringContainsString('The 1 attached pictures are the approved designs', $prompt);
        $this->assertStringContainsString('// SECOND', json_decode($this->film()->scene, true)['code']);

        // Only the changed character is redrawn; it is drawn by the new scene, and so is the set.
        $this->post("/v1/films/$id/designs")->assertSessionHasNoErrors();
        $this->assertSame('succeeded', $this->work()->state);
        $this->assertSame(2, $calls());
        $now = array_column(json_decode($this->film()->designs, true)['images'], 'file');
        $this->assertNotContains($designs[0], $now);
        $this->assertNotContains($designs[1], $now, 'a design drawn by an older scene is redrawn');
        $this->assertSame([false, false], array_column($this->shown($id)['designs'], 'stale'));
    }

    public function test_the_explainer_template_has_the_ai_write_a_scene_and_fixes_it_when_it_fails(): void
    {
        $engine = $this->engine();
        $scene = fn (string $marker) => $this->sceneReply($marker);
        $ai = $this->ai("```js\nfetch('https://example.com'); import x from 'left-pad';\n".str_repeat("// pad\n", 40).'```', $scene('BROKEN'), $scene('GOOD'));
        $id = $this->drafted();

        config(['films.explainer' => "$this->root/missing"]);
        $this->get("/create/$id")->assertInertia(fn ($page) => $page->where('create.templates.1.id', 'explainer')->where('create.templates.1.ready', false)
            ->where('create.templates.1.reason', fn ($r) => str_contains($r, 'fetch-explainer-video.sh')));
        config(['films.explainer' => $engine]);
        $this->post("/v1/films/$id/template", ['template' => 'explainer'])->assertSessionHasErrors('template');
        $this->post("/v1/films/$id/idea", $this->idea(['style' => 'stick-qa-history'] + $ai))->assertSessionHasNoErrors();
        $this->get("/create/$id")->assertInertia(fn ($page) => $page->where('create.templates.1.ready', true));
        $this->post("/v1/films/$id/template", ['template' => 'explainer'])->assertSessionHasNoErrors();

        $this->post("/v1/films/$id/preview")->assertSessionHasNoErrors();
        $job = $this->work();
        $this->assertSame('succeeded', $job->state, (string) $job->error);
        $sent = array_map(fn ($n) => json_decode(json_decode(file_get_contents("$this->root/asked-$n"), true)[1], true)['message']['content'][0]['text'], range(0, 2));
        $this->assertStringContainsString('INK-RULE', $sent[0]);
        $this->assertStringContainsString('DEMO-CODE', $sent[0]);
        $this->assertStringContainsString('"/core/runtime/motion.js"', $sent[0]);
        $this->assertStringContainsString('The locksmith stops at tooth number 3.', $sent[0]);
        $this->assertStringContainsString('Do not use fetch().', $sent[1]);
        $this->assertStringContainsString('Do not import \"left-pad\"', json_encode($sent[1]));
        $this->assertStringContainsString('ReferenceError: BROKEN is not defined', $sent[2]);
        $saved = json_decode($this->film()->scene, true);
        $this->assertStringContainsString('// GOOD', $saved['code']);
        $this->assertSame([1, 'stick-qa-history'], [$saved['version'], $saved['style']]);
        $this->assertCount(6, $this->shown($id)['previews']);
        $this->assertArrayNotHasKey('scene', $this->shown($id));

        $this->post("/v1/films/$id/approve", ['version' => 1])->assertSessionHasNoErrors();
        $this->assertSame('succeeded', $this->work()->state);
        $this->assertNotNull($this->shown($id)['video']);

        DB::table('films')->where('id', $id)->update(['scene' => json_encode(['version' => 0] + $saved)]);
        $this->post("/v1/films/$id/video", ['voice' => 'studio'])->assertSessionHasNoErrors();
        $failed = $this->work();
        $this->assertSame('failed', $failed->state);
        $this->assertStringContainsString('Draw the preview again', $failed->error);

        // Back to the 3D template: its stills and the approval go.
        $this->post("/v1/films/$id/template", ['template' => 'animated_3d'])->assertSessionHasNoErrors();
        $this->assertSame([[], null], [$this->shown($id)['previews'], $this->shown($id)['approved']]);
    }

    public function test_modal_rejection_stops_before_render_submission_or_reservation(): void
    {
        $endpoint = 'https://studio--slopmachine-render-web.us-east.modal.run';
        config(['studio.modal.enabled' => true, 'studio.modal.poll_seconds' => 0, 'films.worker' => "$this->root/no-local-worker.py"]);
        Spend::setControls($this->brand->workspace_id, ['paid_enabled' => true]);
        $this->postJson('/studio-connections', ['brand_id' => $this->brand->id, 'platform' => 'modal', 'label' => 'Main', 'secret' => 'ws-private-secret',
            'settings' => ['endpoint' => $endpoint, 'token_id' => 'wk-public-id']])->assertRedirect();
        $id = $this->drafted();
        DB::table('films')->where('id', $id)->update(['template' => 'animated_3d']);
        Http::fake(["$endpoint/health" => Http::response([], 401)]);
        $this->post("/v1/films/$id/preview")->assertSessionHasNoErrors();
        $job = $this->work();
        $this->assertSame('failed', $job->state);
        $this->assertStringContainsString('Modal', $job->error);
        Http::assertSentCount(1);
        $this->assertDatabaseMissing('service_usage', ['service' => 'modal']);
    }

    public function test_stills_draw_on_modal_when_it_is_connected_and_failures_come_back(): void
    {
        $endpoint = 'https://studio--slopmachine-render-web.us-east.modal.run';
        config(['studio.modal.enabled' => true, 'studio.modal.poll_seconds' => 0, 'films.worker' => "$this->root/no-local-worker.py"]);
        Spend::setControls($this->brand->workspace_id, ['paid_enabled' => true]);
        $this->postJson('/studio-connections', ['brand_id' => $this->brand->id, 'platform' => 'modal', 'label' => 'Main', 'secret' => 'ws-private-secret',
            'settings' => ['endpoint' => $endpoint, 'token_id' => 'wk-public-id']])->assertRedirect();
        $id = $this->drafted();
        DB::table('films')->where('id', $id)->update(['template' => 'animated_3d']);
        ob_start();
        imagejpeg(imagecreatetruecolor(36, 64));
        $jpeg = ob_get_clean();
        $files = array_map(fn ($i) => ['shot' => $i, 'file' => "shot-$i.jpg", 'sha256' => hash('sha256', $jpeg)], range(0, 5));
        $polls = 0;
        $fail = false;
        Http::fake(["$endpoint/health" => Http::response(['build' => HyperFrames::BUILD]),
            "$endpoint/films" => Http::response([], 504),
            "$endpoint/films/*/files/*" => Http::response($jpeg),
            "$endpoint/films/*" => function (Request $r) use (&$polls, &$fail, $files) {
                if ($r->method() === 'DELETE') {
                    return Http::response(['ok' => true]);
                }

                if ($fail === 'uncertain') {
                    return Http::response(['state' => 'failed', 'uncertain' => true, 'seconds' => 7]);
                }
                if ($polls < 2) {
                    return Http::response([], [404, 429][$polls++]);
                }

                return ++$polls % 2 ? Http::response(['state' => 'running', 'progress' => ['done' => 2, 'total' => 6, 'step' => 'stills']], 202)
                    : Http::response($fail ? ['state' => 'failed', 'seconds' => 7, 'error' => 'Shot 1: "studio" is not a known set']
                        : ['state' => 'succeeded', 'seconds' => 41.2, 'files' => array_column($files, 'file'), 'output' => ['ok' => true, 'files' => $files]]);
            }]);

        $this->post("/v1/films/$id/preview")->assertSessionHasNoErrors();
        $job = $this->work();
        $this->assertSame('succeeded', $job->state, (string) $job->error);
        $this->assertCount(6, $this->shown($id)['previews']);
        $sent = Http::recorded(fn ($r) => $r->method() === 'POST')->first()[0];
        $this->assertTrue($sent->hasHeader('Modal-Key', 'wk-public-id') && $sent->hasHeader('Modal-Secret', 'ws-private-secret'));
        $this->assertSame(6, $sent['parts']);
        $this->assertSame(['stills', '3d', 6], [$sent['request']['mode'], $sent['request']['backend'] ?? '3d', count($sent['request']['film']['shots'])]);
        $usage = DB::table('service_usage')->sole();
        $this->assertSame(['modal', 'settled', 42], [$usage->service, $usage->state, (int) $usage->used]);
        Http::assertSent(fn ($r) => $r->method() === 'DELETE' && str_contains($r->url(), '/films/'));

        $fail = true;
        $this->post("/v1/films/$id/preview")->assertSessionHasNoErrors();
        $failed = $this->work();
        $this->assertSame('failed', $failed->state);
        $this->assertStringContainsString('failed on the server', (string) $failed->error);
        $second = DB::table('service_usage')->where('id', '!=', $usage->id)->sole();
        $this->assertSame(['settled', 7], [$second->state, (int) $second->used]);
        $this->assertCount(6, $this->shown($id)['previews'], 'a failed run leaves the stills alone');

        $fail = 'uncertain';
        $this->post("/v1/films/$id/preview")->assertSessionHasNoErrors();
        $this->assertSame('failed', $this->work()->state);
        $this->assertDatabaseHas('service_usage', ['state' => 'unknown', 'reserved' => 6 * 1200, 'used' => null]);
        $this->assertCount(3, Http::recorded(fn ($r) => $r->method() === 'POST'));

        Spend::setControls($this->brand->workspace_id, ['paid_enabled' => false]);
        $this->post("/v1/films/$id/preview")->assertSessionHasNoErrors();
        $this->assertStringContainsString('paid', strtolower((string) $this->work()->error));
    }

    public function test_a_video_split_across_modal_containers_counts_every_container(): void
    {
        config(['external.modal.gpu_enabled' => false]);
        $endpoint = 'https://studio--slopmachine-render-web.us-east.modal.run';
        config(['studio.modal.enabled' => true, 'studio.modal.poll_seconds' => 0, 'films.worker' => "$this->root/no-local-worker.py"]);
        Spend::setControls($this->brand->workspace_id, ['paid_enabled' => true]);
        $this->postJson('/studio-connections', ['brand_id' => $this->brand->id, 'platform' => 'modal', 'label' => 'Main', 'secret' => 'ws-private-secret',
            'settings' => ['endpoint' => $endpoint, 'token_id' => 'wk-public-id']])->assertRedirect();
        $id = $this->drafted();
        DB::table('films')->where('id', $id)->update(['template' => 'animated_3d']);
        ob_start();
        imagejpeg(imagecreatetruecolor(36, 64));
        $jpeg = ob_get_clean();
        exec('/usr/bin/ffmpeg -v error -f lavfi -i color=c=red:s=54x96:d=1 -pix_fmt yuv420p -y '.escapeshellarg("$this->root/film.mp4"));
        $mp4 = file_get_contents("$this->root/film.mp4");
        config(['studio.modal.monthly_seconds' => 23430]);
        $mode = null;
        Http::fake(["$endpoint/health" => Http::response(['build' => HyperFrames::BUILD]),
            "$endpoint/films" => function (Request $r) use (&$mode) {
                $mode = $r['request']['mode'];

                return Http::response(['id' => 'x'], 202);
            },
            "$endpoint/films/*/files/*" => fn (Request $r) => Http::response(str_ends_with($r->url(), '.mp4') ? $mp4 : $jpeg),
            "$endpoint/films/*" => function (Request $r) use (&$mode, $jpeg, $mp4) {
                if ($r->method() === 'DELETE') {
                    return Http::response(['ok' => true]);
                }
                if ($mode === 'stills') {
                    $files = array_map(fn ($i) => ['shot' => $i, 'file' => "shot-$i.jpg", 'sha256' => hash('sha256', $jpeg)], range(0, 5));

                    return Http::response(['state' => 'succeeded', 'seconds' => 30, 'files' => array_column($files, 'file'), 'output' => ['ok' => true, 'files' => $files]]);
                }

                // Eight containers drew for about 19 minutes each: 9,000 seconds, more than one function's limit.
                return Http::response(['state' => 'succeeded', 'seconds' => 9000.4, 'files' => ['film.mp4', 'cover.jpg'], 'output' => ['ok' => true, 'video' => 'film.mp4', 'cover' => 'cover.jpg',
                    'sha256' => hash('sha256', $mp4), 'cover_sha256' => hash('sha256', $jpeg), 'duration_ms' => 1000, 'frames' => 30, 'loudness' => ['lufs' => -14, 'true_peak' => -1.5]]]);
            }]);
        $this->post("/v1/films/$id/preview")->assertSessionHasNoErrors();
        $this->assertSame('succeeded', $this->work()->state);
        $this->post("/v1/films/$id/approve", ['version' => 1])->assertSessionHasNoErrors();
        $job = $this->work();
        $this->assertSame('succeeded', $job->state, (string) $job->error);
        $this->assertNotNull($this->shown($id)['video']);
        Http::assertSent(fn (Request $r) => $r->method() === 'POST' && ($r['parts'] ?? null) === 8);
        $this->assertEquals(16200, DB::table('service_usage')->max('reserved'));
        // The stills settled 30 s in the same second; the video's hold is the one that settled all eight containers.
        $this->assertSame([30, 9001], DB::table('service_usage')->where('state', 'settled')->orderBy('used')->pluck('used')->map(fn ($u) => (int) $u)->all());
    }

    public function test_speakers_cast_notes_and_one_item_changes(): void
    {
        $plan = $this->plan();
        $plan['cast'][0]['description'] = 'A tired locksmith in a green apron.';
        $plan['shots'][1]['speaker'] = 'hero';
        $plan['shots'][2]['speaker'] = 'ghost';
        $plan['sets'] = [['set' => 'workshop', 'time' => 'day', 'light' => 'lamp', 'description' => 'A cluttered bench under one lamp.'], ['set' => 'castle', 'time' => 'day', 'light' => 'sun', 'description' => 'Unused.']];
        $checked = FilmContract::check($plan);
        $this->assertSame(['narrator', 'hero', 'narrator'], array_column(array_slice($checked['shots'], 0, 3), 'speaker'));
        $this->assertSame(['narrator' => 'Narrator', 'hero' => 'Lock'], FilmContract::speakers($checked));
        $this->assertSame(['A cluttered bench under one lamp.'], array_column($checked['sets'], 'description'), 'notes for sets no shot uses are dropped');
        $this->assertSame('A tired locksmith in a green apron.', $checked['cast'][0]['description']);

        // A change aimed at one character touches only that character.
        $next = FilmRevision::apply($checked, 'look', json_encode(['cast' => ['name' => 'Old Lock', 'outfit' => 'suit', 'description' => 'Older now.'], 'shots' => [['shot' => 1, 'set' => 'castle']]]), [], ['kind' => 'cast', 'id' => 'hero']);
        $this->assertSame(['Old Lock', 'suit', 'Older now.', 'hero'], [$next['cast'][0]['name'], $next['cast'][0]['outfit'], $next['cast'][0]['description'], $next['cast'][0]['id']]);
        $this->assertSame($checked['shots'], $next['shots']);
        // A change aimed at a set moves only its shots and its note.
        $next = FilmRevision::apply($checked, 'look', json_encode(['set' => ['time' => 'night'], 'description' => 'The bench at night.', 'shots' => [['shot' => 2, 'visual' => 'A dark bench', 'line' => 'Changed words']]]), [], ['kind' => 'set', 'id' => 'workshop:day:lamp']);
        $this->assertSame(array_fill(0, 6, 'night'), array_column($next['shots'], 'time'));
        $this->assertSame(['A dark bench', 'The locksmith stops at tooth number 2.'], [$next['shots'][1]['visual'], $next['shots'][1]['line']]);
        $this->assertSame([['set' => 'workshop', 'time' => 'night', 'light' => 'lamp', 'description' => 'The bench at night.']], $next['sets']);

        $prompt = FilmPrompt::ask((object) ['plan' => json_encode($checked), 'language' => 'en', 'style' => null, 'seconds' => 45], 'look', 'Older', [], 0, ['kind' => 'cast', 'id' => 'hero']);
        $this->assertStringContainsString('Change only the character "hero"', $prompt);

        $id = $this->drafted();
        $ai = $this->ai(['cast' => ['description' => 'Now with a hat.', 'hat' => 'cap']]);
        $this->post("/v1/films/$id/ask", ['task' => 'look', 'wish' => 'Give him a cap', 'target' => ['kind' => 'cast', 'id' => 'nobody']] + $ai)->assertSessionHasErrors('target');
        $this->post("/v1/films/$id/ask", ['task' => 'look', 'wish' => 'Give him a cap', 'target' => ['kind' => 'cast', 'id' => 'hero']] + $ai)->assertSessionHasNoErrors();
        $this->assertSame(['kind' => 'cast', 'id' => 'hero'], $this->shown($id)['job']['target']);
        $job = $this->work();
        $this->assertSame('succeeded', $job->state, (string) $job->error);
        $progress = json_decode($job->progress, true);
        $this->assertSame([3, 3], [$progress['index'], $progress['steps']]);
        $this->assertSame('cap', $this->shown($id)['plan']['cast'][0]['hat']);
        $this->assertGreaterThan(0, DB::table('film_timings')->count(), 'each AI call is timed for the next estimate');
    }

    public function test_design_cache_skips_modal_and_queue_time_counts_toward_the_deadline(): void
    {
        $id = $this->drafted();
        DB::table('films')->where('id', $id)->update(['template' => 'animated_3d']);
        $draw = fn () => $this->post("/v1/films/$id/designs")->assertSessionHasNoErrors();
        $draw();
        $this->assertSame('succeeded', $this->work()->state);
        $saved = $this->film()->designs;
        config(['studio.modal.enabled' => true]);
        $this->postJson('/studio-connections', ['brand_id' => $this->brand->id, 'platform' => 'modal', 'label' => 'Main', 'secret' => 'ws-private-secret',
            'settings' => ['endpoint' => 'https://studio--slopmachine-render-web.modal.run', 'token_id' => 'wk-public-id']])->assertRedirect();
        Http::fake();
        $draw();
        $this->assertSame('succeeded', $this->work()->state);
        $draw();
        $this->travel(180)->seconds();
        $this->assertSame('failed', $this->shown($id)['job']['state']);
        $this->assertSame($saved, $this->film()->designs);
        Http::assertNothingSent();
    }

    public function test_the_design_sheet_draws_each_item_and_marks_changed_ones(): void
    {
        $id = $this->drafted();
        DB::table('films')->where('id', $id)->update(['template' => 'animated_3d']);
        $this->post("/v1/films/$id/designs")->assertSessionHasNoErrors();
        $job = $this->work();
        $this->assertSame(['succeeded', 'designs'], [$job->state, $job->kind], (string) $job->error);
        $this->assertSame(100.0, (float) json_decode($job->progress, true)['percent']);
        $designs = $this->shown($id)['designs'];
        $this->assertSame([['cast', 'hero'], ['set', 'workshop:day:lamp']], array_map(fn ($d) => [$d['kind'], $d['id']], $designs));
        $this->assertSame([false, false], array_column($designs, 'stale'));
        $this->get($designs[0]['url'])->assertOk();

        $plan = $this->shown($id)['plan'];
        $plan['cast'][0]['description'] = 'Taller now.';
        $this->put("/v1/films/$id/plan", ['version' => $this->film()->version, 'plan' => $plan])->assertSessionHasNoErrors();
        $this->assertSame([true, false], array_column($this->shown($id)['designs'], 'stale'));
        $this->assertSame(1, count(File::files(Films::folder($id))) - count($this->shown($id)['previews']) - 1, 'design files are kept');

        // Only the changed character is drawn again; the set keeps its picture.
        $before = array_column(json_decode($this->film()->designs, true)['images'], 'file');
        $this->post("/v1/films/$id/designs")->assertSessionHasNoErrors();
        $this->assertSame('succeeded', $this->work()->state);
        $after = array_column(json_decode($this->film()->designs, true)['images'], 'file');
        $this->assertNotSame($before[0], $after[0]);
        $this->assertSame($before[1], $after[1]);
        $this->assertSame([false, false], array_column($this->shown($id)['designs'], 'stale'));
    }

    public function test_the_ai_suggests_voices_per_speaker_and_the_owner_confirms_them(): void
    {
        config(['studio.elevenlabs.enabled' => true]);
        Spend::setControls($this->brand->workspace_id, ['paid_enabled' => true]);
        $this->ai(); // The AI's connection first: ai() reuses the first saved connection.
        $this->postJson('/studio-connections', ['brand_id' => $this->brand->id, 'platform' => 'elevenlabs', 'label' => 'Main', 'secret' => 'sk-voice-key',
            'settings' => ['voice_id' => 'Default0Voice01', 'model_id' => 'eleven_v4']])->assertRedirect();
        $mine = ['voice_id' => 'Mine00000Voice1', 'name' => 'Mine', 'labels' => ['gender' => 'female'], 'preview_url' => 'https://storage.googleapis.com/a/mine.mp3'];
        $library = fn ($n) => ['voice_id' => "Lib0000000Voice$n", 'public_owner_id' => 'Owner00000000001', 'name' => "Library $n", 'gender' => 'male', 'language' => 'en', 'preview_url' => "https://api.us.elevenlabs.io/v1/s/$n.mp3"];
        Http::fake([
            'https://api.elevenlabs.io/v2/voices*' => Http::response(['voices' => [$mine]]),
            'https://api.elevenlabs.io/v1/shared-voices*' => Http::response(['voices' => [$library(1), $library(2), $library(3)]]),
            'https://api.elevenlabs.io/v1/voices/add/*' => Http::response(['voice_id' => 'Added0000Voice1']),
            'https://api.us.elevenlabs.io/*' => Http::response('ID3-sample-bytes'),
        ]);
        $plan = $this->plan();
        $plan['shots'][1]['speaker'] = 'hero';
        $id = $this->create();
        $this->post("/v1/films/$id/import", ['reply' => json_encode($plan)])->assertSessionHasNoErrors();
        $pick = fn ($ids) => array_map(fn ($v) => ['voice_id' => $v, 'reason' => 'Fits'], $ids);
        $ai = $this->ai(['voices' => ['narrator' => $pick(['Mine00000Voice1', 'Lib0000000Voice1', 'Unknown'])]],
            ['voices' => ['narrator' => $pick(['Mine00000Voice1', 'Lib0000000Voice1', 'Lib0000000Voice2']), 'hero' => $pick(['Lib0000000Voice3', 'Lib0000000Voice2', 'Mine00000Voice1'])]]);
        $this->post("/v1/films/$id/ask", ['task' => 'voices'] + $ai)->assertSessionHasNoErrors();
        $job = $this->work();
        $this->assertSame('succeeded', $job->state, (string) $job->error);
        $asked = json_decode(json_decode(file_get_contents("$this->root/asked-0"), true)[1], true)['message']['content'][0]['text'];
        $this->assertStringContainsString('Library 2', $asked);
        $this->assertStringContainsString('Give three voices from the list for \"narrator\"', json_encode(json_decode(json_decode(file_get_contents("$this->root/asked-1"), true)[1], true)['message']['content'][0]['text']));
        $film = $this->shown($id);
        $this->assertSame(['narrator' => 'Narrator', 'hero' => 'Lock'], $film['speakers']);
        $this->assertSame(['Lib0000000Voice3', 'Lib0000000Voice2', 'Mine00000Voice1'], array_column($film['voice_suggestions']['hero'], 'voice_id'));
        $this->assertArrayNotHasKey('owner_id', $film['voice_suggestions']['hero'][0]);
        $this->assertSame('ID3-sample-bytes', $this->get("/v1/films/$id/voice-sample/hero/0")->assertOk()->assertHeader('Content-Type', 'audio/mpeg')->getContent());
        $this->get("/v1/films/$id/voice-sample/ghost/0")->assertNotFound();

        $this->post("/v1/films/$id/video", ['voice' => 'studio'])->assertSessionHasErrors('film');
        $this->post("/v1/films/$id/voices", ['voices' => ['narrator' => 'Mine00000Voice1', 'hero' => 'Nope'], 'voice_model' => 'eleven_v3'])->assertSessionHasErrors('voices');
        $this->post("/v1/films/$id/voices", ['voices' => ['narrator' => 'Mine00000Voice1', 'hero' => 'Lib0000000Voice3'], 'voice_model' => 'eleven_v3'])->assertSessionHasNoErrors();
        $voices = $this->shown($id)['voices'];
        $this->assertSame(['Mine00000Voice1', 'Added0000Voice1'], [$voices['narrator']['voice_id'], $voices['hero']['voice_id']]);
        Http::assertSent(fn ($r) => str_contains($r->url(), '/voices/add/Owner00000000001/Lib0000000Voice3') && $r['new_name'] === 'Library 3');

        // The video speaks each line in its speaker's voice.
        DB::table('films')->where('id', $id)->update(['template' => 'animated_3d', 'approved' => $this->film()->version]);
        $this->post("/v1/films/$id/video", ['voice' => 'elevenlabs'])->assertSessionHasNoErrors();
        $speakers = json_decode(DB::table('film_jobs')->where('state', 'queued')->value('input'), true)['speakers'];
        $this->assertSame(['Mine00000Voice1', 'Added0000Voice1', 'eleven_v3'], [$speakers['narrator']['voice_id'], $speakers['hero']['voice_id'], $speakers['hero']['model_id']]);
        $this->post("/v1/films/$id/cancel");
        DB::table('films')->where('id', $id)->update(['voices' => json_encode(['narrator' => $voices['narrator']])]);
        $this->post("/v1/films/$id/video", ['voice' => 'elevenlabs'])->assertSessionHasErrors('voice');
    }

    public function test_progress_has_steps_a_rising_percentage_and_estimates(): void
    {
        $id = $this->create();
        $job = (string) Str::uuid7();
        DB::table('film_jobs')->insert(['id' => $job, 'film_id' => $id, 'kind' => 'draft', 'version' => 0, 'state' => 'running', 'input' => '{}', 'created_at' => now(), 'updated_at' => now()]);
        $read = fn () => json_decode(DB::table('film_jobs')->where('id', $job)->value('progress'), true);
        foreach ([40, 20, 60] as $s) {
            Progress::record('scene:x:y', $s);
        }
        $this->assertSame(40, Progress::median('scene:x:y'));
        $p = new Progress($job, ['Writing' => 60, 'Checking' => 10, 'Drawing' => 30]);
        $p->step('Writing')->expect('scene:x:y', 99);
        $this->assertSame(['since' => $read()['estimate']['since'], 'seconds' => 40, 'from' => 0, 'to' => 60], $read()['estimate']);
        $tick = $p->writer(fn () => true, 10000, 'lines');
        $tick('Thinking it through', ['chars' => 5000]);
        $p->save(true);
        $this->assertSame([1, 3, 'Thinking it through', 30.0, null], [$read()['index'], $read()['steps'], $read()['step'], (float) $read()['percent'], $read()['estimate']]);
        $this->assertStringContainsString('lines written', $read()['detail']);
        $p->step('Drawing')->count(3, 6, '3 of 6 stills');
        $p->save(true);
        $this->assertSame([3, 85.0, '3 of 6 stills'], [$read()['index'], (float) $read()['percent'], $read()['detail']]);
        $p->step('Checking'); // going back never lowers the bar
        $this->assertSame([3, 85.0], [$read()['index'], (float) $read()['percent']]);
    }

    public function test_a_scene_reply_is_checked_before_it_runs(): void
    {
        $ok = "```js\nimport * as THREE from 'three';\nimport { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';\nimport { ExplainerStage } from '/core/runtime/stage.js';\n"
            .str_repeat("// padding\n", 20)."const st = new ExplainerStage({}); st.start((t) => {});\n```";
        $this->assertStringStartsWith('import * as THREE', Explainer::code("Sure!\n$ok"));
        foreach (['eval("1")', 'new Function("x")', 'import("/core/runtime/x.js")', 'new WebSocket("ws://x")', 'navigator.sendBeacon("/x")', 'localStorage.x = 1',
            "import fs from 'node:fs'", "import x from '/core/runtime/../../etc/passwd.js'", "import x from 'https://cdn.example/x.js'"] as $bad) {
            try {
                Explainer::code(str_replace('// padding', $bad, $ok));
                $this->fail("Accepted: $bad");
            } catch (InvalidFilm) {
                $this->addToAssertionCount(1);
            }
        }
        $this->expectException(InvalidFilm::class);
        Explainer::code('```js'."\nconsole.log(1);\n".str_repeat('// x', 100).'```');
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

        // The waiting preview expires even when another worker still holds the lane.
        $this->travel(4)->minutes();
        $lock = fopen(storage_path('app/private/film-lanes/preview.lock'), 'c');
        $this->assertTrue(flock($lock, LOCK_EX | LOCK_NB));
        $this->assertSame('queued', $this->shown($other)['job']['state']);
        $this->travel(1)->minutes();
        $this->assertSame('failed', $this->shown($other)['job']['state']);
        fclose($lock);
        $this->assertSame(['failed', 'The preview reached the five-minute limit. Try again.'], [($job = $this->shown($other)['job'])['state'], $job['error']]);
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
            $this->assertSame($model, $input()['speakers']['narrator']['model_id'] ?? null);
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
        File::ensureDirectoryExists(Films::folder($id));
        file_put_contents(Films::folder($id).'/partial.mp4', 'incomplete');
        $this->get("/v1/films/$id/files/partial.mp4?download=1")->assertNotFound();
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
