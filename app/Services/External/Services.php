<?php

namespace App\Services\External;

use App\Services\Spend;
use App\Support\Outbound;
use App\Support\ServiceFailed;
use Illuminate\Support\Facades\Crypt;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;

/**
 * Shared rules for metered outside services (ElevenLabs characters, Modal seconds, AI tokens): one saved
 * connection per brand, the server switch, the owner's spending switches and a monthly unit cap.
 * Units are held before a request and settled after it. An unclear outcome stays counted.
 */
final class Services
{
    public const UNITS = ['elevenlabs' => 'characters', 'modal' => 'seconds', 'openai' => 'tokens', 'anthropic' => 'tokens', 'openrouter' => 'tokens'];

    public const NAMES = ['elevenlabs' => 'ElevenLabs', 'modal' => 'Modal', 'openai' => 'OpenAI', 'anthropic' => 'Anthropic', 'openrouter' => 'OpenRouter'];

    public static function connection(object $brand, string $service): ?object
    {
        $row = DB::table('studio_connections')->where('brand_id', $brand->id)->where('platform', $service)->latest()->orderBy('id')->first();
        if ($row) {
            $row->settings = json_decode((string) $row->settings, true) ?: [];
        }

        return $row;
    }

    public static function secret(object $connection): string
    {
        return Crypt::decryptString($connection->secret);
    }

    /** Why the service cannot run now, or null when it can. */
    public static function blocked(object $brand, string $service): ?string
    {
        $name = self::NAMES[$service];
        $controls = Spend::controls($brand->workspace_id);

        return match (true) {
            ! config("studio.$service.enabled") => "$name is switched off on the server (".strtoupper($service).'_ENABLED).',
            ! self::connection($brand, $service) => "Connect $name in AI providers first.",
            Outbound::paused() => 'Outbound work is paused on the server.',
            (bool) $controls->work_paused => 'Work is paused in Settings.',
            (bool) $controls->spending_frozen => 'Spending is frozen in Settings.',
            ! $controls->paid_enabled => 'Turn on paid work in Settings first.',
            default => null,
        };
    }

    public static function guard(object $brand, string $service): object
    {
        if ($reason = self::blocked($brand, $service)) {
            throw new ServiceFailed($service.'_blocked', $reason);
        }

        return self::connection($brand, $service);
    }

    public static function cap(string $service): int
    {
        return max(0, (int) config("studio.$service.monthly_".self::UNITS[$service]));
    }

    /** Units this calendar month for the workspace. Held and unknown operations count in full. */
    public static function used(string $workspaceId, string $service): int
    {
        [$start, $end] = Spend::period();

        return (int) DB::table('service_usage')->where('workspace_id', $workspaceId)->where('service', $service)->where('state', '!=', 'released')
            ->where('created_at', '>=', $start)->where('created_at', '<', $end)->sum(DB::raw('coalesce(used, reserved)'));
    }

    /** Hold units before contacting the service. The same operation is never held twice. */
    public static function hold(object $brand, string $service, string $key, int $units, string $hardware = 'cpu', string $workload = 'render'): string
    {
        return DB::transaction(function () use ($brand, $service, $key, $units, $hardware, $workload) {
            // Take a write lock before reading even on SQLite.
            if ($service === 'modal') {
                DB::table('modal_budget_lock')->where('id', 1)->update(['id' => 1]);
            }
            DB::table('workspaces')->where('id', $brand->workspace_id)->lockForUpdate()->first();
            $cap = self::cap($service);
            $used = self::used($brand->workspace_id, $service);
            if ($used + $units > $cap) {
                throw new ServiceFailed($service.'_cap', self::NAMES[$service]." monthly limit reached: $used of $cap ".self::UNITS[$service].' used, '.$units.' more needed.');
            }
            if (DB::table('service_usage')->where('operation_key', $key)->exists()) {
                throw new ServiceFailed($service.'_repeat', 'This request was already sent. Check its result before trying again.');
            }
            $id = (string) Str::uuid();
            $cost = $service === 'modal' ? ModalBudget::reservation($units, $hardware, $workload) : [];
            DB::table('service_usage')->insert($cost + ['id' => $id, 'workspace_id' => $brand->workspace_id, 'brand_id' => $brand->id, 'service' => $service,
                'unit' => self::UNITS[$service], 'operation_key' => $key, 'reserved' => $units, 'created_at' => now(), 'updated_at' => now()]);

            return $id;
        }, 3);
    }

    public static function settle(string $id, int $used, ?string $reference = null, ?int $elapsedMs = null, ?string $fallback = null): void
    {
        self::close($id, 'settled', $used, $reference, $elapsedMs, $fallback);
    }

    public static function release(string $id): void
    {
        self::close($id, 'released', 0);
    }

    /** The service may or may not have done the work, so the full hold keeps counting. */
    public static function unknown(string $id): void
    {
        self::close($id, 'unknown', null);
    }

    private static function close(string $id, string $state, ?int $used, ?string $reference = null, ?int $elapsedMs = null, ?string $fallback = null): void
    {
        DB::table('service_usage')->where('id', $id)->where('state', 'held')
            ->update(['state' => $state, 'used' => $used, 'elapsed_ms' => $elapsedMs, 'fallback_reason' => $fallback, 'used_micro' => $used === null ? null : DB::raw('rate_micro * '.(int) $used), 'reference' => $reference ? mb_substr($reference, 0, 160) : null, 'updated_at' => now()]);
    }

    /** Non-secret state for the AI providers page. */
    public static function status(object $brand, object $row): array
    {
        $settings = json_decode((string) $row->settings, true) ?: [];

        return ['blocked' => self::blocked($brand, $row->platform), 'unit' => self::UNITS[$row->platform],
            'used' => self::used($brand->workspace_id, $row->platform), 'cap' => self::cap($row->platform), 'settings' => $settings];
    }
}
