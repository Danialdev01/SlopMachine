<?php

namespace App\Services;

use Illuminate\Support\Facades\DB;

/** Owner-facing run status: stage, attempt, money, wait reason, latest event and next safe action. */
final class Runs
{
    public const ACTIONS = [
        'paid_disabled' => 'Allow paid generation in Settings, or cancel the run',
        'approval_required' => 'Approve this paid attempt, or cancel the run',
        'no_budget' => 'Set a monthly ceiling in Settings',
        'budget' => 'Wait for holds to settle or raise the ceiling',
        'run_limit' => 'The run reached its own limit. Cancel it or start a new run',
        'budget_frozen' => 'A charge exceeded its hold. Review the ledger before raising the ceiling',
        'spending_frozen' => 'Unfreeze spending to continue',
        'workspace_paused' => 'Resume work to continue',
        'outbound_paused' => 'Outbound actions are paused on the server',
        'provider_pending' => 'Wait while the provider job is reconciled',
        'price_missing' => 'Register a current price before paid work',
        'price_changed' => 'The price changed. Start a new run on the current price',
        'price_stale' => 'Review the price version before paid work',
        'provider_disabled' => 'Choose an enabled route',
        'connection_missing' => 'Connect the provider for this workspace',
        'route_unverified' => 'Document the supported route before unattended calls',
        'driver_unavailable' => 'No driver is installed for this route',
    ];

    public static function find(object $brand, string $id): ?object
    {
        return DB::table('workflow_runs')->where('id', $id)->where('workspace_id', $brand->workspace_id)
            ->where('brand_id', $brand->id)->first();
    }

    public static function recent(object $brand): array
    {
        return DB::table('workflow_runs as r')->join('workflow_versions as v', 'v.id', '=', 'r.workflow_version_id')
            ->join('workflows as w', 'w.id', '=', 'v.workflow_id')->where('w.name', Roles::WORKFLOW)
            ->where('r.workspace_id', $brand->workspace_id)->where('r.brand_id', $brand->id)
            ->orderByDesc('r.created_at')->orderByDesc('r.id')->limit(5)->select('r.*')->get()
            ->map(fn ($run) => self::detail($run, $brand))->all();
    }

    public static function detail(object $run, object $brand): array
    {
        $steps = DB::table('workflow_steps')->where('run_id', $run->id)->orderBy('position')->get();
        $current = $steps->first(fn ($s) => $s->state !== 'completed') ?? $steps->last();
        $keys = DB::table('provider_calls')->whereIn('step_id', $steps->pluck('id'))->pluck('operation_key');
        $reserved = (int) DB::table('budget_reservations as r')->join('budgets as b', 'b.id', '=', 'r.budget_id')
            ->where('b.scope', 'workspace')->whereIn('r.operation_key', $keys)->where('r.state', 'held')->sum('r.amount_minor');
        $settled = (int) DB::table('cost_entries')->whereIn('operation_key', $keys)->sum('amount_minor');
        $event = DB::table('studio_events')->where('workspace_id', $run->workspace_id)
            ->where(fn ($q) => $q->where('target', $run->id)->orWhereIn('target', $keys))
            ->orderByDesc('id')->first(['action', 'result', 'created_at']);
        $input = json_decode($run->input, true);
        $brief = DB::table('briefs')->where('run_id', $run->id)->first(['id', 'state', 'error']);
        $summary = Spend::summary($brand);
        $wait = $run->state === 'waiting' || $current->state === 'waiting' ? $current->wait_reason : null;

        return [
            'id' => $run->id, 'state' => $run->state, 'revision' => (int) $run->revision, 'trace_id' => $run->trace_id,
            'created_at' => $run->created_at, 'reason' => $run->reason, 'project_id' => $run->project_id,
            'model' => $input['route']['model_key'] ?? null, 'simulated' => true,
            // The bound an owner approves for one attempt on the frozen route.
            'attempt_bound_minor' => ($price = DB::table('provider_price_versions')->where('id', $input['route']['price_version_id'] ?? null)->first())
                ? Catalogue::bound($price, (int) $price->max_output_units) : null,
            'stage' => $current->node, 'stage_state' => $current->state,
            'stages' => $steps->map(fn ($s) => ['node' => $s->node, 'state' => $s->state])->all(),
            'attempt' => (int) $current->fence,
            'wait_reason' => $wait,
            'money' => ['currency' => Spend::CURRENCY, 'reserved_minor' => $reserved, 'settled_minor' => $settled,
                'remaining_minor' => $summary['remaining_minor'] ?? null],
            'latest_event' => $event ? (array) $event : null,
            'next_action' => self::next($run, $wait),
            'brief' => $brief ? ['id' => $brief->id, 'state' => $brief->state, 'error' => $brief->error ? json_decode($brief->error, true) : null] : null,
        ];
    }

    private static function next(object $run, ?string $wait): string
    {
        return match ($run->state) {
            'completed' => 'Review the accepted brief',
            'failed' => 'Review the rejection and start a new run',
            'cancelled' => 'Nothing further. Settled charges remain on the ledger',
            'blocked' => 'Restore workspace access',
            default => $wait ? (self::ACTIONS[$wait] ?? 'Wait for the worker') : 'Wait for the worker',
        };
    }
}
