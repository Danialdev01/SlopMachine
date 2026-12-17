<?php

namespace App\Http\Controllers;

use App\Jobs\Analysis\ExtractScenes;
use App\Jobs\References\AnalyzeClone;
use App\Services\AI\AnalysisPrompt;
use App\Services\AI\Planners;
use App\Services\CloneEvidence;
use App\Services\ClonePlanner;
use App\Services\ReferenceAnalysis;
use App\Services\References\Catalog;
use App\Services\References\ReferenceDenied;
use App\Services\Research;
use App\Services\Studio;
use Illuminate\Database\UniqueConstraintViolationException;
use Illuminate\Http\Request;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Facades\Validator;
use Illuminate\Support\Str;
use Illuminate\Validation\ValidationException;
use Symfony\Component\HttpKernel\Exception\HttpException;

/**
 * POST /v1/clone accepts one permitted reference (JSON URL or multipart MP4) and returns 202 with a
 * status URL. Acceptance, the rights record, the first attempt and the queued job commit together.
 * GET returns stage, attempt, safe error code, available actions and the result link, so a client
 * resumes after a reload. Retry and cancel converge when repeated.
 */
class CloneController extends Controller
{
    /** Safe, distinct explanations. Never echo provider, filesystem or network detail. */
    public const ERRORS = [
        'credentials_unavailable' => 'Owner access or the selected planner sign-in is unavailable. Reconnect it, then retry.',
        'rights_expired' => 'Permission expired. Record renewed rights and submit again.',
        'rights_revoked' => 'Permission was revoked. Work stopped and private copies were removed.',
        'blocked_host' => 'This destination is not approved for retrieval. Upload an authorized MP4.',
        'unsupported_source' => 'This link cannot provide media. Upload an authorized MP4 or keep an attribution bookmark.',
        'remote_disabled' => 'Remote import is switched off. Upload an authorized MP4.',
        'source_unavailable' => 'The approved host did not return media. Retry later or upload a copy.',
        'processing_limit' => 'The video exceeds the 20 MiB, 60 second or 1080 × 1920 import limit.',
        'malformed_output' => 'The analysis did not match the measured evidence. Correct it and import again.',
        'planner_paused' => 'The selected planner cannot run now. Follow its remedy, then retry or import an analysis manually.',
        'output_language' => 'The speech is mixed, unsupported or uncertain. Choose English or Bahasa Melayu for the new video.',
        'interrupted' => 'Processing was interrupted. Retry continues from the saved request.',
    ];

    /** A failed request with one of these codes can be retried with its original intent. */
    public const RETRYABLE = ['credentials_unavailable', 'blocked_host', 'remote_disabled', 'source_unavailable', 'interrupted'];

    private function brand(Request $request): object
    {
        $brand = Studio::current($request);
        abort_unless($brand->id === $request->input('brand_id'), 404);

        return $brand;
    }

    private function rows(Request $request)
    {
        $brand = $this->brand($request);

        return DB::table('clone_requests')->where(['workspace_id' => $brand->workspace_id, 'brand_id' => $brand->id, 'user_id' => $request->user()->id]);
    }

    /** Rights are rechecked on every read: an expired or revoked record overrides the stored state. */
    public static function rightsCurrent(object $row): bool
    {
        $today = today()->toDateString();
        $permission = $row->permission_id ? DB::table('source_permissions')->where('brand_id', $row->brand_id)->find($row->permission_id) : null;
        if ($permission ? ($permission->revoked_at || $permission->expires_on <= $today) : (json_decode($row->intent, true)['expires_on'] ?? '') <= $today) {
            return false;
        }

        return ! $row->source_id || DB::table('research_sources')->where('brand_id', $row->brand_id)->where('id', $row->source_id)->where('expires_on', '>', $today)->exists();
    }

    public static function status(object $row, bool $detail = false): array
    {
        $intent = json_decode($row->intent, true);
        $state = $row->state;
        $evidence = null;
        $code = $row->error_code;
        if (! in_array($state, ['cancelled'], true) && ! self::rightsCurrent($row)) {
            [$state, $code] = ['expired', $code === 'rights_revoked' ? $code : 'rights_expired'];
        }
        $interrupted = in_array($state, ['queued', 'running'], true) && $row->next_attempt_at && $row->next_attempt_at < now()->toDateTimeString();
        $evidence = $row->evidence ? json_decode($row->evidence, true) : null;
        $actions = match ($state) {
            'queued', 'running' => $interrupted ? ['retry', 'cancel'] : ['cancel'],
            'needs_input' => [...($code === 'planner_paused' ? ['retry'] : []), ...(($evidence['language']['requires_choice'] ?? false) ? ['language'] : []), 'import', 'cancel'],
            'failed' => in_array($code, self::RETRYABLE, true) ? ['retry', 'cancel'] : ['cancel'],
            default => [],
        };
        $error = $interrupted ? 'interrupted' : $code;

        return ['id' => $row->id, 'status_url' => "/v1/clone/$row->id", 'state' => $state, 'stage' => $row->stage, 'attempt' => (int) $row->attempt,
            'title' => $intent['title'], 'platform' => $row->platform, 'kind' => $intent['kind'] ?? $row->platform, 'mode' => $row->mode,
            // A planner pause carries its own server-written remedy; a reset time only when the planner reported one.
            'error_code' => $error, 'error' => $error === 'planner_paused' && $row->error ? $row->error : (self::ERRORS[$error] ?? null),
            'resets_at' => $error === 'planner_paused' && $row->resets_at ? Carbon::parse($row->resets_at)->toIso8601String() : null,
            'repairs' => (int) ($row->repairs ?? 0), 'language' => $row->language,
            'notices' => $evidence ? ExtractScenes::notices($evidence, $row->language) : [],
            'actions' => $actions, 'result' => $state === 'succeeded' ? "/templates/$row->revision_id/refine" : null,
            'poll_after_ms' => in_array($state, ['queued', 'running'], true) ? 2000 : null,
            'evidence' => $detail && $state === 'needs_input' ? $evidence : null,
            'planner' => ['kind' => $row->planner_kind, 'profile_id' => $row->planner_profile_id], 'external' => $intent['permission']['allow_external_analysis'] ?? false,
            'created_at' => (string) $row->created_at];
    }

    public function index(Request $request)
    {
        return ['jobs' => $this->rows($request)->orderByDesc('created_at')->limit(30)->get()->map(fn ($r) => self::status($r)), 'profiles' => ClonePlanner::profiles($this->brand($request))];
    }

    public function show(Request $request, string $id)
    {
        return self::status($this->rows($request)->find($id) ?? abort(404), true);
    }

    public function media(Request $request, string $id)
    {
        $row = $this->rows($request)->find($id) ?? abort(404);
        abort_unless($row->source_id && $row->state === 'needs_input' && self::rightsCurrent($row), 404);
        ReferenceAnalysis::source($this->brand($request), $row->source_id);

        return response()->file(Storage::disk('local')->path("research/$row->source_id"), ['Content-Type' => 'video/mp4', 'Cache-Control' => 'private, no-store', 'X-Content-Type-Options' => 'nosniff']);
    }

    /** The owner-run analysis prompt (Claude Code or manual). Evidence is quoted data; no paths, URLs or secrets. */
    public function prompt(Request $request, string $id)
    {
        $brand = $this->brand($request);
        $row = $this->rows($request)->find($id) ?? abort(404);
        abort_unless($row->state === 'needs_input' && $row->evidence && self::rightsCurrent($row), 404);
        $capabilities = ClonePlanner::capabilities($brand, $row);

        return ['version' => AnalysisPrompt::VERSION, 'frame_access' => $capabilities['vision'],
            'prompt' => AnalysisPrompt::build(json_decode($row->evidence, true), $capabilities, $row->mode)];
    }

    /** Recursively key-sorted JSON so the same payload sent as JSON or multipart has one digest. */
    private static function canonical(array $data): string
    {
        $sort = function (array $value) use (&$sort): array {
            ksort($value);

            return array_map(fn ($v) => is_array($v) ? $sort($v) : (is_bool($v) ? (int) $v : (string) $v), $value);
        };

        return json_encode($sort($data), JSON_THROW_ON_ERROR);
    }

    public function store(Request $request)
    {
        $brand = $this->brand($request);
        $key = $request->header('Idempotency-Key');
        $data = Validator::make([...$request->all(), 'key' => $key], [
            'brand_id' => 'required|uuid', 'authorized' => 'accepted', 'key' => 'required|string|max:128',
            'url' => 'required_without:clip|prohibits:clip|string|max:1500', 'clip' => 'required_without:url|file|max:20480',
            'mode' => 'required|in:formula,reconstruction', 'style' => 'required|in:auto,faceless,flat_cartoon,generative', 'language' => 'required|in:auto,en,ms',
            'permission' => 'required|array:basis,evidence,expires_on,allow_external_analysis,uses', 'permission.basis' => 'required|in:owner,licensed',
            // Reconstruction keeps closer timing and elements, so it needs a documented basis and each allowed use recorded separately.
            'permission.evidence' => 'required_if:mode,reconstruction|required_if:permission.basis,licensed|nullable|string|min:10|max:400',
            'permission.uses' => 'required_if:mode,reconstruction|prohibited_unless:mode,reconstruction|array|min:1|max:5', 'permission.uses.*' => 'distinct|in:footage,likeness,voice,music,publication',
            'permission.expires_on' => 'required|date_format:Y-m-d|after:today', 'permission.allow_external_analysis' => 'required|boolean',
            'planner' => 'required|array:kind,profile_id', 'planner.kind' => 'required|in:'.implode(',', Planners::KINDS),
            'planner.profile_id' => 'required_unless:planner.kind,manual,local_fixture|nullable|uuid'])->validate();
        $clip = $data['clip'] ?? null;
        unset($data['clip'], $data['key']);
        $digest = hash('sha256', self::canonical([$data, $clip ? hash_file('sha256', $clip->getRealPath()) : null]));
        $replay = function () use ($request, $key, $digest) {
            $old = $this->rows($request)->where('request_key', $key)->first();
            abort_if($old && $old->digest !== $digest, 409, 'This Idempotency-Key was used with a different request.');

            return $old ? response()->json(self::status($old), 202) : null;
        };

        try {
            return DB::transaction(function () use ($request, $data, $clip, $key, $digest, $brand, $replay) {
                Studio::current($request, true);
                if ($previous = $replay()) {
                    return $previous;
                }
                try {
                    ClonePlanner::check($brand, $data);
                } catch (ValidationException $e) {
                    throw ReferenceDenied::because('credentials_unavailable', collect($e->errors())->flatten()->first(), [], null, 'planner');
                }
                // Recognition and the approval decision need no network. Nothing is fetched before acceptance.
                $reference = $clip ? Catalog::local($clip) : Catalog::detect($data['url']);
                if (! $clip) {
                    Catalog::resolve($reference);
                }
                $permission = $data['permission'];
                $intent = [...$data, 'url' => $clip ? null : $reference['canonical'], 'kind' => $reference['kind'], 'platform' => $reference['platform'],
                    'title' => $clip ? $reference['title'] : $reference['kind'].' reference', 'method' => 'upload', 'purpose' => 'analysis', 'authorized' => true,
                    'observed_on' => today()->toDateString(), 'expires_on' => $permission['expires_on'],
                    'provenance' => Str::limit($permission['basis'].' '.($permission['evidence'] ?? ''), 480)];
                $source = $clip ? Research::record($brand, $request->user()->id, [...$intent, 'clip' => $clip]) : null;
                $permissionId = (string) Str::uuid();
                DB::table('source_permissions')->insert(['id' => $permissionId, 'workspace_id' => $brand->workspace_id, 'brand_id' => $brand->id, 'user_id' => $request->user()->id,
                    'source_id' => $source, 'basis' => $permission['basis'], 'mode' => $data['mode'], 'uses' => json_encode(array_values($permission['uses'] ?? [])),
                    'evidence_ref' => $permission['evidence'] ?? null, 'allow_external_analysis' => (bool) $permission['allow_external_analysis'],
                    'provenance' => $intent['provenance'], 'expires_on' => $permission['expires_on'], 'created_at' => now(), 'updated_at' => now()]);
                $id = (string) Str::uuid();
                DB::table('clone_requests')->insert(['id' => $id, 'brand_id' => $brand->id, 'workspace_id' => $brand->workspace_id, 'user_id' => $request->user()->id,
                    'request_key' => $key, 'digest' => $digest, 'source_id' => $source, 'permission_id' => $permissionId, 'intent' => json_encode($intent, JSON_THROW_ON_ERROR),
                    'mode' => $data['mode'], 'style' => $data['style'], 'language' => $data['language'], 'planner_kind' => $data['planner']['kind'],
                    'planner_profile_id' => $data['planner']['profile_id'] ?? null, 'platform' => $reference['platform'],
                    'state' => 'queued', 'stage' => 'retrieve', 'attempt' => 1, 'next_attempt_at' => now()->addSeconds(AnalyzeClone::QUEUED_SECONDS), 'created_at' => now(), 'updated_at' => now()]);
                AnalyzeClone::enqueue($id, 1);
                Studio::audit($request, 'clone.create', $brand, $id);

                return response()->json(self::status(DB::table('clone_requests')->find($id)), 202);
            });
        } catch (UniqueConstraintViolationException) {
            // A concurrent submit with the same key committed first. Return its result or a conflict.
            return $replay() ?? abort(409);
        } catch (ReferenceDenied $e) {
            return response()->json($e->payload(), 422);
        } catch (HttpException $e) {
            // Recorded outside the rolled-back transaction so the conflict stays in the audit trail.
            if ($e->getStatusCode() === 409) {
                Studio::audit($request, 'clone.create', $brand, null, affected: 0, result: 'conflict');
            }
            throw $e;
        }
    }

    public function change(Request $request, string $id, string $action)
    {
        try {
            return DB::transaction(function () use ($request, $id, $action) {
                $brand = $this->brand($request);
                $row = $this->rows($request)->lockForUpdate()->find($id) ?? abort(404);
                $status = self::status($row, true);
                // Repeated requests converge on the state the first one produced.
                if (($action === 'cancel' && $row->state === 'cancelled') || ($action === 'retry' && $row->state === 'queued' && ! in_array('retry', $status['actions'], true))
                    || ($action === 'import' && $row->state === 'succeeded')) {
                    return $status;
                }
                abort_unless(in_array($action === 'transcript' ? 'import' : $action, $status['actions'], true), 409);
                if ($action === 'retry') {
                    AnalyzeClone::restart($row, 'retried');
                } elseif ($action === 'language') {
                    $language = Validator::make($request->all(), ['language' => 'required|in:en,ms'])->validate()['language'];
                    DB::table('clone_requests')->where('id', $id)->update(['language' => $language, 'updated_at' => now()]);
                    // An automatic planner waiting only for this choice continues with a new attempt.
                    if ($row->error_code === 'output_language') {
                        AnalyzeClone::restart(DB::table('clone_requests')->find($id), 'retried');
                    }
                } else {
                    $changes = match ($action) {
                        'cancel' => ['state' => 'cancelled', 'cancelled_at' => now(), 'evidence' => null, 'next_attempt_at' => null],
                        'transcript' => ['evidence' => json_encode(CloneEvidence::transcript($status['evidence'], $request->input('segments')), JSON_THROW_ON_ERROR)],
                        'import' => ['state' => 'succeeded', 'stage' => 'ready', 'error_code' => null, 'error' => null, 'resets_at' => null,
                            'revision_id' => ClonePlanner::register($brand, $row, $request->input('analysis')), 'evidence' => null],
                    };
                    DB::table('clone_requests')->where('id', $id)->update([...$changes, 'updated_at' => now()]);
                    if (isset($changes['state'])) {
                        DB::table('clone_attempts')->where(['request_id' => $id, 'attempt' => $row->attempt])
                            ->update(['state' => $changes['state'], 'lease_token' => null, 'finished_at' => now(), 'updated_at' => now()]);
                    }
                }
                Studio::audit($request, 'clone.'.$action, $brand, $id);

                return self::status(DB::table('clone_requests')->find($id), true);
            });
        } catch (ValidationException $e) {
            if ($action !== 'import' || $e instanceof ReferenceDenied) {
                throw $e;
            }

            return response()->json(['message' => $e->getMessage(), 'errors' => $e->errors(), 'code' => array_key_exists('language', $e->errors()) ? 'output_language' : 'malformed_output'], 422);
        }
    }
}
