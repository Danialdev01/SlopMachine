<?php

namespace App\Http\Controllers;

use App\Services\Metrics;
use App\Services\Publishing\Destinations;
use App\Services\Publishing\EpisodeDelivery;
use App\Services\Studio;
use Illuminate\Http\Request;
use Symfony\Component\HttpKernel\Exception\HttpExceptionInterface;

class ScheduledDeliveryController extends Controller
{
    private function brand(Request $request): object
    {
        $brand = Studio::current($request);
        abort_unless($brand->id === $request->input('brand_id'), 404);

        return $brand;
    }

    public function update(Request $request, string $delivery)
    {
        $brand = $this->brand($request);
        $data = $request->validate(['action' => 'required|in:approve,simulate', 'digest' => 'required_if:action,approve|string|size:64']);
        if ($data['action'] === 'simulate') {
            $key = $request->header('Idempotency-Key');
            abort_unless(is_string($key) && strlen(trim($key)) >= 8 && strlen($key) <= 200, 422, 'Idempotency-Key required.');
        }
        try {
            $result = $data['action'] === 'approve' ? EpisodeDelivery::approve($brand, $delivery, $data['digest']) : EpisodeDelivery::simulate($brand, $delivery);
        } catch (HttpExceptionInterface $e) {
            Studio::audit($request, 'delivery.'.$data['action'], $brand, $delivery, affected: 0, result: $e->getStatusCode() === 409 ? 'conflict' : 'denied');
            throw $e;
        }
        Studio::audit($request, 'delivery.'.$data['action'], $brand, $delivery, result: $result['replayed'] ? 'duplicate' : 'success');

        return $result;
    }

    /** A signed callback from the local fixture provider. Duplicate and stale events change nothing. */
    public function callback(Request $request, string $delivery)
    {
        $brand = $this->brand($request);
        $data = $request->validate(['event' => 'required|array', 'signature' => 'required|string|size:64']);
        $result = EpisodeDelivery::callback($brand, $delivery, $data['event'], $data['signature']);
        Studio::audit($request, 'delivery.callback', $brand, $delivery, affected: $result['outcome'] === 'applied' ? 1 : 0,
            result: match ($result['outcome']) {
                'duplicate' => 'duplicate', 'stale' => 'conflict', default => 'success'
            });

        return $result;
    }

    public function download(Request $request, string $delivery)
    {
        $brand = Studio::current($request);
        $path = EpisodeDelivery::package($brand, $delivery);
        Studio::audit($request, 'delivery.export', $brand, $delivery);

        return response()->download($path, 'release-'.$delivery.'.zip', ['Cache-Control' => 'no-store, private'])->deleteFileAfterSend();
    }

    /** Record an owner report for an exported release, or a fixture report for a simulated one. */
    public function report(Request $request, string $delivery)
    {
        $brand = $this->brand($request);
        $source = $request->validate(['source' => 'required|in:'.implode(',', Metrics::DELIVERY_SOURCES)])['source'];
        try {
            $result = Metrics::recordDelivery($brand, $delivery, $request->except('brand_id', 'source'), $source, $request->user()->id, Studio::trace($request));
        } catch (HttpExceptionInterface $e) {
            Studio::audit($request, 'delivery.report', $brand, $delivery, affected: 0, result: $e->getStatusCode() === 409 ? 'conflict' : 'denied');
            throw $e;
        }
        Studio::audit($request, 'delivery.report', $brand, $result['id'], affected: $result['duplicate'] ? 0 : 1, result: $result['duplicate'] ? 'duplicate' : 'success');

        return response()->json($result, $result['duplicate'] ? 200 : 201);
    }

    public function attribution(Request $request)
    {
        return response()->json(Metrics::attribution($this->brand($request), Metrics::filters($request->only('revision', 'topic', 'destination', 'age'))));
    }

    /** Simulated and real readiness per platform, recorded separately. */
    public function readiness(Request $request)
    {
        return response()->json(Destinations::record($this->brand($request)));
    }
}
