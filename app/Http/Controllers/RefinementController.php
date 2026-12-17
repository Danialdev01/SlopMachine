<?php

namespace App\Http\Controllers;

use App\Services\Studio;
use App\Services\Templates\Approval;
use App\Services\Templates\TemplateCovers;
use App\Services\Templates\TemplateRefinement;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Validation\Rule;

class RefinementController extends StudioController
{
    private function key(Request $request): string
    {
        $key = $request->header('Idempotency-Key');
        abort_unless(is_string($key) && strlen(trim($key)) >= 8 && strlen($key) <= 200, 422, 'Idempotency-Key required.');

        return $key;
    }

    public function open(Request $request, string $id): array
    {
        $request->validate(['brand_id' => 'required|uuid']);

        return TemplateRefinement::open($this->destination($request), $request->user()->id, $id);
    }

    public function propose(Request $request, string $id): JsonResponse
    {
        $data = $request->validate(['brand_id' => 'required|uuid', 'base_digest' => 'required|string|size:64', 'client_turn_id' => 'required|uuid',
            'message' => 'required_without:patch|prohibits:patch|string|max:500', 'patch' => 'required_without:message|array|max:24',
            'planner' => ['sometimes', Rule::in(TemplateRefinement::PLANNERS)]]);
        $result = TemplateRefinement::propose($this->destination($request), $request->user()->id, $id, $data);

        return $this->result($result);
    }

    public function accept(Request $request, string $id, string $turn): JsonResponse
    {
        $request->validate(['brand_id' => 'required|uuid']);
        $brand = $this->destination($request);
        $result = TemplateRefinement::accept($brand, $request->user()->id, $id, $turn, $this->key($request));
        if (isset($result['id']) && ! $result['replayed']) {
            Studio::audit($request, 'template.refine', $brand, $result['id'], $result['version']);
        }

        return $this->result($result);
    }

    public function discard(Request $request, string $id, string $turn): array
    {
        $request->validate(['brand_id' => 'required|uuid']);
        $this->key($request);

        return TemplateRefinement::discard($this->destination($request), $id, $turn);
    }

    public function samples(Request $request, string $id): array
    {
        return Approval::samples($this->destination($request), $id);
    }

    public function feedback(Request $request, string $id): array
    {
        $data = $request->validate(['brand_id' => 'required|uuid', 'job_id' => 'required|uuid', 'message' => 'required|string|max:500']);

        return Approval::feedback($this->destination($request), $request->user()->id, $id, $data['job_id'], $data['message'], $this->key($request));
    }

    public function cover(Request $request, string $id): array
    {
        $data = $request->validate(['brand_id' => 'required|uuid', 'timestamp_ms' => 'sometimes|integer|min:0|max:180000']);

        return TemplateCovers::select($this->destination($request), $request->user()->id, $id, $data['timestamp_ms'] ?? null, $this->key($request));
    }

    private function result(array $result): JsonResponse
    {
        return isset($result['conflict']) ? response()->json($result['conflict'], 409) : response()->json($result, $result['replayed'] ? 200 : 201);
    }
}
