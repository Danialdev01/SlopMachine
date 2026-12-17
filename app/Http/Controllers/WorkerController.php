<?php

namespace App\Http\Controllers;

use App\Services\MediaLibrary;
use App\Services\RenderJobs;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Facades\URL;
use Illuminate\Support\Str;

final class WorkerController extends Controller
{
    private function verify(Request $request): array
    {
        $key = config('studio.worker_key');
        abort_unless(is_string($key) && strlen($key) >= 32, 503);
        $time = $request->header('X-Worker-Time', '');
        $nonce = $request->header('X-Worker-Nonce', '');
        abort_unless(ctype_digit($time) && abs(now()->timestamp - (int) $time) <= 60 && preg_match('/^[a-f0-9]{32}$/D', $nonce), 401);
        $body = $request->getContent();
        abort_if(strlen($body) > 16384, 413);
        $message = implode("\n", [$request->method(), $request->getRequestUri(), $time, $nonce, hash('sha256', $body)]);
        abort_unless(hash_equals(hash_hmac('sha256', $message, $key), $request->header('X-Worker-Signature', '')), 401);
        abort_unless(Cache::add('worker:'.$nonce, 1, 125), 409);
        if ($request->isMethod('GET')) {
            return [];
        }
        $data = json_decode($body, true, 16);
        abort_unless(is_array($data), 422);

        return $data;
    }

    private function report(object $job): array
    {
        $active = RenderJobs::active($job);
        $inputs = [];
        if ($active) {
            foreach (json_decode($job->manifest, true)['inputs'] as $asset) {
                $inputs[$asset] = URL::temporarySignedRoute('worker.input', now()->addSeconds(30), ['job' => $job->id, 'asset' => $asset]);
            }
        }

        return ['id' => $job->id, 'attempt' => $job->attempt, 'fence' => $job->fence, 'state' => ! $active && $job->state === 'running' ? 'expired' : $job->state,
            'lease_until' => $job->lease_until, 'inputs' => $inputs, 'result' => $job->result_id];
    }

    public function submit(Request $request)
    {
        return response()->json($this->report(RenderJobs::submit($this->verify($request))), 202);
    }

    public function status(Request $request, string $job)
    {
        $this->verify($request);
        $row = DB::table('render_jobs')->find($job);
        abort_unless($row, 404);

        return response()->json($this->report($row))->header('Cache-Control', 'private, no-store');
    }

    public function heartbeat(Request $request, string $job)
    {
        $data = $this->verify($request);

        return DB::transaction(function () use ($job, $data) {
            $row = DB::table('render_jobs')->lockForUpdate()->find($job);
            abort_unless($row && ($data['attempt'] ?? null) === $row->attempt && ($data['fence'] ?? null) === $row->fence && RenderJobs::active($row), 409);
            $until = min($row->deadline, now()->addSeconds(45)->toDateTimeString());
            DB::table('render_jobs')->where('id', $job)->update(['lease_until' => $until, 'updated_at' => now()]);

            return response()->json(['lease_until' => $until]);
        });
    }

    public function cancel(Request $request, string $job)
    {
        $data = $this->verify($request);
        abort_unless(is_string($data['attempt'] ?? null) && Str::isUuid($data['attempt']) && is_int($data['fence'] ?? null), 422);
        $changed = DB::table('render_jobs')->where('id', $job)->where('state', 'running')
            ->where('attempt', $data['attempt'])->where('fence', $data['fence'])->update(['state' => 'cancelled', 'updated_at' => now()]);
        abort_unless($changed, 409);

        return response()->noContent();
    }

    public function result(Request $request)
    {
        return response()->json(RenderJobs::finish($this->verify($request)));
    }

    public function input(string $job, string $asset)
    {
        $row = DB::table('render_jobs')->find($job);
        abort_unless($row, 404);
        $input = RenderJobs::input($row, $asset);

        return Storage::disk('local')->download(MediaLibrary::key($input), $asset, ['Cache-Control' => 'private, no-store']);
    }
}
