<?php

namespace App\Services;

use App\Providers\FakeYouTube\Server;
use App\Support\DeliveryError;
use Illuminate\Http\Client\ConnectionException;
use Illuminate\Http\Client\PendingRequest;
use Illuminate\Http\Client\Response;
use Illuminate\Support\Facades\Http;

/**
 * Minimal Google OAuth and YouTube Data API v3 client. The fake driver attaches a local
 * deterministic server as the transport, so the same request code runs with no network.
 * Every request passes the global OUTBOUND_PAUSED middleware.
 */
final class YouTube
{
    public static function fake(): bool
    {
        return config('studio.publishing.youtube.driver') === 'fake';
    }

    /** Fake, or Google with an approved client. Nothing here proves the live project's audit status. */
    public static function configured(): bool
    {
        return ! self::fake() && config('studio.publishing.youtube.client_id') && config('studio.publishing.youtube.client_secret');
    }

    public static function available(): bool
    {
        return self::fake() || self::configured();
    }

    private static function url(string $name): string
    {
        return self::fake() ? match ($name) {
            'authorize' => route('youtube.fake-authorize'),
            'token' => 'https://oauth2.youtube.invalid/token',
            'revoke' => 'https://oauth2.youtube.invalid/revoke',
            'api' => 'https://www.youtube.invalid/youtube/v3',
            'upload' => 'https://upload.youtube.invalid/upload/youtube/v3/videos',
            'analytics' => 'https://youtubeanalytics.youtube.invalid/v2/reports',
        } : config("studio.publishing.youtube.google.$name");
    }

    private static function client(?string $token = null): PendingRequest
    {
        $request = Http::acceptJson()->timeout(60);
        if (self::fake()) {
            $request->setHandler(new Server);
        }

        return $token ? $request->withToken($token) : $request;
    }

    private static function credentials(): array
    {
        return self::fake() ? ['client_id' => 'fake-client', 'client_secret' => 'fake-secret']
            : ['client_id' => config('studio.publishing.youtube.client_id'), 'client_secret' => config('studio.publishing.youtube.client_secret')];
    }

    public static function authorizeUrl(string $state, string $challenge, string $redirect): string
    {
        return self::url('authorize').'?'.http_build_query([
            'client_id' => self::credentials()['client_id'], 'redirect_uri' => $redirect, 'response_type' => 'code',
            'scope' => implode(' ', config('studio.publishing.youtube.scopes')), 'access_type' => 'offline', 'prompt' => 'consent select_account',
            'include_granted_scopes' => 'false', 'state' => $state, 'code_challenge' => $challenge, 'code_challenge_method' => 'S256',
        ]);
    }

    /** Classify a provider refusal. Every code here means the request was not accepted. */
    private static function refuse(Response $response): never
    {
        $reason = $response->json('error.errors.0.reason') ?? $response->json('error');
        throw new DeliveryError(match (true) {
            $reason === 'invalid_grant', $response->status() === 401 => 'revoked',
            in_array($reason, ['quotaExceeded', 'uploadLimitExceeded', 'rateLimitExceeded', 'userRateLimitExceeded'], true) => 'quota',
            $response->status() === 404 => 'not_found',
            default => 'rejected',
        }, $response->status());
    }

    private static function checked(Response $response): Response
    {
        return $response->successful() ? $response : self::refuse($response);
    }

    public static function exchange(string $code, string $verifier, string $redirect): array
    {
        return self::checked(self::client()->asForm()->post(self::url('token'), [...self::credentials(),
            'grant_type' => 'authorization_code', 'code' => $code, 'code_verifier' => $verifier, 'redirect_uri' => $redirect]))->json();
    }

    public static function refresh(string $refresh): array
    {
        return self::checked(self::client()->asForm()->post(self::url('token'), [...self::credentials(),
            'grant_type' => 'refresh_token', 'refresh_token' => $refresh]))->json();
    }

    public static function revoke(string $token): bool
    {
        return self::client()->asForm()->post(self::url('revoke').'?'.http_build_query(['token' => $token]))->successful();
    }

    /** channels.list mine=true: the stable channel ID the grant actually controls. */
    public static function channel(string $token): array
    {
        $items = self::checked(self::client($token)->get(self::url('api').'/channels', ['part' => 'snippet,contentDetails', 'mine' => 'true']))->json('items') ?? [];
        if (count($items) !== 1) {
            throw new DeliveryError('no_channel');
        }

        return ['id' => $items[0]['id'], 'title' => $items[0]['snippet']['title'], 'handle' => $items[0]['snippet']['customUrl'] ?? null,
            'uploads' => $items[0]['contentDetails']['relatedPlaylists']['uploads'] ?? null];
    }

    /** videos.insert, resumable: returns the session URI. Nothing is published until bytes complete. */
    public static function createSession(string $token, array $resource, int $bytes): string
    {
        $response = self::checked(self::client($token)->withHeaders(['X-Upload-Content-Length' => $bytes, 'X-Upload-Content-Type' => 'video/mp4'])
            ->post(self::url('upload').'?'.http_build_query(['uploadType' => 'resumable', 'part' => 'snippet,status']), $resource));
        $location = $response->header('Location');
        if (! $location || parse_url($location, PHP_URL_HOST) !== parse_url(self::url('upload'), PHP_URL_HOST)) {
            throw new DeliveryError('rejected');
        }

        return $location;
    }

    /** Sends the bytes. A connection loss here is an unknown outcome, never a failure. */
    public static function upload(string $token, string $session, string $path): array
    {
        try {
            $response = self::client($token)->withBody(file_get_contents($path), 'video/mp4')->put($session);
        } catch (ConnectionException) {
            throw new DeliveryError('unknown');
        }
        if ($response->serverError()) {
            // The bytes may have been stored. Only a status query can tell.
            throw new DeliveryError('unknown');
        }

        return self::checked($response)->json();
    }

    /** Resumable status query. Returns the video when complete, null when the upload is incomplete. */
    public static function sessionStatus(string $token, string $session, int $bytes): ?array
    {
        $response = self::client($token)->withHeaders(['Content-Range' => "bytes */$bytes"])->withBody('', 'video/mp4')->put($session);

        return match (true) {
            $response->status() === 308 => null,
            $response->successful() => $response->json(),
            default => self::refuse($response),
        };
    }

    public static function videos(string $token, array $ids): array
    {
        return self::checked(self::client($token)->get(self::url('api').'/videos', ['part' => 'snippet,status,processingDetails', 'id' => implode(',', $ids)]))->json('items') ?? [];
    }

    /** Recent uploads of the bound channel, with tags, for reconciliation after a lost session. */
    public static function recent(string $token, string $playlist): array
    {
        $ids = array_column(array_column(self::checked(self::client($token)->get(self::url('api').'/playlistItems',
            ['part' => 'contentDetails', 'playlistId' => $playlist, 'maxResults' => 50]))->json('items') ?? [], 'contentDetails'), 'videoId');

        return $ids ? self::videos($token, $ids) : [];
    }

    /** Metrics requested from YouTube Analytics, mapped to studio definition keys. */
    public const ANALYTICS = ['views' => 'starts', 'engagedViews' => 'engaged_views', 'likes' => 'likes', 'comments' => 'comments',
        'shares' => 'shares', 'subscribersGained' => 'subscribers_gained'];

    /**
     * reports.query for one video of the authorized channel. Returns the column map, or null
     * when the source has no rows yet (reporting delay). A foreign video is refused.
     */
    public static function analytics(string $token, string $video, string $start, string $end): ?array
    {
        $response = self::checked(self::client($token)->get(self::url('analytics'), ['ids' => 'channel==MINE', 'startDate' => $start, 'endDate' => $end,
            'metrics' => implode(',', array_keys(self::ANALYTICS)), 'filters' => 'video=='.$video, 'dimensions' => 'video']));
        $row = $response->json('rows.0');
        if (! $row) {
            return null;
        }

        return array_combine(array_column($response->json('columnHeaders'), 'name'), $row);
    }
}
