<?php

namespace App\Http\Controllers;

use App\Services\Learning;
use App\Services\Metrics;
use App\Services\Studio;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;

/** Phases 6 and 7: metric reports, collection, deletion, experiments and strategy decisions. */
final class LearningController extends StudioController
{
    private function done(Request $request, array $data, int $status = 200)
    {
        return $request->expectsJson() && ! $request->header('X-Inertia') ? response()->json($data, $status) : redirect('/analytics');
    }

    public function history(Request $request, string $family)
    {
        return response()->json(Learning::familyHistory($this->destination($request), $family));
    }

    public function report(Request $request, string $publication)
    {
        return $this->audited($request, 'metrics.report', $publication, function () use ($request, $publication) {
            $brand = $this->destination($request);
            $result = Metrics::record($brand, $publication, $request->except('brand_id'), 'owner_reported', $request->user()->id, Studio::trace($request));
            Studio::audit($request, 'metrics.report', $brand, $result['id'], affected: $result['duplicate'] ? 0 : 1, result: $result['duplicate'] ? 'duplicate' : 'success');

            return $this->done($request, $result, $result['duplicate'] ? 200 : 201);
        });
    }

    public function collect(Request $request)
    {
        return $this->audited($request, 'metrics.collect', null, function () use ($request) {
            $request->validate(['brand_id' => 'required|uuid']);
            $brand = $this->destination($request);
            $summary = Metrics::collect($brand, true, Studio::trace($request));
            Studio::audit($request, 'metrics.collect', $brand, affected: $summary['requests']);

            return $this->done($request, $summary);
        });
    }

    public function purge(Request $request, string $publication)
    {
        return $this->audited($request, 'metrics.delete', $publication, function () use ($request, $publication) {
            $request->validate(['brand_id' => 'required|uuid']);
            $brand = $this->destination($request);
            $result = Metrics::purge($brand, $publication);
            Studio::audit($request, 'metrics.delete', $brand, $publication, affected: $result['reports']);

            return $this->done($request, $result);
        });
    }

    public function register(Request $request, ?string $experiment = null)
    {
        return $this->audited($request, $experiment ? 'experiment.revise' : 'experiment.register', $experiment, function () use ($request, $experiment) {
            $brand = $this->destination($request);
            $row = Learning::register($brand, $request->except('brand_id'), $request->user()->id, Studio::trace($request), $experiment);
            Studio::audit($request, $experiment ? 'experiment.revise' : 'experiment.register', $brand, $row->id, $row->revision);

            return $this->done($request, ['id' => $row->id, 'revision' => $row->revision, 'frozen_digest' => $row->frozen_digest], 201);
        });
    }

    public function stop(Request $request, string $experiment)
    {
        return $this->audited($request, 'experiment.stop', $experiment, function () use ($request, $experiment) {
            $data = $request->validate(['brand_id' => 'required|uuid', 'reason' => 'required|string|max:200']);
            $brand = $this->destination($request);
            $row = Learning::stop($brand, $experiment, $data['reason']);
            Studio::audit($request, 'experiment.stop', $brand, $experiment, $row->revision);

            return $this->done($request, ['state' => $row->state]);
        });
    }

    public function assign(Request $request, string $experiment)
    {
        return $this->audited($request, 'experiment.assign', $experiment, function () use ($request, $experiment) {
            $data = $request->validate(['brand_id' => 'required|uuid', 'project_id' => 'required|uuid']);
            $brand = $this->destination($request);
            $result = Learning::assign($brand, $experiment, $data['project_id'], $request->user()->id, Studio::trace($request));
            $a = $result['assignment'];
            Studio::audit($request, 'experiment.assign', $brand, $a->id, $a->pair, $result['replayed'] ? 0 : 1, $result['replayed'] ? 'duplicate' : 'success');

            return $this->done($request, ['id' => $a->id, 'pair' => $a->pair, 'variant' => $a->variant, 'replayed' => $result['replayed']], $result['replayed'] ? 200 : 201);
        });
    }

    public function withdraw(Request $request, string $assignment)
    {
        return $this->audited($request, 'experiment.withdraw', $assignment, function () use ($request, $assignment) {
            $data = $request->validate(['brand_id' => 'required|uuid', 'reason' => 'required|string|min:3|max:200']);
            $brand = $this->destination($request);
            $row = Learning::withdraw($brand, $assignment, $data['reason']);
            Studio::audit($request, 'experiment.withdraw', $brand, $assignment, $row->pair);

            return $this->done($request, ['state' => $row->state]);
        });
    }

    public function recommend(Request $request, string $experiment)
    {
        return $this->audited($request, 'recommendation.create', $experiment, function () use ($request, $experiment) {
            $brand = $this->destination($request);
            $row = Learning::recommend($brand, $experiment, $request->except('brand_id'), $request->user()->id, Studio::trace($request));
            Studio::audit($request, 'recommendation.create', $brand, $row->id);

            return $this->done($request, ['id' => $row->id, 'confidence' => $row->confidence, 'rollback_version_id' => $row->rollback_version_id], 201);
        });
    }

    public function decide(Request $request, string $recommendation)
    {
        return $this->audited($request, 'recommendation.decide', $recommendation, function () use ($request, $recommendation) {
            $brand = $this->destination($request);
            $row = Learning::decide($brand, $recommendation, $request->except('brand_id'), $request->user()->id, Studio::trace($request));
            $version = $row->strategy_version_id ? DB::table('strategy_versions')->find($row->strategy_version_id) : null;
            Studio::audit($request, 'recommendation.'.$row->state, $brand, $recommendation, $version?->version);

            return $this->done($request, ['state' => $row->state, 'strategy_version' => $version?->version]);
        });
    }

    public function restore(Request $request, string $version)
    {
        return $this->audited($request, 'strategy.restore', $version, function () use ($request, $version) {
            $request->validate(['brand_id' => 'required|uuid']);
            $brand = $this->destination($request);
            $row = Learning::restore($brand, $version, $request->user()->id, Studio::trace($request));
            Studio::audit($request, 'strategy.restore', $brand, $row->id, $row->version);

            return $this->done($request, ['id' => $row->id, 'version' => $row->version], 201);
        });
    }
}
