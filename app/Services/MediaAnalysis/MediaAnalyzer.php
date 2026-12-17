<?php

namespace App\Services\MediaAnalysis;

use App\Support\UntrustedText;
use Illuminate\Support\Facades\File;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Str;
use Illuminate\Validation\ValidationException;
use Throwable;

/**
 * Local measurements of one authorized clip, producing an evidence.v1 document:
 * probe (ffprobe), cuts (ffmpeg scdet scene detection), scenes, sampled frames (stored privately),
 * OCR, silences (silencedetect), band-limited voice activity, audio onsets (energy rise on decoded
 * PCM) and timestamped transcription. Every group states its status. Evidence that no permitted
 * engine can produce is marked unavailable with a reason and a remedy, never guessed.
 */
final class MediaAnalyzer
{
    public const VERSION = 'evidence.v1';

    public function __construct(
        private readonly ?OcrEngine $ocr,
        private readonly ?Transcriber $transcriber,
        private readonly array $options = [],
        private readonly ?string $ocrReason = null,
        private readonly ?string $transcriberReason = null,
    ) {}

    /** Engines from config/studio.php analysis. Unknown or fixture engines outside tests count as unavailable. */
    public static function configured(): self
    {
        $config = config('studio.analysis');
        [$ocr, $ocrReason] = match ($config['ocr'] ?? 'none') {
            'tesseract' => TesseractOcr::available() ? [new TesseractOcr, null] : [null, 'engine_missing'],
            'fixture' => FixtureEngines::allowed() ? [FixtureEngines::ocr(), null] : [null, 'fixture_only'],
            default => [null, 'no_engine'],
        };
        [$transcriber, $transcriberReason] = match ($config['transcriber'] ?? 'none') {
            'fixture' => FixtureEngines::allowed() ? [FixtureEngines::transcriber(), null] : [null, 'fixture_only'],
            default => [null, 'no_engine'],
        };

        return new self($ocr, $transcriber, $config, $ocrReason, $transcriberReason);
    }

    private function option(string $key, int|float $default): int|float
    {
        return $this->options[$key] ?? $default;
    }

    public static function probe(string $path): array
    {
        $data = Sandbox::ffprobe($path);
        $streams = $data['streams'] ?? [];
        $video = collect($streams)->firstWhere('codec_type', 'video');
        $audio = collect($streams)->firstWhere('codec_type', 'audio');
        $duration = (float) ($video['duration'] ?? $data['format']['duration'] ?? 0);
        if (! $video || empty($video['width']) || empty($video['height']) || $duration <= 0) {
            throw Sandbox::failure();
        }
        $rate = $video['avg_frame_rate'] ?? $video['r_frame_rate'] ?? '0/1';
        [$num, $den] = array_map('intval', explode('/', $rate.'/1'));
        $fps = $den > 0 && $num > 0 ? round($num / $den, 3) : round(((int) ($video['nb_frames'] ?? 0)) / $duration, 3);

        return [
            'duration_ms' => (int) round($duration * 1000), 'width' => (int) $video['width'], 'height' => (int) $video['height'], 'fps' => $fps,
            'video_codec' => (string) ($video['codec_name'] ?? 'unknown'),
            'audio' => $audio ? ['present' => true, 'codec' => (string) ($audio['codec_name'] ?? 'unknown'),
                'sample_rate' => (int) ($audio['sample_rate'] ?? 0), 'channels' => (int) ($audio['channels'] ?? 0)] : ['present' => false],
        ];
    }

    /**
     * @param  string  $artifacts  Private directory on the local disk for sampled frames, e.g. research-evidence/{source}.
     */
    public function analyze(string $path, string $artifacts): array
    {
        $probe = self::probe($path);
        $duration = $probe['duration_ms'];
        $frameMs = $probe['fps'] > 0 ? 1000 / $probe['fps'] : 33.4;
        $threshold = $this->option('scene_threshold', 10);

        // Pass 1: scene detection on video, full-band silence on audio.
        $silenceDb = $this->option('silence_db', -50);
        $minSilence = $this->option('silence_min_ms', 300) / 1000;
        $log = Sandbox::ffmpeg($path, ['-map', '0:v:0', '-vf', "scdet=threshold=$threshold", '-f', 'null', '-',
            ...($probe['audio']['present'] ? ['-map', '0:a:0', '-af', "silencedetect=n={$silenceDb}dB:d=$minSilence", '-f', 'null', '-'] : [])])->getErrorOutput();
        $cuts = [];
        preg_match_all('/lavfi\.scd\.score:\s*([\d.]+),\s*lavfi\.scd\.time:\s*([\d.]+)/', $log, $found, PREG_SET_ORDER);
        $minScene = $this->option('min_scene_ms', 200);
        foreach ($found as $match) {
            $at = (int) round(1000 * (float) $match[2]);
            if ($at >= $minScene && $at <= $duration - $minScene && (! $cuts || $at - end($cuts)['at_ms'] >= $minScene) && count($cuts) < 119) {
                $cuts[] = ['id' => 'cut'.(count($cuts) + 1), 'at_ms' => $at, 'score' => round((float) $match[1], 3)];
            }
        }
        $silences = $this->spans($log, $duration);

        // Pass 2: band-limited (200 to 3500 Hz) voice activity and mono PCM for onsets.
        $audio = ['status' => 'absent', 'silences' => [], 'voice' => [], 'onsets_ms' => [], 'peak_db' => null,
            'method' => null, 'note' => 'No audio stream'];
        if ($probe['audio']['present']) {
            $voiceDb = $this->option('voice_db', -35);
            $pass = Sandbox::ffmpeg($path, ['-map', '0:a:0', '-af', "highpass=f=200,lowpass=f=3500,silencedetect=n={$voiceDb}dB:d=$minSilence", '-f', 'null', '-',
                '-map', '0:a:0', '-ac', '1', '-ar', '16000', '-f', 's16le', 'pipe:1']);
            [$onsets, $peak] = $this->onsets($pass->getOutput(), $duration);
            $quiet = $this->spans($pass->getErrorOutput(), $duration);
            $voice = [];
            $cursor = 0;
            foreach ([...$quiet, ['start_ms' => $duration, 'end_ms' => $duration]] as $gap) {
                if ($gap['start_ms'] - $cursor >= 100) {
                    $voice[] = ['id' => 'voice'.(count($voice) + 1), 'start_ms' => $cursor, 'end_ms' => $gap['start_ms']];
                }
                $cursor = max($cursor, $gap['end_ms']);
            }
            $silent = $peak === null || $peak < $silenceDb;
            $audio = ['status' => $silent ? 'silent' : 'measured', 'silences' => $silences, 'voice' => $silent ? [] : $voice,
                'onsets_ms' => $silent ? [] : $onsets, 'peak_db' => $peak === null ? null : round($peak, 1),
                'method' => 'Silences: full band below '.$silenceDb.' dB for '.(int) ($minSilence * 1000).' ms. Voice activity: 200 to 3500 Hz energy above '.$voiceDb.' dB, which music in that band can also trigger. Onsets: energy rise of 12 dB within 50 ms.',
                'note' => $silent ? 'Audio track is silent' : null];
        }

        // Scenes from measured cuts, a sampled frame per scene plus the first and last frame.
        $bounds = [0, ...array_column($cuts, 'at_ms'), $duration];
        $scenes = [];
        $wanted = ['frame:first' => 0];
        for ($i = 0; $i < count($bounds) - 1; $i++) {
            $wanted['frame'.($i + 1)] = intdiv($bounds[$i] + $bounds[$i + 1], 2);
        }
        $wanted['frame:last'] = max(0, (int) floor($duration - $frameMs));
        $frames = $this->frames($path, $wanted, $frameMs, $artifacts, $probe);
        for ($i = 0; $i < count($bounds) - 1; $i++) {
            $refs = ['frame'.($i + 1)];
            if ($i > 0) {
                $refs[] = $cuts[$i - 1]['id'];
            }
            $scenes[] = ['id' => 's'.($i + 1), 'start_ms' => $bounds[$i], 'end_ms' => $bounds[$i + 1], 'evidence' => $refs];
        }

        $ocr = $this->ocr($frames, $artifacts);
        $transcript = $this->transcript($path, $probe, $audio);
        $detected = TranscriptImport::language($transcript['segments'], (bool) $audio['voice']);

        return self::index([
            'schema' => self::VERSION,
            'media' => ['duration_ms' => $duration, 'width' => $probe['width'], 'height' => $probe['height'], 'fps' => $probe['fps']],
            'probe' => ['video_codec' => $probe['video_codec'], 'audio' => $probe['audio']],
            'thresholds' => ['scene' => $threshold, 'silence_db' => $silenceDb, 'silence_min_ms' => (int) ($minSilence * 1000), 'min_scene_ms' => $minScene],
            'cuts' => $cuts, 'scenes' => $scenes, 'frames' => array_values(array_map(fn ($f) => array_diff_key($f, ['file' => 1]), $frames)),
            'audio' => $audio, 'ocr' => $ocr, 'transcript' => $transcript,
            'language' => ['detected' => $detected, 'requires_choice' => TranscriptImport::requiresChoice($detected)],
        ]);
    }

    /** Rebuild the flat evidence index and unavailable list after any change (for example a transcript import). */
    public static function index(array $e): array
    {
        $end = $e['media']['duration_ms'];
        $evidence = [];
        foreach ($e['frames'] as $f) {
            $evidence[] = ['id' => $f['id'], 'kind' => 'frame', 'at_ms' => $f['at_ms'], 'basis' => 'measured'];
        }
        foreach ($e['cuts'] as $c) {
            $evidence[] = ['id' => $c['id'], 'kind' => 'cut', 'at_ms' => $c['at_ms'], 'basis' => 'measured'];
        }
        foreach ($e['audio']['onsets_ms'] as $i => $t) {
            $evidence[] = ['id' => 'onset'.($i + 1), 'kind' => 'sound_onset', 'at_ms' => $t, 'basis' => 'measured'];
        }
        foreach ($e['audio']['voice'] as $v) {
            $evidence[] = ['id' => $v['id'], 'kind' => 'voice', 'at_ms' => $v['start_ms'], 'basis' => 'measured'];
        }
        foreach ($e['audio']['silences'] as $i => $s) {
            $evidence[] = ['id' => 'silence'.($i + 1), 'kind' => 'silence', 'at_ms' => $s['start_ms'], 'basis' => 'measured'];
        }
        foreach ($e['ocr']['items'] as $o) {
            $evidence[] = ['id' => $o['id'], 'kind' => 'ocr', 'at_ms' => $o['at_ms'], 'basis' => $e['ocr']['basis']];
        }
        foreach ($e['transcript']['segments'] as $s) {
            $evidence[] = ['id' => $s['id'], 'kind' => 'transcript', 'at_ms' => $s['start_ms'], 'basis' => $e['transcript']['basis']];
        }
        $evidence = array_values(array_filter($evidence, fn ($v) => $v['at_ms'] < $end));
        usort($evidence, fn ($a, $b) => [$a['at_ms'], $a['id']] <=> [$b['at_ms'], $b['id']]);
        $unavailable = [];
        if ($e['audio']['status'] === 'absent') {
            $unavailable[] = ['group' => 'audio', 'reason' => 'no_audio', 'remedy' => 'Silences, voice activity, onsets and transcript do not apply to a clip without sound.'];
        }
        if ($e['ocr']['status'] === 'unavailable') {
            $unavailable[] = ['group' => 'ocr', 'reason' => $e['ocr']['reason'], 'remedy' => 'Set CLONE_OCR_ENGINE=tesseract to read English on-screen text locally, or describe it in the analysis.'];
        }
        if ($e['transcript']['status'] === 'unavailable') {
            $unavailable[] = ['group' => 'transcript', 'reason' => $e['transcript']['reason'], 'remedy' => 'No permitted local speech engine is configured. Import timestamped text (JSON segments or WebVTT).'];
        }
        $e['evidence'] = $evidence;
        $e['unavailable'] = $unavailable;

        return $e;
    }

    /** silence_start/silence_end pairs clamped to the clip. */
    private function spans(string $log, int $duration): array
    {
        preg_match_all('/silence_(start|end): (-?[\d.]+)/', $log, $m, PREG_SET_ORDER);
        $spans = [];
        $open = null;
        foreach ($m as [, $what, $value]) {
            $t = max(0, min($duration, (int) round(1000 * (float) $value)));
            if ($what === 'start') {
                $open = $t;
            } elseif ($open !== null) {
                $spans[] = ['start_ms' => $open, 'end_ms' => $t];
                $open = null;
            }
        }
        if ($open !== null) {
            $spans[] = ['start_ms' => $open, 'end_ms' => $duration];
        }

        return array_values(array_filter($spans, fn ($s) => $s['end_ms'] > $s['start_ms']));
    }

    /** 10 ms RMS windows over 16 kHz mono PCM. An onset is a 12 dB rise over the previous 50 ms minimum, above the floor, at least 120 ms apart. */
    private function onsets(string $pcm, int $duration): array
    {
        $samples = strlen($pcm) >= 2 ? unpack('s*', $pcm) : [];
        $window = 160;
        $levels = [];
        $count = count($samples);
        for ($i = 1; $i + $window - 1 <= $count; $i += $window) {
            $sum = 0;
            for ($j = $i; $j < $i + $window; $j++) {
                $sum += $samples[$j] * $samples[$j];
            }
            $rms = sqrt($sum / $window);
            $levels[] = $rms > 0 ? 20 * log10($rms / 32768) : -120.0;
        }
        if (! $levels) {
            return [[], null];
        }
        $floor = $this->option('onset_floor_db', -45);
        $onsets = [];
        foreach ($levels as $i => $db) {
            $before = array_slice($levels, max(0, $i - 5), min(5, $i));
            $reference = $before ? min($before) : -120.0;
            $at = $i * 10;
            if ($db >= $floor && $db - $reference >= 12 && $at < $duration && (! $onsets || $at - end($onsets) >= 120)) {
                $onsets[] = $at;
            }
        }

        return [array_slice($onsets, 0, 200), max($levels)];
    }

    /** Decode the wanted frame indexes in one pass and keep them privately as PNG with their digest. */
    private function frames(string $path, array $wanted, float $frameMs, string $artifacts, array $probe): array
    {
        $index = [];
        foreach ($wanted as $id => $at) {
            $n = (int) floor($at / $frameMs + 1e-6);
            $index[$id] = $n;
        }
        $unique = array_values(array_unique($index));
        sort($unique);
        $scratch = storage_path('app/private/scratch-'.Str::uuid());
        File::makeDirectory($scratch, 0700, true);
        try {
            $select = implode('+', array_map(fn ($n) => "eq(n\\,$n)", $unique));
            $scale = $probe['width'] > $probe['height'] ? 'scale=360:-2' : 'scale=-2:360';
            Sandbox::ffmpeg($path, ['-map', '0:v:0', '-vf', "select='$select',$scale", '-fps_mode', 'passthrough', '-f', 'image2', $scratch.'/f%04d.png'], 20, 40);
            $files = glob($scratch.'/f*.png');
            sort($files);
            if (count($files) !== count($unique)) {
                throw Sandbox::failure();
            }
            $byIndex = array_combine($unique, $files);
            $disk = Storage::disk('local');
            $frames = [];
            foreach ($index as $id => $n) {
                $png = file_get_contents($byIndex[$n]);
                $name = $artifacts.'/'.str_replace(':', '-', $id).'.png';
                $disk->put($name, $png, 'private');
                $frames[$id] = ['id' => $id, 'at_ms' => (int) round($n * $frameMs), 'digest' => hash('sha256', $png), 'file' => $name];
            }

            return $frames;
        } finally {
            File::deleteDirectory($scratch);
        }
    }

    private function ocr(array $frames, string $artifacts): array
    {
        if (! $this->ocr) {
            return ['status' => 'unavailable', 'reason' => $this->ocrReason ?? 'no_engine', 'engine' => null, 'basis' => 'unavailable', 'items' => []];
        }
        $items = [];
        $limit = (int) $this->option('ocr_frames', 12);
        try {
            foreach (array_slice(array_values($frames), 0, $limit) as $frame) {
                $text = UntrustedText::clean($this->ocr->read(Storage::disk('local')->get($frame['file']), $frame['at_ms']), 300);
                // Keep readable words only; stray glyphs from patterns and edges are not text evidence.
                if (preg_match('/\p{L}[\p{L}\p{N}]{2,}/u', $text)) {
                    $items[] = ['id' => 'ocr'.(count($items) + 1), 'at_ms' => $frame['at_ms'], 'frame' => $frame['id'], 'text' => $text];
                }
            }
        } catch (Throwable) {
            return ['status' => 'unavailable', 'reason' => 'engine_failed', 'engine' => $this->ocr->name(), 'basis' => 'unavailable', 'items' => []];
        }

        return ['status' => $this->ocr->basis() === 'fixture' ? 'fixture' : 'measured', 'reason' => null, 'engine' => $this->ocr->name(), 'basis' => $this->ocr->basis(), 'items' => $items];
    }

    private function transcript(string $path, array $probe, array $audio): array
    {
        $none = fn (string $status, string $reason) => ['status' => $status, 'reason' => $reason, 'engine' => null, 'basis' => 'unavailable', 'segments' => []];
        if ($audio['status'] === 'absent') {
            return $none('not_applicable', 'no_audio');
        }
        if (! $audio['voice']) {
            return $none('not_applicable', 'no_speech');
        }
        if (! $this->transcriber) {
            return $none('unavailable', $this->transcriberReason ?? 'no_engine');
        }
        try {
            $segments = TranscriptImport::normalize($this->transcriber->transcribe($path, hash_file('sha256', $path), $probe['duration_ms']), $probe['duration_ms']);
        } catch (Throwable) {
            return $none('unavailable', 'engine_failed');
        }

        return ['status' => $this->transcriber->basis() === 'fixture' ? 'fixture' : 'measured', 'reason' => null,
            'engine' => $this->transcriber->name(), 'basis' => $this->transcriber->basis(), 'segments' => $segments];
    }

    /** Owner-imported timestamped text replaces any previous transcript. Not allowed without sound. */
    public static function importTranscript(array $e, array $segments): array
    {
        if ($e['audio']['status'] === 'absent') {
            throw ValidationException::withMessages(['segments' => 'This clip has no audio stream, so there is no speech to transcribe.']);
        }
        $segments = TranscriptImport::normalize($segments, $e['media']['duration_ms']);
        $e['transcript'] = ['status' => 'imported', 'reason' => null, 'engine' => 'owner-import', 'basis' => 'imported', 'segments' => $segments];
        $detected = TranscriptImport::language($segments, (bool) $e['audio']['voice']);
        $e['language'] = ['detected' => $detected, 'requires_choice' => TranscriptImport::requiresChoice($detected)];

        return self::index($e);
    }
}
