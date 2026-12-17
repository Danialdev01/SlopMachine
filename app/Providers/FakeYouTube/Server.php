<?php

namespace App\Providers\FakeYouTube;

use GuzzleHttp\Exception\ConnectException;
use GuzzleHttp\Promise\Create;
use GuzzleHttp\Promise\PromiseInterface;
use GuzzleHttp\Psr7\Response;
use Illuminate\Support\Facades\Cache;
use Psr\Http\Message\RequestInterface;

/**
 * Deterministic stand-in for Google's OAuth server and the YouTube Data API, attached as the
 * HTTP client's Guzzle handler. Nothing leaves the process. It follows the documented shapes
 * closely enough to exercise PKCE, refresh, revocation, resumable uploads, session status
 * queries, processing and restricted visibility. State lives in the application cache so
 * separate processes share it. Scenarios: quota, lost_response (one-shot), private_only,
 * revoked, second_channel.
 */
final class Server
{
    public const HOSTS = ['oauth2.youtube.invalid', 'www.youtube.invalid', 'upload.youtube.invalid', 'youtubeanalytics.youtube.invalid'];

    public const CHANNELS = [
        'UCsimOyenStudio000000001' => ['title' => 'Oyen Studio (simulated)', 'handle' => '@oyenstudio-sim'],
        'UCsimOyenSecond000000002' => ['title' => 'Oyen Second (simulated)', 'handle' => '@oyensecond-sim'],
    ];

    private const P = 'fake-youtube:';

    public static function scenario(?string $name): void
    {
        $name ? Cache::forever(self::P.'scenario', $name) : Cache::forget(self::P.'scenario');
    }

    public static function reset(): void
    {
        foreach (['scenario', 'videos', 'refreshes', 'exchanges', 'reports'] as $key) {
            Cache::forget(self::P.$key);
        }
        foreach (Cache::pull(self::P.'scripted', []) as $video) {
            Cache::forget(self::P."metrics:$video");
        }
    }

    /**
     * Script the cumulative analytics the fake reports for a video, as of now. Omit a metric to
     * simulate an unsupported column. Null values simulate a report that is not available yet.
     */
    public static function metrics(string $video, ?array $values, string $channel = 'UCsimOyenStudio000000001'): void
    {
        Cache::forever(self::P."metrics:$video", ['channel' => $channel, 'values' => $values]);
        Cache::forever(self::P.'scripted', array_values(array_unique([...Cache::get(self::P.'scripted', []), $video])));
    }

    public static function videos(): array
    {
        return Cache::get(self::P.'videos', []);
    }

    public static function count(string $counter): int
    {
        return (int) Cache::get(self::P.$counter, 0);
    }

    /** Browser half of the authorization server: the owner consents and receives a one-use code. */
    public static function issueCode(string $challenge, string $method, string $redirect, string $clientId): string
    {
        abort_unless($method === 'S256' && $clientId === 'fake-client' && strlen($challenge) === 43, 400);
        $code = 'fake-code-'.bin2hex(random_bytes(16));
        $channel = self::current() === 'second_channel' ? array_keys(self::CHANNELS)[1] : array_key_first(self::CHANNELS);
        Cache::put(self::P."code:$code", compact('challenge', 'redirect', 'channel'), 600);

        return $code;
    }

    public function __invoke(RequestInterface $request, array $options): PromiseInterface
    {
        $uri = $request->getUri();
        abort_unless(in_array($uri->getHost(), self::HOSTS, true) && $uri->getScheme() === 'https', 500, 'Fake YouTube server received a foreign host.');
        parse_str($uri->getQuery(), $query);
        $body = (string) $request->getBody();
        $route = $request->getMethod().' '.$uri->getPath();

        return Cache::lock(self::P.'lock', 10)->block(10, fn () => match ($route) {
            'POST /token' => $this->token($body),
            'POST /revoke' => $this->revoke($query['token'] ?? ''),
            'GET /youtube/v3/channels' => $this->channels($request),
            'POST /upload/youtube/v3/videos' => $this->session($request, $query, $body),
            'PUT /upload/youtube/v3/videos' => $this->upload($request, $query['upload_id'] ?? '', $body),
            'GET /youtube/v3/videos' => $this->status($request, explode(',', $query['id'] ?? '')),
            'GET /youtube/v3/playlistItems' => $this->uploads($request, $query['playlistId'] ?? ''),
            'GET /v2/reports' => $this->reports($request, $query),
            default => self::json(404, ['error' => ['code' => 404, 'message' => 'Not found']]),
        });
    }

    /** Runs under the server lock. Some cache stores cannot increment a missing key. */
    private static function bump(string $counter): void
    {
        Cache::forever(self::P.$counter, self::count($counter) + 1);
    }

    private static function current(): ?string
    {
        return Cache::get(self::P.'scenario');
    }

    private static function json(int $status, array $data, array $headers = []): PromiseInterface
    {
        return Create::promiseFor(new Response($status, ['Content-Type' => 'application/json', ...$headers], json_encode($data)));
    }

    private static function error(int $status, string $reason): PromiseInterface
    {
        return self::json($status, ['error' => ['code' => $status, 'errors' => [['reason' => $reason]], 'message' => $reason]]);
    }

    private function token(string $body): PromiseInterface
    {
        parse_str($body, $form);
        if (($form['client_id'] ?? null) !== 'fake-client' || ($form['client_secret'] ?? null) !== 'fake-secret') {
            return self::json(401, ['error' => 'invalid_client']);
        }
        if (($form['grant_type'] ?? '') === 'authorization_code') {
            $code = Cache::pull(self::P.'code:'.($form['code'] ?? ''));
            $verifier = (string) ($form['code_verifier'] ?? '');
            $challenge = rtrim(strtr(base64_encode(hash('sha256', $verifier, true)), '+/', '-_'), '=');
            if (! $code || ! hash_equals($code['challenge'], $challenge) || $code['redirect'] !== ($form['redirect_uri'] ?? '')) {
                return self::json(400, ['error' => 'invalid_grant']);
            }
            self::bump('exchanges');
            $refresh = 'fake-refresh-'.bin2hex(random_bytes(16));
            Cache::forever(self::P."grant:$refresh", ['channel' => $code['channel'], 'revoked' => false]);

            return self::json(200, [...$this->access($refresh), 'refresh_token' => $refresh, 'scope' => implode(' ', config('studio.publishing.youtube.scopes'))]);
        }
        if (($form['grant_type'] ?? '') === 'refresh_token') {
            $grant = Cache::get(self::P.'grant:'.($form['refresh_token'] ?? ''));
            if (! $grant || $grant['revoked'] || self::current() === 'revoked') {
                return self::json(400, ['error' => 'invalid_grant', 'error_description' => 'Token has been expired or revoked.']);
            }
            self::bump('refreshes');

            return self::json(200, $this->access($form['refresh_token']));
        }

        return self::json(400, ['error' => 'unsupported_grant_type']);
    }

    private function access(string $refresh): array
    {
        $token = 'fake-access-'.bin2hex(random_bytes(16));
        Cache::put(self::P."access:$token", $refresh, 3600);

        return ['access_token' => $token, 'expires_in' => 3599, 'token_type' => 'Bearer'];
    }

    /** The grant behind a bearer token, or null when it is unknown, expired or revoked. */
    private function grant(RequestInterface $request): ?array
    {
        $token = substr($request->getHeaderLine('Authorization'), 7);
        $refresh = Cache::get(self::P."access:$token");
        $grant = $refresh ? Cache::get(self::P."grant:$refresh") : null;

        return $grant && ! $grant['revoked'] && self::current() !== 'revoked' ? $grant : null;
    }

    private function revoke(string $token): PromiseInterface
    {
        $refresh = Cache::get(self::P."access:$token") ?? $token;
        $grant = Cache::get(self::P."grant:$refresh");
        if (! $grant) {
            return self::json(400, ['error' => 'invalid_token']);
        }
        Cache::forever(self::P."grant:$refresh", [...$grant, 'revoked' => true]);

        return self::json(200, []);
    }

    private function channels(RequestInterface $request): PromiseInterface
    {
        $grant = $this->grant($request);
        if (! $grant) {
            return self::error(401, 'authError');
        }
        $id = $grant['channel'];

        return self::json(200, ['items' => [['id' => $id, 'snippet' => ['title' => self::CHANNELS[$id]['title'], 'customUrl' => self::CHANNELS[$id]['handle']],
            'contentDetails' => ['relatedPlaylists' => ['uploads' => 'UU'.substr($id, 2)]]]]]);
    }

    private function session(RequestInterface $request, array $query, string $body): PromiseInterface
    {
        $grant = $this->grant($request);
        if (! $grant) {
            return self::error(401, 'authError');
        }
        if (($query['uploadType'] ?? '') !== 'resumable') {
            return self::error(400, 'badRequest');
        }
        if (self::current() === 'quota') {
            return self::error(403, 'quotaExceeded');
        }
        $id = bin2hex(random_bytes(12));
        Cache::forever(self::P."session:$id", ['channel' => $grant['channel'], 'metadata' => json_decode($body, true),
            'length' => (int) $request->getHeaderLine('X-Upload-Content-Length'), 'video' => null]);

        return self::json(200, [], ['Location' => 'https://upload.youtube.invalid/upload/youtube/v3/videos?uploadType=resumable&upload_id='.$id]);
    }

    private function upload(RequestInterface $request, string $id, string $body): PromiseInterface
    {
        $session = Cache::get(self::P."session:$id");
        if (! $session || ! $this->grant($request)) {
            return self::error($session ? 401 : 404, $session ? 'authError' : 'notFound');
        }
        // A status query: Content-Range "bytes */total" with an empty body.
        if (str_starts_with($request->getHeaderLine('Content-Range'), 'bytes */')) {
            return $session['video'] ? self::json(200, $this->resource($session['video'])) : Create::promiseFor(new Response(308));
        }
        if (strlen($body) !== $session['length']) {
            return self::error(400, 'badContent');
        }
        $meta = $session['metadata'];
        $video = ['id' => substr(strtr(base64_encode(hash('sha256', $id, true)), '+/', '-_'), 0, 11), 'channel' => $session['channel'],
            'title' => $meta['snippet']['title'] ?? '', 'description' => $meta['snippet']['description'] ?? '', 'tags' => $meta['snippet']['tags'] ?? [],
            'requested' => $meta['status']['privacyStatus'] ?? 'private', 'made_for_kids' => $meta['status']['selfDeclaredMadeForKids'] ?? null,
            'synthetic' => $meta['status']['containsSyntheticMedia'] ?? null, 'sha256' => hash('sha256', $body), 'checks' => 0,
            'published_at' => now()->utc()->format('Y-m-d\TH:i:s\Z')];
        $video['privacy'] = self::current() === 'private_only' ? 'private' : $video['requested'];
        Cache::forever(self::P.'videos', [...self::videos(), $video]);
        Cache::forever(self::P."session:$id", [...$session, 'video' => $video['id']]);
        if (Cache::get(self::P.'scenario') === 'lost_response') {
            self::scenario(null);

            return Create::rejectionFor(new ConnectException('Simulated: response lost after the upload completed', $request));
        }

        return self::json(200, $this->resource($video['id']));
    }

    private function resource(string $id): array
    {
        $index = array_search($id, array_column(self::videos(), 'id'), true);
        $video = self::videos()[$index];

        return ['kind' => 'youtube#video', 'id' => $id, 'snippet' => ['title' => $video['title'], 'description' => $video['description'],
            'tags' => $video['tags'], 'channelId' => $video['channel'], 'publishedAt' => $video['published_at']],
            'status' => ['uploadStatus' => $video['checks'] > 0 ? 'processed' : 'uploaded', 'privacyStatus' => $video['privacy'],
                'selfDeclaredMadeForKids' => $video['made_for_kids'], 'containsSyntheticMedia' => $video['synthetic']],
            'processingDetails' => ['processingStatus' => $video['checks'] > 0 ? 'succeeded' : 'processing']];
    }

    /** videos.list. Processing completes on the second look, which keeps the check observable. */
    private function status(RequestInterface $request, array $ids): PromiseInterface
    {
        $grant = $this->grant($request);
        if (! $grant) {
            return self::error(401, 'authError');
        }
        $items = [];
        $videos = self::videos();
        foreach ($videos as $i => $video) {
            if (in_array($video['id'], $ids, true) && $video['channel'] === $grant['channel']) {
                $items[] = $this->resource($video['id']);
                $videos[$i]['checks']++;
            }
        }
        Cache::forever(self::P.'videos', $videos);

        return self::json(200, ['items' => $items]);
    }

    private function uploads(RequestInterface $request, string $playlist): PromiseInterface
    {
        $grant = $this->grant($request);
        if (! $grant || $playlist !== 'UU'.substr($grant['channel'], 2)) {
            return self::error($grant ? 404 : 401, $grant ? 'playlistNotFound' : 'authError');
        }
        $own = array_values(array_filter(self::videos(), fn ($v) => $v['channel'] === $grant['channel']));

        return self::json(200, ['items' => array_map(fn ($v) => ['contentDetails' => ['videoId' => $v['id']]], array_slice(array_reverse($own), 0, 50))]);
    }

    /** YouTube Analytics reports.query, cumulative for one video. Counts every call for quota checks. */
    private function reports(RequestInterface $request, array $query): PromiseInterface
    {
        $grant = $this->grant($request);
        if (! $grant) {
            return self::error(401, 'authError');
        }
        self::bump('reports');
        if (in_array(self::current(), ['quota', 'analytics_quota'], true)) {
            return self::error(403, 'quotaExceeded');
        }
        if (($query['ids'] ?? '') !== 'channel==MINE' || ! preg_match('/^video==([A-Za-z0-9_-]{11})$/', $query['filters'] ?? '', $m)) {
            return self::error(400, 'badRequest');
        }
        $script = Cache::get(self::P."metrics:$m[1]");
        $uploaded = collect(self::videos())->firstWhere('id', $m[1]);
        $owner = $script['channel'] ?? $uploaded['channel'] ?? null;
        if ($owner !== null && $owner !== $grant['channel']) {
            return self::error(403, 'forbidden');
        }
        $values = $script['values'] ?? null;
        $metrics = array_values(array_filter(explode(',', $query['metrics'] ?? ''), fn ($k) => $values === null || array_key_exists($k, $values)));
        $headers = [['name' => 'video', 'columnType' => 'DIMENSION', 'dataType' => 'STRING'],
            ...array_map(fn ($k) => ['name' => $k, 'columnType' => 'METRIC', 'dataType' => 'INTEGER'], $metrics)];

        return self::json(200, ['kind' => 'youtubeAnalytics#resultTable', 'columnHeaders' => $headers,
            'rows' => $values === null ? [] : [[$m[1], ...array_map(fn ($k) => $values[$k], $metrics)]]]);
    }
}
