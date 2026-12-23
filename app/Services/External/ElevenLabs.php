<?php

namespace App\Services\External;

use App\Support\ServiceFailed;
use Illuminate\Http\Client\ConnectionException;
use Illuminate\Http\Client\PendingRequest;
use Illuminate\Http\Client\Response;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\File;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Str;
use Symfony\Component\Process\Process;

/**
 * Narration through the owner's ElevenLabs account. Each line is requested once and the returned
 * take is kept privately for the brand, so tests, timing changes and the master reuse it. The
 * worker receives finished PCM with its digest and never sees the key.
 */
final class ElevenLabs
{
    public const API = 'https://api.elevenlabs.io/v1';

    public const FORMAT = 'mp3_44100_128';

    public const MODELS = ['eleven_v4' => 'Eleven v4', 'eleven_v3' => 'Eleven v3', 'eleven_multilingual_v2' => 'Multilingual v2', 'eleven_flash_v2_5' => 'Flash v2.5 (half price)'];

    /** Speech faster than this sounds rushed, so the owner shortens the line instead. */
    private const MAX_SPEED = 1.6;

    /** The voice a render is pinned to. */
    public static function narrator(object $brand): array
    {
        $settings = Services::guard($brand, 'elevenlabs')->settings;

        return ['provider' => 'elevenlabs', 'voice_id' => $settings['voice_id'], 'model_id' => $settings['model_id']];
    }

    private static function http(object $connection): PendingRequest
    {
        return Http::withHeaders(['xi-api-key' => Services::secret($connection)])->withoutRedirecting()->connectTimeout(10)->timeout(120);
    }

    /** Characters this manifest would still have to buy. */
    public static function pending(object $brand, array $manifest): int
    {
        $lines = [];
        foreach ($manifest['scenes'] as $scene) {
            $lines[self::key($manifest['narrator'], $manifest['language'], $scene['text'])] = mb_strlen($scene['text']);
        }
        $known = DB::table('voice_takes')->where('brand_id', $brand->id)->whereIn('take_key', array_keys($lines))->pluck('take_key')->all();

        return array_sum(array_diff_key($lines, array_flip($known)));
    }

    /**
     * Finished narration for every scene: 48 kHz mono PCM, exactly as long as the scene.
     *
     * @return array{cache: array<string, string>, reuse: list<array{i: int, sha256: string}>}
     */
    public static function clips(object $brand, array $manifest, string $job, callable $active): array
    {
        $cache = [];
        $reuse = [];
        $end = 0;
        foreach ($manifest['scenes'] as $i => $scene) {
            if (! $active()) {
                throw new ServiceFailed('cancelled', 'Cancelled.');
            }
            $start = (int) round($end * .03);
            $end += $scene['duration_ms'];
            $frames = (int) round($end * .03) - $start;
            $pcm = self::fit(self::take($brand, $manifest['narrator'], $manifest['language'], $scene['text'], $job), $frames, $i + 1);
            $cache[(string) $i] = base64_encode($pcm);
            $reuse[] = ['i' => $i, 'sha256' => hash('sha256', $pcm)];
        }

        return compact('cache', 'reuse');
    }

    /**
     * Spoken lines as the provider returned them, for a renderer that fits the pictures to the voice.
     * Models that read inline direction get it in front of the line.
     *
     * @param  list<array{text: string, direction: string}>  $lines
     * @return list<string> MP3 bytes
     */
    /**
     * One take per line. A line may name its own voice in "narrator"; otherwise $narrator speaks it.
     *
     * @param  ?callable(int): void  $done  hears how many lines are ready
     */
    public static function lines(object $brand, ?array $narrator, string $language, array $lines, string $job, callable $active, ?callable $done = null): array
    {
        $wanted = [];
        foreach ($lines as $i => $line) {
            $voice = ($line['narrator'] ?? null) ?: $narrator;
            $directed = in_array($voice['model_id'], ['eleven_v4', 'eleven_v3'], true);
            $text = $directed && $line['direction'] !== '' ? "[{$line['direction']}] {$line['text']}" : $line['text'];
            $wanted[$i] = ['voice' => $voice, 'text' => $text, 'key' => self::key($voice, $language, $text)];
        }
        // Lines bought before cost nothing; the rest are recorded a few at a time.
        $takes = [];
        foreach ($wanted as $i => $w) {
            if (($bytes = self::kept($brand, $w['key'])) !== null) {
                $takes[$i] = $bytes;
            }
        }
        $done && $takes && $done(count($takes));
        $later = [];
        foreach (array_chunk(array_diff_key($wanted, $takes), (int) config('studio.elevenlabs.concurrency', 3), true) as $batch) {
            if (! $active()) {
                throw new ServiceFailed('cancelled', 'Cancelled.');
            }
            $takes += self::buy($brand, $language, $batch, $job, $later);
            $done && $done(count($takes));
        }
        // Lines another job was recording at the same moment, or repeated in this film: wait for that take.
        foreach ($later as $i) {
            if (! $active()) {
                throw new ServiceFailed('cancelled', 'Cancelled.');
            }
            $takes[$i] = self::take($brand, $wanted[$i]['voice'], $language, $wanted[$i]['text'], $job);
            $done && $done(count($takes));
        }
        ksort($takes);

        return array_values($takes);
    }

    /** A take kept for the brand, or null when it was never bought or its file no longer matches. */
    private static function kept(object $brand, string $key): ?string
    {
        $row = DB::table('voice_takes')->where('brand_id', $brand->id)->where('take_key', $key)->first();
        if (! $row) {
            return null;
        }
        $bytes = Storage::disk('local')->get(self::path($brand, $key));
        if (is_string($bytes) && hash_equals($row->sha256, hash('sha256', $bytes))) {
            return $bytes;
        }
        DB::table('voice_takes')->where('id', $row->id)->delete();

        return null;
    }

    /**
     * Record several lines at once. Each keeps its own lock, spending hold and stored take, exactly as one
     * line on its own. A line whose lock is taken goes to $later. The first failure is thrown after every
     * answer has been counted.
     *
     * @param  array<int, array{voice: array, text: string, key: string}>  $batch
     * @param  list<int>  $later
     * @return array<int, string>
     */
    private static function buy(object $brand, string $language, array $batch, string $job, array &$later): array
    {
        $connection = Services::guard($brand, 'elevenlabs');
        $locks = $holds = $takes = [];
        $failure = null;
        try {
            foreach ($batch as $i => $w) {
                $lock = Cache::lock("voice-take:{$brand->id}:{$w['key']}", 180);
                if (! $lock->get()) {
                    $later[] = $i;

                    continue;
                }
                $locks[$i] = $lock;
                if (($bytes = self::kept($brand, $w['key'])) !== null) {
                    $takes[$i] = $bytes;

                    continue;
                }
                $holds[$i] = Services::hold($brand, 'elevenlabs', "elevenlabs:$job:{$w['key']}", mb_strlen($w['text']));
            }
            $secret = Services::secret($connection);
            $responses = $holds ? Http::pool(fn ($pool) => array_map(fn ($i) => $pool->as((string) $i)->withHeaders(['xi-api-key' => $secret])->withoutRedirecting()->connectTimeout(10)->timeout(120)
                ->post(self::API.'/text-to-speech/'.$batch[$i]['voice']['voice_id'].'?output_format='.self::FORMAT, self::body($batch[$i]['voice'], $language, $batch[$i]['text'])), array_keys($holds))) : [];
            foreach ($holds as $i => $hold) {
                $response = $responses[(string) $i] ?? null;
                unset($holds[$i]);
                try {
                    $takes[$i] = self::stored($brand, $batch[$i]['voice'], $batch[$i]['key'], mb_strlen($batch[$i]['text']), $hold, $response);
                } catch (ServiceFailed $e) {
                    $failure ??= $e;
                }
            }
        } finally {
            foreach ($holds as $hold) {
                Services::release($hold); // Never sent.
            }
            foreach ($locks as $lock) {
                $lock->release();
            }
        }
        if ($failure) {
            throw $failure;
        }

        return $takes;
    }

    private static function body(array $narrator, string $language, string $text): array
    {
        $body = ['text' => $text, 'model_id' => $narrator['model_id']];
        if ($narrator['model_id'] !== 'eleven_multilingual_v2') {
            $body['language_code'] = $language; // Multilingual v2 detects the language itself.
        }

        return $body;
    }

    /** Count one answer against its hold and keep the take. */
    private static function stored(object $brand, array $narrator, string $key, int $characters, string $hold, mixed $response): string
    {
        if (! $response instanceof Response) {
            Services::unknown($hold);
            throw new ServiceFailed('elevenlabs_unknown', 'ElevenLabs did not answer. Credits may have been used. Check your ElevenLabs history before retrying.');
        }
        if (! $response->successful()) {
            $response->serverError() ? Services::unknown($hold) : Services::release($hold);
            throw self::refused($response->status());
        }
        Services::settle($hold, $characters, $response->header('request-id') ?: null);
        $bytes = $response->body();
        if (strlen($bytes) < 400 || strlen($bytes) > 20 << 20) {
            throw new ServiceFailed('elevenlabs_audio', 'ElevenLabs returned no usable audio.');
        }
        if (! Storage::disk('local')->put(self::path($brand, $key), $bytes)) {
            throw new ServiceFailed('elevenlabs_storage', 'The narration could not be saved.');
        }
        DB::table('voice_takes')->insert(['id' => (string) Str::uuid(), 'workspace_id' => $brand->workspace_id, 'brand_id' => $brand->id, 'take_key' => $key,
            'sha256' => hash('sha256', $bytes), 'voice_id' => $narrator['voice_id'], 'model_id' => $narrator['model_id'], 'characters' => $characters, 'created_at' => now()]);

        return $bytes;
    }

    /** Hosts ElevenLabs serves voice samples from. */
    private const SAMPLE_HOSTS = '~^(?:storage\.googleapis\.com|(?:[a-z0-9-]+\.){1,3}elevenlabs\.io)$~D';

    /**
     * Voices that could speak this film: the owner's own voices and public library voices for the
     * language. Reading the lists uses no credits. Kept for ten minutes.
     *
     * @return list<array{voice_id: string, name: string, labels: string, description: string, preview: string, source: string, owner_id: ?string}>
     */
    public static function candidates(object $brand, string $language): array
    {
        $connection = Services::guard($brand, 'elevenlabs');

        return Cache::remember("voice-candidates:{$brand->id}:$language:".hash('sha256', (string) $connection->id.$connection->updated_at), 600, function () use ($connection, $language) {
            $row = fn (array $v, string $source) => [
                'voice_id' => (string) ($v['voice_id'] ?? ''), 'name' => mb_substr((string) ($v['name'] ?? ''), 0, 60),
                'labels' => mb_substr(implode(', ', array_filter(array_map(fn ($x) => is_string($x) ? str_replace('_', ' ', $x) : null,
                    $source === 'account' ? array_values((array) ($v['labels'] ?? [])) : [$v['gender'] ?? null, $v['age'] ?? null, $v['accent'] ?? null, $v['descriptive'] ?? null, $v['use_case'] ?? null, $v['language'] ?? null]))), 0, 160),
                'description' => mb_substr(preg_replace('/\s+/u', ' ', (string) ($v['description'] ?? '')), 0, 240),
                'preview' => (string) ($v['preview_url'] ?? ''), 'source' => $source, 'owner_id' => $source === 'library' ? (string) ($v['public_owner_id'] ?? '') : null,
            ];
            try {
                $mine = self::http($connection)->get('https://api.elevenlabs.io/v2/voices', ['page_size' => 100]);
                $library = self::http($connection)->get(self::API.'/shared-voices', ['page_size' => 40, 'language' => $language, 'sort' => 'trending']);
            } catch (ConnectionException) {
                throw new ServiceFailed('elevenlabs_unreachable', 'ElevenLabs did not answer. Try again shortly.');
            }
            foreach ([$mine, $library] as $response) {
                if (! $response->successful()) {
                    throw self::refused($response->status());
                }
            }
            $list = [...array_map(fn ($v) => $row($v, 'account'), (array) $mine->json('voices')), ...array_map(fn ($v) => $row($v, 'library'), (array) $library->json('voices'))];
            $seen = [];

            return array_values(array_filter($list, function ($v) use (&$seen) {
                $ok = preg_match('/^[A-Za-z0-9]{10,64}$/D', $v['voice_id']) && ! isset($seen[$v['voice_id']]) && ($v['source'] === 'account' || preg_match('/^[A-Za-z0-9]{10,100}$/D', (string) $v['owner_id']));

                return $ok && ($seen[$v['voice_id']] = true);
            }));
        });
    }

    /** Add a library voice to the owner's account so it can speak. Returns the account's voice id. */
    public static function adopt(object $brand, string $owner, string $voice, string $name): string
    {
        $connection = Services::guard($brand, 'elevenlabs');
        if (! preg_match('/^[A-Za-z0-9]{10,100}$/D', $owner) || ! preg_match('/^[A-Za-z0-9]{10,64}$/D', $voice)) {
            throw new ServiceFailed('elevenlabs_voice', 'This library voice cannot be added.');
        }
        try {
            $response = self::http($connection)->post(self::API."/voices/add/$owner/$voice", ['new_name' => mb_substr($name, 0, 60) ?: 'Studio voice']);
        } catch (ConnectionException) {
            throw new ServiceFailed('elevenlabs_unreachable', 'ElevenLabs did not answer. Try again shortly.');
        }
        if (! $response->successful()) {
            $detail = strtolower(json_encode($response->json('detail')) ?: '');
            throw str_contains($detail, 'limit') || str_contains($detail, 'slot')
                ? new ServiceFailed('elevenlabs_slots', 'Your ElevenLabs plan has no free voice slots. Remove a voice in ElevenLabs, or choose one already in your account.')
                : self::refused($response->status());
        }
        $id = (string) $response->json('voice_id');
        if (! preg_match('/^[A-Za-z0-9]{10,64}$/D', $id)) {
            throw new ServiceFailed('elevenlabs_voice', 'ElevenLabs did not return the added voice.');
        }

        return $id;
    }

    /** A voice sample, fetched by the server so the browser never contacts ElevenLabs. */
    public static function sample(string $url): string
    {
        $parts = parse_url($url);
        if (($parts['scheme'] ?? '') !== 'https' || ! preg_match(self::SAMPLE_HOSTS, (string) ($parts['host'] ?? '')) || isset($parts['user']) || isset($parts['port'])) {
            throw new ServiceFailed('elevenlabs_sample', 'This sample cannot be played.');
        }

        return Cache::remember('voice-sample:'.hash('sha256', $url), 3600, function () use ($url) {
            $response = Http::withoutRedirecting()->connectTimeout(10)->timeout(30)->get($url);
            if (! $response->successful() || strlen($response->body()) > 4 << 20) {
                throw new ServiceFailed('elevenlabs_sample', 'The sample could not be loaded.');
            }

            return $response->body();
        });
    }

    private static function key(array $narrator, string $language, string $text): string
    {
        return hash('sha256', json_encode([$narrator, self::FORMAT, $language, $text], JSON_THROW_ON_ERROR));
    }

    private static function path(object $brand, string $key): string
    {
        return "voice-takes/{$brand->id}/$key.mp3";
    }

    /** One spoken line, bought at most once per brand, voice, model and language. */
    private static function take(object $brand, array $narrator, string $language, string $text, string $job): string
    {
        $key = self::key($narrator, $language, $text);

        return Cache::lock("voice-take:{$brand->id}:$key", 180)->block(150, function () use ($brand, $narrator, $language, $text, $job, $key) {
            if (($bytes = self::kept($brand, $key)) !== null) {
                return $bytes;
            }
            $connection = Services::guard($brand, 'elevenlabs');
            $characters = mb_strlen($text);
            $hold = Services::hold($brand, 'elevenlabs', "elevenlabs:$job:$key", $characters);
            try {
                $response = self::http($connection)->post(self::API.'/text-to-speech/'.$narrator['voice_id'].'?output_format='.self::FORMAT, self::body($narrator, $language, $text));
            } catch (ConnectionException) {
                $response = null;
            } catch (\Throwable $e) {
                Services::release($hold); // Refused before sending.
                throw $e;
            }

            return self::stored($brand, $narrator, $key, $characters, $hold, $response);
        });
    }

    private static function refused(int $status): ServiceFailed
    {
        return match (true) {
            $status === 401, $status === 403 => new ServiceFailed('elevenlabs_key', 'ElevenLabs rejected the key, or the key lacks permission for this voice.'),
            $status === 402 => new ServiceFailed('elevenlabs_credits', 'ElevenLabs reports that this plan has no credits left.'),
            $status === 404 => new ServiceFailed('elevenlabs_voice', 'ElevenLabs could not find this voice. Check the voice ID.'),
            $status === 422, $status === 400 => new ServiceFailed('elevenlabs_request', 'ElevenLabs refused this line, voice or model.'),
            $status === 429 => new ServiceFailed('elevenlabs_busy', 'ElevenLabs is busy or your plan limit is reached. Try again later.'),
            default => new ServiceFailed('elevenlabs_error', "ElevenLabs returned an error ($status)."),
        };
    }

    /** Trim edge silence, speed up only when needed and pad to the exact scene length. */
    private static function fit(string $take, int $frames, int $scene): string
    {
        $dir = storage_path('app/private/voice-'.Str::uuid());
        File::makeDirectory($dir, 0700, true);
        try {
            file_put_contents("$dir/take.mp3", $take);
            $edge = 'silenceremove=start_periods=1:start_threshold=-55dB:start_silence=0.04';
            self::ffmpeg(['-i', "$dir/take.mp3", '-vn', '-af', "$edge,areverse,$edge,areverse", '-ar', '48000', '-ac', '1', '-f', 's16le', "$dir/speech.raw"]);
            $bytes = $frames * 3200;
            $speed = max(1, filesize("$dir/speech.raw") / $bytes);
            if ($speed > self::MAX_SPEED) {
                throw new ServiceFailed('voice_too_long', "The narration for scene $scene is too long for its time. Shorten the line or lengthen the video.");
            }
            self::ffmpeg(['-f', 's16le', '-ar', '48000', '-ac', '1', '-i', "$dir/speech.raw", '-af', sprintf('atempo=%.4F,loudnorm=I=-17:TP=-2:LRA=9', $speed),
                '-ar', '48000', '-ac', '1', '-f', 's16le', "$dir/fitted.raw"]);

            return str_pad(substr(file_get_contents("$dir/fitted.raw"), 0, $bytes), $bytes, "\0");
        } finally {
            File::deleteDirectory($dir);
        }
    }

    private static function ffmpeg(array $arguments): void
    {
        $process = new Process(['/usr/bin/ffmpeg', '-nostdin', '-v', 'error', '-y', '-protocol_whitelist', 'file', ...$arguments], timeout: 60);
        $process->run();
        if (! $process->isSuccessful()) {
            throw new ServiceFailed('elevenlabs_audio', 'The narration audio could not be read.');
        }
    }

    /** Read the plan and remaining credits. This request uses no credits. */
    public static function check(object $connection): array
    {
        try {
            $response = self::http($connection)->get(self::API.'/user/subscription');
        } catch (ConnectionException) {
            throw new ServiceFailed('elevenlabs_unreachable', 'ElevenLabs did not answer. Try again shortly.');
        }
        if (! $response->successful()) {
            throw self::refused($response->status());
        }
        $used = (int) $response->json('character_count');
        $limit = (int) $response->json('character_limit');
        $tier = Str::headline(Str::limit((string) $response->json('tier'), 30, ''));

        return ['ok' => true, 'message' => "$tier plan · ".number_format(max(0, $limit - $used)).' of '.number_format($limit).' credits left', 'at' => now()->toIso8601ZuluString()];
    }
}
