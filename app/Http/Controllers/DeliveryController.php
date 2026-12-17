<?php

namespace App\Http\Controllers;

use App\Providers\FakeYouTube\Server;
use App\Services\Accounts;
use App\Services\Publications;
use App\Services\Studio;
use App\Services\YouTube;
use App\Support\DeliveryError;
use App\Support\OutboundPaused;
use Illuminate\Http\Client\ConnectionException;
use Illuminate\Http\Request;
use Illuminate\Validation\ValidationException;
use Inertia\Inertia;

/** Phase 5: channel connections and release intents. Every mutation is scoped and audited. */
final class DeliveryController extends StudioController
{
    private function done(Request $request, array $data, string $to, int $status = 200)
    {
        return $request->expectsJson() && ! $request->header('X-Inertia') ? response()->json($data, $status) : redirect($to);
    }

    private function back(Request $request, string $publication, array $data, int $status = 200)
    {
        $project = Publications::scoped(Studio::current($request))->where('id', $publication)->value('project_id');

        return $this->done($request, $data, '/projects/'.$project.'?stage=delivery', $status);
    }

    public function connect(Request $request)
    {
        return $this->audited($request, 'account.connect', null, function () use ($request) {
            $data = $request->validate(['brand_id' => 'required|uuid', 'expected_channel' => ['nullable', 'regex:/^UC[A-Za-z0-9_-]{22}$/']]);
            $brand = $this->destination($request);
            $url = Accounts::start($request, $brand, $data['expected_channel'] ?? null);
            Studio::audit($request, 'account.connect', $brand, 'youtube');

            return $request->header('X-Inertia') ? Inertia::location($url) : ($request->expectsJson() ? response()->json(['url' => $url]) : redirect()->away($url));
        });
    }

    /** Browser half of the fake authorization server. Absent unless the fake driver is selected. */
    public function fakeAuthorize(Request $request)
    {
        abort_unless(YouTube::fake(), 404);
        $q = $request->validate(['client_id' => 'required|string', 'redirect_uri' => 'required|url', 'state' => 'required|string|max:100',
            'code_challenge' => 'required|string', 'code_challenge_method' => 'required|string', 'response_type' => 'required|in:code']);
        abort_unless($q['redirect_uri'] === route('youtube.callback'), 400);
        if ($request->query('deny')) {
            return redirect($q['redirect_uri'].'?'.http_build_query(['error' => 'access_denied', 'state' => $q['state']]));
        }
        $code = Server::issueCode($q['code_challenge'], $q['code_challenge_method'], $q['redirect_uri'], $q['client_id']);

        return redirect($q['redirect_uri'].'?'.http_build_query(['code' => $code, 'state' => $q['state'], 'scope' => implode(' ', config('studio.publishing.youtube.scopes'))]));
    }

    public function callback(Request $request)
    {
        return $this->audited($request, 'account.callback', null, function () use ($request) {
            $q = $request->validate(['state' => 'required|string|max:100', 'code' => 'nullable|string|max:512', 'error' => 'nullable|string|max:100']);
            $brand = Studio::current($request);
            try {
                $id = Accounts::callback($request, $brand, $q['state'], $q['code'] ?? null, $q['error'] ?? null);
            } catch (DeliveryError|ConnectionException|OutboundPaused $e) {
                throw ValidationException::withMessages(['platform' => 'Google refused the authorization ('.($e instanceof DeliveryError ? $e->reason : 'unavailable').'). Nothing was connected.']);
            }
            Studio::audit($request, 'account.identity', $brand, $id);

            return redirect('/accounts');
        });
    }

    public function bind(Request $request, string $connection)
    {
        return $this->audited($request, 'account.bind', $connection, function () use ($request, $connection) {
            $data = $request->validate(['brand_id' => 'required|uuid', 'channel_id' => 'required|string|max:64']);
            $brand = $this->destination($request);
            $account = Accounts::confirm($brand, $connection, $data['channel_id'], $request->user()->id);
            Studio::audit($request, 'account.bind', $brand, $account);

            return $this->done($request, ['account_id' => $account], '/accounts');
        });
    }

    public function disconnect(Request $request, string $account)
    {
        return $this->audited($request, 'account.disconnect', $account, function () use ($request, $account) {
            $brand = $this->destination($request);
            $result = Accounts::disconnect($brand, $account);
            Studio::audit($request, 'account.disconnect', $brand, $account, affected: $result['held']);

            return $this->done($request, $result, '/accounts');
        });
    }

    public function plan(Request $request, string $project)
    {
        return $this->audited($request, 'release.create', $project, function () use ($request, $project) {
            $brand = $this->destination($request);
            $result = Publications::create($brand, $project, $request->all(), $request->user()->id, Studio::trace($request));
            Studio::audit($request, 'release.create', $brand, $result['id'], 1, $result['replayed'] ? 0 : 1, $result['replayed'] ? 'duplicate' : 'success');

            return $this->done($request, $result, '/projects/'.$project.'?stage=delivery', $result['replayed'] ? 200 : 201);
        });
    }

    public function revise(Request $request, string $publication)
    {
        return $this->audited($request, 'release.edit', $publication, function () use ($request, $publication) {
            $brand = $this->destination($request);
            $revision = Publications::edit($brand, $publication, $request->all());
            Studio::audit($request, 'release.edit', $brand, $publication, $revision);

            return $this->back($request, $publication, ['metadata_revision' => $revision]);
        });
    }

    public function approve(Request $request, string $publication)
    {
        return $this->audited($request, 'release.approve', $publication, function () use ($request, $publication) {
            $brand = $this->destination($request);
            $row = Publications::approve($brand, $publication, $request->all(), $request->user()->id);
            Studio::audit($request, 'release.approve', $brand, $publication, $row->metadata_revision);

            return $this->back($request, $publication, ['state' => $row->state, 'approval_expires_at' => $row->approval_expires_at]);
        });
    }

    public function cancel(Request $request, string $publication)
    {
        return $this->audited($request, 'release.cancel', $publication, function () use ($request, $publication) {
            $brand = $this->destination($request);
            $row = Publications::cancel($brand, $publication);
            Studio::audit($request, 'release.cancel', $brand, $publication, $row->metadata_revision);

            return $this->back($request, $publication, ['state' => 'cancelled']);
        });
    }

    public function package(Request $request, string $publication)
    {
        return $this->audited($request, 'release.handoff', $publication, function () use ($request, $publication) {
            $brand = Studio::current($request);
            $result = Publications::package($brand, $publication);
            if (isset($result['invalid'])) {
                abort(409, $result['invalid'].'. Approve the current package again.');
            }
            Studio::audit($request, 'release.handoff', $brand, $publication, affected: $result['first'] ? 1 : 0, result: $result['first'] ? 'success' : 'duplicate');

            $response = response()->download($result['path'], $result['name'], ['X-Content-Type-Options' => 'nosniff'])->deleteFileAfterSend();
            $response->setPrivate();
            $response->headers->addCacheControlDirective('no-store');

            return $response;
        });
    }

    public function record(Request $request, string $publication)
    {
        return $this->audited($request, 'release.confirm', $publication, function () use ($request, $publication) {
            $brand = $this->destination($request);
            $row = Publications::confirm($brand, $publication, $request->all());
            Studio::audit($request, 'release.confirm', $brand, $publication, $row->metadata_revision);

            return $this->back($request, $publication, ['state' => $row->state]);
        });
    }

    public function submit(Request $request, string $publication)
    {
        return $this->audited($request, 'release.submit', $publication, function () use ($request, $publication) {
            $brand = $this->destination($request);
            $result = Publications::submit($brand, $publication, Studio::trace($request));
            if (isset($result['invalid'])) {
                abort(409, $result['invalid'].'. Approve the current release again.');
            }
            $replayed = $result['replayed'] ?? false;
            Studio::audit($request, 'release.submit', $brand, $publication, affected: $replayed ? 0 : 1,
                result: $replayed ? 'duplicate' : (isset($result['error']) ? 'failed' : 'success'));

            return $this->back($request, $publication, $result, $replayed ? 200 : 202);
        });
    }

    public function reconcile(Request $request, string $publication)
    {
        return $this->audited($request, 'release.reconcile', $publication, function () use ($request, $publication) {
            $brand = $this->destination($request);
            $result = Publications::reconcile($brand, $publication);
            Studio::audit($request, 'release.reconcile', $brand, $publication, affected: $result['changed'] ? 1 : 0, result: $result['changed'] ? 'success' : 'duplicate');

            return $this->back($request, $publication, $result);
        });
    }
}
