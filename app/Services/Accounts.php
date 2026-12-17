<?php

namespace App\Services;

use App\Support\DeliveryError;
use App\Support\OutboundPaused;
use Illuminate\Database\Query\Builder;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\Crypt;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Illuminate\Validation\ValidationException;

/**
 * YouTube channel connections. State is one-use and bound to the actor, session, workspace,
 * brand, redirect and expiry. PKCE protects the code. The owner confirms the channel the grant
 * actually controls before it is bound. Tokens are encrypted with a recorded key version,
 * refreshed under a lock, and wiped on disconnect.
 */
final class Accounts
{
    public const KEY_VERSION = 1;

    public const STATE_MINUTES = 10;

    /** A pending identity must be confirmed within this window or connected again. */
    public const CONFIRM_MINUTES = 15;

    public static function list(object $brand): array
    {
        return DB::table('account_connections as c')->leftJoin('social_accounts as a', 'a.id', '=', 'c.account_id')
            ->where('c.workspace_id', $brand->workspace_id)->where('c.brand_id', $brand->id)
            ->whereIn('c.state', ['pending', 'active', 'revoked'])->where(fn ($q) => $q->where('c.state', '!=', 'pending')->orWhere('c.created_at', '>', now()->subMinutes(self::CONFIRM_MINUTES)))
            ->orderByDesc('c.created_at')->orderByDesc('c.id')->limit(10)
            ->get(['c.id', 'c.account_id', 'c.state', 'c.channel_id', 'c.channel_title', 'c.channel_handle', 'c.scopes', 'c.refreshed_at', 'c.revocation', 'c.created_at', 'a.state as account_state'])
            ->map(fn ($c) => [...(array) $c, 'scopes' => array_map(fn ($s) => Str::afterLast($s, '/'), json_decode($c->scopes, true))])->all();
    }

    public static function accounts(object $brand): Builder
    {
        return DB::table('social_accounts')->where('workspace_id', $brand->workspace_id)->where('brand_id', $brand->id);
    }

    public static function allowsScheduledUpload(object $brand, object $account): bool
    {
        return self::authorization($brand, $account) === null;
    }

    /** Failure reasons for API delivery, in the order they are checked. */
    public const AUTHORIZATION = [
        'not_found' => 'The account is not connected to this brand.',
        'no_api_route' => 'This platform has no authorized API route. Use the export package.',
        'disconnected' => 'The account is disconnected. Reconnect it; other destinations continue.',
        'grant_missing' => 'No active grant controls this channel. Reconnect it.',
        'scope_missing' => 'The grant does not include upload permission. Reconnect and allow uploads.',
    ];

    /**
     * Why an API delivery to this account is not authorized, or null when it is. Only a connected
     * YouTube account whose active grant controls the same channel with the upload scope passes.
     */
    public static function authorization(object $brand, ?object $account): ?string
    {
        if (! $account || $account->workspace_id !== $brand->workspace_id || $account->brand_id !== $brand->id) {
            return 'not_found';
        }
        if ($account->platform !== 'youtube') {
            return 'no_api_route';
        }
        if ($account->state !== 'connected') {
            return 'disconnected';
        }
        $grant = DB::table('account_connections')->where('workspace_id', $brand->workspace_id)->where('brand_id', $brand->id)
            ->where('account_id', $account->id)->where('channel_id', $account->external_id)->where('platform', 'youtube')->where('state', 'active')->first();
        if (! $grant) {
            return 'grant_missing';
        }

        return in_array(config('studio.publishing.youtube.scopes')[0], json_decode($grant->scopes, true) ?: [], true) ? null : 'scope_missing';
    }

    private static function hash(string $value): string
    {
        return hash('sha256', $value);
    }

    /** Begin authorization. Returns the provider URL. The verifier never leaves the server. */
    public static function start(Request $request, object $brand, ?string $expected): string
    {
        if (! YouTube::available()) {
            throw ValidationException::withMessages(['platform' => 'Google access is not configured for this server. Use the manual hand-off.']);
        }
        $state = Str::random(48);
        $verifier = Str::random(64);
        $redirect = route('youtube.callback');
        // A nonce held only in this browser session ties the callback to the session that started it.
        $nonce = Str::random(40);
        $request->session()->put('oauth.'.self::hash($state), $nonce);
        DB::table('oauth_states')->where('expires_at', '<', now()->subDay())->delete();
        DB::table('oauth_states')->insert(['id' => (string) Str::uuid(), 'state_hash' => self::hash($state), 'user_id' => $request->user()->id,
            'workspace_id' => $brand->workspace_id, 'brand_id' => $brand->id, 'session_hash' => self::hash($nonce),
            'platform' => 'youtube', 'redirect_uri' => $redirect, 'verifier' => Crypt::encryptString($verifier),
            'expected_channel' => $expected, 'expires_at' => now()->addMinutes(self::STATE_MINUTES), 'created_at' => now()]);

        return YouTube::authorizeUrl($state, rtrim(strtr(base64_encode(hash('sha256', $verifier, true)), '+/', '-_'), '='), $redirect);
    }

    /**
     * Validate and consume the state, exchange the code server-side and read the identity.
     * Returns the pending connection ID. Any mismatch consumes the state and refuses.
     */
    public static function callback(Request $request, object $brand, string $state, ?string $code, ?string $error): string
    {
        $nonce = (string) $request->session()->pull('oauth.'.self::hash($state), '');
        $row = DB::transaction(function () use ($request, $brand, $state, $nonce) {
            $row = DB::table('oauth_states')->where('state_hash', self::hash($state))->lockForUpdate()->first();
            abort_unless($row, 404);
            $outcome = match (true) {
                $row->consumed_at !== null => 'replayed',
                $row->expires_at < now()->toDateTimeString() => 'expired',
                $row->user_id !== $request->user()->id || ! hash_equals($row->session_hash, self::hash($nonce)) => 'wrong_actor',
                $row->workspace_id !== $brand->workspace_id || $row->brand_id !== $brand->id => 'wrong_workspace',
                default => null,
            };
            if ($row->consumed_at === null) {
                DB::table('oauth_states')->where('id', $row->id)->update(['consumed_at' => now(), 'outcome' => $outcome ?? 'exchanging']);
            }

            return [$row, $outcome];
        });
        [$row, $outcome] = $row;
        if ($outcome) {
            abort(403, 'This authorization link is no longer valid. Start the connection again.');
        }
        if ($error || ! $code) {
            DB::table('oauth_states')->where('id', $row->id)->update(['outcome' => 'declined']);
            throw ValidationException::withMessages(['platform' => 'Google did not grant access.']);
        }
        $tokens = YouTube::exchange($code, Crypt::decryptString($row->verifier), $row->redirect_uri);
        $scopes = explode(' ', $tokens['scope'] ?? '');
        $channel = YouTube::channel($tokens['access_token']);
        if (($row->expected_channel && $row->expected_channel !== $channel['id']) || ! in_array(config('studio.publishing.youtube.scopes')[0], $scopes, true)) {
            self::quietRevoke($tokens['refresh_token'] ?? $tokens['access_token']);
            DB::table('oauth_states')->where('id', $row->id)->update(['outcome' => 'identity_refused']);
            throw ValidationException::withMessages(['platform' => $row->expected_channel && $row->expected_channel !== $channel['id']
                ? 'Google returned a different channel than the one you named. Nothing was connected.'
                : 'Upload permission was not granted. Nothing was connected.']);
        }
        $id = (string) Str::uuid();
        DB::table('account_connections')->insert(['id' => $id, 'workspace_id' => $brand->workspace_id, 'brand_id' => $brand->id,
            'platform' => 'youtube', 'state' => 'pending', 'channel_id' => $channel['id'], 'channel_title' => Str::limit($channel['title'], 120),
            'channel_handle' => $channel['handle'], 'scopes' => json_encode($scopes),
            'access_token' => Crypt::encryptString($tokens['access_token']), 'refresh_token' => Crypt::encryptString($tokens['refresh_token']),
            'key_version' => self::KEY_VERSION, 'expires_at' => now()->addSeconds((int) $tokens['expires_in']),
            'user_id' => $request->user()->id, 'created_at' => now(), 'updated_at' => now()]);
        DB::table('oauth_states')->where('id', $row->id)->update(['outcome' => 'pending_confirmation']);

        return $id;
    }

    /** Bind the confirmed channel to the brand. A changed channel ID never replaces an account. */
    public static function confirm(object $brand, string $id, string $channel, int $user): string
    {
        return DB::transaction(function () use ($brand, $id, $channel, $user) {
            $connection = DB::table('account_connections')->where('workspace_id', $brand->workspace_id)->where('brand_id', $brand->id)->lockForUpdate()->find($id);
            abort_unless($connection, 404);
            if ($connection->state !== 'pending' || $connection->created_at < now()->subMinutes(self::CONFIRM_MINUTES)->toDateTimeString()) {
                throw ValidationException::withMessages(['channel_id' => 'This identity check expired. Connect the channel again.']);
            }
            if (! hash_equals($connection->channel_id, $channel)) {
                throw ValidationException::withMessages(['channel_id' => 'Confirm the channel ID shown for this connection.']);
            }
            $account = self::accounts($brand)->where('platform', 'youtube')->where('external_id', $channel)->lockForUpdate()->first();
            if (! $account && DB::table('social_accounts')->where('workspace_id', $brand->workspace_id)->where('platform', 'youtube')->where('external_id', $channel)->exists()) {
                throw ValidationException::withMessages(['channel_id' => 'This channel is bound to another brand in this workspace.']);
            }
            $accountId = $account->id ?? (string) Str::uuid();
            if ($account) {
                DB::table('social_accounts')->where('id', $accountId)->update(['state' => 'connected', 'title' => $connection->channel_title, 'handle' => $connection->channel_handle, 'updated_at' => now()]);
                // The previous grant for the same channel is superseded and its tokens wiped.
                DB::table('account_connections')->where('account_id', $accountId)->where('state', 'active')
                    ->update(['state' => 'replaced', 'access_token' => null, 'refresh_token' => null, 'updated_at' => now()]);
            } else {
                DB::table('social_accounts')->insert(['id' => $accountId, 'workspace_id' => $brand->workspace_id, 'brand_id' => $brand->id,
                    'platform' => 'youtube', 'external_id' => $channel, 'title' => $connection->channel_title, 'handle' => $connection->channel_handle,
                    'state' => 'connected', 'user_id' => $user, 'created_at' => now(), 'updated_at' => now()]);
            }
            DB::table('account_connections')->where('id', $id)->update(['state' => 'active', 'account_id' => $accountId, 'updated_at' => now()]);

            return $accountId;
        });
    }

    /**
     * A current access token for the account. Refresh is serialized per connection: one
     * process refreshes, the others wait and reuse the new token. A refused refresh marks
     * the connection revoked and holds queued releases.
     */
    public static function token(string $accountId): array
    {
        $connection = DB::table('account_connections')->where('account_id', $accountId)->where('state', 'active')->first();
        if (! $connection) {
            throw new DeliveryError('revoked');
        }

        return Cache::lock('youtube-refresh:'.$connection->id, 30)->block(20, function () use ($connection) {
            try {
                return self::refreshed($connection->id);
            } catch (DeliveryError $e) {
                $row = DB::table('account_connections')->find($connection->id);
                if ($e->reason === 'revoked' && $row->state === 'active') {
                    DB::transaction(fn () => self::lose($row, 'provider_revoked'));
                }
                throw $e;
            }
        });
    }

    /** Runs under the refresh lock. A waiter that arrives after a refresh reuses the stored token. */
    private static function refreshed(string $id): array
    {
        return DB::transaction(function () use ($id) {
            $row = DB::table('account_connections')->lockForUpdate()->find($id);
            if ($row->state !== 'active') {
                throw new DeliveryError('revoked');
            }
            if ($row->expires_at > now()->addSeconds(60)->toDateTimeString()) {
                return ['token' => Crypt::decryptString($row->access_token), 'channel' => $row->channel_id];
            }
            $tokens = YouTube::refresh(Crypt::decryptString($row->refresh_token));
            DB::table('account_connections')->where('id', $row->id)->update([
                'access_token' => Crypt::encryptString($tokens['access_token']), 'key_version' => self::KEY_VERSION,
                'refresh_token' => isset($tokens['refresh_token']) ? Crypt::encryptString($tokens['refresh_token']) : $row->refresh_token,
                'expires_at' => now()->addSeconds((int) $tokens['expires_in']), 'refresh_count' => $row->refresh_count + 1,
                'refreshed_at' => now(), 'updated_at' => now()]);

            return ['token' => $tokens['access_token'], 'channel' => $row->channel_id];
        });
    }

    /** Mark a grant unusable, wipe its tokens and hold every release that has not been sent. */
    public static function lose(object $connection, string $reason): int
    {
        DB::table('account_connections')->where('id', $connection->id)->update(['state' => 'revoked', 'access_token' => null, 'refresh_token' => null,
            'revocation' => $reason, 'revoked_at' => now(), 'updated_at' => now()]);
        if (! $connection->account_id) {
            return 0;
        }
        // Platform metrics from this grant must be refreshed or deleted within the retention window.
        Metrics::revoked($connection->account_id);
        DB::table('social_accounts')->where('id', $connection->account_id)->update(['state' => $reason === 'disconnected' ? 'disconnected' : 'reconnect_required', 'updated_at' => now()]);

        return DB::table('publications')->where('account_id', $connection->account_id)->whereIn('state', ['draft', 'approved', 'failed'])
            ->update(['state' => 'held', 'hold_reason' => $reason === 'disconnected' ? 'Account disconnected' : 'Reconnect the channel',
                'approval_digest' => null, 'approved_at' => null, 'approved_by' => null, 'approval_expires_at' => null, 'updated_at' => now()]);
    }

    /** Disconnect: revoke at Google where possible, wipe tokens locally and stop queued releases. */
    public static function disconnect(object $brand, string $accountId): array
    {
        $connections = DB::transaction(function () use ($brand, $accountId) {
            $account = self::accounts($brand)->lockForUpdate()->find($accountId);
            abort_unless($account, 404);

            return DB::table('account_connections')->where('account_id', $accountId)->whereIn('state', ['active', 'revoked'])->lockForUpdate()->get();
        });
        $revoked = 'none';
        $held = 0;
        foreach ($connections as $connection) {
            if ($connection->state === 'active' && $connection->refresh_token) {
                $revoked = self::quietRevoke(Crypt::decryptString($connection->refresh_token));
            }
            $held += DB::transaction(fn () => self::lose($connection, 'disconnected'));
            DB::table('account_connections')->where('id', $connection->id)->update(['revocation' => 'disconnected:'.$revoked]);
        }
        DB::table('social_accounts')->where('id', $accountId)->update(['state' => 'disconnected', 'updated_at' => now()]);

        return ['revocation' => $revoked, 'held' => $held];
    }

    private static function quietRevoke(string $token): string
    {
        try {
            return YouTube::revoke($token) ? 'revoked' : 'refused';
        } catch (OutboundPaused) {
            return 'paused';
        } catch (\Throwable) {
            return 'failed';
        }
    }
}
