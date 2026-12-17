<?php

namespace App\Http\Controllers;

use App\Services\Studio;
use App\Services\Templates\Families;
use App\Services\Templates\Library;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

/**
 * Template families (PLAN2-09/12). {id} is an exact reference_templates revision UUID; its family is
 * resolved server-side and scoped to the active workspace and brand (foreign or revoked: 404).
 * Restore and duplicate create versions, so they require an Idempotency-Key.
 */
class TemplateController extends StudioController
{
    private function key(Request $request): string
    {
        $key = $request->header('Idempotency-Key');
        abort_unless(is_string($key) && strlen(trim($key)) >= 8 && strlen($key) <= 200, 422, 'Idempotency-Key required.');

        return $key;
    }

    public function library(Request $request): JsonResponse
    {
        return response()->json(Library::page($this->destination($request), Library::filters($request->query())));
    }

    public function history(Request $request, string $id): JsonResponse
    {
        return response()->json(Families::history($this->destination($request), $id));
    }

    public function diff(Request $request, string $id): JsonResponse
    {
        $data = $request->validate(['against' => 'required|uuid']);

        return response()->json(Families::diff($this->destination($request), $data['against'], $id));
    }

    public function restore(Request $request, string $id): JsonResponse
    {
        return $this->audited($request, 'template.restore', $id, function () use ($request, $id) {
            $key = $this->key($request);
            $data = $request->validate(['brand_id' => 'required|uuid', 'base_id' => 'required|uuid']);
            $brand = $this->destination($request);
            $result = Families::restore($brand, $request->user()->id, $id, $data['base_id'], $key);
            if (isset($result['conflict'])) {
                Studio::audit($request, 'template.restore', $brand, $id, affected: 0, result: 'conflict');

                return response()->json($result['conflict'], 409);
            }
            Studio::audit($request, 'template.restore', $brand, $result['id'], $result['version'], affected: $result['replayed'] ? 0 : 1, result: $result['replayed'] ? 'duplicate' : 'success');

            return response()->json($result, $result['replayed'] ? 200 : 201);
        });
    }

    public function duplicate(Request $request, string $id): JsonResponse
    {
        return $this->audited($request, 'template.duplicate', $id, function () use ($request, $id) {
            $key = $this->key($request);
            $data = $request->validate(['brand_id' => 'required|uuid', 'name' => 'nullable|string|min:2|max:120']);
            $brand = $this->destination($request);
            $result = Families::duplicate($brand, $request->user()->id, $id, $data['name'] ?? null, $key);
            Studio::audit($request, 'template.duplicate', $brand, $result['id'], 1, affected: $result['replayed'] ? 0 : 1, result: $result['replayed'] ? 'duplicate' : 'success');

            return response()->json($result, $result['replayed'] ? 200 : 201);
        });
    }

    public function archiveFamily(Request $request, string $id): JsonResponse
    {
        return $this->audited($request, 'template.archive', $id, function () use ($request, $id) {
            $request->validate(['brand_id' => 'required|uuid']);
            $brand = $this->destination($request);
            $result = Families::archive($brand, $id);
            Studio::audit($request, 'template.archive', $brand, $id, affected: $result['replayed'] ? 0 : 1, result: $result['replayed'] ? 'duplicate' : 'success');

            return response()->json($result);
        });
    }
}
