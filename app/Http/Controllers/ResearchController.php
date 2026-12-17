<?php

namespace App\Http\Controllers;

use App\Services\PlanTemplates;
use App\Services\ReferenceAnalysis;
use App\Services\ReferenceTemplates;
use App\Services\Research;
use App\Services\Studio;
use App\Services\Templates\Approval;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\Rule;

class ResearchController extends StudioController
{
    public function storeSource(Request $request)
    {
        return $this->audited($request, 'research.record', null, function () use ($request) {
            $request->validate(['brand_id' => 'required|uuid']);
            $brand = Studio::current($request);
            abort_unless($brand->id === $request->brand_id, 404);
            $id = Research::record($brand, $request->user()->id, $request->all());
            Studio::audit($request, 'research.record', $brand, $id);

            return $request->expectsJson() ? response()->json(['id' => $id], 201) : redirect('/research');
        });
    }

    public function revoke(Request $request, string $source)
    {
        return $this->audited($request, 'research.revoke', $source, fn () => DB::transaction(function () use ($request, $source) {
            $brand = $this->destination($request);
            $row = Research::scoped($brand)->lockForUpdate()->find($source);
            abort_unless($row, 404);
            Research::remove($row);
            Studio::audit($request, 'research.revoke', $brand, $source);

            return $request->expectsJson() ? response()->noContent() : redirect('/research');
        }));
    }

    private function done(Request $request, array $data, int $status = 201)
    {
        return $request->expectsJson() && ! $request->header('X-Inertia') ? response()->json($data, $status) : redirect('/research');
    }

    public function analyze(Request $request, string $source)
    {
        return $this->audited($request, 'research.analyze', $source, function () use ($request, $source) {
            $brand = $this->destination($request);
            $id = ReferenceAnalysis::analyze($brand, $request->user()->id, $source, $request->all());
            Studio::audit($request, 'research.analyze', $brand, $id);

            return $this->done($request, ['id' => $id]);
        });
    }

    public function template(Request $request, string $analysis)
    {
        return $this->audited($request, 'template.create', $analysis, function () use ($request, $analysis) {
            $brand = $this->destination($request);
            $result = DB::transaction(function () use ($brand, $request, $analysis) {
                $revision = ReferenceTemplates::create($brand, $request->user()->id, $analysis, $request->all());
                PlanTemplates::register($brand, $revision['id']);

                return $revision;
            });
            Studio::audit($request, 'template.create', $brand, $result['id'], $result['version'], result: $result['status'] === 'too_similar' ? 'held' : 'success');

            return $this->done($request, $result);
        });
    }

    public function review(Request $request, string $template)
    {
        return $this->audited($request, 'template.review', $template, function () use ($request, $template) {
            $brand = $this->destination($request);
            $row = ReferenceTemplates::review($brand, $request->user()->id, $template, $request->all());
            Studio::audit($request, 'template.review', $brand, $template, $row->version, result: $row->status);

            return $this->done($request, ['id' => $row->id, 'status' => $row->status], 200);
        });
    }

    public function approveProduction(Request $request, string $id)
    {
        $data = $request->validate(['brand_id' => 'required|uuid', 'job_id' => 'required|uuid', 'digest' => 'required|string|size:64', 'playback_reviewed' => 'accepted', 'confirm' => 'accepted']);
        $key = $request->header('Idempotency-Key');
        abort_unless(is_string($key) && strlen(trim($key)) >= 8 && strlen($key) <= 200, 422, 'Idempotency-Key required.');
        $brand = $this->destination($request);
        $result = Approval::approve($brand, $request->user()->id, $id, $data['job_id'], $data['digest'], $key);
        if (! $result['replayed']) {
            Studio::audit($request, 'template.approve', $brand, $id);
        }

        return response()->json($result);
    }

    public function launch(Request $request, string $template)
    {
        return $this->audited($request, 'template.launch', $template, function () use ($request, $template) {
            $data = $request->validate(['premise' => 'required|integer|between:0,2', 'budget_limit_minor' => 'required|integer|min:0|max:100000000',
                'audio' => ['sometimes', Rule::in(['no_dialogue', 'silent', 'voiceover'])]]);
            $brand = $this->destination($request);
            $result = ReferenceTemplates::launch($brand, $template, $data['premise'], $data['budget_limit_minor'], $data['audio'] ?? 'no_dialogue');
            abort_if(isset($result['conflict']), 409, 'This premise already started a project with different settings.');
            Studio::audit($request, 'template.launch', $brand, $result['project_id'], affected: $result['replayed'] ? 0 : 1, result: $result['replayed'] ? 'duplicate' : 'success');
            if ($request->header('X-Inertia')) {
                return redirect('/projects/'.$result['project_id']);
            }

            return $this->done($request, $result, $result['replayed'] ? 200 : 201);
        });
    }
}
