<?php

namespace Tests\Feature;

use App\Services\Films\InvalidFilm;
use App\Services\Films\ScenePlanner;
use Symfony\Component\Process\Process;
use Tests\TestCase;

class ScenePlannerTest extends TestCase
{
    public function test_compact_scene_is_data_only_and_draws_both_modes(): void
    {
        $plan = ['cast' => [['id' => 'a', 'name' => 'A', 'description' => 'pilot']], 'objects' => [['id' => 'b', 'name' => 'B']], 'shots' => [['set' => 'city', 'time' => 'day', 'light' => 'sun', 'actors' => [['id' => 'a']], 'props' => [['kind' => 'b']], 'line' => 'Hi', 'visual' => 'Town']]];
        $film = (object) ['style' => 'casually-minimal-doodle', 'plan' => json_encode($plan), 'language' => 'en'];
        $this->assertNull(ScenePlanner::prompt($film, $plan, 'custom module'));
        $this->assertTrue(ScenePlanner::compact(ScenePlanner::prompt($film, $plan, null)));
        $reply = ['version' => 'scene.v1', 'cast' => ['cap'], 'sets' => ['city'], 'objects' => ['book'], 'shots' => [['push', 'wave', 'wipe', '</script>']]];
        $code = ScenePlanner::compile(json_encode($reply), $film);
        $this->assertStringNotContainsString('</script>', $code);
        $this->assertSame($code, ScenePlanner::compile(json_encode($reply), $film));
        $program = <<<'JS'
        const ctx = new Proxy({}, {get:()=>()=>{}});
        class ExplainerStage {
            start(draw){
                for (const [mode,kind,id] of [['film'],['sheet','cast','a'],['sheet','set','city:day:sun'],['sheet','object','b']]){
                    window.FILM.mode=mode;
                    window.FILM.shots=[{start:0,end:1,kind,id}];
                    draw(.5,{ctx,drawCaptions(){}});
                }
            }
        }
        const window={FILM:{}};
        JS;
        $process = new Process(['node', '-e', $program.preg_replace('/^import .*$/m', '', $code)]);
        $process->mustRun();
        foreach (['shots' => [], 'cast' => ['eval()'], 'sets' => ['unknown'], 'objects' => [[]], 'extra' => true] as $key => $bad) {
            try {
                ScenePlanner::compile(json_encode([$key => $bad] + $reply), $film);
                $this->fail($key);
            } catch (InvalidFilm $e) {
                $this->assertNotEmpty($e->problems);
            }
        }
    }
}
