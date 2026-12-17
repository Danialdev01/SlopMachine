<?php

namespace App\Services;

use App\Services\MediaAnalysis\MediaAnalyzer;
use App\Support\UntrustedText;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Facades\Validator;
use Illuminate\Support\Str;
use Illuminate\Validation\ValidationException;
use Symfony\Component\Process\Exception\ProcessTimedOutException;
use Symfony\Component\Process\Process;

/**
 * Observed timings come only from inspectable authorized media. Everything about humour, emotion,
 * sharing, camera motion or looping is an inference with confidence and evidence IDs.
 */
final class ReferenceAnalysis
{
    public const DIMENSIONS = ['humour', 'emotion', 'share', 'camera', 'loop', 'audience'];

    /** Live, analysis-permitted source in this brand, or 404/422. */
    public static function source(object $brand, string $id, bool $lock = false): object
    {
        $query = Research::scoped($brand);
        $source = ($lock ? $query->lockForUpdate() : $query)->find($id);
        abort_unless($source, 404);
        if ($source->expires_on <= today()->toDateString()) {
            throw ValidationException::withMessages(['source' => 'The reference licence has expired. Renew it or provide a new authorized copy.']);
        }
        if ($source->purpose !== 'analysis') {
            throw ValidationException::withMessages(['source' => 'This reference is attribution only. Record analysis permission or provide an authorized copy.']);
        }

        return $source;
    }

    public static function analyze(object $brand, int $user, string $sourceId, array $input, ?array $measured = null): string
    {
        $data = Validator::make($input, [
            'texts' => 'sometimes|array|max:20', 'texts.*.kind' => 'required|in:'.implode(',', UntrustedText::KINDS),
            'texts.*.text' => 'required|string|max:20000',
            'narrative' => 'required|array', 'narrative.premise' => 'required|string|max:300',
            'narrative.character' => 'required|string|max:80', 'narrative.action' => 'required|string|max:120',
            'narrative.location' => 'required|string|max:80', 'narrative.payoff' => 'required|string|max:160',
            'inferences' => 'sometimes|array|max:20', 'inferences.*.dimension' => 'required|in:humour,emotion,share,audience',
            'inferences.*.claim' => 'required|string|max:300', 'inferences.*.confidence' => 'required|integer|between:0,100',
            'inferences.*.evidence' => 'required|array|min:1|max:10', 'inferences.*.evidence.*' => 'required|string|max:40',
            'inferences.*.alternative' => 'nullable|string|max:300',
        ])->validate();

        return DB::transaction(function () use ($brand, $user, $sourceId, $data, $measured) {
            $source = self::source($brand, $sourceId, true);
            $media = $source->media ? Storage::disk('local')->path("research/$source->id") : null;
            $observed = $media ? self::inspect($media) : self::unknown($source);
            $texts = [];
            foreach ($data['texts'] ?? [] as $i => $text) {
                $texts[] = ['id' => "text:$i", ...UntrustedText::quote($source->id, $text['kind'], $text['text'])];
            }
            $observed['dialogue'] = array_values(array_filter($texts, fn ($t) => in_array($t['kind'], ['dialogue', 'transcript'], true)));
            $observed['captions'] = array_values(array_filter($texts, fn ($t) => $t['kind'] === 'caption'));
            $evidence = [...array_column($observed['evidence'], 'id'), ...array_column($texts, 'id'), 'source'];
            $inferred = $observed['machine'];
            unset($observed['machine']);
            foreach ($data['inferences'] ?? [] as $i => $inference) {
                if ($missing = array_diff($inference['evidence'], $evidence)) {
                    throw ValidationException::withMessages(["inferences.$i.evidence" => 'Unknown evidence: '.implode(', ', $missing)]);
                }
                $inferred[] = ['dimension' => $inference['dimension'], 'claim' => UntrustedText::clean($inference['claim'], 300),
                    'confidence' => $inference['confidence'], 'evidence' => array_values($inference['evidence']),
                    'alternative' => isset($inference['alternative']) ? UntrustedText::clean($inference['alternative'], 300) : null, 'by' => 'owner'];
            }
            $id = (string) Str::uuid();
            $version = 1 + (int) DB::table('reference_analyses')->where('source_id', $source->id)->max('version');
            // Measured evidence is stored per item, separately from interpretations. Reuse the clone
            // evidence already measured for this source when supplied, otherwise measure now.
            $evidence = $measured ?? ($media ? self::measure($source) : null);
            DB::table('reference_analyses')->insert(['id' => $id, 'workspace_id' => $brand->workspace_id, 'brand_id' => $brand->id,
                'source_id' => $source->id, 'version' => $version, 'basis' => $media ? 'media' : 'metadata',
                'observed' => json_encode($observed), 'inferred' => json_encode($inferred), 'texts' => json_encode($texts),
                'narrative' => json_encode(array_map(fn ($v) => UntrustedText::clean($v, 300), $data['narrative'])),
                'evidence_version' => MediaAnalyzer::VERSION, 'measured_at' => now(),
                'user_id' => $user, 'created_at' => now(), 'updated_at' => now()]);
            self::storeEvidence($brand, $id, $evidence);

            return $id;
        });
    }

    /** PLAN2-05: local evidence.v1 measurements of the source clip. Sampled frames stay in a private directory removed with the source. */
    public static function measure(object $source): array
    {
        $path = Storage::disk('local')->path("research/$source->id");
        $meta = json_decode($source->media, true);
        if (! is_file($path) || ! hash_equals($meta['digest'], hash_file('sha256', $path))) {
            throw ValidationException::withMessages(['clip' => 'Source changed.']);
        }

        return MediaAnalyzer::configured()->analyze($path, self::artifacts($source->id));
    }

    public static function artifacts(string $sourceId): string
    {
        return "research-evidence/$sourceId";
    }

    /**
     * One row per evidence item, unique per (analysis, key): measured, imported, fixture (simulated) or
     * unavailable with a reason. Metadata-only sources record every media group as unavailable.
     */
    public static function storeEvidence(object $brand, string $analysisId, ?array $e): void
    {
        $rows = [];
        $row = function (string $key, string $kind, string $basis, ?int $start, ?int $end, ?array $data = null, ?string $engine = null, ?string $artifact = null) use (&$rows, $brand, $analysisId) {
            $rows[] = ['id' => (string) Str::uuid(), 'workspace_id' => $brand->workspace_id, 'brand_id' => $brand->id, 'analysis_id' => $analysisId,
                'evidence_key' => $key, 'kind' => $kind, 'basis' => $basis, 'start_ms' => $start, 'end_ms' => $end, 'confidence' => null,
                'engine' => $engine, 'artifact' => $artifact, 'data' => $data === null ? null : json_encode($data), 'created_at' => now()];
        };
        $artifacts = self::artifacts((string) DB::table('reference_analyses')->where('id', $analysisId)->value('source_id'));
        if (! $e) {
            foreach (['probe', 'cut', 'frame', 'ocr', 'audio', 'transcript'] as $group) {
                $row("unavailable:$group", $group, 'unavailable', null, null, ['reason' => 'no_media', 'remedy' => 'Upload an authorized copy to measure it.']);
            }
        } else {
            $row('probe', 'probe', 'measured', 0, $e['media']['duration_ms'], [...$e['media'], ...$e['probe'], 'thresholds' => $e['thresholds']], 'ffprobe');
            foreach ($e['cuts'] as $c) {
                $row($c['id'], 'cut', 'measured', $c['at_ms'], null, ['score' => $c['score']], 'ffmpeg-scdet');
            }
            foreach ($e['scenes'] as $sc) {
                $row('scene:'.$sc['id'], 'scene', 'measured', $sc['start_ms'], $sc['end_ms'], ['evidence' => $sc['evidence']], 'ffmpeg-scdet');
            }
            foreach ($e['frames'] as $f) {
                $row($f['id'], 'frame', 'measured', $f['at_ms'], null, ['digest' => $f['digest']], 'ffmpeg', $artifacts.'/'.str_replace(':', '-', $f['id']).'.png');
            }
            foreach ($e['audio']['silences'] as $i => $sp) {
                $row('silence'.($i + 1), 'silence', 'measured', $sp['start_ms'], $sp['end_ms'], null, 'ffmpeg-silencedetect');
            }
            foreach ($e['audio']['voice'] as $v) {
                $row($v['id'], 'voice', 'measured', $v['start_ms'], $v['end_ms'], null, 'band-energy');
            }
            foreach ($e['audio']['onsets_ms'] as $i => $t) {
                $row('onset'.($i + 1), 'sound_onset', 'measured', $t, null, null, 'pcm-energy');
            }
            foreach ($e['ocr']['items'] as $o) {
                $row($o['id'], 'ocr', $e['ocr']['basis'], $o['at_ms'], null, ['text' => $o['text'], 'frame' => $o['frame']], $e['ocr']['engine']);
            }
            foreach ($e['transcript']['segments'] as $sg) {
                $row($sg['id'], 'transcript', $e['transcript']['basis'], $sg['start_ms'], $sg['end_ms'], ['language' => $sg['language'], 'text' => $sg['text']], $e['transcript']['engine']);
            }
            foreach ($e['unavailable'] as $u) {
                $row('unavailable:'.$u['group'], $u['group'], 'unavailable', null, null, ['reason' => $u['reason'], 'remedy' => $u['remedy']]);
            }
        }
        foreach (array_chunk($rows, 100) as $chunk) {
            DB::table('analysis_evidence')->insert($chunk);
        }
    }

    /** Metadata or notes only: describe what is known and leave every timing unknown. */
    private static function unknown(object $source): array
    {
        return ['basis' => 'metadata', 'gaps' => 'No inspectable media. Shot timings, sound and pacing are unknown. Upload an authorized copy to measure them.',
            'duration_ms' => null, 'shots' => null, 'cuts' => null, 'first_action_ms' => null, 'lighting' => null,
            'audio' => null, 'pacing' => null, 'ending' => null, 'evidence' => [['id' => 'source', 'kind' => 'metadata', 'platform' => $source->platform]],
            'machine' => []];
    }

    /** Sandboxed decode over stdin: frame means and timestamps (showinfo) and silence spans (silencedetect). */
    public static function inspect(string $path): array
    {
        $bad = fn () => ValidationException::withMessages(['source' => 'The authorized media could not be inspected within limits.']);
        $process = new Process(['prlimit', '--as=805306368', '--cpu=20', '--', 'ffmpeg', '-hide_banner', '-nostats', '-protocol_whitelist', 'pipe',
            '-max_alloc', '33554432', '-f', 'mov', '-i', 'pipe:0', '-map', '0:v:0', '-vf', 'showinfo', '-f', 'null', '-',
            '-map', '0:a:0?', '-af', 'silencedetect=n=-40dB:d=0.3', '-f', 'null', '-']);
        $process->setTimeout(30)->setInput(fopen($path, 'rb'));
        try {
            $process->run();
        } catch (ProcessTimedOutException) {
            throw $bad();
        }
        $log = $process->getErrorOutput();
        if (! $process->isSuccessful() || ! preg_match_all('/n:\s*(\d+).*?pts_time:([\d.]+).*?mean:\[(\d+) (\d+) (\d+)\] stdev:\[([\d.]+)/', $log, $frames, PREG_SET_ORDER)) {
            throw $bad();
        }
        $hasAudio = (bool) preg_match('/Stream #0:\d+.*: Audio:/', $log);
        preg_match_all('/silence_start: ([\d.]+)/', $log, $starts);
        preg_match_all('/silence_end: ([\d.]+)/', $log, $ends);

        $ms = fn ($s) => (int) round(1000 * (float) $s);
        $frames = array_map(fn ($f) => ['t' => $ms($f[2]), 'y' => (int) $f[3], 'u' => (int) $f[4], 'v' => (int) $f[5], 'sd' => (float) $f[6]], $frames);
        $delta = fn ($a, $b) => abs($a['y'] - $b['y']) + abs($a['u'] - $b['u']) + abs($a['v'] - $b['v']) + abs($a['sd'] - $b['sd']);
        $last = end($frames);
        $step = count($frames) > 1 ? (int) round($last['t'] / (count($frames) - 1)) : 33;
        $duration = $last['t'] + $step;
        $cuts = [];
        $motion = 0;
        for ($i = 1; $i < count($frames); $i++) {
            $d = $delta($frames[$i - 1], $frames[$i]);
            if ($d >= 20) {
                $cuts[] = $frames[$i]['t'];
            } else {
                $motion = max($motion, $d);
            }
        }
        $bounds = [0, ...$cuts, $duration];
        $shots = [];
        for ($i = 0; $i < count($bounds) - 1; $i++) {
            $shots[] = ['id' => 'shot:'.($i + 1), 'kind' => 'shot', 'start_ms' => $bounds[$i], 'end_ms' => $bounds[$i + 1]];
        }
        $firstChange = null;
        foreach ($frames as $f) {
            if ($delta($frames[0], $f) >= 4) {
                $firstChange = $f['t'];
                break;
            }
        }
        $silences = [];
        foreach ($starts[1] as $i => $start) {
            $silences[] = ['start_ms' => $ms($start), 'end_ms' => isset($ends[1][$i]) ? $ms($ends[1][$i]) : $duration];
        }
        $onsets = array_values(array_filter(array_column($silences, 'end_ms'), fn ($t) => $t < $duration));
        $luma = array_sum(array_column($frames, 'y')) / count($frames);
        $loopDelta = $delta($frames[0], $last);
        $evidence = [...$shots, ...array_map(fn ($t, $i) => ['id' => 'cut:'.($i + 1), 'kind' => 'cut', 'at_ms' => $t], $cuts, array_keys($cuts)),
            ['id' => 'frame:first', 'kind' => 'frame', 'at_ms' => 0], ['id' => 'frame:last', 'kind' => 'frame', 'at_ms' => $last['t']],
            ...array_map(fn ($t, $i) => ['id' => 'sound:'.($i + 1), 'kind' => 'sound_onset', 'at_ms' => $t], $onsets, array_keys($onsets))];

        return ['basis' => 'media', 'gaps' => null, 'duration_ms' => $duration, 'frames' => count($frames), 'shots' => count($shots),
            'cuts' => $cuts, 'first_action_ms' => $firstChange,
            'lighting' => ['mean_luma' => (int) round($luma), 'key' => $luma < 60 ? 'low' : ($luma > 170 ? 'high' : 'balanced')],
            'audio' => $hasAudio ? ['silences' => $silences, 'onsets_ms' => $onsets] : ['silences' => [], 'onsets_ms' => [], 'note' => 'No audio stream'],
            'pacing' => ['average_shot_ms' => (int) round($duration / count($shots)), 'cuts_per_10s' => round(10000 * count($cuts) / $duration, 1)],
            'ending' => ['last_frame_ms' => $last['t'], 'matches_first_frame' => $loopDelta < 4],
            'evidence' => $evidence,
            'machine' => [
                ['dimension' => 'camera', 'claim' => $motion < 2 ? 'Locked-off camera within shots' : 'Movement within shots', 'confidence' => $motion < 2 ? 70 : 40,
                    'evidence' => array_column($shots, 'id'), 'alternative' => 'Frame statistics cannot separate camera motion from subject motion.', 'by' => 'analyzer'],
                ['dimension' => 'loop', 'claim' => $loopDelta < 4 ? 'Ending returns to the opening frame, a possible loop' : 'Ending differs from the opening frame',
                    'confidence' => 60, 'evidence' => ['frame:first', 'frame:last'], 'alternative' => null, 'by' => 'analyzer'],
            ]];
    }
}
