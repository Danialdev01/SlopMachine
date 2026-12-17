<?php

namespace App\Services;

use App\Jobs\RunWorkflowStep;
use App\Support\Outbound;
use DomainException;
use Illuminate\Database\UniqueConstraintViolationException;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;

/**
 * PostgreSQL-persisted workflow runs. State lives in the database. The queue
 * carries only notifications, written first to workflow_dispatches (outbox)
 * in the same transaction as the state change. A worker claims a step with a
 * lease and a fencing token. Results from an older fence are rejected.
 */
final class Workflow
{
    /** Built-in, side-effect-free definitions. Nodes run in order. */
    public const DEFINITIONS = [
        'studio.check' => ['version' => 1, 'nodes' => [
            ['node' => 'prepare', 'outbound' => false],
            ['node' => 'checksum', 'outbound' => false],
        ]],
        // Simulated outbound node. It contacts nothing and exists to prove the global pause.
        'studio.outbound-check' => ['version' => 1, 'nodes' => [
            ['node' => 'notify', 'outbound' => true],
        ]],
        // Phase 2 roles. Provider calls are outbound effects, so OUTBOUND_PAUSED holds them.
        Roles::WORKFLOW => ['version' => 1, 'handler' => Roles::class, 'nodes' => [
            ['node' => 'creative_director', 'outbound' => true],
            ['node' => 'scriptwriter', 'outbound' => true],
            ['node' => 'storyboard_artist', 'outbound' => true],
            ['node' => 'assemble', 'outbound' => false],
        ]],
    ];

    /** States in which a run still has work to do. */
    public const ACTIVE = ['queued', 'running', 'waiting'];

    /** Waits that end by themselves at ready_at. Others need an owner signal. */
    private const TIMED_WAITS = ['budget', 'provider_pending', 'stale_fence'];

    private static function handler(object $run): ?string
    {
        $name = DB::table('workflow_versions as v')->join('workflows as w', 'w.id', '=', 'v.workflow_id')
            ->where('v.id', $run->workflow_version_id)->value('w.name');

        return self::DEFINITIONS[$name]['handler'] ?? null;
    }

    private static function config(string $key): mixed
    {
        return config('studio.workflow.'.$key);
    }

    private static function version(string $name): object
    {
        $definition = self::DEFINITIONS[$name] ?? throw new DomainException('Unknown workflow.');
        $graph = json_encode($definition['nodes'], JSON_THROW_ON_ERROR);
        DB::table('workflows')->insertOrIgnore([
            'id' => (string) Str::uuid(), 'name' => $name, 'created_at' => now(), 'updated_at' => now(),
        ]);
        $workflow = DB::table('workflows')->where('name', $name)->sole();
        abort_unless($workflow->enabled, 409, 'Workflow disabled.');
        DB::table('workflow_versions')->insertOrIgnore([
            'id' => (string) Str::uuid(), 'workflow_id' => $workflow->id, 'version' => $definition['version'],
            'graph' => $graph, 'digest' => hash('sha256', $graph),
        ]);
        $version = DB::table('workflow_versions')->where('workflow_id', $workflow->id)
            ->where('version', $definition['version'])->sole();
        if (! hash_equals($version->digest, hash('sha256', $graph))) {
            throw new DomainException('A published workflow version cannot change.');
        }

        return $version;
    }

    private static function owner(string $brandId): object
    {
        return DB::table('brands as b')->join('workspace_members as m', 'm.workspace_id', '=', 'b.workspace_id')
            ->join('roles as r', 'r.id', '=', 'm.role_id')->join('users as u', 'u.id', '=', 'm.user_id')
            ->where('r.name', 'owner')->where('u.is_active', true)->where('b.id', $brandId)
            ->select('m.user_id', 'm.workspace_id', 'b.id as brand_id')->sole();
    }

    private static function authorized(object $run): bool
    {
        return DB::table('workspace_members as m')->join('users as u', 'u.id', '=', 'm.user_id')
            ->join('roles as r', 'r.id', '=', 'm.role_id')
            ->where('m.user_id', $run->user_id)->where('m.workspace_id', $run->workspace_id)
            ->where('u.is_active', true)->where('r.name', 'owner')->lockForUpdate()->first(['m.id']) !== null;
    }

    private static function notify(string $stepId, mixed $at = null): void
    {
        DB::table('workflow_dispatches')->insert([
            'step_id' => $stepId, 'queue' => self::config('queue'), 'available_at' => $at ?? now(),
        ]);
    }

    /**
     * Create a run once per workspace and request key. Repeating the key with
     * the same input returns the existing run. A different input is refused.
     */
    public static function start(string $brandId, string $name, string $key, array $input = [], ?string $trace = null, ?array $request = null): object
    {
        $run = DB::transaction(function () use ($brandId, $name, $key, $input, $trace, $request) {
            $owner = self::owner($brandId);
            $version = self::version($name);
            // The idempotency digest covers the caller's request. Frozen server state is stored in input.
            $digest = hash('sha256', json_encode([$name, $version->version, $request ?? $input], JSON_THROW_ON_ERROR));
            $existing = fn () => DB::table('workflow_runs')->where('workspace_id', $owner->workspace_id)
                ->where('request_key', $key)->first();
            if ($run = $existing()) {
                return self::same($run, $digest, $brandId);
            }
            $id = (string) Str::uuid();
            try {
                DB::transaction(fn () => DB::table('workflow_runs')->insert([
                    'id' => $id, 'workflow_version_id' => $version->id, 'user_id' => $owner->user_id,
                    'workspace_id' => $owner->workspace_id, 'brand_id' => $brandId, 'request_key' => $key, 'project_id' => $input['project_id'] ?? null,
                    'digest' => $digest, 'input' => json_encode($input, JSON_THROW_ON_ERROR),
                    'trace_id' => $trace ?? $id, 'created_at' => now(), 'updated_at' => now(),
                ]));
            } catch (UniqueConstraintViolationException) {
                return self::same($existing(), $digest, $brandId);
            }
            foreach (json_decode($version->graph, true) as $position => $node) {
                $step = (string) Str::uuid();
                DB::table('workflow_steps')->insert([
                    'id' => $step, 'run_id' => $id, 'node' => $node['node'], 'position' => $position,
                    'outbound' => $node['outbound'], 'state' => $position === 0 ? 'queued' : 'pending',
                    'ready_at' => $position === 0 ? now() : null, 'operation_key' => "$id/{$node['node']}",
                    'created_at' => now(), 'updated_at' => now(),
                ]);
                if ($position === 0) {
                    self::notify($step);
                }
            }

            return DB::table('workflow_runs')->where('id', $id)->sole();
        }, 3);
        self::relay();

        return $run;
    }

    private static function same(object $run, string $digest, string $brandId): object
    {
        if (! hash_equals($run->digest, $digest) || $run->brand_id !== $brandId) {
            throw new DomainException('Request key belongs to a different request.');
        }

        return $run;
    }

    /** Publish pending notifications without exceeding the in-flight limit. */
    public static function relay(): int
    {
        return DB::transaction(function () {
            if (DB::getDriverName() === 'pgsql') {
                // Serialize relays so concurrent publishers cannot exceed the bound together.
                DB::select('SELECT pg_advisory_xact_lock(?)', [0x57464C57]);
            }
            $room = min(self::config('relay_batch'),
                self::config('queue_limit') - DB::table('workflow_dispatches')->where('state', 'sent')->count());
            if ($room <= 0) {
                return 0;
            }
            $rows = DB::table('workflow_dispatches')->where('state', 'pending')->where('available_at', '<=', now())
                ->orderBy('id')->limit($room)->lock('for update skip locked')->get();
            foreach ($rows as $row) {
                DB::table('workflow_dispatches')->where('id', $row->id)->update(['state' => 'sent', 'sent_at' => now()]);
                RunWorkflowStep::dispatch($row->step_id)->onQueue($row->queue)->afterCommit();
            }

            return $rows->count();
        });
    }

    /** Returns the new fencing token, or null when the step is not claimable. */
    public static function claim(string $stepId): ?int
    {
        return DB::transaction(function () use ($stepId) {
            DB::table('workflow_dispatches')->where('step_id', $stepId)->where('state', 'sent')->update(['state' => 'done']);
            $query = DB::table('workflow_steps')->where('id', $stepId);
            $step = (clone $query)->where(fn ($q) => $q
                ->where(fn ($q) => $q->where('state', 'queued')->where('ready_at', '<=', now()))
                ->orWhere(fn ($q) => $q->where('state', 'running')->where('lease_until', '<=', now())))
                ->lockForUpdate()->first();
            if (! $step) {
                return null;
            }
            $run = DB::table('workflow_runs')->where('id', $step->run_id)->lockForUpdate()->sole();
            DB::table('workflow_step_attempts')->where('step_id', $stepId)->where('state', 'running')
                ->update(['state' => 'expired', 'updated_at' => now()]);
            if ($run->state === 'cancelled') {
                $query->update(['state' => 'cancelled', 'lease_until' => null, 'updated_at' => now()]);

                return null;
            }
            if (! in_array($run->state, self::ACTIVE, true) || ! self::authorized($run)) {
                self::finish($run, $query, 'blocked', 'access_revoked');

                return null;
            }
            if (self::spent($stepId) >= $step->max_attempts) {
                self::finish($run, $query, 'failed', 'attempts_exhausted');

                return null;
            }
            $hold = match (true) {
                (bool) Spend::controls($run->workspace_id)->work_paused => 'workspace_paused',
                $step->outbound && Outbound::paused() => 'outbound_paused',
                default => null,
            };
            if ($hold) {
                $query->update(['state' => 'waiting', 'wait_reason' => $hold, 'ready_at' => null, 'lease_until' => null, 'updated_at' => now()]);
                DB::table('workflow_runs')->where('id', $run->id)->update(['state' => 'waiting', 'updated_at' => now()]);

                return null;
            }
            $fence = $step->fence + 1;
            $query->update(['state' => 'running', 'fence' => $fence, 'wait_reason' => null,
                'lease_until' => now()->addSeconds(self::config('lease_seconds')), 'updated_at' => now()]);
            DB::table('workflow_runs')->where('id', $run->id)->update(['state' => 'running', 'updated_at' => now()]);
            DB::table('workflow_step_attempts')->insert([
                'id' => (string) Str::uuid(), 'step_id' => $stepId, 'ordinal' => $fence, 'state' => 'running',
                'heartbeat_at' => now(), 'created_at' => now(), 'updated_at' => now(),
            ]);

            return $fence;
        }, 3);
    }

    /** Attempts that count against the retry bound. Waits do not. */
    private static function spent(string $stepId): int
    {
        return DB::table('workflow_step_attempts')->where('step_id', $stepId)->whereIn('state', ['failed', 'expired', 'rejected'])->count();
    }

    private static function finish(object $run, $step, string $state, string $code): void
    {
        $step->update(['state' => 'failed', 'wait_reason' => $code, 'lease_until' => null, 'updated_at' => now()]);
        DB::table('workflow_runs')->where('id', $run->id)->update(['state' => $state, 'reason' => $code, 'updated_at' => now()]);
        self::event($run, 'workflow.'.$state, $state);
    }

    private static function event(object $run, string $action, string $result, ?int $revision = null): void
    {
        DB::table('studio_events')->insert([
            'trace_id' => $run->trace_id, 'user_id' => $run->user_id, 'workspace_id' => $run->workspace_id,
            'brand_id' => $run->brand_id, 'action' => $action, 'target' => $run->id, 'revision' => $revision,
            'result' => $result,
        ]);
    }

    /**
     * Run the step's work for a fence. Built-in checks are deterministic and
     * local. Handler steps call the provider gateway and persist their output.
     */
    public static function perform(string $stepId, ?int $fence = null): string
    {
        $step = DB::table('workflow_steps')->where('id', $stepId)->sole();
        $run = DB::table('workflow_runs')->where('id', $step->run_id)->sole();
        if ($handler = self::handler($run)) {
            return $handler::perform($run, $step, $fence ?? $step->fence);
        }
        if ($step->outbound) {
            Outbound::guard('workflow '.$step->node);
        }

        return hash('sha256', $step->operation_key);
    }

    private static function expected(object $run, object $step, int $fence): ?string
    {
        $handler = self::handler($run);

        return $handler ? $handler::expected($step, $fence) : hash('sha256', $step->operation_key);
    }

    /** Accept one result for the current fence and advance the run atomically. */
    public static function complete(string $stepId, int $fence, string $digest): bool
    {
        $accepted = DB::transaction(function () use ($stepId, $fence, $digest) {
            $query = DB::table('workflow_steps')->where('id', $stepId)->where('fence', $fence)
                ->where('state', 'running')->where('lease_until', '>', now());
            $step = (clone $query)->lockForUpdate()->first();
            if (! $step) {
                return false;
            }
            $run = DB::table('workflow_runs')->where('id', $step->run_id)->lockForUpdate()->sole();
            $expected = self::expected($run, $step, $fence);
            if ($expected === null || ! hash_equals($expected, $digest) || $run->state !== 'running' || ! self::authorized($run)) {
                return false;
            }
            $handler = self::handler($run);
            $handler && $handler::select($step, $fence, $digest);
            $query->update(['state' => 'completed', 'output_digest' => $digest, 'lease_until' => null, 'updated_at' => now()]);
            DB::table('workflow_step_attempts')->where('step_id', $stepId)->where('ordinal', $fence)
                ->update(['state' => 'accepted', 'updated_at' => now()]);
            $next = DB::table('workflow_steps')->where('run_id', $run->id)->where('position', $step->position + 1)->first();
            if ($next) {
                DB::table('workflow_steps')->where('id', $next->id)->update(['state' => 'queued', 'ready_at' => now(), 'updated_at' => now()]);
                self::notify($next->id);
            } else {
                DB::table('workflow_runs')->where('id', $run->id)->update(['state' => 'completed', 'updated_at' => now()]);
                $handler && $handler::completed($run);
                self::event($run, 'workflow.completed', 'success', $fence);
            }

            return true;
        }, 3);
        if ($accepted) {
            self::relay();
        }

        return $accepted;
    }

    /** Record a failed attempt and schedule a bounded retry. */
    public static function fail(string $stepId, int $fence, string $code): bool
    {
        $recorded = DB::transaction(function () use ($stepId, $fence, $code) {
            $query = DB::table('workflow_steps')->where('id', $stepId)->where('fence', $fence)->where('state', 'running');
            $step = (clone $query)->lockForUpdate()->first();
            if (! $step) {
                return false;
            }
            DB::table('workflow_step_attempts')->where('step_id', $stepId)->where('ordinal', $fence)
                ->update(['state' => 'failed', 'error_code' => Str::limit($code, 80, ''), 'updated_at' => now()]);
            if (self::spent($stepId) >= $step->max_attempts) {
                self::finish(DB::table('workflow_runs')->where('id', $step->run_id)->lockForUpdate()->sole(), $query, 'failed', 'attempts_exhausted');

                return true;
            }
            $delays = self::config('retry_seconds');
            $at = now()->addSeconds($delays[min(self::spent($stepId), count($delays)) - 1]);
            $query->update(['state' => 'queued', 'ready_at' => $at, 'lease_until' => null, 'updated_at' => now()]);
            self::notify($stepId, $at);

            return true;
        }, 3);
        self::relay();

        return $recorded;
    }

    /**
     * Recover committed work whose notification was lost: requeue due steps
     * with no outstanding notification and resume pause-held steps.
     */
    public static function sweep(): int
    {
        $count = DB::transaction(function () {
            DB::table('workflow_dispatches')->where('state', 'sent')
                ->where('sent_at', '<=', now()->subSeconds(self::config('lost_after_seconds')))->update(['state' => 'lost']);
            if (! Outbound::paused()) {
                DB::table('workflow_steps')->where('state', 'waiting')->where('wait_reason', 'outbound_paused')
                    ->update(['state' => 'queued', 'wait_reason' => null, 'ready_at' => now(), 'updated_at' => now()]);
            }
            DB::table('workflow_steps')->where('state', 'waiting')->where('wait_reason', 'workspace_paused')
                ->whereIn('run_id', DB::table('workflow_runs as r')->whereNotIn('r.workspace_id',
                    DB::table('workspace_controls')->where('work_paused', true)->select('workspace_id'))->select('r.id'))
                ->update(['state' => 'queued', 'wait_reason' => null, 'ready_at' => now(), 'updated_at' => now()]);
            DB::table('workflow_steps')->where('state', 'waiting')->whereIn('wait_reason', self::TIMED_WAITS)
                ->whereNotNull('ready_at')->where('ready_at', '<=', now())
                ->update(['state' => 'queued', 'wait_reason' => null, 'updated_at' => now()]);
            $due = DB::table('workflow_steps as s')
                ->where(fn ($q) => $q
                    ->where(fn ($q) => $q->where('s.state', 'queued')->where('s.ready_at', '<=', now()))
                    ->orWhere(fn ($q) => $q->where('s.state', 'running')->where('s.lease_until', '<=', now())))
                ->whereNotExists(fn ($q) => $q->from('workflow_dispatches as d')->whereColumn('d.step_id', 's.id')
                    ->whereIn('d.state', ['pending', 'sent']))
                ->orderBy('s.ready_at')->limit(self::config('relay_batch'))->pluck('s.id');
            foreach ($due as $id) {
                self::notify($id);
            }

            return $due->count();
        });
        self::relay();

        return $count;
    }

    /**
     * Park a running step without using a retry. The attempt is recorded as
     * waiting with its reason. A null time means an owner signal resumes it.
     */
    public static function wait(string $stepId, int $fence, string $reason, mixed $until = null): bool
    {
        return DB::transaction(function () use ($stepId, $fence, $reason, $until) {
            $query = DB::table('workflow_steps')->where('id', $stepId)->where('fence', $fence)->where('state', 'running');
            $step = (clone $query)->lockForUpdate()->first();
            if (! $step) {
                return false;
            }
            DB::table('workflow_step_attempts')->where('step_id', $stepId)->where('ordinal', $fence)
                ->update(['state' => 'waiting', 'wait_reason' => $reason, 'updated_at' => now()]);
            $query->update(['state' => 'waiting', 'wait_reason' => $reason, 'ready_at' => $until, 'lease_until' => null, 'updated_at' => now()]);
            $run = DB::table('workflow_runs')->where('id', $step->run_id)->lockForUpdate()->sole();
            if ($run->state === 'running') {
                DB::table('workflow_runs')->where('id', $run->id)->update(['state' => 'waiting', 'updated_at' => now()]);
            }

            return true;
        }, 3);
    }

    /** Permanent rejection: the run fails for review and records why. */
    public static function reject(string $stepId, int $fence, string $code, ?array $error = null): bool
    {
        return DB::transaction(function () use ($stepId, $fence, $code, $error) {
            $query = DB::table('workflow_steps')->where('id', $stepId)->where('fence', $fence)->where('state', 'running');
            $step = (clone $query)->lockForUpdate()->first();
            if (! $step) {
                return false;
            }
            $run = DB::table('workflow_runs')->where('id', $step->run_id)->lockForUpdate()->sole();
            DB::table('workflow_step_attempts')->where('step_id', $stepId)->where('ordinal', $fence)
                ->update(['state' => 'rejected', 'error_code' => Str::limit($code, 80, ''), 'updated_at' => now()]);
            if ($run->state === 'cancelled') {
                $query->update(['state' => 'cancelled', 'lease_until' => null, 'updated_at' => now()]);

                return true;
            }
            self::finish($run, $query, 'failed', Str::limit($code, 40, ''));
            ($handler = self::handler($run)) && $handler::rejected($run, $code, $error);

            return true;
        }, 3);
    }

    /** Requeue a waiting step now. Returns false if it was not waiting. */
    public static function resume(string $stepId): bool
    {
        $resumed = DB::transaction(function () use ($stepId) {
            $step = DB::table('workflow_steps')->where('id', $stepId)->where('state', 'waiting')->lockForUpdate()->first();
            if (! $step) {
                return false;
            }
            $run = DB::table('workflow_runs')->where('id', $step->run_id)->lockForUpdate()->sole();
            if (! in_array($run->state, self::ACTIVE, true)) {
                return false;
            }
            DB::table('workflow_steps')->where('id', $stepId)->update(['state' => 'queued', 'wait_reason' => null, 'ready_at' => now(), 'updated_at' => now()]);
            DB::table('workflow_runs')->where('id', $run->id)->update(['state' => 'queued', 'updated_at' => now()]);
            self::notify($stepId);

            return true;
        }, 3);
        $resumed && self::relay();

        return $resumed;
    }

    /** Resume a workspace's steps waiting for any of the given reasons. */
    public static function resumeWaiting(string $workspaceId, array $reasons): int
    {
        $ids = DB::table('workflow_steps as s')->join('workflow_runs as r', 'r.id', '=', 's.run_id')
            ->where('r.workspace_id', $workspaceId)->where('s.state', 'waiting')->whereIn('s.wait_reason', $reasons)->pluck('s.id');

        return $ids->filter(fn ($id) => self::resume($id))->count();
    }

    /**
     * Stop a run. Pending and waiting steps are cancelled at once. A running
     * step cannot submit anything further and its result is discarded. Calls
     * already with the provider are asked to stop and reconciled. Settled
     * external effects remain.
     */
    public static function cancel(string $runId, string $reason): object
    {
        $run = DB::transaction(function () use ($runId, $reason) {
            $run = DB::table('workflow_runs')->where('id', $runId)->lockForUpdate()->sole();
            if (! in_array($run->state, self::ACTIVE, true)) {
                return $run;
            }
            DB::table('workflow_steps')->where('run_id', $runId)->whereIn('state', ['pending', 'queued', 'waiting'])
                ->update(['state' => 'cancelled', 'lease_until' => null, 'updated_at' => now()]);
            DB::table('workflow_runs')->where('id', $runId)->update(['state' => 'cancelled', 'reason' => Str::limit($reason, 200, ''),
                'revision' => $run->revision + 1, 'updated_at' => now()]);
            self::event($run, 'workflow.cancelled', 'success', $run->revision + 1);

            return DB::table('workflow_runs')->where('id', $runId)->sole();
        }, 3);
        $calls = DB::table('provider_calls as c')->join('workflow_steps as s', 's.id', '=', 'c.step_id')->where('s.run_id', $runId)
            ->whereIn('c.state', ['prepared', 'submitted', 'unknown', 'pending'])->select('c.*')->get();
        foreach ($calls as $call) {
            Gateway::cancel($call);
        }

        return DB::table('workflow_runs')->where('id', $runId)->sole();
    }
}
