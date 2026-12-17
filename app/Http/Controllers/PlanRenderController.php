<?php

namespace App\Http\Controllers;

use App\Services\PlanRenderer;
use App\Services\Studio;
use Illuminate\Http\Request;

final class PlanRenderController extends Controller
{
    private function brand(Request $request): object
    {
        $brand = Studio::current($request);
        abort_unless($request->input('brand_id', $request->isMethod('GET') ? $brand->id : null) === $brand->id, 404);

        return $brand;
    }

    public function preview(Request $request, string $id)
    {
        $brand = $this->brand($request);
        $data = $request->validate(['digest' => 'sometimes|string|size:64', 'topic' => 'required|string|max:80|not_regex:/[<>\x00-\x1f]/u', 'scope' => 'required|in:full,scene', 'scene' => 'sometimes|integer|min:0|max:89']);
        $key = $request->header('Idempotency-Key');
        abort_unless(is_string($key) && trim($key) !== '' && strlen($key) <= 200, 422, 'Idempotency-Key required.');
        $job = PlanRenderer::preview($brand, $id, $data, $key);

        return response()->json(['id' => $job->id, 'state' => $job->state], 202);
    }

    public function show(Request $request, string $job)
    {
        return PlanRenderer::status($this->brand($request), $job);
    }

    public function cancel(Request $request, string $job)
    {
        return PlanRenderer::status($this->brand($request), $job, true);
    }
}
