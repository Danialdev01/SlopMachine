<?php

namespace App\Services\AI;

use RuntimeException;

/**
 * Test-only deterministic planner. It reads only the evidence block of the prompt it is given, like
 * any planner, and drafts a minimal valid analysis.v1. Scripted raw responses
 * (config studio.ai.fixture_responses) let tests exercise malformed output and the single repair.
 * It refuses to run outside the testing environment or unless studio.ai.fixture_planner is true.
 */
final class LocalFixturePlanner implements Planner
{
    public static int $calls = 0;

    public static array $prompts = [];

    public function kind(): string
    {
        return 'local_fixture';
    }

    public function automatic(): bool
    {
        return true;
    }

    public static function allowed(): bool
    {
        return app()->environment('testing') && config('studio.ai.fixture_planner') === true;
    }

    public function status(object $brand, ?object $profile, string $task): PlannerStatus
    {
        return self::allowed()
            ? new PlannerStatus('test_only', 'Deterministic local fixture for tests.', ['text' => true, 'vision' => true])
            : new PlannerStatus('disabled', 'The local fixture planner exists for automated tests only.');
    }

    public function propose(?object $profile, string $prompt): string
    {
        self::allowed() || throw new RuntimeException('The local fixture planner is test-only.');
        self::$prompts[] = $prompt;
        $scripted = config('studio.ai.fixture_responses', []);
        $answer = $scripted[self::$calls] ?? null;
        self::$calls++;
        if ($answer !== null) {
            return $answer;
        }
        if (! preg_match('/\nBEGIN EVIDENCE\n(.*)\nEND EVIDENCE\n/s', $prompt, $m)) {
            throw new RuntimeException('No evidence block.');
        }

        return json_encode(self::draft(json_decode($m[1], true, 64, JSON_THROW_ON_ERROR)), JSON_THROW_ON_ERROR);
    }

    /** A minimal valid analysis built only from a planner packet (AnalysisPrompt::packet). */
    public static function draft(array $p): array
    {
        $vision = (bool) $p['frame_access'];
        $byId = array_column($p['evidence'], null, 'id');
        $cite = [];
        $use = function (string $id) use (&$cite, $byId) {
            if (isset($byId[$id])) {
                $cite[$id] = $byId[$id];

                return true;
            }

            return false;
        };
        $voice = (bool) $p['audio']['voice'];
        $scenes = [];
        foreach ($p['scenes'] as $n => $s) {
            $refs = array_values(array_filter($s['evidence'], $use));
            $line = collect($p['transcript']['segments'])->first(fn ($t) => $t['start_ms'] >= $s['start_ms'] && $t['start_ms'] < $s['end_ms']);
            if ($line && $use($line['id'])) {
                $refs[] = $line['id'];
            }
            $cues = array_values(array_slice(array_filter($p['audio']['onsets_ms'], fn ($t) => $t >= $s['start_ms'] && $t < $s['end_ms']), 0, 3));
            $scenes[] = ['id' => $s['id'], 'start_ms' => $s['start_ms'], 'end_ms' => $s['end_ms'], 'purpose' => 'Beat '.($n + 1).' of the explanation',
                'transcript' => $line['id'] ?? null, 'visual' => $vision ? 'Subject framed in the centre' : null, 'background' => $vision ? 'Plain backdrop' : null,
                'objects' => [], 'characters' => [], 'motion' => $vision ? 'Steady' : null, 'camera' => $vision ? 'Fixed' : null,
                'captions' => $vision ? 'Key word highlighted' : null, 'audio_cues_ms' => $cues, 'transition' => $n === count($p['scenes']) - 1 ? 'none' : 'cut',
                'rule' => 'Change the picture when the idea changes', 'evidence' => array_values(array_unique($refs))];
        }
        $use('frame:first');
        $analysis = [
            'schema' => 'analysis.v1',
            'media' => $p['media'],
            'overview' => ['topic' => 'Everyday science question', 'niche' => 'science', 'purpose' => 'Explain one cause in a few beats', 'audience' => 'Curious beginners'],
            'hook' => ['statement' => null, 'visual' => $vision ? 'Opening frame poses the question' : null, 'technique' => 'question',
                'end_ms' => min($p['scenes'][0]['end_ms'], 5000), 'evidence' => ['frame:first']],
            'trend' => ['type' => 'educational', 'viral_hypothesis' => 'A familiar question answered quickly may hold attention', 'confidence' => 0.4, 'basis' => 'inferred'],
            'story' => ['beats' => ['question', 'demonstration', 'answer'], 'retention' => ['answer arrives in the final scene'], 'ending' => 'State the answer plainly', 'cta' => null],
            'visual' => ['style' => 'faceless', 'palette' => [], 'type' => $vision ? 'Bold sans serif' : null, 'layout' => $vision ? 'Centred subject' : null],
            'editing' => ['shots' => count($p['scenes']), 'pace' => 'One idea per shot', 'transitions' => ['cut']],
            'audio' => ['voice' => $voice ? 'Single narrator' : null, 'music' => null, 'effects' => [], 'rhythm_bpm' => null],
            'captions' => ['placement' => $vision ? 'Lower safe area' : null, 'emphasis' => $vision ? 'Key noun' : null, 'animation' => $vision ? 'Word highlight' : null],
            'production' => ['assets' => ['Original diagrams'], 'complexity' => 'low', 'fit' => 'faceless'],
            'originality' => ['reuse' => ['Question then answer structure'], 'replace' => ['script', 'art', 'audio']],
            'scenes' => $scenes,
            'evidence' => array_values($cite),
            'unknown' => [],
        ];
        $unknown = [];
        $collect = function (array $value) use (&$collect, &$unknown) {
            foreach ($value as $key => $item) {
                if ($item === null) {
                    $unknown[] = (string) $key;
                } elseif (is_array($item)) {
                    $collect($item);
                }
            }
        };
        $collect($analysis);
        $analysis['unknown'] = array_values(array_unique($unknown));

        return $analysis;
    }
}
