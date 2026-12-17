<?php

namespace App\Services;

use App\Providers\FakeMedia\AcceptedTimeout;
use App\Support\OutboundPaused;
use App\Support\ProviderFailed;
use App\Support\StepRejected;
use App\Support\StepWait;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;

/**
 * Provider calls made by workflow steps. A call row with a stable operation
 * key, its request digest and any reservation commit before the provider is
 * contacted. A later worker reconciles an existing call before sending
 * anything. Receipts settle once. An ambiguous outcome keeps its hold.
 */
final class Gateway
{
    private const TERMINAL = ['succeeded', 'failed', 'refused', 'cancelled'];

    /** @return array{call:object, output:string} */
    public static function call(object $run, object $step, int $fence, int $pass, array $request): array
    {
        $input = json_decode($run->input, true);
        $route = $input['route'];
        $bytes = json_encode([...$request, 'model' => $route['model_key']], JSON_THROW_ON_ERROR);
        $call = self::latest($step->id, $pass);

        if ($call && ! in_array($call->state, ['failed', 'cancelled'], true)) {
            if ($call->request_digest !== hash('sha256', $bytes)) {
                throw new StepRejected('request_changed');
            }
            $call = self::reconcile($call);
            if ($call->state === 'prepared') {
                return self::finish(self::submit($run, $call, $bytes));
            }

            return self::finish($call);
        }

        $call = DB::transaction(function () use ($run, $step, $fence, $pass, $bytes, $route) {
            $current = DB::table('workflow_steps')->where('id', $step->id)->where('fence', $fence)->where('state', 'running')
                ->lockForUpdate()->first();
            if (! $current) {
                throw new StepWait('stale_fence');
            }
            $prepared = Catalogue::prepare($run->workspace_id, $route, $bytes);
            $key = "{$step->operation_key}/$pass/$fence";
            if ($prepared['quote_minor'] > 0) {
                Spend::reserve($run, $step->node, $key, $route, $prepared['quote_minor'], $prepared['price']->id);
            }
            $id = (string) Str::uuid();
            DB::table('provider_calls')->insert(['id' => $id, 'workspace_id' => $run->workspace_id, 'brand_id' => $run->brand_id,
                'step_id' => $step->id, 'attempt' => $fence, 'pass' => $pass, 'operation_key' => $key,
                'request_digest' => hash('sha256', $bytes), 'provider_id' => $route['provider_id'], 'model_id' => $route['model_id'],
                'price_version_id' => $prepared['price']->id, 'quote_minor' => $prepared['quote_minor'],
                'created_at' => now(), 'updated_at' => now()]);

            return DB::table('provider_calls')->where('id', $id)->sole();
        }, 3);

        return self::finish(self::submit($run, $call, $bytes));
    }

    private static function latest(string $stepId, int $pass): ?object
    {
        return DB::table('provider_calls')->where('step_id', $stepId)->where('pass', $pass)->orderByDesc('attempt')->first();
    }

    private static function driver(object $call)
    {
        return Catalogue::driver(DB::table('ai_providers')->where('id', $call->provider_id)->sole());
    }

    /** Recheck pause, freeze and cancellation, then send the immutable bytes once. */
    private static function submit(object $run, object $call, string $bytes): object
    {
        $controls = Spend::controls($run->workspace_id);
        $state = DB::table('workflow_runs')->where('id', $run->id)->value('state');
        if ($state === 'cancelled') {
            DB::transaction(function () use ($call) {
                DB::table('provider_calls')->where('id', $call->id)->where('state', 'prepared')->update(['state' => 'cancelled', 'updated_at' => now()]);
                Spend::release($call->operation_key);
            });
            throw new StepRejected('cancelled');
        }
        if ($controls->work_paused) {
            throw new StepWait('workspace_paused');
        }
        if ($call->quote_minor > 0 && $controls->spending_frozen) {
            throw new StepWait('spending_frozen');
        }
        try {
            $job = self::driver($call)->submit($call->operation_key, $bytes);
        } catch (AcceptedTimeout) {
            DB::table('provider_calls')->where('id', $call->id)->update(['state' => 'unknown', 'updated_at' => now()]);
            throw new StepWait('provider_pending', now()->addSeconds((int) config('studio.providers.reconcile_seconds')));
        } catch (OutboundPaused) {
            throw new StepWait('outbound_paused');
        }

        return self::record($call, $job);
    }

    /** Ask the provider about an earlier call before doing anything else. Reads continue while paused. */
    public static function reconcile(object $call): object
    {
        if (in_array($call->state, self::TERMINAL, true)) {
            return self::settleIfDue($call);
        }
        $job = self::driver($call)->status($call->operation_key);
        if ($job === null) {
            // The provider never received it. Sending the same key again is safe.
            DB::table('provider_calls')->where('id', $call->id)->whereIn('state', ['submitted', 'unknown'])
                ->update(['state' => 'prepared', 'updated_at' => now()]);

            return DB::table('provider_calls')->where('id', $call->id)->sole();
        }

        return self::record($call, $job);
    }

    private static function record(object $call, array $job): object
    {
        $state = in_array($job['state'], self::TERMINAL, true) ? $job['state'] : 'pending';
        DB::table('provider_calls')->where('id', $call->id)->whereNotIn('state', self::TERMINAL)->update([
            'state' => $state, 'external_id' => $job['id'],
            'output' => $state === 'succeeded' ? $job['output'] : null,
            'output_digest' => $state === 'succeeded' && $job['output'] !== null ? hash('sha256', $job['output']) : null,
            'updated_at' => now(),
        ]);

        return self::settleIfDue(DB::table('provider_calls')->where('id', $call->id)->sole());
    }

    /** Post the receipt for a finished call. Without one the hold stays until reconciled. */
    private static function settleIfDue(object $call): object
    {
        if (in_array($call->state, self::TERMINAL, true)
            && DB::table('cost_entries')->where('operation_key', $call->operation_key)->doesntExist()
            && ($receipt = self::driver($call)->receipt($call->operation_key))) {
            Spend::settle($call, $receipt);
        }

        return $call;
    }

    /** @return array{call:object, output:string} */
    private static function finish(object $call): array
    {
        return match ($call->state) {
            'succeeded' => ['call' => $call, 'output' => (string) $call->output],
            'failed' => throw new ProviderFailed('provider_failed'),
            'refused' => throw new StepRejected('provider_refused'),
            'cancelled' => throw new StepRejected('cancelled'),
            default => throw new StepWait('provider_pending', now()->addSeconds((int) config('studio.providers.reconcile_seconds'))),
        };
    }

    /**
     * A provider callback. Applies only to a call still waiting for its
     * result. An identical replay is a duplicate. A different result for a
     * finished call, or any result after the step has selected its output, is
     * quarantined and cannot replace the selected artifact.
     */
    public static function callback(string $operationKey, array $job): string
    {
        $outcome = DB::transaction(function () use ($operationKey, $job) {
            $call = DB::table('provider_calls')->where('operation_key', $operationKey)->lockForUpdate()->first();
            if (! $call) {
                return 'unknown';
            }
            $step = DB::table('workflow_steps')->where('id', $call->step_id)->lockForUpdate()->sole();
            $digest = $job['output'] === null ? null : hash('sha256', $job['output']);
            if (in_array($call->state, self::TERMINAL, true)) {
                return $call->state === $job['state'] && $call->output_digest === $digest ? 'duplicate' : 'quarantined';
            }
            if ($step->state === 'completed' || ($step->state === 'running' && $step->fence > $call->attempt)) {
                return 'stale';
            }
            self::record($call, $job);
            if ($step->state === 'waiting' && $step->wait_reason === 'provider_pending') {
                Workflow::resume($step->id);
            }

            return 'accepted';
        }, 3);
        if ($outcome !== 'accepted') {
            $call = DB::table('provider_calls')->where('operation_key', $operationKey)->first();
            if ($call) {
                $run = DB::table('workflow_runs as r')->join('workflow_steps as s', 's.run_id', '=', 'r.id')
                    ->where('s.id', $call->step_id)->select('r.*')->sole();
                DB::table('studio_events')->insert(['trace_id' => $run->trace_id, 'user_id' => $run->user_id,
                    'workspace_id' => $run->workspace_id, 'brand_id' => $run->brand_id, 'action' => 'provider.callback',
                    'target' => $operationKey, 'affected' => 0, 'result' => $outcome === 'duplicate' ? 'duplicate' : 'conflict']);
            }
        }
        Workflow::relay();

        return $outcome;
    }

    /** Reconcile calls still waiting for a result or a receipt. Used by the sweep. */
    public static function sweep(): int
    {
        $calls = DB::table('provider_calls')->whereIn('state', ['submitted', 'unknown', 'pending'])
            ->where('updated_at', '<=', now()->subSeconds((int) config('studio.providers.reconcile_seconds')))->limit(50)->get();
        foreach ($calls as $call) {
            $after = self::reconcile($call);
            if ($after->state === 'prepared') {
                // Never sent. Release any hold. The owning step will prepare it again.
                DB::table('provider_calls')->where('id', $call->id)->where('state', 'prepared')->update(['state' => 'cancelled', 'updated_at' => now()]);
                Spend::release($call->operation_key);
            }
        }

        return $calls->count();
    }

    /** Ask the provider to stop a call. Settled effects remain. Holds stay until a receipt arrives. */
    public static function cancel(object $call): object
    {
        if ($call->state === 'prepared') {
            DB::transaction(function () use ($call) {
                DB::table('provider_calls')->where('id', $call->id)->where('state', 'prepared')->update(['state' => 'cancelled', 'updated_at' => now()]);
                Spend::release($call->operation_key);
            });

            return DB::table('provider_calls')->where('id', $call->id)->sole();
        }
        if (in_array($call->state, self::TERMINAL, true)) {
            return $call;
        }
        try {
            $job = self::driver($call)->cancel($call->operation_key);
        } catch (OutboundPaused) {
            return $call;
        }

        return $job ? self::record($call, $job) : $call;
    }
}
