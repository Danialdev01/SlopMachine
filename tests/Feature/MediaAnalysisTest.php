<?php

namespace Tests\Feature;

use App\Services\MediaAnalysis\MediaAnalyzer;
use App\Services\MediaAnalysis\TesseractOcr;
use App\Services\MediaAnalysis\TranscriptImport;
use App\Services\OwnerProvisioner;
use Illuminate\Database\UniqueConstraintViolationException;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Str;
use Illuminate\Validation\ValidationException;
use Tests\TestCase;

/**
 * PLAN2-05. Local measurements against generated English, Malay and silent fixtures whose timings are
 * known from the generator. Tolerances: cuts within one frame (34 ms at 30 fps), speech and sound
 * onsets within 40 ms, the end of band-limited voice activity within 150 ms (the high-pass and
 * low-pass filters shorten soft word endings), full-band silence boundaries within 60 ms.
 */
class MediaAnalysisTest extends TestCase
{
    use RefreshDatabase;

    private const FRAME = 34;

    protected function setUp(): void
    {
        parent::setUp();
        Storage::fake('local');
        Http::fake();
    }

    private function analyze(array $fixture, array $config = []): array
    {
        config(['studio.analysis.transcriber' => 'fixture', 'studio.analysis.ocr' => 'none',
            'studio.analysis.fixture_transcripts' => isset($fixture['transcript']) ? [hash_file('sha256', $fixture['path']) => $fixture['transcript']] : [], ...$config]);

        return MediaAnalyzer::configured()->analyze($fixture['path'], 'research-evidence/test');
    }

    private function assertTimings(array $fixture, array $e): void
    {
        $this->assertSame([360, 640], [$e['media']['width'], $e['media']['height']]);
        $this->assertEqualsWithDelta($fixture['duration_ms'], $e['media']['duration_ms'], self::FRAME);
        $this->assertEquals(30, $e['media']['fps']);
        // Cuts and scenes from ffmpeg scene detection.
        $cuts = array_column($e['cuts'], 'at_ms');
        $this->assertCount(count($fixture['cuts']), $cuts, 'No missed or false cuts');
        foreach ($fixture['cuts'] as $i => $known) {
            $this->assertEqualsWithDelta($known, $cuts[$i], self::FRAME, "cut $i");
        }
        $this->assertSame(count($fixture['cuts']) + 1, count($e['scenes']));
        $this->assertSame(0, $e['scenes'][0]['start_ms']);
        $this->assertSame($e['media']['duration_ms'], end($e['scenes'])['end_ms']);
        // A sampled frame inside every scene, stored privately with its digest.
        foreach ($e['scenes'] as $i => $scene) {
            $frame = collect($e['frames'])->firstWhere('id', $scene['evidence'][0]);
            $this->assertTrue($frame['at_ms'] >= $scene['start_ms'] && $frame['at_ms'] < $scene['end_ms'], "frame in scene $i");
            $png = Storage::disk('local')->get('research-evidence/test/'.$frame['id'].'.png');
            $this->assertSame($frame['digest'], hash('sha256', $png));
            $this->assertSame("\x89PNG", substr($png, 0, 4));
        }
        $this->assertSame(['frame:first', 'frame:last'], [$e['frames'][0]['id'], end($e['frames'])['id']]);
    }

    private function assertSpeech(array $fixture, array $e): void
    {
        $voice = $e['audio']['voice'];
        $this->assertCount(count($fixture['speech']), $voice, 'One voice span per spoken line, none for the effect');
        foreach ($fixture['speech'] as $i => [$start, $end]) {
            $this->assertEqualsWithDelta($start, $voice[$i]['start_ms'], 40, "voice $i start");
            $this->assertEqualsWithDelta($end, $voice[$i]['end_ms'], 150, "voice $i end");
            $this->assertNotEmpty(array_filter($e['audio']['onsets_ms'], fn ($t) => abs($t - $start) <= 40), "onset at line $i");
        }
        foreach ($fixture['effects'] ?? [] as $t) {
            $this->assertNotEmpty(array_filter($e['audio']['onsets_ms'], fn ($o) => abs($o - $t) <= 40), "onset at effect $t");
        }
        // Known silences: before the first line and between lines. No onset falls inside a known silence.
        $gaps = [[0, $fixture['speech'][0][0]]];
        for ($i = 1; $i < count($fixture['speech']); $i++) {
            $gaps[] = [$fixture['speech'][$i - 1][1], $fixture['speech'][$i][0]];
        }
        foreach ($gaps as [$from, $to]) {
            $match = collect($e['audio']['silences'])->first(fn ($s) => abs($s['start_ms'] - $from) <= 60 && abs($s['end_ms'] - $to) <= 60);
            $this->assertNotNull($match, "silence $from-$to");
            $this->assertEmpty(array_filter($e['audio']['onsets_ms'], fn ($t) => $t > $from + 60 && $t < $to - 60), "no onset in silence $from-$to");
        }
    }

    public function test_english_fixture_matches_known_cuts_speech_silence_onsets_and_transcript(): void
    {
        $fixture = MediaFixtures::english();
        $ocr = TesseractOcr::available() ? 'tesseract' : 'none';
        $e = $this->analyze($fixture, ['studio.analysis.ocr' => $ocr]);
        $this->assertSame('evidence.v1', $e['schema']);
        $this->assertSame(['h264', true, 'aac'], [$e['probe']['video_codec'], $e['probe']['audio']['present'], $e['probe']['audio']['codec']]);
        $this->assertTimings($fixture, $e);
        $this->assertSame('measured', $e['audio']['status']);
        $this->assertSpeech($fixture, $e);
        // Timestamped transcription from the fixture engine, labelled simulated (fixture), never measured.
        $this->assertSame(['fixture', 'fixture-transcript', 'fixture'], [$e['transcript']['status'], $e['transcript']['engine'], $e['transcript']['basis']]);
        $this->assertSame([[500, 2200, 'en'], [3000, 4400, 'en']], array_map(fn ($s) => [$s['start_ms'], $s['end_ms'], $s['language']], $e['transcript']['segments']));
        foreach ($e['transcript']['segments'] as $i => $segment) {
            $this->assertEqualsWithDelta($fixture['speech'][$i][0], $segment['start_ms'], 40);
        }
        $this->assertSame(['detected' => 'en', 'requires_choice' => false], $e['language']);
        // OCR: local Tesseract reads the drawn word inside the second shot, or is explicitly unavailable.
        if ($ocr === 'tesseract') {
            $read = collect($e['ocr']['items'])->firstWhere('text', 'DENSITY');
            $this->assertNotNull($read, json_encode($e['ocr']));
            $this->assertTrue($read['at_ms'] >= 2000 && $read['at_ms'] < 4500);
            $this->assertSame(['measured', 'tesseract-eng'], [$e['ocr']['status'], $e['ocr']['engine']]);
        } else {
            $this->assertSame(['unavailable', 'engine_missing'], [$e['ocr']['status'], $e['ocr']['reason']]);
        }
        // Every evidence item is indexed with an ID, kind, time and basis, and none is outside the clip.
        $kinds = array_count_values(array_column($e['evidence'], 'kind'));
        $this->assertSame([2, 5, 2, 2], [$kinds['cut'], $kinds['frame'], $kinds['voice'], $kinds['transcript']]);
        $this->assertEmpty(array_filter($e['evidence'], fn ($v) => $v['at_ms'] >= $e['media']['duration_ms']));
        Http::assertNothingSent();
    }

    public function test_malay_fixture_matches_known_timings_and_detects_malay(): void
    {
        $fixture = MediaFixtures::malay();
        $e = $this->analyze($fixture, ['studio.analysis.ocr' => 'fixture', 'studio.analysis.fixture_ocr' => [['from_ms' => 3500, 'to_ms' => 6000, 'text' => 'AIS']]]);
        $this->assertTimings($fixture, $e);
        $this->assertSpeech($fixture, $e);
        $this->assertSame(['ms', 'ms'], array_column($e['transcript']['segments'], 'language'));
        $this->assertSame(['detected' => 'ms', 'requires_choice' => false], $e['language']);
        // Fixture OCR is labelled as simulated.
        $this->assertSame(['fixture', 'fixture'], [$e['ocr']['status'], $e['ocr']['basis']]);
        $this->assertSame(['AIS', 'AIS'], array_column($e['ocr']['items'], 'text'));
        $this->assertSame('fixture', collect($e['evidence'])->firstWhere('kind', 'ocr')['basis']);
    }

    public function test_silent_fixture_has_cuts_but_no_speech_onsets_or_language(): void
    {
        $fixture = MediaFixtures::silent();
        $e = $this->analyze($fixture);
        $this->assertTimings($fixture, $e);
        $this->assertSame(['silent', [], []], [$e['audio']['status'], $e['audio']['voice'], $e['audio']['onsets_ms']]);
        $this->assertSame([['start_ms' => 0, 'end_ms' => $e['media']['duration_ms']]], $e['audio']['silences']);
        $this->assertSame(['not_applicable', 'no_speech', []], [$e['transcript']['status'], $e['transcript']['reason'], $e['transcript']['segments']]);
        $this->assertSame(['detected' => 'none', 'requires_choice' => false], $e['language']);
    }

    public function test_missing_engines_and_missing_audio_are_marked_unavailable_explicitly(): void
    {
        $fixture = MediaFixtures::english();
        $e = $this->analyze($fixture, ['studio.analysis.transcriber' => 'none', 'studio.analysis.ocr' => 'none']);
        $this->assertSame(['unavailable', 'no_engine', 'unavailable'], [$e['transcript']['status'], $e['transcript']['reason'], $e['transcript']['basis']]);
        $this->assertSame(['unavailable', 'no_engine'], [$e['ocr']['status'], $e['ocr']['reason']]);
        $this->assertSame(['ocr', 'transcript'], array_column($e['unavailable'], 'group'));
        $this->assertStringContainsString('Import timestamped text', $e['unavailable'][1]['remedy']);
        // Speech exists but no transcript: the language is uncertain and needs an explicit output choice.
        $this->assertSame(['detected' => 'unknown', 'requires_choice' => true], $e['language']);

        // Fixture engines never run outside tests; they are reported as unavailable instead.
        $this->app['env'] = 'production';
        try {
            $e = $this->analyze($fixture, ['studio.analysis.ocr' => 'fixture']);
        } finally {
            $this->app['env'] = 'testing';
        }
        $this->assertSame(['fixture_only', 'fixture_only'], [$e['ocr']['reason'], $e['transcript']['reason']]);

        $mute = $this->analyze(MediaFixtures::mute());
        $this->assertSame(['absent', 'No audio stream'], [$mute['audio']['status'], $mute['audio']['note']]);
        $this->assertSame(['not_applicable', 'no_audio'], [$mute['transcript']['status'], $mute['transcript']['reason']]);
        $this->assertSame('audio', $mute['unavailable'][0]['group']);
        $this->assertFalse($mute['probe']['audio']['present']);
    }

    public function test_imported_timestamped_text_json_and_webvtt(): void
    {
        $fixture = MediaFixtures::english();
        $e = $this->analyze($fixture, ['studio.analysis.transcriber' => 'none']);
        $vtt = "WEBVTT\n\n00:00:00.500 --> 00:00:02.200\n<v Host>Why does ice <b>float</b>?</v>\n\n00:00:03.000 --> 00:00:04.400\nBecause it is less dense\n";
        $imported = MediaAnalyzer::importTranscript($e, TranscriptImport::parseCues($vtt, 'en'));
        $this->assertSame(['imported', 'owner-import', 'imported'], [$imported['transcript']['status'], $imported['transcript']['engine'], $imported['transcript']['basis']]);
        $this->assertSame('Why does ice float?', $imported['transcript']['segments'][0]['text']);
        $this->assertSame(['detected' => 'en', 'requires_choice' => false], $imported['language']);
        $this->assertSame(['ocr'], array_column($imported['unavailable'], 'group'));
        $this->assertSame([500, 3000], array_column(array_values(array_filter($imported['evidence'], fn ($v) => $v['kind'] === 'transcript')), 'at_ms'));

        $srt = "1\n00:00:00,500 --> 00:00:02,000\nKenapa ais terapung\n\n2\n00:00:03,000 --> 00:00:04,000\nBecause it is less dense\n";
        $ms = TranscriptImport::parseCues($srt, 'ms');
        $ms[1]['language'] = 'en';
        $this->assertSame(['detected' => 'mixed', 'requires_choice' => true], MediaAnalyzer::importTranscript($e, $ms)['language']);

        foreach ([
            [['start_ms' => 900, 'end_ms' => 1200, 'language' => 'en', 'text' => 'b'], ['start_ms' => 100, 'end_ms' => 400, 'language' => 'en', 'text' => 'a']],
            [['start_ms' => 0, 'end_ms' => 900, 'language' => 'en', 'text' => 'a'], ['start_ms' => 800, 'end_ms' => 1200, 'language' => 'en', 'text' => 'b']],
            [['start_ms' => 0, 'end_ms' => 7000, 'language' => 'en', 'text' => 'past the end']],
            [['start_ms' => 0, 'end_ms' => 500, 'language' => 'fr', 'text' => 'bonjour']],
            [['start_ms' => 0, 'end_ms' => 500, 'language' => 'en', 'text' => '<script></script>']],
            [['start_ms' => 0, 'end_ms' => 500, 'language' => 'en', 'text' => 'x', 'speaker' => 'extra field']],
            'not a list',
        ] as $i => $bad) {
            try {
                MediaAnalyzer::importTranscript($e, (array) $bad);
                $this->fail("Bad import $i accepted");
            } catch (ValidationException) {
                $this->addToAssertionCount(1);
            }
        }
        $this->expectException(ValidationException::class);
        MediaAnalyzer::importTranscript($this->analyze(MediaFixtures::mute()), [['start_ms' => 0, 'end_ms' => 500, 'language' => 'en', 'text' => 'nothing to hear']]);
    }

    public function test_reference_analysis_stores_each_evidence_item_and_deletes_it_with_the_source(): void
    {
        config(['studio.analysis.transcriber' => 'none', 'studio.analysis.ocr' => 'none']);
        $this->actingAs(OwnerProvisioner::create('Owner', 'owner@example.test', 'fixture-password'));
        $brand = DB::table('brands')->sole();
        $fixture = MediaFixtures::english();
        $this->post('/v1/research', ['brand_id' => $brand->id, 'title' => 'Ice explainer', 'platform' => 'YouTube', 'purpose' => 'analysis',
            'provenance' => 'Owner recording', 'observed_on' => today()->toDateString(), 'expires_on' => today()->addDays(5)->toDateString(),
            'method' => 'upload', 'authorized' => true, 'clip' => new UploadedFile($fixture['path'], 'owned.mp4', test: true)])->assertSessionHasNoErrors();
        $source = DB::table('research_sources')->sole();
        $narrative = ['premise' => 'Why ice floats', 'character' => 'An ice cube', 'action' => 'rises', 'location' => 'a glass', 'payoff' => 'it floats'];
        $id = $this->postJson("/v1/research/$source->id/analyses", ['brand_id' => $brand->id, 'narrative' => $narrative])->assertCreated()->json('id');

        $rows = DB::table('analysis_evidence')->where('analysis_id', $id)->get()->keyBy('evidence_key');
        $this->assertEqualsWithDelta(2000, $rows['cut1']->start_ms, self::FRAME);
        $this->assertSame(['measured', 'ffmpeg-scdet'], [$rows['cut2']->basis, $rows['cut2']->engine]);
        $this->assertSame(['scene', 'measured'], [$rows['scene:s2']->kind, $rows['scene:s2']->basis]);
        $this->assertEqualsWithDelta(500, $rows['voice1']->start_ms, 40);
        $this->assertSame('unavailable', $rows['unavailable:transcript']->basis);
        $this->assertSame('no_engine', json_decode($rows['unavailable:ocr']->data, true)['reason']);
        $this->assertSame(json_decode($rows['frame1']->data, true)['digest'], hash('sha256', Storage::disk('local')->get($rows['frame1']->artifact)));
        $this->assertSame([$brand->workspace_id, $brand->id], [$rows['probe']->workspace_id, $rows['probe']->brand_id]);
        $this->assertSame(['evidence.v1', 'media'], [DB::table('reference_analyses')->find($id)->evidence_version, DB::table('reference_analyses')->find($id)->basis]);

        try {
            DB::table('analysis_evidence')->insert([...(array) $rows['cut1'], 'id' => (string) Str::uuid()]);
            $this->fail('Duplicate evidence key accepted');
        } catch (UniqueConstraintViolationException) {
            $this->addToAssertionCount(1);
        }

        // A metadata-only source records every media group as unavailable.
        $bookmark = $this->postJson('/v1/research', ['brand_id' => $brand->id, 'title' => 'Bookmark', 'platform' => 'YouTube', 'purpose' => 'analysis',
            'provenance' => 'Public page', 'observed_on' => today()->toDateString(), 'expires_on' => today()->addDays(5)->toDateString(),
            'method' => 'bookmark', 'url' => 'https://www.youtube.com/watch?v=abcdefghijk'])->json('id');
        $meta = $this->postJson("/v1/research/$bookmark/analyses", ['brand_id' => $brand->id, 'narrative' => $narrative])->assertCreated()->json('id');
        $this->assertSame(['unavailable'], DB::table('analysis_evidence')->where('analysis_id', $meta)->distinct()->pluck('basis')->all());
        $this->assertSame(6, DB::table('analysis_evidence')->where('analysis_id', $meta)->count());

        // Revocation deletes the analysis, its evidence rows and the private frames.
        $this->deleteJson("/v1/research/$source->id", ['brand_id' => $brand->id])->assertSuccessful();
        $this->assertSame(0, DB::table('analysis_evidence')->where('analysis_id', $id)->count());
        $this->assertSame([], Storage::disk('local')->allFiles("research-evidence/$source->id"));
        Http::assertNothingSent();
    }
}
