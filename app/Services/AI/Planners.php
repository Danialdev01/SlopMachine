<?php

namespace App\Services\AI;

use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;

/**
 * Resolves the planner explicitly chosen for a clone request. The profile must belong to the active
 * brand and match the kind (otherwise 404). There is no fallback: a missing, signed-out, exhausted
 * or unsupported profile stops or pauses the request; another profile or a paid key is never tried.
 */
final class Planners
{
    public const KINDS = ['manual', 'local_fixture', 'codex', 'claude-code', ...ApiKeyPlanner::PROVIDERS];

    public const TASK = 'clone.analysis';

    public static function for(string $kind): Planner
    {
        return match ($kind) {
            'manual' => new OwnerImport,
            'local_fixture' => new LocalFixturePlanner,
            'codex' => new CodexPlanner,
            'claude-code' => new ClaudeCodeImport,
            'openai', 'anthropic', 'openrouter' => new ApiKeyPlanner($kind),
        };
    }

    /** The brand's own profile of exactly this kind, or 404. */
    public static function profile(object $brand, string $kind, ?string $id): ?object
    {
        if (in_array($kind, ['manual', 'local_fixture'], true)) {
            abort_if($id !== null && $id !== '', 404);

            return null;
        }
        $profile = $id ? DB::table('studio_connections')->where('brand_id', $brand->id)->where('platform', $kind)->find($id, ['id', 'brand_id', 'platform', 'label']) : null;
        abort_unless($profile, 404);

        return $profile;
    }

    /** Status for every planner profile of this brand, for the clone modal and AI provider settings. */
    public static function profiles(object $brand): array
    {
        return DB::table('studio_connections')->where('brand_id', $brand->id)->whereIn('platform', ['codex', 'claude-code', ...ApiKeyPlanner::PROVIDERS])
            ->orderBy('created_at')->orderBy('id')->get(['id', 'brand_id', 'platform', 'label'])
            ->map(function ($p) use ($brand) {
                $status = self::for($p->platform)->status($brand, $p, self::TASK);

                return ['id' => $p->id, 'platform' => $p->platform, 'label' => $p->label, 'status' => $status->label(), 'state' => $status->toArray()];
            })->all();
    }

    private static function reject(string $message): never
    {
        throw ValidationException::withMessages(['planner' => $message]);
    }

    /**
     * Submission checks. Returns the status so the caller can show it. Paid and disabled paths are refused;
     * an exhausted quota is accepted and pauses at the Analyze stage with its remedy.
     */
    public static function check(object $brand, array $intent): PlannerStatus
    {
        $kind = $intent['planner']['kind'];
        $planner = self::for($kind);
        $profile = self::profile($brand, $kind, $intent['planner']['profile_id'] ?? null);
        $status = $planner->status($brand, $profile, self::TASK);
        if ($kind === 'manual') {
            return $status;
        }
        if (in_array($status->code, ['paid_disabled', 'disabled', 'cli_absent', 'login_missing', 'unsupported_capability'], true)) {
            self::reject($status->label().'. '.$status->remedy);
        }
        if ($kind !== 'local_fixture' && ! $intent['permission']['allow_external_analysis']) {
            self::reject('Allow the transfer of this video\'s evidence to the selected planner, or choose manual analysis.');
        }

        return $status;
    }
}
