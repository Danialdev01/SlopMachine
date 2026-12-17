<?php

namespace App\Services;

use App\Support\StepRejected;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;

/**
 * Creative Director, Scriptwriter and Storyboard Artist run as workflow steps
 * against the provider gateway, followed by a deterministic assembly of the
 * brief. Brand, template, audience, prompt, model, price and experiment
 * revisions are frozen into the run at dispatch. A role consumes only accepted
 * predecessors and may repair a structural error once.
 */
final class Roles
{
    public const WORKFLOW = 'brief.generate';

    /** Owned fixture briefs. A handwritten idea needs no reference branch. */
    public const FIXTURES = [
        'oyen-roti-canai' => ['source_id' => 'fixture:oyen-roti-canai', 'template' => 'AI Pet Comedy', 'duration_ms' => 12000,
            'idea' => 'Oyen, an original orange tabby in a small green apron, makes roti canai. Malaysian workplace humour, vertical 9:16, 12 seconds, no dialogue.'],
    ];

    public const TEMPLATE_VERSION = 1;

    /** Freeze every revision the run depends on. Call inside the dispatch transaction. */
    public static function freeze(object $brand, string $fixture, string $modelKey, ?int $limitMinor, ?object $project = null): array
    {
        Catalogue::sync();
        Catalogue::connect($brand->workspace_id);
        $brief = $project ? [
            'source_id' => "draft:{$project->source_draft_id}:{$project->source_revision}",
            'idea' => $project->premise, 'template' => $project->template, 'duration_ms' => $project->duration_ms,
        ] : (self::FIXTURES[$fixture] ?? throw new \DomainException('Unknown fixture brief.'));
        $row = DB::table('brands')->where('id', $brand->id)->sole();

        return [
            'brief' => ['fixture' => $fixture, 'source_id' => $brief['source_id'], 'idea' => $brief['idea']],
            'project_id' => $project?->id,
            'project_revision' => $project?->revision,
            'brand' => ['id' => $row->id, 'revision' => $row->revision, 'name' => $row->name],
            'template' => ['key' => $brief['template'], 'version' => $project?->template_version ?? self::TEMPLATE_VERSION, 'duration_ms' => $brief['duration_ms'],
                ...($project ? ['aspect_ratio' => $project->aspect_ratio, 'audio' => $project->audio] : [])],
            'audience' => ['market' => $project?->audience ?? $row->market, 'locale' => $project?->locale ?? $row->locale, 'timezone' => $project?->timezone ?? $row->timezone, 'revision' => $project?->brand_revision ?? $row->revision],
            'experiment' => null,
            'route' => Catalogue::route($brand->workspace_id, $modelKey),
            'roles' => Catalogue::roles(),
            'budget_limit_minor' => $limitMinor,
        ];
    }

    private static function input(object $run): array
    {
        return json_decode($run->input, true);
    }

    /** Envelope identity supplied by Laravel, never by the model. */
    private static function identity(object $run, object $step, int $fence, string $schema, array $versions): array
    {
        return ['schema' => $schema, 'workspace' => $run->workspace_id, 'project' => $run->project_id, 'run' => $run->id,
            'step' => $step->id, 'attempt' => $fence, 'role' => $step->node, 'versions' => $versions, 'usage' => null];
    }

    private static function versions(array $input, ?array $role): array
    {
        return array_filter(['agent' => $role['agent_version'] ?? null, 'prompt' => $role['prompt_version'] ?? null,
            'template' => $input['template']['version'], 'brand' => $input['brand']['revision'],
            'audience' => $input['audience']['revision'], 'experiment' => $input['experiment'],
            'model' => $input['route']['model_key'], 'price' => $input['route']['price_version_id']], fn ($v) => $v !== null);
    }

    /** Selected outputs of completed earlier steps, in order. */
    private static function accepted(object $run): array
    {
        return DB::table('agent_runs as a')->join('workflow_steps as s', 's.id', '=', 'a.step_id')
            ->where('s.run_id', $run->id)->where('a.selected', true)->orderBy('s.position')
            ->get(['a.id', 'a.role', 'a.envelope'])->all();
    }

    public static function perform(object $run, object $step, int $fence): string
    {
        $input = self::input($run);
        $predecessors = self::accepted($run);
        $sources = [$input['brief']['source_id'], ...array_map(fn ($a) => 'artifact:'.$a->id, $predecessors)];
        if ($step->node === 'assemble') {
            return self::assemble($run, $step, $fence, $input, $predecessors, $sources);
        }
        $role = $input['roles'][$step->node] ?? throw new StepRejected('unknown_role');
        $request = [
            'schema' => $role['schema'], 'role' => $step->node, 'prompt_version' => $role['prompt_version'],
            'prompt_digest' => $role['prompt_digest'], 'brief' => $input['brief']['idea'],
            'template' => $input['template'], 'audience' => $input['audience'], 'sources' => $sources,
            'inputs' => array_map(fn ($a) => ['source_id' => 'artifact:'.$a->id, 'role' => $a->role,
                'payload' => json_decode($a->envelope, true)['payload']], $predecessors),
        ];
        $inputDigest = hash('sha256', json_encode($request, JSON_THROW_ON_ERROR));
        $identity = self::identity($run, $step, $fence, $role['schema'], self::versions($input, $role));
        for ($pass = 0; ; $pass++) {
            ['call' => $call, 'output' => $output] = Gateway::call($run, $step, $fence, $pass, $request);
            [$envelope, $error] = Contracts::role($output, [...$identity, 'usage' => self::usage($call)], $sources, $input['template']['duration_ms']);
            $digest = $envelope ? hash('sha256', json_encode($envelope, JSON_THROW_ON_ERROR)) : null;
            DB::table('agent_runs')->insertOrIgnore(['id' => (string) Str::uuid(), 'workspace_id' => $run->workspace_id,
                'brand_id' => $run->brand_id, 'step_id' => $step->id, 'attempt' => $fence, 'pass' => $pass, 'role' => $step->node,
                'agent_version_id' => $role['agent_version_id'], 'call_id' => $call->id, 'input_digest' => $inputDigest,
                'output_digest' => $digest, 'state' => $envelope ? 'accepted' : 'rejected',
                'envelope' => $envelope ? json_encode($envelope) : null, 'error' => $error ? json_encode($error) : null]);
            if ($envelope) {
                return $digest;
            }
            if ($error['retry'] !== 'repair_once' || $pass >= $role['max_repairs']) {
                throw new StepRejected($error['code'], $error);
            }
            // One bounded repair: same input, the error attached, a new call and attempt record.
            $request['repair'] = $error;
        }
    }

    private static function usage(object $call): array
    {
        return ['currency' => Spend::CURRENCY, 'reserved_minor' => (int) $call->quote_minor,
            'settled_minor' => (int) DB::table('cost_entries')->where('operation_key', $call->operation_key)->sum('amount_minor')];
    }

    private static function assemble(object $run, object $step, int $fence, array $input, array $predecessors, array $sources): string
    {
        $payloads = [];
        foreach ($predecessors as $artifact) {
            $payloads[$artifact->role] = json_decode($artifact->envelope, true)['payload'];
        }
        if (array_diff(array_keys(Catalogue::ROLES), array_keys($payloads))) {
            throw new StepRejected('missing_predecessor');
        }
        $document = ['schema' => 'brief.v1', 'source_ids' => $sources, 'payload' => [
            'premise' => $payloads['creative_director']['premise'],
            'hooks' => $payloads['scriptwriter']['hooks'], 'ending' => $payloads['scriptwriter']['ending'],
            'duration_ms' => $payloads['storyboard_artist']['duration_ms'], 'shots' => $payloads['storyboard_artist']['shots'],
        ]];
        [$envelope, $error] = Briefs::validate($document, self::identity($run, $step, $fence, 'brief.v1', self::versions($input, null)),
            $sources, $input['template']['duration_ms']);
        if ($error) {
            throw new StepRejected($error['code'], $error);
        }
        $digest = hash('sha256', json_encode($envelope, JSON_THROW_ON_ERROR));
        DB::table('agent_runs')->insertOrIgnore(['id' => (string) Str::uuid(), 'workspace_id' => $run->workspace_id,
            'brand_id' => $run->brand_id, 'step_id' => $step->id, 'attempt' => $fence, 'pass' => 0, 'role' => 'brief_assembler',
            'input_digest' => hash('sha256', json_encode($document)), 'output_digest' => $digest, 'state' => 'accepted',
            'envelope' => json_encode($envelope)]);

        return $digest;
    }

    /** The accepted output digest for this attempt, if any. */
    public static function expected(object $step, int $fence): ?string
    {
        return DB::table('agent_runs')->where('step_id', $step->id)->where('attempt', $fence)->where('state', 'accepted')
            ->orderByDesc('pass')->value('output_digest');
    }

    /** Select the accepted output atomically with the step's completion. */
    public static function select(object $step, int $fence, string $digest): void
    {
        DB::table('agent_runs')->where('step_id', $step->id)->where('selected', true)->update(['selected' => false]);
        DB::table('agent_runs')->where('step_id', $step->id)->where('attempt', $fence)->where('output_digest', $digest)
            ->where('state', 'accepted')->update(['selected' => true]);
    }

    /** Persist the accepted brief with its provenance when the run completes. */
    public static function completed(object $run): void
    {
        $final = DB::table('agent_runs as a')->join('workflow_steps as s', 's.id', '=', 'a.step_id')
            ->where('s.run_id', $run->id)->where('s.node', 'assemble')->where('a.selected', true)->select('a.*')->sole();
        $envelope = json_decode($final->envelope, true);
        DB::table('briefs')->insertOrIgnore(['id' => (string) Str::uuid(), 'workspace_id' => $run->workspace_id, 'brand_id' => $run->brand_id,
            'run_id' => $run->id, 'origin' => 'generated', 'state' => 'accepted', 'digest' => $final->output_digest,
            'envelope' => $final->envelope, 'provenance' => json_encode(self::provenance($run, $envelope['source_ids'])),
            'user_id' => $run->user_id, 'trace_id' => $run->trace_id]);
    }

    /** Record the rejection with the same provenance so the owner can review it. */
    public static function rejected(object $run, string $code, ?array $error): void
    {
        $envelope = ['schema' => 'brief.v1', 'workspace' => $run->workspace_id, 'project' => $run->project_id, 'run' => $run->id,
            'status' => 'failed', 'payload' => null, 'error' => $error ?? ['code' => $code]];
        DB::table('briefs')->insertOrIgnore(['id' => (string) Str::uuid(), 'workspace_id' => $run->workspace_id, 'brand_id' => $run->brand_id,
            'run_id' => $run->id, 'origin' => 'generated', 'state' => 'rejected', 'digest' => hash('sha256', json_encode($envelope)),
            'envelope' => json_encode($envelope), 'provenance' => json_encode(self::provenance($run, [])),
            'error' => json_encode($error ?? ['code' => $code]), 'user_id' => $run->user_id, 'trace_id' => $run->trace_id]);
    }

    private static function provenance(object $run, array $sources): array
    {
        $input = self::input($run);
        $outputs = DB::table('agent_runs as a')->join('workflow_steps as s', 's.id', '=', 'a.step_id')
            ->leftJoin('provider_calls as c', 'c.id', '=', 'a.call_id')->where('s.run_id', $run->id)
            ->orderBy('s.position')->orderBy('a.attempt')->orderBy('a.pass')
            ->get(['a.id', 'a.role', 'a.attempt', 'a.pass', 'a.state', 'a.selected', 'a.input_digest', 'a.output_digest', 'c.operation_key', 'c.state as call_state'])
            ->map(fn ($a) => (array) $a)->all();

        return ['origin' => 'generated', 'simulated' => ! DB::table('ai_providers')->where('id', $input['route']['provider_id'])->value('live'),
            'brief' => $input['brief']['source_id'], 'source_ids' => $sources, 'brand' => $input['brand'], 'template' => $input['template'],
            'audience' => $input['audience'], 'experiment' => $input['experiment'], 'route' => $input['route'],
            'roles' => $input['roles'], 'outputs' => $outputs, 'trace_id' => $run->trace_id];
    }
}
