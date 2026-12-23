<?php

namespace Tests\Feature;

use App\Services\Films\FilmLog;
use App\Services\Films\Films;
use App\Services\Films\FilmWorker;
use App\Services\OwnerProvisioner;
use App\Services\Spend;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Artisan;
use Illuminate\Support\Facades\Crypt;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\File;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\Process;
use Illuminate\Support\Str;
use Tests\TestCase;

class FilmLogTest extends TestCase
{
    use RefreshDatabase;

    private const KEY = 'sk-example-private-key';

    private string $root;

    private object $brand;

    private string $film;

    protected function setUp(): void
    {
        parent::setUp();
        Http::preventStrayRequests();
        Process::fake();
        $this->root = sys_get_temp_dir().'/film-log-'.Str::uuid();
        File::makeDirectory("$this->root/kit/references/source/src", 0700, true);
        file_put_contents("$this->root/kit/SKILL.md", "# Kit\n\n## 1. STORY\nSTORY-RULE\n");
        file_put_contents("$this->root/kit/references/source/src/draw.ts", '');
        File::makeDirectory("$this->root/storage/app/private", 0700, true);
        $this->app->useStoragePath("$this->root/storage");
        config(['films.animated_3d' => "$this->root/kit", 'films.renderer' => true, 'films.worker' => base_path('tests/Fixtures/film-worker.py'), 'studio.outbound_paused' => false]);
        $this->actingAs(OwnerProvisioner::create('Owner', 'log@example.test', 'example-password'));
        $this->brand = DB::table('brands')->sole();
        Spend::setControls($this->brand->workspace_id, ['paid_enabled' => true]);
        $writer = (string) Str::uuid();
        DB::table('studio_connections')->insert(['id' => $writer, 'brand_id' => $this->brand->id, 'platform' => 'openrouter', 'label' => 'Main', 'secret' => Crypt::encryptString(self::KEY), 'created_at' => now(), 'updated_at' => now()]);
        $this->film = (string) Str::uuid();
        DB::table('films')->insert(['id' => $this->film, 'workspace_id' => $this->brand->workspace_id, 'brand_id' => $this->brand->id, 'title' => 'The spare key', 'description' => 'Why one tooth is uncut.',
            'language' => 'en', 'seconds' => 45, 'writer' => $writer, 'model' => 'anthropic/claude-opus-5.5', 'images' => '[]', 'links' => '[]', 'previews' => '{}', 'template' => 'animated_3d', 'created_at' => now(), 'updated_at' => now()]);
    }

    protected function tearDown(): void
    {
        File::deleteDirectory($this->root);
        parent::tearDown();
    }

    private function work(string $kind, array $input = []): string
    {
        Films::start($this->brand, Films::find($this->brand, $this->film), $kind, $input);
        $id = DB::table('film_jobs')->where('state', 'queued')->sole()->id;
        FilmWorker::run($id);

        return $id;
    }

    private function log(string $job, string $file): array
    {
        return json_decode(File::get(FilmLog::folder($this->film, $job)."/$file"), true);
    }

    private static function reply(string $text): array
    {
        return ['id' => 'gen-1', 'usage' => ['total_tokens' => 66], 'choices' => [['finish_reason' => 'stop', 'message' => ['content' => $text]]]];
    }

    public function test_every_prompt_reply_and_rejection_of_a_draft_is_kept_without_keys(): void
    {
        $plan = json_encode(require base_path('tests/Fixtures/deadline.php'), JSON_THROW_ON_ERROR);
        Http::fakeSequence()->push(self::reply('broken reply '.self::KEY))->push(self::reply($plan));
        $id = $this->work('draft');
        $job = $this->log($id, 'job.json');
        $folder = FilmLog::folder($this->film, $id);
        $this->assertSame(['succeeded', 2, ['total_tokens' => 66]], [$job['state'], count($job['ai']), $job['ai'][0]['usage']]);
        $this->assertStringContainsString('The spare key', File::get("$folder/ai-01/prompt.txt"));
        $this->assertStringStartsWith('broken reply', File::get("$folder/ai-01/reply.txt"));
        $this->assertSame($plan, File::get("$folder/ai-02/reply.txt"));
        $this->assertStringContainsString('reply_rejected', File::get("$folder/events.jsonl"));
        $this->assertNull($this->log($id, 'film.json')['plan']);
        $this->assertNotEmpty($this->log($id, 'result.json')['plan']['shots']);
        foreach (File::allFiles($folder) as $file) {
            $this->assertStringNotContainsString(self::KEY, $file->getContents(), $file->getRelativePathname());
            $this->assertSame('0600', substr(sprintf('%o', $file->getPerms()), -4));
        }

        $this->assertSame(0, Artisan::call('studio:film-log', ['--json' => true]));
        $this->assertSame([$id, 1], [($shown = json_decode(Artisan::output(), true)[0])['job'], $shown['rejected']]);
        $this->artisan('studio:film-log', ['job' => $id])->expectsOutputToContain('reply_rejected')->assertSuccessful();
        $this->artisan('studio:film-log', ['job' => 'none'])->assertFailed();
    }

    public function test_a_failed_ai_call_keeps_the_provider_answer(): void
    {
        Http::fake(['*' => Http::response('{"error":{"message":"slow down"}}', 429)]);
        $id = $this->work('draft');
        $this->assertSame(['failed', 'failed'], [($job = $this->log($id, 'job.json'))['state'], $job['ai'][0]['state']]);
        $this->assertStringContainsString('slow down', File::get(FilmLog::folder($this->film, $id).'/ai-01/events.jsonl'));
        $this->assertStringContainsString('"exception"', File::get(FilmLog::folder($this->film, $id).'/events.jsonl'));
    }

    public function test_replaced_and_deleted_pictures_and_videos_are_kept(): void
    {
        $plan = require base_path('tests/Fixtures/deadline.php');
        $plan['shots'] = array_slice($plan['shots'], 0, 3);
        DB::table('films')->where('id', $this->film)->update(['plan' => json_encode($plan), 'version' => 1]);
        $first = $this->work('preview');
        $this->assertSame('succeeded', $this->log($first, 'job.json')['renders'][0]['state'], DB::table('film_jobs')->find($first)->error ?? '');
        $old = json_decode(DB::table('films')->value('previews'), true)[0]['file'];
        $kept = FilmLog::folder($this->film, $first).'/render-01/shot-0.jpg';
        // The film's own copy and the log are one file on disk.
        $this->assertSame(fileinode(Films::folder($this->film)."/$old"), fileinode($kept));
        $this->work('preview');
        $this->assertFileDoesNotExist(Films::folder($this->film)."/$old");
        $this->assertFileExists($kept);
        $video = $this->work('video');
        $this->assertFileExists($film = FilmLog::folder($this->film, $video).'/render-01/film.mp4');

        // A picture from before logging started is moved aside instead of lost.
        $lone = Films::folder($this->film).'/'.Str::uuid().'.jpg';
        file_put_contents($lone, 'earlier');
        $this->work('preview');
        $this->assertFileExists(FilmLog::root()."/$this->film/earlier/".basename($lone));

        Films::delete($this->brand, Films::find($this->brand, $this->film));
        $this->assertDirectoryDoesNotExist(Films::folder($this->film));
        $this->assertFileExists($film);
    }

    public function test_a_failed_render_keeps_its_request_and_log(): void
    {
        $plan = ['title' => 'Break'] + require base_path('tests/Fixtures/deadline.php');
        DB::table('films')->where('id', $this->film)->update(['plan' => json_encode($plan), 'version' => 1]);
        $id = $this->work('preview');
        $this->assertSame('failed', $this->log($id, 'job.json')['renders'][0]['state']);
        $this->assertStringContainsString('scene failed', File::get(FilmLog::folder($this->film, $id).'/render-01/log.txt'));
        $this->assertSame('Break', $this->log($id, 'render-01/request.json')['film']['title']);
    }

    public function test_a_log_that_cannot_be_written_never_fails_the_job(): void
    {
        file_put_contents(FilmLog::root(), 'in the way');
        Http::fake(['*' => Http::response(self::reply(json_encode(require base_path('tests/Fixtures/deadline.php'))))]);
        $this->assertSame('succeeded', DB::table('film_jobs')->find($this->work('draft'))->state);
    }

    public function test_the_streamed_part_of_a_stopped_reply_is_kept(): void
    {
        Http::fake(['*' => function () {
            FilmLog::raw(json_encode(['type' => 'stream_event', 'event' => ['delta' => ['type' => 'text_delta', 'text' => 'Half a ']]])."\n"
                .json_encode(['type' => 'stream_event', 'event' => ['delta' => ['text' => 'film']]])."\n", 'warned');

            return Http::response([], 500);
        }]);
        $folder = FilmLog::folder($this->film, $this->work('draft')).'/ai-01';
        $this->assertSame(['Half a film', 'warned'], [File::get("$folder/streamed.txt"), File::get("$folder/stderr.txt")]);
    }
}
