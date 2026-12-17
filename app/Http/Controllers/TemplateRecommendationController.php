<?php

namespace App\Http\Controllers;

use App\Services\Learning;
use App\Services\Studio;
use App\Services\Templates\Recommendations;
use Illuminate\Http\Request;

/** PLAN2-31: evidence-backed recommendations in a template family's refinement history. */
final class TemplateRecommendationController extends StudioController
{
    public function overview(Request $request, string $family)
    {
        return response()->json(Learning::templateRecommendations($this->destination($request), $family));
    }

    public function propose(Request $request, string $family)
    {
        return $this->audited($request, 'template_recommendation.propose', $family, function () use ($request, $family) {
            $brand = $this->destination($request);
            $row = Recommendations::propose($brand, $request->user()->id, $family, $request->except('brand_id'), $this->key($request), Studio::trace($request));

            return $this->done($request, $brand, 'propose', $row, $row['replayed'] ? 200 : 201);
        });
    }

    public function assign(Request $request, string $recommendation)
    {
        return $this->audited($request, 'template_recommendation.assign', $recommendation, function () use ($request, $recommendation) {
            $brand = $this->destination($request);
            $row = Recommendations::assign($brand, $request->user()->id, $recommendation, $request->except('brand_id'), $this->key($request), Studio::trace($request));

            return $this->done($request, $brand, 'assign', $row);
        });
    }

    public function candidate(Request $request, string $recommendation)
    {
        return $this->audited($request, 'template_recommendation.candidate', $recommendation, function () use ($request, $recommendation) {
            $brand = $this->destination($request);
            $row = Recommendations::prepare($brand, $request->user()->id, $recommendation, $this->key($request));

            return $this->done($request, $brand, 'candidate', $row);
        });
    }

    public function testApproval(Request $request, string $recommendation)
    {
        return $this->audited($request, 'template_recommendation.test_approval', $recommendation, function () use ($request, $recommendation) {
            $brand = $this->destination($request);
            $row = Recommendations::approveTest($brand, $request->user()->id, $recommendation, $request->except('brand_id'), $this->key($request));

            return $this->done($request, $brand, 'test_approval', $row);
        });
    }

    public function decide(Request $request, string $recommendation)
    {
        return $this->audited($request, 'template_recommendation.decide', $recommendation, function () use ($request, $recommendation) {
            $brand = $this->destination($request);
            $row = Recommendations::decide($brand, $request->user()->id, $recommendation, $request->except('brand_id'), $this->key($request));

            return $this->done($request, $brand, $row['state'], $row);
        });
    }

    private function key(Request $request): string
    {
        $key = $request->header('Idempotency-Key');
        abort_unless(is_string($key) && strlen(trim($key)) >= 8 && strlen($key) <= 200, 422, 'Idempotency-Key required.');

        return $key;
    }

    private function done(Request $request, object $brand, string $action, array $row, int $status = 200)
    {
        Studio::audit($request, 'template_recommendation.'.$action, $brand, $row['id'], affected: $row['replayed'] ? 0 : 1, result: $row['replayed'] ? 'duplicate' : 'success');

        return response()->json($row, $status);
    }
}
