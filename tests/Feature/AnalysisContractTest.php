<?php

namespace Tests\Feature;

use App\Services\AI\AnalysisContract;
use App\Services\AI\AnalysisPrompt;
use App\Services\AI\LocalFixturePlanner;
use App\Services\AI\ManualCorrectionRequired;
use App\Services\MediaAnalysis\MediaAnalyzer;
use Illuminate\Support\Facades\Storage;
use Illuminate\Validation\ValidationException;
use Tests\TestCase;

/** PLAN2-06. contracts/clone/analysis.v1.json and its PHP validation against measured evidence. */
class AnalysisContractTest extends TestCase
{
    private static array $cache = [];

    private array $evidence;

    private array $valid;

    protected function setUp(): void
    {
        parent::setUp();
        Storage::fake('local');
        $this->evidence = $this->measure('english');
        $this->valid = LocalFixturePlanner::draft(AnalysisPrompt::packet($this->evidence, true));
    }

    private function measure(string $name): array
    {
        if (! isset(self::$cache[$name])) {
            $fixture = MediaFixtures::$name();
            config(['studio.analysis.transcriber' => 'fixture', 'studio.analysis.ocr' => 'none',
                'studio.analysis.fixture_transcripts' => isset($fixture['transcript']) ? [hash_file('sha256', $fixture['path']) => $fixture['transcript']] : []]);
            self::$cache[$name] = MediaAnalyzer::configured()->analyze($fixture['path'], 'research-evidence/contract');
        }

        return self::$cache[$name];
    }

    /** Asserts rejection and that some error message contains $expect. */
    private function rejects(mixed $analysis, string $expect, ?array $evidence = null, array $capabilities = ['vision' => true]): void
    {
        try {
            AnalysisContract::validate($analysis, $evidence ?? $this->evidence, $capabilities);
            $this->fail("Accepted, expected: $expect");
        } catch (ValidationException $e) {
            $messages = implode(' | ', AnalysisContract::flatten($e));
            $this->assertStringContainsString($expect, $messages);
        }
    }

    private function with(callable $change): array
    {
        $a = $this->valid;
        $change($a);

        return $a;
    }

    public function test_schema_file_is_strict_versioned_and_covers_every_section_6_group(): void
    {
        $schema = AnalysisContract::schema();
        $this->assertSame(['urn:slopmachine:contract:clone:analysis.v1', 1, 'analysis.v1'], [$schema['$id'], $schema['x-schema-version'], $schema['properties']['schema']['const']]);
        $groups = ['schema', 'media', 'overview', 'hook', 'trend', 'story', 'visual', 'editing', 'audio', 'captions', 'production', 'originality', 'scenes', 'evidence', 'unknown'];
        $this->assertSame($groups, $schema['required']);
        $this->assertSame($groups, array_keys($schema['properties']));
        $this->assertSame(['evergreen', 'educational', 'news', 'meme', 'seasonal', 'emerging', 'unknown'], $schema['properties']['trend']['properties']['type']['enum']);
        // Every object is a strict allowlist with all fields required; every free string has a length limit.
        $walk = function (array $node, string $path) use (&$walk) {
            if (($node['type'] ?? null) === 'object') {
                $this->assertFalse($node['additionalProperties'], "$path allowlist");
                $this->assertSame(array_keys($node['properties']), $node['required'], "$path required");
            }
            if (in_array('string', (array) ($node['type'] ?? []), true) && ! isset($node['enum']) && ! isset($node['const'])) {
                $this->assertTrue(isset($node['maxLength']) || isset($node['pattern']), "$path bounded");
            }
            if (in_array('array', (array) ($node['type'] ?? []), true)) {
                $this->assertArrayHasKey('maxItems', $node, "$path bounded");
            }
            foreach (['properties' => true, 'items' => false, 'oneOf' => true] as $key => $many) {
                if (isset($node[$key])) {
                    foreach ($many ? $node[$key] : [$node[$key]] as $k => $child) {
                        $walk($child, "$path.$k");
                    }
                }
            }
        };
        $walk($schema, 'analysis');
        // The fixture draft is a complete valid document, with and without frame access.
        $this->assertSame($this->valid, AnalysisContract::validate($this->valid, $this->evidence));
        $blind = LocalFixturePlanner::draft(AnalysisPrompt::packet($this->evidence, false));
        AnalysisContract::validate($blind, $this->evidence, ['vision' => false]);
        AnalysisContract::validate(json_encode($blind), $this->evidence, ['vision' => false]);
        $this->assertContains('visual', $blind['unknown']);
    }

    public function test_rejects_malformed_json_unknown_fields_missing_groups_and_wrong_version(): void
    {
        foreach (['{"schema": "analysis.v1",', '[1, 2]', 'null', 'Here is the analysis you asked for', str_repeat(' ', 200001)] as $raw) {
            $this->rejects($raw, 'analysis');
        }
        $this->rejects(json_encode($this->valid).' trailing', 'Malformed JSON');
        $this->rejects($this->with(fn (&$a) => $a['notes'] = 'extra'), 'unknown fields: notes');
        $this->rejects($this->with(fn (&$a) => $a['scenes'][0]['score'] = 1), 'analysis.scenes.0: has unknown fields: score');
        $this->rejects($this->with(function (&$a) {
            unset($a['originality']);
        }), 'analysis.originality: is required');
        $this->rejects($this->with(fn (&$a) => $a['schema'] = 'analysis.v2'), 'analysis.schema: must be "analysis.v1"');
        $this->rejects($this->with(fn (&$a) => $a['trend']['type'] = 'viral'), 'analysis.trend.type: is not an allowed value');
        $this->rejects($this->with(fn (&$a) => $a['overview']['topic'] = str_repeat('a', 121)), 'analysis.overview.topic: must be 1 to 120');
        $this->rejects($this->with(fn (&$a) => $a['story']['beats'] = ['one', 'two']), 'analysis.story.beats: must have 3 to 8');
        $this->rejects($this->with(fn (&$a) => $a['visual']['palette'] = ['red']), 'analysis.visual.palette.0: has an invalid format');
        $this->rejects($this->with(fn (&$a) => $a['audio']['voice'] = null), 'analysis.audio.voice: is null; list voice in unknown');
        // A fenced JSON block is tolerated, nothing more.
        AnalysisContract::validate("```json\n".json_encode($this->valid)."\n```", $this->evidence);
    }

    public function test_rejects_dangling_or_misstated_evidence(): void
    {
        $this->rejects($this->with(fn (&$a) => $a['scenes'][1]['evidence'][] = 'frame99'), 'references frame99, which is not in evidence');
        $this->rejects($this->with(fn (&$a) => $a['hook']['evidence'] = ['ghost']), 'references ghost');
        $this->rejects($this->with(fn (&$a) => $a['evidence'][] = ['id' => 'frame9', 'kind' => 'frame', 'at_ms' => 100, 'basis' => 'measured']), 'cites frame9, which was not measured');
        $this->rejects($this->with(fn (&$a) => $a['evidence'][0]['at_ms'] += 40), 'misstates');
        $this->rejects($this->with(fn (&$a) => $a['evidence'][] = $a['evidence'][0]), 'repeats');
        $this->rejects($this->with(fn (&$a) => $a['scenes'][0]['transcript'] = 'speech9'), 'references speech9');
        $this->rejects($this->with(fn (&$a) => $a['scenes'][2]['evidence'] = [$a['scenes'][0]['evidence'][0]]), 'is outside the scene');
    }

    public function test_rejects_unsafe_markup_links_code_and_shell_text(): void
    {
        foreach (['<script>alert(1)</script>', '<b>bold</b> topic', 'javascript:alert(1)', 'See https://cdn.example.invalid/a.png', 'www.example.com art',
            'logo.example.com', 'Run $(rm -rf /)', 'Template {{7*7}}', 'img onerror=alert(1)', 'Use `id` here', '&lt;script&gt;', "line\x07bell"] as $bad) {
            $this->rejects($this->with(fn (&$a) => $a['overview']['topic'] = $bad), 'must be plain text without markup, links, code or shell syntax');
        }
        $this->rejects($this->with(fn (&$a) => $a['production']['assets'] = ['https://stock.example.invalid/clip.mp4']), 'plain text');
    }

    public function test_rejects_inferences_presented_as_measurements(): void
    {
        $this->rejects($this->with(fn (&$a) => $a['trend']['basis'] = 'measured'), 'analysis.trend.basis: must be "inferred"');
        foreach (['This went viral last week', 'It has 3.2M views already', 'Trending #1 in Malaysia', 'Got 500k likes'] as $claim) {
            $this->rejects($this->with(fn (&$a) => $a['trend']['viral_hypothesis'] = $claim), 'states an actual result');
        }
        $this->rejects($this->with(fn (&$a) => $a['audio']['rhythm_bpm'] = 120), 'no tempo was measured');
        $music = ['presence' => 'likely', 'character' => 'Upbeat electronic pulse', 'confidence' => 0.4, 'basis' => 'inferred'];
        AnalysisContract::validate($this->with(fn (&$a) => $a['audio']['music'] = $music), $this->evidence);
        $this->rejects($this->with(fn (&$a) => $a['audio']['music'] = [...$music, 'basis' => 'measured']), 'does not match the allowed shapes');
        foreach (['Blinding Lights by The Weeknd', 'Licensed stock track', 'Copyright free remix'] as $identity) {
            $this->rejects($this->with(fn (&$a) => $a['audio']['music'] = [...$music, 'character' => $identity]), 'names a track, artist or licence');
        }
        $this->rejects($this->with(fn (&$a) => $a['scenes'][0]['audio_cues_ms'] = [777]), 'is not a measured sound onset');
        $this->rejects($this->with(fn (&$a) => $a['hook']['statement'] = 'Why does ice float'), 'quotes words without citing a transcript or OCR item');
        $this->rejects($this->with(fn (&$a) => $a['media']['language'] = 'ms'), 'must equal the detected speech language en');
        $this->rejects($this->with(fn (&$a) => $a['editing']['shots'] = 5), 'must equal the 3 measured shots');

        // Silent and mute clips: no music, voice or effects can be claimed.
        $silent = $this->measure('silent');
        $draft = LocalFixturePlanner::draft(AnalysisPrompt::packet($silent, true));
        AnalysisContract::validate($draft, $silent);
        $this->rejects([...$draft, 'audio' => [...$draft['audio'], 'music' => $music]], 'describes music in a clip without audible sound', $silent);
        $this->rejects([...$draft, 'audio' => [...$draft['audio'], 'voice' => 'Narrator']], 'no voice activity was measured', $silent);
        $mute = $this->measure('mute');
        $draft = LocalFixturePlanner::draft(AnalysisPrompt::packet($mute, true));
        $this->rejects([...$draft, 'audio' => [...$draft['audio'], 'effects' => ['whoosh']]], 'the clip has no audio stream', $mute);
    }

    public function test_rejects_overlapping_unordered_or_unmeasured_scenes_confidence_and_dimensions(): void
    {
        $this->rejects($this->with(fn (&$a) => $a['scenes'][1]['start_ms'] = 1000), 'overlaps or is out of order');
        $this->rejects($this->with(fn (&$a) => [$a['scenes'][0], $a['scenes'][1]] = [$a['scenes'][1], $a['scenes'][0]]), 'overlaps or is out of order');
        $this->rejects($this->with(fn (&$a) => $a['scenes'][1]['id'] = 's1'), 'repeats a scene ID');
        $this->rejects($this->with(fn (&$a) => $a['scenes'][2]['end_ms'] = 9000), 'must end after it starts and within the clip');
        $this->rejects($this->with(fn (&$a) => $a['scenes'][0]['end_ms'] = $a['scenes'][1]['start_ms'] = 1200), 'is not at a measured cut');
        $this->rejects($this->with(fn (&$a) => $a['hook']['end_ms'] = 9000), 'is after the end of the clip');
        $this->rejects($this->with(fn (&$a) => $a['trend']['confidence'] = 1.5), 'analysis.trend.confidence: must be between 0 and 1');
        $this->rejects($this->with(fn (&$a) => $a['trend']['confidence'] = -0.1), 'analysis.trend.confidence: must be between 0 and 1');
        $this->rejects($this->with(fn (&$a) => $a['trend']['confidence'] = '0.5'), 'must be number');
        $this->rejects($this->with(fn (&$a) => $a['media']['width'] = 0), 'analysis.media.width: must be between 1 and 4096');
        $this->rejects($this->with(fn (&$a) => $a['media']['height'] = -640), 'analysis.media.height: must be between 1');
        $this->rejects($this->with(fn (&$a) => $a['media']['height'] = 641), 'analysis.media.height: must equal the measured value 640');
        $this->rejects($this->with(fn (&$a) => $a['media']['duration_ms'] = 6500), 'must equal the measured value');
    }

    public function test_without_frame_access_visual_claims_are_rejected(): void
    {
        $this->rejects($this->valid, 'this planner had no frame access', null, ['vision' => false]);
        $blind = LocalFixturePlanner::draft(AnalysisPrompt::packet($this->evidence, false));
        $this->rejects([...$blind, 'visual' => [...$blind['visual'], 'palette' => ['#FFFFFF']]], 'Leave it empty', null, ['vision' => false]);
        $scene = $blind['scenes'][0];
        $this->rejects([...$blind, 'scenes' => [[...$scene, 'visual' => 'A red shirt'], ...array_slice($blind['scenes'], 1)]], 'no frame access', null, ['vision' => false]);
    }

    public function test_one_schema_repair_then_manual_correction(): void
    {
        $calls = [];
        $broken = json_encode($this->with(fn (&$a) => $a['audio']['rhythm_bpm'] = 128));
        $result = AnalysisContract::accept(function (?array $errors) use (&$calls, $broken) {
            $calls[] = $errors;

            return $errors ? json_encode($this->valid) : $broken;
        }, $this->evidence, ['vision' => true]);
        $this->assertSame(1, $result['repairs']);
        $this->assertSame([null], array_slice($calls, 0, 1));
        $this->assertStringContainsString('rhythm_bpm', $calls[1][0]);

        $calls = 0;
        try {
            AnalysisContract::accept(function () use (&$calls) {
                $calls++;

                return '{"schema": "analysis.v1"';
            }, $this->evidence, ['vision' => true]);
            $this->fail('Accepted after a failed repair');
        } catch (ManualCorrectionRequired $e) {
            $this->assertSame(2, $calls, 'Exactly one repair is attempted');
            $this->assertStringContainsString('Malformed JSON', $e->errors[0]);
        }
        $this->assertSame(0, AnalysisContract::accept(fn () => json_encode($this->valid), $this->evidence, ['vision' => true])['repairs']);
    }
}
