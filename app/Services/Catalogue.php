<?php

namespace App\Services;

use App\Providers\FakeMedia\Provider;
use App\Support\StepWait;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\Crypt;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;

/**
 * Provider, model, price, prompt and agent registry. The deterministic fake is
 * registered first and is the only driver. Live providers can be listed but
 * stay unusable until a documented route, an active connection and an explicit
 * budget exist, and even then no live driver is installed in this build.
 */
final class Catalogue
{
    public const ROLES = [
        'creative_director' => ['schema' => 'concept.v1', 'profile' => 'C',
            'prompt' => 'Propose up to three original premises for the brief, each with conflict and payoff, and select one. Use only the supplied sources.'],
        'scriptwriter' => ['schema' => 'script.v1', 'profile' => 'C',
            'prompt' => 'Write three distinct hooks under two seconds for the selected premise and an ending that loops. Use only the supplied sources.'],
        'storyboard_artist' => ['schema' => 'storyboard.v1', 'profile' => 'C',
            'prompt' => 'Split the locked script into contiguous shots covering the full duration in integer milliseconds. Use only the supplied sources.'],
    ];

    /** Fixed, simulated prices. Reviewed when first registered on a database. */
    private const FAKE_MODELS = [
        'fixture-1' => ['unit_price' => '0', 'max_units' => 1],
        'fixture-priced' => ['unit_price' => '400', 'max_units' => 1],
    ];

    /** Idempotent. Registers the fake provider, its prices, prompts and agent versions. */
    public static function sync(): void
    {
        $now = now();
        DB::table('ai_providers')->insertOrIgnore(['id' => (string) Str::uuid(), 'name' => 'fake', 'driver' => 'fake',
            'live' => false, 'enabled' => true, 'created_at' => $now, 'updated_at' => $now]);
        $provider = DB::table('ai_providers')->where('name', 'fake')->value('id');
        foreach (self::FAKE_MODELS as $key => $price) {
            DB::table('ai_models')->insertOrIgnore(['id' => (string) Str::uuid(), 'provider_id' => $provider, 'model_key' => $key,
                'capabilities' => json_encode(['schemas' => array_column(self::ROLES, 'schema'), 'simulated' => true]),
                'created_at' => $now, 'updated_at' => $now]);
            $model = DB::table('ai_models')->where('provider_id', $provider)->where('model_key', $key)->value('id');
            DB::table('provider_price_versions')->insertOrIgnore(['id' => (string) Str::uuid(), 'model_id' => $model,
                'currency' => 'MYR', 'billing_unit' => 'request', 'unit_price_minor' => $price['unit_price'],
                'rounding_increment_minor' => 1, 'max_output_units' => $price['max_units'], 'minimum_charge_minor' => 0,
                'effective_at' => '2026-12-01 00:00:00', 'reviewed_at' => $now, 'source' => 'Simulated fixture price, not a provider rate']);
        }
        foreach (self::ROLES as $role => $spec) {
            DB::table('prompt_templates')->insertOrIgnore(['id' => (string) Str::uuid(), 'name' => $role, 'purpose' => $spec['schema']]);
            $template = DB::table('prompt_templates')->where('name', $role)->value('id');
            DB::table('prompt_versions')->insertOrIgnore(['id' => (string) Str::uuid(), 'template_id' => $template, 'version' => 1,
                'body' => $spec['prompt'], 'schema_key' => $spec['schema'], 'digest' => hash('sha256', $spec['prompt'])]);
            DB::table('agents')->insertOrIgnore(['id' => (string) Str::uuid(), 'name' => $role, 'profile' => $spec['profile']]);
            $agent = DB::table('agents')->where('name', $role)->value('id');
            DB::table('agent_versions')->insertOrIgnore(['id' => (string) Str::uuid(), 'agent_id' => $agent, 'version' => 1,
                'prompt_version_id' => DB::table('prompt_versions')->where('template_id', $template)->where('version', 1)->value('id'),
                'tools' => '[]', 'max_repairs' => 1]);
        }
    }

    /** The fixture connection needs no secret. A live connection stores an encrypted reference only. */
    public static function connect(string $workspaceId, string $provider = 'fake', string $label = 'fixture', ?string $secretRef = null): string
    {
        $providerId = DB::table('ai_providers')->where('name', $provider)->value('id');
        DB::table('provider_connections')->insertOrIgnore(['id' => (string) Str::uuid(), 'workspace_id' => $workspaceId,
            'provider_id' => $providerId, 'label' => $label, 'secret_ref' => $secretRef === null ? null : Crypt::encryptString($secretRef),
            'state' => 'active', 'created_at' => now(), 'updated_at' => now()]);

        return DB::table('provider_connections')->where('workspace_id', $workspaceId)->where('provider_id', $providerId)
            ->where('label', $label)->value('id');
    }

    /** Latest prompt and agent version per role, frozen into a run at dispatch. */
    public static function roles(): array
    {
        $frozen = [];
        foreach (self::ROLES as $role => $spec) {
            $version = DB::table('agent_versions as v')->join('agents as a', 'a.id', '=', 'v.agent_id')
                ->join('prompt_versions as p', 'p.id', '=', 'v.prompt_version_id')
                ->where('a.name', $role)->where('a.enabled', true)->orderByDesc('v.version')
                ->select('v.id', 'v.version', 'v.prompt_version_id', 'p.version as prompt_version', 'p.digest as prompt_digest', 'v.max_repairs')
                ->first() ?? throw new \DomainException("No enabled version for $role.");
            $frozen[$role] = ['agent_version_id' => $version->id, 'agent_version' => $version->version,
                'prompt_version_id' => $version->prompt_version_id, 'prompt_version' => $version->prompt_version,
                'prompt_digest' => $version->prompt_digest, 'schema' => $spec['schema'], 'max_repairs' => $version->max_repairs];
        }

        return $frozen;
    }

    /** Resolve a model to its route and current price version, for freezing at dispatch. */
    public static function route(string $workspaceId, string $modelKey): array
    {
        $model = DB::table('ai_models as m')->join('ai_providers as p', 'p.id', '=', 'm.provider_id')
            ->where('m.model_key', $modelKey)->select('m.id', 'm.model_key', 'p.id as provider_id', 'p.name as provider')->first()
            ?? throw new \DomainException('Unknown model.');
        $price = self::currentPrice($model->id) ?? throw new StepWait('price_missing');
        $route = ['provider_id' => $model->provider_id, 'provider' => $model->provider, 'model_id' => $model->id,
            'model_key' => $model->model_key, 'price_version_id' => $price->id];

        return [...$route, 'digest' => hash('sha256', json_encode($route, JSON_THROW_ON_ERROR))];
    }

    public static function currentPrice(string $modelId): ?object
    {
        return DB::table('provider_price_versions')->where('model_id', $modelId)->where('effective_at', '<=', now())
            ->where(fn ($q) => $q->whereNull('expires_at')->orWhere('expires_at', '>', now()))
            ->orderByDesc('effective_at')->first();
    }

    /**
     * Check a frozen route immediately before a call and return its exact
     * bound in minor units. Missing, superseded, expired or stale pricing
     * blocks paid work. Live providers need a documented route and an active,
     * unexpired connection, and no live driver exists in this build.
     *
     * @return array{provider:object, price:object, quote_minor:int, driver:Provider}
     */
    public static function prepare(string $workspaceId, array $route, string $request): array
    {
        $provider = DB::table('ai_providers')->where('id', $route['provider_id'])->first();
        if (! $provider || ! $provider->enabled) {
            throw new StepWait('provider_disabled');
        }
        $connection = DB::table('provider_connections')->where('workspace_id', $workspaceId)->where('provider_id', $provider->id)
            ->where('state', 'active')->where(fn ($q) => $q->whereNull('expires_at')->orWhere('expires_at', '>', now()))->first();
        if (! $connection) {
            throw new StepWait('connection_missing');
        }
        if ($provider->live && (! $provider->route_ref || $connection->secret_ref === null)) {
            throw new StepWait('route_unverified');
        }
        $price = DB::table('provider_price_versions')->where('id', $route['price_version_id'])->first();
        $current = self::currentPrice($route['model_id']);
        if (! $price || ! $current) {
            throw new StepWait('price_missing');
        }
        if ($current->id !== $price->id) {
            throw new StepWait('price_changed');
        }
        $driver = self::driver($provider);
        $quote = $driver->quote($request);
        if ($quote['currency'] !== $price->currency) {
            throw new StepWait('price_currency');
        }
        $bound = max(self::bound($price, max($quote['units'], 0)), (int) $quote['maximum_minor']);
        $stale = Carbon::parse($price->reviewed_at)->lt(now()->subDays((int) config('studio.providers.price_review_days')));
        if ($bound > 0 && $stale) {
            throw new StepWait('price_stale');
        }

        return ['provider' => $provider, 'price' => $price, 'quote_minor' => $bound, 'driver' => $driver];
    }

    /** Exact decimal price × units, rounded up to the billing increment, never below the minimum. */
    public static function bound(object $price, int $units): int
    {
        $units = min($units, (int) $price->max_output_units);
        $raw = bcmul($price->unit_price_minor, (string) $units, 9);
        $step = (string) max(1, (int) $price->rounding_increment_minor);
        $increments = bcdiv($raw, $step, 0);
        if (bccomp(bcmul($increments, $step, 9), $raw, 9) < 0) {
            $increments = bcadd($increments, '1');
        }

        return max((int) bcmul($increments, $step), (int) $price->minimum_charge_minor);
    }

    public static function driver(object $provider): Provider
    {
        return match ($provider->driver) {
            'fake' => app(Provider::class),
            default => throw new StepWait('driver_unavailable'),
        };
    }

    /**
     * Enable a provider for unattended calls. A live provider needs a
     * documented supported route and an explicit, positive workspace budget.
     */
    public static function enable(string $name, ?string $routeRef, string $workspaceId): void
    {
        $provider = DB::table('ai_providers')->where('name', $name)->first() ?? throw new \DomainException('Unknown provider.');
        if ($provider->live) {
            if (! $routeRef) {
                throw new \DomainException('Document the supported route before enabling unattended calls.');
            }
            if (! Spend::budgetFor($workspaceId, 'workspace', '')?->cap_minor) {
                throw new \DomainException('Set an explicit workspace budget before enabling unattended calls.');
            }
        }
        DB::table('ai_providers')->where('id', $provider->id)->update(['enabled' => true, 'route_ref' => $routeRef ?? $provider->route_ref, 'updated_at' => now()]);
    }

    /** Disable every live provider. Fixture work continues. */
    public static function disableLive(): int
    {
        return DB::table('ai_providers')->where('live', true)->update(['enabled' => false, 'updated_at' => now()]);
    }
}
