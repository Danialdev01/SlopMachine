<?php

namespace App\Services;

use Illuminate\Database\Query\Builder;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;

final class Studio
{
    public static function capture(Request $request): void
    {
        if ($legacy = $request->session()->pull('studio_id')) {
            $token = (string) Str::uuid();
            DB::table('draft_claims')->insert([
                'id' => $token, 'studio_id' => $legacy, 'expires_at' => now()->addMinutes(15),
            ]);
            $request->session()->put('claim_token', $token);
        }
    }

    public static function brands(Request $request): Builder
    {
        return DB::table('brands as b')
            ->join('workspace_members as m', 'm.workspace_id', '=', 'b.workspace_id')
            ->join('roles as r', 'r.id', '=', 'm.role_id')
            ->where('m.user_id', $request->user()->id)->where('r.name', 'owner')
            ->select('b.id', 'b.workspace_id', 'b.name', 'b.market', 'b.locale', 'b.timezone')
            ->orderBy('b.id');
    }

    public static function current(Request $request, bool $lock = false): object
    {
        $brands = self::brands($request);
        if ($lock) {
            $brands->lockForUpdate();
        }
        $id = $request->session()->get('active_brand');
        $brand = $id ? (clone $brands)->where('b.id', $id)->first() : null;
        if (! $brand) {
            $request->session()->forget('active_brand');
            abort_if($id && ! $request->isMethod('get'), 403);
            $brand = $brands->first();
            abort_unless($brand, 403);
            $request->session()->put('active_brand', $brand->id);
        }

        return $brand;
    }

    public static function drafts(object $brand): Builder
    {
        return DB::table('drafts')->where('workspace_id', $brand->workspace_id)->where('brand_id', $brand->id);
    }

    public static function legacy(Request $request): Builder
    {
        return self::claimable($request->session()->get('claim_token'));
    }

    private static function claimable(?string $token): Builder
    {
        return DB::table('drafts')->whereNull('workspace_id')->whereNull('brand_id')
            ->whereIn('studio_id', DB::table('draft_claims')
                ->where('id', $token)->where('expires_at', '>', now())->select('studio_id'));
    }

    /**
     * Consume a single-use claim and move its still-unowned rows to the brand.
     * Call inside a transaction. Returns null when the claim is missing or
     * already consumed. Rows another claim imported first no longer match.
     */
    public static function import(object $brand, ?string $token, bool $cancel = false): ?int
    {
        if (! $token || ! DB::table('draft_claims')->where('id', $token)->lockForUpdate()->first()) {
            return null;
        }
        $count = $cancel ? 0 : self::claimable($token)->update([
            'brand_id' => $brand->id, 'workspace_id' => $brand->workspace_id, 'updated_at' => now(),
        ]);
        DB::table('draft_claims')->where('id', $token)->delete();

        return $count;
    }

    /** One trace per HTTP request. Queued work started by the request carries it forward. */
    public static function trace(Request $request): string
    {
        if (! $request->attributes->has('trace_id')) {
            $request->attributes->set('trace_id', (string) Str::uuid());
        }

        return $request->attributes->get('trace_id');
    }

    /** Records identifiers and counts only. Never pass titles, credentials or free text. */
    public static function audit(Request $request, string $action, ?object $brand = null, ?string $target = null, ?int $revision = null, int $affected = 1, string $result = 'success'): void
    {
        DB::table('studio_events')->insert([
            'trace_id' => self::trace($request), 'user_id' => $request->user()?->id,
            'workspace_id' => $brand?->workspace_id, 'brand_id' => $brand?->id,
            'action' => $action, 'target' => $target, 'revision' => $revision, 'affected' => $affected,
            'result' => $result,
        ]);
    }

    /** Pseudonymous, keyed reference so failed sign-ins correlate without storing the address. */
    public static function subject(string $email): string
    {
        return 'email:'.substr(hash_hmac('sha256', Str::lower(trim($email)), (string) config('app.key')), 0, 16);
    }

    /**
     * Dashboard figures with their source and refresh time. A metric without
     * an authorized report is null, which the studio shows as Unknown.
     */
    public static function figures(object $brand): array
    {
        $studio = ['source' => 'Studio database', 'refreshed_at' => now()->toIso8601String()];

        return [
            ['key' => 'drafts', 'label' => 'Active drafts', 'value' => self::drafts($brand)->whereNull('archived_at')->count(), ...$studio],
            ...Metrics::figures($brand),
        ];
    }

    /** Latest worker checks for the brand, without inputs or outputs. */
    public static function checks(object $brand): array
    {
        return DB::table('workflow_runs as r')
            ->join('workflow_versions as v', 'v.id', '=', 'r.workflow_version_id')
            ->join('workflows as w', 'w.id', '=', 'v.workflow_id')
            ->where('w.name', 'studio.check')->where('r.workspace_id', $brand->workspace_id)->where('r.brand_id', $brand->id)
            ->orderByDesc('r.created_at')->orderByDesc('r.id')->limit(3)
            ->get(['r.id', 'r.state', 'r.trace_id', 'r.created_at', 'r.updated_at'])->all();
    }
}
