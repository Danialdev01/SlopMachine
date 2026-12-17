<?php

namespace Tests\Feature;

use App\Services\AI\LocalRefinementPlanner;
use App\Services\Briefs;
use App\Services\Creative\Craft;
use App\Services\Storyboards;
use App\Services\Templates\Mapper;
use App\Services\Templates\Scripts;
use App\Services\Templates\TemplateContract;
use App\Services\Templates\TemplateRefinement;
use Tests\TestCase;

/** Writing rules, story structures, storyboard pace and the honesty note. */
class CraftTest extends TestCase
{
    private function spec(array $overrides = []): array
    {
        $revision = (object) ['format' => 'AI Pet Comedy', 'platform' => 'YouTube', 'audience' => 'Curious adults', 'hook' => 'Open on a detail',
            'beats' => json_encode(['Question', 'Demonstrate', 'Compare', 'Answer', 'Recap']), 'parameters' => json_encode(['duration_ms' => [30000, 45000], 'shots' => [5, 8], 'hook_ms' => [200, 2000]]),
            'premises' => json_encode(array_map(fn ($n) => ['character' => "maker $n", 'action' => "pours $n", 'location' => "shop $n", 'payoff' => "steam $n"], ['one', 'two', 'three']))];

        return [...Mapper::fromRevision($revision, ['style' => 'generative']), ...$overrides];
    }

    public function test_five_structures_write_distinct_lines_that_pass_their_own_checks_in_both_languages(): void
    {
        $this->assertCount(5, Craft::STORIES);
        $this->assertCount(4, Craft::HOOKS);
        foreach (['en', 'ms'] as $language) {
            $seen = [];
            foreach (array_keys(Craft::STORIES) as $story) {
                $spec = $this->spec(['language' => $language, 'story' => $story, 'hook' => Craft::HOOKS[Craft::STORIES[$story]['hook']], 'beats' => Craft::beats($story, 5, $language)]);
                $script = Scripts::draft($spec, 'teh tarik');
                $lines = array_column($script['scenes'], 'narration');
                $this->assertCount(5, array_unique($lines), "$story $language");
                $this->assertSame([], Craft::script($lines), "$story $language");
                $seen[] = implode('|', $lines);
                $this->assertSame($script, Scripts::draft($spec, 'teh tarik'));
                foreach (range(2, 8) as $count) {
                    $beats = Craft::beats($story, $count, $language);
                    $this->assertCount($count, array_unique($beats));
                    $ending = array_slice(Craft::STORIES[$story]['steps'], -1)[0];
                    $this->assertSame($ending[$language === 'ms' ? 1 : 0], $beats[$count - 1]);
                    $spoken = array_filter(Craft::lines($story, $count, $language, 'teh tarik'));
                    $this->assertSame($spoken, array_unique($spoken), 'a step is never spoken twice');
                }
            }
            $this->assertCount(5, array_unique($seen));
        }
    }

    public function test_templates_without_a_story_keep_their_script_and_digest(): void
    {
        $spec = $this->spec();
        $this->assertArrayNotHasKey('story', TemplateContract::rules($spec)['rules']);
        $plain = Scripts::draft($spec, 'teh tarik');
        $this->assertSame(array_column($plain['scenes'], 'narration'), array_column(Scripts::draft($spec + ['story' => 'neutral'], 'teh tarik')['scenes'], 'narration'));
        $this->assertNotSame($plain['rules_digest'], Scripts::draft($spec + ['story' => 'chain'], 'teh tarik')['rules_digest']);
        $this->expectExceptionMessage('story');
        TemplateContract::validate($spec + ['story' => 'copied']);
    }

    public function test_refinement_understands_story_and_voice_requests(): void
    {
        $spec = $this->spec();
        $found = LocalRefinementPlanner::propose($spec, 'Use the problem chain story. Use the ElevenLabs voice.');
        $this->assertSame([], $found['ignored']);
        $after = TemplateRefinement::apply($spec, TemplateRefinement::normalize($spec, $found['ops']));
        $this->assertSame(['chain', 'licensed_voice', 'One simple act', 'Full circle'], [$after['story'], $after['audio']['voice'], $after['beats'][0], $after['beats'][4]]);
        TemplateContract::validate($after);
        $back = LocalRefinementPlanner::propose($after, 'Guna suara tempatan');
        $this->assertSame([['op' => 'set', 'path' => 'audio.voice', 'value' => 'owner_narration']], $back['ops']);
    }

    public function test_script_findings_name_the_scene_and_the_rule(): void
    {
        $long = trim(str_repeat('word ', 27)).'.';
        $codes = fn (array $lines) => array_map(fn ($f) => [$f['code'], $f['scene']], Craft::script($lines));
        $this->assertSame([], $codes(['Why does this boat wear stripes?', 'One look and you know.']));
        $this->assertSame([['hook_long', 1], ['sentence_long', 1]], $codes([$long, 'Short end.']));
        $this->assertSame([['filler', 1], ['filler', 2]], $codes(['Did you know boats float?', 'Jangan lupa follow.']));
        $this->assertSame([['closer_long', 2]], $codes(['Short start.', trim(str_repeat('word ', 16)).'.']));
        $this->assertSame([], Craft::script([]));
    }

    public function test_storyboards_change_the_picture_every_two_to_four_seconds_and_show_each_claim(): void
    {
        foreach ([500, 1600, 4000, 4001, 5000, 9100, 60000] as $ms) {
            $at = Storyboards::visuals($ms);
            $edges = [...$at, $ms];
            $this->assertSame(0, $at[0]);
            foreach ($at as $i => $start) {
                $held = $edges[$i + 1] - $start;
                $this->assertLessThanOrEqual(4000, $held);
                $this->assertTrue($held >= 2000 || count($at) === 1);
            }
        }
        $this->assertCount(2, Storyboards::visuals(4000, 'First idea. Second idea.'));
        $this->assertCount(1, Storyboards::visuals(3000, 'First idea. Second idea.'));
        $codes = fn (array $scenes) => array_map(fn ($f) => [$f['code'], $f['scene']], Storyboards::review($scenes));
        $this->assertSame([], $codes([['text' => 'Short opening.', 'duration_ms' => 1500, 'visuals' => [0]], ['text' => 'One idea.', 'duration_ms' => 5000, 'visuals' => [0, 2500]]]));
        $this->assertSame([['visual_slow', 1], ['visual_fast', 2], ['claim_unseen', 2]],
            $codes([['text' => 'Held.', 'duration_ms' => 5000, 'visuals' => [0]], ['text' => 'One. Two.', 'duration_ms' => 1500, 'visuals' => [0]]]));
    }

    public function test_the_honesty_note_never_presents_storytelling_as_fact(): void
    {
        $claims = [['text' => 'Ice floats on water', 'citation' => 1, 'reviewed' => true], ['text' => 'Nobody noticed', 'citation' => null, 'reviewed' => true], ['text' => 'Unchecked', 'citation' => 1, 'reviewed' => false]];
        $note = Craft::honesty($claims, [['url' => 'https://science.example/ice']], ['The talking cube'], ['Ice floats on water.', 'A cube wakes up.']);
        $this->assertSame([['text' => 'Ice floats on water', 'source' => 'https://science.example/ice']], $note['facts']);
        $this->assertSame(['Nobody noticed', 'Unchecked'], $note['unsourced']);
        $this->assertSame([['The talking cube'], ['A cube wakes up.'], 'imagined'], [$note['invented'], $note['storytelling'], $note['kind']]);
        $this->assertTrue(Craft::framed(['What if ice could talk?']));
        $this->assertFalse(Craft::framed(['Ice talks.']));
    }

    public function test_planner_prompts_carry_the_rules(): void
    {
        $prompt = Briefs::subscriptionPrompt();
        $this->assertStringContainsString(Craft::guidance(), $prompt);
        $this->assertStringContainsString('Return only a JSON object', $prompt);
        foreach (Craft::STORIES as $story) {
            $this->assertStringContainsString($story['label'], $prompt);
        }
    }
}
