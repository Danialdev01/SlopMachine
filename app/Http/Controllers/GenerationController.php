<?php

namespace App\Http\Controllers;

use App\Services\Briefs;
use App\Services\Catalogue;
use App\Services\Contracts;
use App\Services\Projects;
use App\Services\Roles;
use App\Services\Runs;
use App\Services\Spend;
use App\Services\Studio;
use App\Services\Workflow;
use App\Support\StepWait;
use DomainException;
use Illuminate\Http\Exceptions\HttpResponseException;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\Rule;
use Illuminate\Validation\ValidationException;

/**
 * Phase 2 run, status, cancel, spending decision, brief import, owner
 * controls and ceiling contracts. JSON clients receive the documented
 * shapes. Studio (Inertia) requests are redirected back with errors.
 */
final class GenerationController extends StudioController
{
    private function reply(Request $request, array $data, int $status = 200): JsonResponse|RedirectResponse
    {
        return $request->header('X-Inertia') || ! $request->expectsJson() ? back() : response()->json($data, $status);
    }

    /**
     * 409 with the documented error shape for JSON, a field error for the
     * studio. Call outside any transaction so the audit row survives.
     */
    private function conflict(Request $request, string $action, ?string $target, string $code, string $field, string $message, array $extra = []): never
    {
        if ($request->header('X-Inertia') || ! $request->expectsJson()) {
            throw ValidationException::withMessages([$field => $message]);
        }
        Studio::audit($request, $action, Studio::current($request), $target, affected: 0, result: 'conflict');
        throw new HttpResponseException(response()->json(['code' => $code, 'retryable' => false,
            'trace' => Studio::trace($request), 'message' => $message, ...$extra], 409));
    }

    private function run(Request $request, string $id, bool $lock = false): array
    {
        $brand = Studio::current($request, $lock);
        $run = Runs::find($brand, $id);
        abort_unless($run, 404);

        return [$brand, $run];
    }

    public function promote(Request $request, int $draft): JsonResponse|RedirectResponse
    {
        return $this->audited($request, 'draft.promote', (string) $draft, function () use ($request, $draft) {
            $data = $request->validate(['brand_id' => 'required|uuid', 'revision' => 'required|integer|min:1',
                'budget_limit_minor' => 'required|integer|min:0|max:100000000', 'audio' => ['sometimes', Rule::in(['no_dialogue', 'silent', 'voiceover'])]]);
            $result = DB::transaction(function () use ($request, $draft, $data) {
                $brand = $this->destination($request);
                $result = Projects::promote($brand, $draft, $data['revision'], $data['budget_limit_minor'], $data['audio'] ?? 'no_dialogue');
                if (! isset($result['conflict'])) {
                    Studio::audit($request, 'draft.promote', $brand, $result['project_id'], $result['revision'],
                        $result['replayed'] ? 0 : 1, $result['replayed'] ? 'duplicate' : 'success');
                }

                return $result;
            }, 3);
            if (isset($result['conflict'])) {
                $this->conflict($request, 'draft.promote', (string) $draft, $result['conflict'], 'revision', 'Reload the draft and its existing project.', array_intersect_key($result, ['current_revision' => 1]));
            }

            if ($request->header('X-Inertia')) {
                return redirect('/projects/'.$result['project_id']);
            }

            return $this->reply($request, $result, $result['replayed'] ? 200 : 201);
        });
    }

    public function projectRun(Request $request, string $project): JsonResponse|RedirectResponse
    {
        return $this->audited($request, 'run.start', $project, function () use ($request, $project) {
            $data = $request->validate([
                'revision' => 'required|integer|min:1', 'template_version' => 'required|integer|min:1',
                'budget_limit_minor' => 'required|integer|min:0|max:100000000', 'request_key' => 'required|string|min:8|max:80',
                'model' => 'prohibited', 'brief' => 'prohibited', 'project_id' => 'prohibited',
            ]);
            $result = DB::transaction(function () use ($request, $project, $data) {
                $brand = $this->destination($request);
                $row = DB::table('content_projects as p')->join('content_ideas as i', 'i.id', '=', 'p.idea_id')
                    ->where('p.workspace_id', $brand->workspace_id)->where('p.brand_id', $brand->id)->where('p.id', $project)
                    ->select('p.*', 'i.premise', 'i.source_draft_id', 'i.source_revision')->lockForUpdate()->first();
                abort_unless($row, 404);
                $payload = ['project_id' => $project, 'revision' => (int) $data['revision'], 'template_version' => (int) $data['template_version'],
                    'budget_limit_minor' => (int) $data['budget_limit_minor']];
                $existing = DB::table('workflow_runs')->where('workspace_id', $brand->workspace_id)->where('request_key', $data['request_key'])->exists();
                if (! $existing) {
                    if ($row->revision !== $payload['revision'] || $row->template_version !== $payload['template_version']) {
                        return ['stale_revision', 'revision', 'Reload the current project and template.', ['current_revision' => $row->revision]];
                    }
                    if ($payload['budget_limit_minor'] > $row->budget_limit_minor) {
                        return ['project_limit', 'budget_limit_minor', 'The run exceeds the project ceiling.', []];
                    }
                    if (Spend::controls($brand->workspace_id, true)->spending_frozen ||
                        Spend::budgetFor($brand->workspace_id, 'workspace', '', true)?->frozen ||
                        Spend::budgetFor($brand->workspace_id, 'brand', $brand->id, true)?->frozen) {
                        return ['budget_frozen', 'budget_limit_minor', 'Spending is frozen.', []];
                    }
                }
                try {
                    $input = $existing ? [] : Roles::freeze($brand, 'project', 'fixture-1', $payload['budget_limit_minor'], $row);
                    $run = Workflow::start($brand->id, Roles::WORKFLOW, $data['request_key'], $input, Studio::trace($request), $payload);
                } catch (StepWait) {
                    throw ValidationException::withMessages(['model' => 'The fixture has no current price.']);
                } catch (DomainException) {
                    return ['idempotency_conflict', 'request_key', 'This key belongs to a different request.', []];
                }
                Studio::audit($request, 'run.start', $brand, $run->id, $row->revision, $existing ? 0 : 1, $existing ? 'duplicate' : 'success');

                return $this->reply($request, ['run' => Runs::detail($run, $brand), 'replayed' => $existing], 202);
            }, 3);
            if (is_array($result)) {
                $this->conflict($request, 'run.start', $project, ...$result);
            }

            return $result;
        });
    }

    public function start(Request $request): JsonResponse|RedirectResponse
    {
        $replay = false;
        $run = null;
        $response = $this->audited($request, 'run.start', null, function () use ($request, &$replay, &$run) {
            DB::transaction(fn () => Catalogue::sync());
            $data = $request->validate([
                'brand_id' => 'sometimes|uuid',
                'request_key' => 'required|string|min:8|max:80',
                'brief' => ['required', Rule::in(array_keys(Roles::FIXTURES))],
                'model' => ['sometimes', 'string', Rule::exists('ai_models', 'model_key')],
                'project_id' => ['nullable', 'prohibited'],
                'budget_limit_minor' => 'nullable|integer|min:0|max:100000000',
            ], ['project_id.prohibited' => 'Use the project runs endpoint to start a project.']);
            $payload = ['brief' => $data['brief'], 'model' => $data['model'] ?? 'fixture-1', 'project_id' => null,
                'budget_limit_minor' => $data['budget_limit_minor'] ?? null];
            $conflict = DB::transaction(function () use ($request, $data, $payload, &$replay, &$run) {
                $brand = $this->destination($request);
                try {
                    $input = Roles::freeze($brand, $payload['brief'], $payload['model'], $payload['budget_limit_minor']);
                } catch (StepWait) {
                    throw ValidationException::withMessages(['model' => 'This model has no current price. Paid work is blocked.']);
                }
                try {
                    $run = Workflow::start($brand->id, Roles::WORKFLOW, $data['request_key'], $input, Studio::trace($request), $payload);
                } catch (DomainException) {
                    return true;
                }
                $replay = $run->trace_id !== Studio::trace($request);
                Studio::audit($request, 'run.start', $brand, $run->id, affected: $replay ? 0 : 1, result: $replay ? 'duplicate' : 'success');

                return false;
            }, 3);
            if ($conflict) {
                $this->conflict($request, 'run.start', null, 'idempotency_conflict', 'request_key', 'That request key was already used for a different request.');
            }

            return back();
        });
        if ($response instanceof RedirectResponse && ($request->header('X-Inertia') || ! $request->expectsJson())) {
            return $response;
        }
        $brand = Studio::current($request);

        return response()->json(['run' => Runs::detail(Runs::find($brand, $run->id), $brand), 'replayed' => $replay], 202);
    }

    public function status(Request $request, string $id): JsonResponse
    {
        [$brand, $run] = $this->run($request, $id);

        return response()->json(['run' => Runs::detail($run, $brand)]);
    }

    public function stop(Request $request, string $id): JsonResponse|RedirectResponse
    {
        $result = null;
        $this->audited($request, 'run.cancel', $id, function () use ($request, $id, &$result) {
            $data = $request->validate(['revision' => 'sometimes|integer|min:1', 'reason' => 'nullable|string|max:200']);
            [$brand, $run] = $this->run($request, $id);
            if (isset($data['revision']) && $data['revision'] !== (int) $run->revision) {
                $this->conflict($request, 'run.cancel', $run->id, 'stale_revision', 'revision', 'The run changed. Reload before cancelling.', ['current_revision' => (int) $run->revision]);
            }
            $active = in_array($run->state, Workflow::ACTIVE, true);
            $after = Workflow::cancel($run->id, $data['reason'] ?? 'owner cancelled');
            Studio::audit($request, 'run.cancel', $brand, $run->id, (int) $after->revision, $active ? 1 : 0, $active ? 'success' : 'duplicate');
            $result = Runs::detail($after, $brand);

            return back();
        });

        return $this->reply($request, ['run' => $result], 202);
    }

    /** The owner approves or declines exactly one paid attempt for the run's frozen route. */
    public function decide(Request $request, string $id): JsonResponse|RedirectResponse
    {
        $result = null;
        $this->audited($request, 'spend.decision', $id, function () use ($request, $id, &$result) {
            $data = $request->validate([
                'decision' => 'required|in:approve,decline',
                'node' => ['required', Rule::in(array_keys(Catalogue::ROLES))],
                'max_minor' => 'required_if:decision,approve|integer|min:1|max:100000000',
                'reason' => 'nullable|string|max:200',
            ]);
            $finished = DB::transaction(function () use ($request, $id, $data) {
                [$brand, $run] = $this->run($request, $id, true);
                if (! in_array($run->state, Workflow::ACTIVE, true)) {
                    return true;
                }
                if ($data['decision'] === 'approve') {
                    $grant = Spend::authorize($run, $data['node'], $data['max_minor'], $request->user()->id, Studio::trace($request));
                    $grant && Studio::audit($request, 'spend.approve', $brand, $run->id, $run->revision);
                } else {
                    Studio::audit($request, 'spend.decline', $brand, $run->id, $run->revision);
                }

                return false;
            }, 3);
            if ($finished) {
                $this->conflict($request, 'spend.'.$data['decision'], $id, 'run_finished', 'decision', 'This run has finished. Start a new run.');
            }
            [$brand, $run] = $this->run($request, $id);
            if ($data['decision'] === 'approve') {
                Workflow::resumeWaiting($brand->workspace_id, ['approval_required']);
            } else {
                Workflow::cancel($run->id, $data['reason'] ?? 'paid attempt declined');
            }
            $result = Runs::detail(Runs::find($brand, $id), $brand);

            return back();
        });

        return $this->reply($request, ['run' => $result]);
    }

    public function import(Request $request): JsonResponse|RedirectResponse
    {
        $brief = null;
        $this->audited($request, 'brief.import', null, function () use ($request, &$brief) {
            $data = $request->validate(['document' => 'required|string|max:'.Contracts::MAX_BYTES,
                'tool' => ['required', Rule::in(Briefs::TOOLS)]]);
            DB::transaction(function () use ($request, $data, &$brief) {
                $brand = $this->destination($request);
                $brief = Briefs::import($brand, $data['document'], $data['tool'], $request->user()->id, Studio::trace($request));
                Studio::audit($request, 'brief.import', $brand, $brief->id, affected: 1, result: $brief->state === 'accepted' ? 'success' : 'invalid');
            });

            return back();
        });
        $error = $brief->error ? json_decode($brief->error, true) : null;
        if ($error && ($request->header('X-Inertia') || ! $request->expectsJson())) {
            return back()->withErrors(['document' => "Brief rejected: {$error['code']} at {$error['field']}"]);
        }

        return $this->reply($request, ['brief' => ['id' => $brief->id, 'state' => $brief->state, 'error' => $error,
            'provenance' => json_decode($brief->provenance, true)]], $error ? 422 : 201);
    }

    /** Freeze spending, pause all work or allow paid generation. Each change is audited. */
    public function controls(Request $request): JsonResponse|RedirectResponse
    {
        $after = null;
        $this->audited($request, 'controls.update', null, function () use ($request, &$after) {
            $data = $request->validate(['spending_frozen' => 'sometimes|boolean', 'work_paused' => 'sometimes|boolean',
                'paid_enabled' => 'sometimes|boolean']);
            abort_if($data === [], 422, 'Nothing to change.');
            DB::transaction(function () use ($request, $data, &$after) {
                $brand = $this->destination($request);
                [$before, $after] = Spend::setControls($brand->workspace_id, $data);
                $names = ['spending_frozen' => ['spending.unfreeze', 'spending.freeze'], 'work_paused' => ['work.resume', 'work.pause'],
                    'paid_enabled' => ['paid.disable', 'paid.enable']];
                $revision = Spend::controls($brand->workspace_id)->revision;
                foreach ($names as $key => [$off, $on]) {
                    if (array_key_exists($key, $data)) {
                        $changed = $before[$key] !== $after[$key];
                        Studio::audit($request, $after[$key] ? $on : $off, $brand, $brand->workspace_id, $revision,
                            $changed ? 1 : 0, $changed ? 'success' : 'duplicate');
                    }
                }
            }, 3);
            $workspace = Studio::current($request)->workspace_id;
            ! $after['work_paused'] && Workflow::resumeWaiting($workspace, ['workspace_paused']);
            ! $after['spending_frozen'] && Workflow::resumeWaiting($workspace, ['spending_frozen']);
            $after['paid_enabled'] && Workflow::resumeWaiting($workspace, ['paid_disabled']);

            return back();
        });

        return $this->reply($request, ['controls' => $after]);
    }

    /** Only the owner sets or raises a ceiling. Each change appends a revision. */
    public function budget(Request $request): JsonResponse|RedirectResponse
    {
        $summary = null;
        $this->audited($request, 'budget.set', null, function () use ($request, &$summary) {
            $data = $request->validate(['scope' => 'sometimes|in:workspace,brand', 'cap' => ['required', 'string', 'regex:/^\d{1,9}(\.\d{1,2})?$/']],
                ['cap.regex' => 'Use an amount such as 5 or 5.00.']);
            DB::transaction(function () use ($request, $data) {
                $brand = $this->destination($request);
                $budget = Spend::setCap($brand, $data['scope'] ?? 'workspace', Spend::minor($data['cap']), $request->user()->id, Studio::trace($request));
                Studio::audit($request, 'budget.set', $brand, $budget->id, $budget->revision);
            }, 3);
            $brand = Studio::current($request);
            Workflow::resumeWaiting($brand->workspace_id, ['no_budget', 'budget']);
            $summary = Spend::summary($brand);

            return back();
        });

        return $this->reply($request, ['budget' => $summary]);
    }
}
