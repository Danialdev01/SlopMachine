<?php

namespace App\Services;

use App\Support\StepWait;
use DomainException;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;

/**
 * Owner switches, versioned budget ceilings, per-attempt spending decisions,
 * reservations and the append-only cost ledger. Amounts are integer minor
 * units. available = cap − posted charges − outstanding reservations.
 */
final class Spend
{
    public const CURRENCY = 'MYR';

    public static function controls(string $workspaceId, bool $lock = false): object
    {
        $query = DB::table('workspace_controls')->where('workspace_id', $workspaceId);
        $row = ($lock ? $query->lockForUpdate() : $query)->first();

        return $row ?? (object) ['workspace_id' => $workspaceId, 'paid_enabled' => false, 'spending_frozen' => false,
            'work_paused' => false, 'revision' => 0];
    }

    /** Change owner switches. Returns the previous and new values. Call inside a transaction. */
    public static function setControls(string $workspaceId, array $changes): array
    {
        $current = self::controls($workspaceId, true);
        $before = ['paid_enabled' => (bool) $current->paid_enabled, 'spending_frozen' => (bool) $current->spending_frozen,
            'work_paused' => (bool) $current->work_paused];
        $after = [...$before, ...array_map(fn ($v) => (bool) $v, array_intersect_key($changes, $before))];
        DB::table('workspace_controls')->upsert([['workspace_id' => $workspaceId, ...$after,
            'revision' => $current->revision + 1, 'created_at' => now(), 'updated_at' => now()]],
            ['workspace_id'], [...array_keys($after), 'revision', 'updated_at']);

        return [$before, $after];
    }

    /** Current calendar month in the brand's time zone. */
    public static function period(string $timezone = 'Asia/Kuala_Lumpur'): array
    {
        $start = now($timezone)->startOfMonth();

        return [$start->copy()->utc(), $start->copy()->addMonth()->utc()];
    }

    public static function budgetFor(string $workspaceId, string $scope, string $ref, bool $lock = false): ?object
    {
        $query = DB::table('budgets')->where('workspace_id', $workspaceId)->where('scope', $scope)->where('scope_ref', $ref)
            ->where('currency', self::CURRENCY)->where('period_start', '<=', now())->where('period_end', '>', now());

        return ($lock ? $query->lockForUpdate() : $query)->first();
    }

    /** Create or revise a ceiling. Each change appends a revision. Call inside a transaction. */
    public static function setCap(object $brand, string $scope, int $capMinor, int $userId, string $trace): object
    {
        $ref = match ($scope) {
            'workspace' => '',
            'brand' => $brand->id,
            default => throw new DomainException('Unknown budget scope.'),
        };
        [$start, $end] = self::period($brand->timezone ?? 'Asia/Kuala_Lumpur');
        DB::table('budgets')->insertOrIgnore(['id' => (string) Str::uuid(), 'workspace_id' => $brand->workspace_id, 'scope' => $scope,
            'scope_ref' => $ref, 'currency' => self::CURRENCY, 'period_start' => $start, 'period_end' => $end,
            'cap_minor' => 0, 'revision' => 0, 'created_at' => now(), 'updated_at' => now()]);
        $budget = DB::table('budgets')->where('workspace_id', $brand->workspace_id)->where('scope', $scope)->where('scope_ref', $ref)
            ->where('currency', self::CURRENCY)->where('period_start', $start)->lockForUpdate()->sole();
        $revision = $budget->revision + 1;
        DB::table('budgets')->where('id', $budget->id)->update(['cap_minor' => $capMinor, 'revision' => $revision, 'updated_at' => now()]);
        DB::table('budget_revisions')->insert(['budget_id' => $budget->id, 'revision' => $revision, 'cap_minor' => $capMinor,
            'user_id' => $userId, 'trace_id' => $trace]);

        return DB::table('budgets')->where('id', $budget->id)->sole();
    }

    /** Posted charges in the budget's period and scope. */
    private static function posted(object $budget): int
    {
        $query = DB::table('cost_entries')->where('workspace_id', $budget->workspace_id)
            ->where('currency', $budget->currency)->where('charged_at', '>=', $budget->period_start)->where('charged_at', '<', $budget->period_end);
        if ($budget->scope === 'brand') {
            $query->where('brand_id', $budget->scope_ref);
        } elseif ($budget->scope === 'provider') {
            $query->where('provider_id', $budget->scope_ref);
        }

        return (int) $query->sum('amount_minor');
    }

    private static function held(object $budget): int
    {
        return (int) DB::table('budget_reservations')->where('budget_id', $budget->id)->where('state', 'held')->sum('amount_minor');
    }

    /** @return array{cap:int, posted:int, reserved:int, available:int} */
    public static function position(object $budget): array
    {
        $posted = self::posted($budget);
        $held = self::held($budget);

        return ['cap' => (int) $budget->cap_minor, 'posted' => $posted, 'reserved' => $held,
            'available' => (int) $budget->cap_minor - $posted - $held];
    }

    /** Owner summary for the active brand: workspace ceiling with settled, reserved and remaining shown separately. */
    public static function summary(object $brand): ?array
    {
        $budget = self::budgetFor($brand->workspace_id, 'workspace', '');
        if (! $budget) {
            return null;
        }
        $p = self::position($budget);

        return ['currency' => $budget->currency, 'revision' => $budget->revision, 'frozen' => (bool) $budget->frozen,
            'cap_minor' => $p['cap'], 'settled_minor' => $p['posted'], 'reserved_minor' => $p['reserved'], 'remaining_minor' => $p['available']];
    }

    /** Record an owner's decision for exactly one paid attempt on a run step. Call inside a transaction. */
    public static function authorize(object $run, string $node, int $maxMinor, int $userId, string $trace): string
    {
        $input = json_decode($run->input, true);
        $id = (string) Str::uuid();
        DB::table('spend_authorizations')->insert(['id' => $id, 'workspace_id' => $run->workspace_id, 'brand_id' => $run->brand_id,
            'run_id' => $run->id, 'node' => $node, 'job_digest' => hash('sha256', $run->input), 'route_digest' => $input['route']['digest'], 'max_minor' => $maxMinor,
            'user_id' => $userId, 'trace_id' => $trace,
            'expires_at' => now()->addHours((int) config('studio.providers.authorization_hours')), 'created_at' => now(), 'updated_at' => now()]);

        return $id;
    }

    /**
     * Reserve the quoted bound against every applicable ceiling in one
     * transaction. Ceilings are locked in ID order so concurrent reservations
     * cannot deadlock. Waits (rolling back) when paid work is off, spending is
     * frozen, no decision covers this attempt on this route, or any ceiling
     * lacks room. Call inside the transaction that records the provider call.
     */
    public static function reserve(object $run, string $node, string $operationKey, array $route, int $amount, string $priceVersionId): void
    {
        $controls = self::controls($run->workspace_id, true);
        if (! $controls->paid_enabled) {
            throw new StepWait('paid_disabled');
        }
        if ($controls->spending_frozen) {
            throw new StepWait('spending_frozen');
        }
        if (! self::budgetFor($run->workspace_id, 'workspace', '')) {
            throw new StepWait('no_budget');
        }
        $authorization = DB::table('spend_authorizations')->where('run_id', $run->id)->where('node', $node)->where('state', 'granted')
            ->where('job_digest', hash('sha256', $run->input))->where('route_digest', $route['digest'])->where('expires_at', '>', now())->where('max_minor', '>=', $amount)
            ->orderBy('created_at')->lockForUpdate()->first();
        if (! $authorization) {
            throw new StepWait('approval_required');
        }
        $limit = json_decode($run->input, true)['budget_limit_minor'] ?? null;
        if ($limit !== null) {
            $keys = DB::table('provider_calls as c')->join('workflow_steps as s', 's.id', '=', 'c.step_id')
                ->where('s.run_id', $run->id)->pluck('c.operation_key');
            $used = (int) DB::table('cost_entries')->whereIn('operation_key', $keys)->sum('amount_minor')
                + (int) DB::table('budget_reservations as r')->join('budgets as b', 'b.id', '=', 'r.budget_id')->where('b.scope', 'workspace')
                    ->whereIn('r.operation_key', $keys)->where('r.state', 'held')->sum('r.amount_minor');
            if ($used + $amount > $limit) {
                throw new StepWait('run_limit');
            }
        }
        $brand = DB::table('brands')->where('id', $run->brand_id)->sole();
        $budgets = DB::table('budgets')->where('workspace_id', $run->workspace_id)->where('currency', self::CURRENCY)
            ->where('period_start', '<=', now())->where('period_end', '>', now())
            ->where(fn ($q) => $q->where(fn ($q) => $q->where('scope', 'workspace')->where('scope_ref', ''))
                ->orWhere(fn ($q) => $q->where('scope', 'brand')->where('scope_ref', $brand->id))
                ->orWhere(fn ($q) => $q->where('scope', 'provider')->where('scope_ref', $route['provider_id'])))
            ->orderBy('id')->lockForUpdate()->get();
        if (! $budgets->contains('scope', 'workspace')) {
            throw new StepWait('no_budget');
        }
        foreach ($budgets as $budget) {
            if ($budget->frozen) {
                throw new StepWait('budget_frozen');
            }
            if (self::position($budget)['available'] < $amount) {
                throw new StepWait('budget', now()->addMinutes(5));
            }
        }
        foreach ($budgets as $budget) {
            DB::table('budget_reservations')->insert(['id' => (string) Str::uuid(), 'workspace_id' => $run->workspace_id,
                'budget_id' => $budget->id, 'operation_key' => $operationKey, 'authorization_id' => $authorization->id,
                'price_version_id' => $priceVersionId, 'amount_minor' => $amount, 'created_at' => now(), 'updated_at' => now()]);
        }
        DB::table('spend_authorizations')->where('id', $authorization->id)
            ->update(['state' => 'consumed', 'operation_key' => $operationKey, 'updated_at' => now()]);
    }

    /**
     * Post a provider receipt once. A repeated receipt changes nothing. Held
     * reservations settle at the charged amount, releasing only the uncharged
     * difference. A charge above the hold is still posted in full and freezes
     * the affected ceilings. Returns false for a duplicate receipt.
     */
    public static function settle(object $call, array $receipt): bool
    {
        return DB::transaction(function () use ($call, $receipt) {
            $reservations = DB::table('budget_reservations')->where('operation_key', $call->operation_key)
                ->orderBy('budget_id')->lockForUpdate()->get();
            $budgetIds = $reservations->pluck('budget_id')->all();
            if ($budgetIds) {
                DB::table('budgets')->whereIn('id', $budgetIds)->orderBy('id')->lockForUpdate()->get();
            }
            $amount = (int) $receipt['settled_minor'];
            $run = DB::table('workflow_steps as s')->join('workflow_runs as w', 'w.id', '=', 's.run_id')
                ->where('s.id', $call->step_id)->select('w.id', 'w.project_id')->sole();
            $inserted = DB::table('cost_entries')->insertOrIgnore(['id' => (string) Str::uuid(), 'workspace_id' => $call->workspace_id,
                'brand_id' => $call->brand_id, 'provider_id' => $call->provider_id, 'receipt_ref' => $receipt['id'],
                'operation_key' => $call->operation_key, 'run_id' => $run->id, 'project_id' => $run->project_id,
                'currency' => $receipt['currency'], 'amount_minor' => $amount, 'simulated' => (bool) ($receipt['simulated'] ?? false),
                'charged_at' => now()]);
            if (! $inserted) {
                return false;
            }
            foreach ($reservations->where('state', 'held') as $reservation) {
                DB::table('budget_reservations')->where('id', $reservation->id)
                    ->update(['state' => 'settled', 'settled_minor' => $amount, 'updated_at' => now()]);
            }
            if ($amount > (int) $reservations->max('amount_minor') && $budgetIds) {
                DB::table('budgets')->whereIn('id', $budgetIds)->update(['frozen' => true, 'updated_at' => now()]);
                self::alert($call, 'budget.overrun');
            }

            return true;
        }, 3);
    }

    /** Release holds for an operation that was never submitted. */
    public static function release(string $operationKey): int
    {
        return DB::table('budget_reservations')->where('operation_key', $operationKey)->where('state', 'held')
            ->update(['state' => 'released', 'settled_minor' => 0, 'updated_at' => now()]);
    }

    private static function alert(object $call, string $action): void
    {
        $run = DB::table('workflow_runs as r')->join('workflow_steps as s', 's.run_id', '=', 'r.id')->where('s.id', $call->step_id)
            ->select('r.*')->sole();
        DB::table('studio_events')->insert(['trace_id' => $run->trace_id, 'user_id' => $run->user_id, 'workspace_id' => $run->workspace_id,
            'brand_id' => $run->brand_id, 'action' => $action, 'target' => $call->operation_key, 'result' => 'failed']);
    }

    /** Parse a decimal ringgit string such as "5" or "5.00" into sen without floating point. */
    public static function minor(string $amount): int
    {
        if (! preg_match('/^(\d{1,9})(?:\.(\d{1,2}))?$/D', $amount, $m)) {
            throw new DomainException('Use an amount such as 5 or 5.00.');
        }

        return (int) $m[1] * 100 + (int) str_pad($m[2] ?? '0', 2, '0');
    }

    public static function at(?string $value): ?Carbon
    {
        return $value === null ? null : Carbon::parse($value);
    }
}
