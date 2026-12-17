<?php

namespace App\Services\Publishing;

use App\Services\Publishing\Adapters\Adapter;
use App\Services\Publishing\Adapters\FacebookAdapter;
use App\Services\Publishing\Adapters\InstagramAdapter;
use App\Services\Publishing\Adapters\TikTokAdapter;
use App\Services\Publishing\Adapters\YouTubeAdapter;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;

/**
 * Destination adapters, local hand-off and simulated private receipts. No provider tokens or network.
 * Simulated and real readiness are separate records per platform; the simulator never makes a
 * platform real-ready.
 */
final class Destinations
{
    public const HOSTS = ['youtube' => 'youtube.com', 'tiktok' => 'tiktok.com', 'instagram' => 'instagram.com', 'facebook' => 'facebook.com'];

    public const ADAPTERS = ['youtube' => YouTubeAdapter::class, 'tiktok' => TikTokAdapter::class, 'instagram' => InstagramAdapter::class, 'facebook' => FacebookAdapter::class];

    public static function adapter(string $platform): Adapter
    {
        abort_unless(isset(self::ADAPTERS[$platform]), 422);

        return new (self::ADAPTERS[$platform]);
    }

    /** Current readiness without persisting it. */
    public static function readiness(?object $brand = null): array
    {
        $rows = [];
        foreach (array_keys(self::ADAPTERS) as $platform) {
            $adapter = self::adapter($platform);
            $confirmed = $brand ? DB::table('occurrence_deliveries as d')->join('schedule_targets as t', 't.id', '=', 'd.target_id')
                ->join('schedule_occurrences as o', 'o.id', '=', 'd.occurrence_id')->where('o.workspace_id', $brand->workspace_id)->where('o.brand_id', $brand->id)
                ->where('t.platform', $platform)->where('d.simulated', true)->where('d.provider_state', 'published')->orderByDesc('d.provider_at')->first(['d.id', 'd.receipt']) : null;
            $rows[$platform] = [
                'label' => $adapter->label(), 'manual' => true, 'api_route' => $adapter->apiRoute(),
                'simulated' => $adapter->simulated()
                    ? ($confirmed ? ['state' => 'ready', 'reason' => 'A simulated private release was confirmed by a signed fixture callback.', 'evidence' => 'delivery '.$confirmed->id]
                        : ['state' => 'available', 'reason' => 'The local fixture transport is enabled. No simulated release confirmed yet.', 'evidence' => null])
                    : ['state' => 'disabled', 'reason' => 'The fixture transport only runs in local and testing environments.', 'evidence' => null],
                'real' => [...$adapter->real(), 'evidence' => null],
            ];
        }

        return $rows;
    }

    /** Persist one simulated and one real readiness row per platform. */
    public static function record(object $brand): array
    {
        $rows = self::readiness($brand);
        foreach ($rows as $platform => $row) {
            foreach (['simulated', 'real'] as $mode) {
                $values = ['state' => $row[$mode]['state'], 'reason' => $row[$mode]['reason'], 'evidence' => $row[$mode]['evidence'], 'checked_at' => now()];
                $existing = DB::table('delivery_readiness')->where('brand_id', $brand->id)->where('platform', $platform)->where('mode', $mode)->first();
                $existing
                    ? DB::table('delivery_readiness')->where('id', $existing->id)->update($values)
                    : DB::table('delivery_readiness')->insertOrIgnore([...$values, 'id' => (string) Str::uuid(), 'workspace_id' => $brand->workspace_id, 'brand_id' => $brand->id, 'platform' => $platform, 'mode' => $mode]);
            }
        }

        return $rows;
    }

    public static function metadata(string $platform, array $data): array
    {
        abort_unless(isset(self::ADAPTERS[$platform]), 422);

        return self::adapter($platform)->metadata($data);
    }

    public static function simulate(string $platform, string $id, string $digest): string
    {
        abort_unless(self::adapter($platform)->simulated(), 403);

        return 'fixture-'.$platform.'-'.hash('sha256', $id.'|'.$digest);
    }

    /** Signing key for fixture callbacks, derived from the application key and the platform. */
    private static function key(string $platform): string
    {
        return hash_hmac('sha256', 'delivery-callback|'.$platform, (string) config('app.key'));
    }

    public static function sign(string $platform, array $event): string
    {
        ksort($event);

        return hash_hmac('sha256', json_encode($event, JSON_THROW_ON_ERROR | JSON_UNESCAPED_SLASHES), self::key($platform));
    }

    public static function verify(string $platform, array $event, string $signature): bool
    {
        return self::adapter($platform)->simulated() && hash_equals(self::sign($platform, $event), $signature);
    }

    /** A signed event from the fixture provider, as a test or the local simulator would send it. */
    public static function fixtureEvent(string $platform, string $receipt, string $status, string $occurredAt, string $visibility = 'private', ?string $eventId = null): array
    {
        abort_unless(self::adapter($platform)->simulated(), 403);
        $event = ['event_id' => $eventId ?? 'evt-'.substr(hash('sha256', "$receipt|$status|$occurredAt"), 0, 24), 'receipt' => $receipt, 'status' => $status,
            'occurred_at' => $occurredAt, 'visibility' => $visibility, 'external_id' => substr(hash('sha256', $receipt), 0, 16)];

        return ['event' => $event, 'signature' => self::sign($platform, $event)];
    }
}
