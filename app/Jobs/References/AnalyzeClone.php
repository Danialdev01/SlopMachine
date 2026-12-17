<?php

namespace App\Jobs\References;

use App\Http\Controllers\CloneController;
use App\Jobs\Analysis\ExtractScenes;
use App\Services\AI\AnalysisContract;
use App\Services\AI\AnalysisPrompt;
use App\Services\AI\ManualCorrectionRequired;
use App\Services\AI\PlannerPaused;
use App\Services\AI\Planners;
use App\Services\ClonePlanner;
use App\Services\ReferenceAnalysis;
use App\Services\References\Catalog;
use App\Services\References\ReferenceDenied;
use App\Services\RemoteReference;
use App\Services\Research;
use Illuminate\Contracts\Queue\ShouldQueue;
use Illuminate\Foundation\Queue\Queueable;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Illuminate\Validation\ValidationException;
use Symfony\Component\HttpKernel\Exception\HttpException;
use Throwable;

/**
 * One clone attempt: Retrieve → Extract frames and audio → Transcribe (ExtractScenes), then either
 * needs_input for an owner-run import, or, for an automatic planner that is ready and allowed to
 * receive the evidence, Analyze (one schema repair at most) → Identify patterns → Build template →
 * Ready. A planner that cannot run pauses at needs_input with its remedy; no other profile is tried. A worker must claim the attempt's lease first. Every write is fenced by the
 * request's current attempt number and this worker's lease token, so an interrupted or replayed worker
 * cannot attach a source or evidence after recovery has started a new attempt.
 */
class AnalyzeClone implements ShouldQueue
{
    use Queueable;

    /** A running attempt that has not renewed its lease within this time is treated as interrupted. */
    public const LEASE_SECONDS = 90;

    /** A queued attempt not claimed within this time (lost notification, stopped worker) is recovered. */
    public const QUEUED_SECONDS = 600;

    /** Recovery stops after this many attempts and records a safe failure instead. */
    public const MAX_ATTEMPTS = 3;

    public int $timeout = 80;

    // Recovery creates a new attempt instead of the queue redelivering this one.
    public int $tries = 1;

    private ?string $token = null;

    public function __construct(public string $id, public int $attempt) {}

    /** Call inside the transaction that records the request or its new attempt. */
    public static function enqueue(string $id, int $attempt): void
    {
        DB::table('clone_attempts')->insert(['request_id' => $id, 'attempt' => $attempt, 'state' => 'queued', 'created_at' => now(), 'updated_at' => now()]);
        self::dispatch($id, $attempt)->onConnection('database')->onQueue('analysis')->beforeCommit();
    }

    /** Start a new attempt from the original intent. Call with the request row locked. */
    public static function restart(object $row, string $previous): void
    {
        DB::table('clone_attempts')->where(['request_id' => $row->id, 'attempt' => $row->attempt])
            ->update(['state' => $previous, 'lease_token' => null, 'finished_at' => now(), 'updated_at' => now()]);
        DB::table('clone_requests')->where('id', $row->id)->where('attempt', $row->attempt)->update([
            'state' => 'queued', 'stage' => $row->source_id ? 'extract' : 'retrieve', 'error' => null, 'error_code' => null, 'resets_at' => null,
            'attempt' => $row->attempt + 1, 'next_attempt_at' => now()->addSeconds(self::QUEUED_SECONDS), 'updated_at' => now()]);
        self::enqueue($row->id, $row->attempt + 1);
    }

    /** Lease-based recovery for interrupted workers and lost notifications. Returns the number recovered. */
    public static function recover(): int
    {
        $recovered = 0;
        $due = DB::table('clone_requests')->whereIn('state', ['queued', 'running'])->where('next_attempt_at', '<', now())->orderBy('next_attempt_at')->limit(50)->pluck('id');
        foreach ($due as $id) {
            $recovered += DB::transaction(function () use ($id) {
                $row = DB::table('clone_requests')->lockForUpdate()->whereIn('state', ['queued', 'running'])->where('next_attempt_at', '<', now())->find($id);
                if (! $row) {
                    return 0;
                }
                if ($row->attempt >= self::MAX_ATTEMPTS || ! CloneController::rightsCurrent($row)) {
                    $code = CloneController::rightsCurrent($row) ? 'interrupted' : 'rights_expired';
                    DB::table('clone_requests')->where('id', $id)->update(['state' => 'failed', 'error_code' => $code, 'next_attempt_at' => null, 'updated_at' => now()]);
                    DB::table('clone_attempts')->where(['request_id' => $id, 'attempt' => $row->attempt])
                        ->update(['state' => 'abandoned', 'lease_token' => null, 'error_code' => $code, 'finished_at' => now(), 'updated_at' => now()]);

                    return 0;
                }
                self::restart($row, 'abandoned');

                return 1;
            });
        }

        return $recovered;
    }

    private function active()
    {
        return DB::table('clone_requests')->where('id', $this->id)->where('attempt', $this->attempt)->whereIn('state', ['queued', 'running']);
    }

    /** Take the attempt's lease. False when another worker holds it, or the attempt is no longer current. */
    public function claim(): bool
    {
        return DB::transaction(function () {
            if (! $this->active()->lockForUpdate()->first()) {
                return false;
            }
            $token = Str::random(40);
            $taken = DB::table('clone_attempts')->where(['request_id' => $this->id, 'attempt' => $this->attempt])
                ->where(fn ($q) => $q->whereNull('lease_expires_at')->orWhere('lease_expires_at', '<', now()))
                ->whereIn('state', ['queued', 'running'])
                ->update(['lease_token' => $token, 'lease_expires_at' => now()->addSeconds(self::LEASE_SECONDS), 'state' => 'running', 'started_at' => now(), 'updated_at' => now()]);
            if (! $taken) {
                return false;
            }
            $this->token = $token;
            $this->active()->update(['state' => 'running', 'next_attempt_at' => now()->addSeconds(self::LEASE_SECONDS), 'updated_at' => now()]);

            return true;
        });
    }

    /** Fenced write. Rights are rechecked at each stage boundary. */
    public function transition(string $state, string $stage, array $extra = []): bool
    {
        return DB::transaction(function () use ($state, $stage, $extra) {
            $row = $this->active()->lockForUpdate()->first();
            $attempt = DB::table('clone_attempts')->where(['request_id' => $this->id, 'attempt' => $this->attempt]);
            if (! $row || ! $this->token || (clone $attempt)->value('lease_token') !== $this->token) {
                return false;
            }
            $requested = $state;
            if ($state === 'running' && ! CloneController::rightsCurrent($row)) {
                [$state, $extra] = ['failed', ['error_code' => 'rights_expired', 'evidence' => null]];
            }
            $running = $state === 'running';
            $this->active()->update(['state' => $state, 'stage' => $stage, 'updated_at' => now(), 'next_attempt_at' => $running ? now()->addSeconds(self::LEASE_SECONDS) : null, ...$extra]);
            $attempt->update(['state' => $state, 'updated_at' => now(), 'error_code' => $extra['error_code'] ?? null,
                ...($running ? ['lease_expires_at' => now()->addSeconds(self::LEASE_SECONDS)] : ['lease_token' => null, 'finished_at' => now()])]);

            // A rights failure converts the requested stage into a stop.
            return $state === $requested;
        });
    }

    public function handle(RemoteReference $remote): void
    {
        if (! $this->claim()) {
            return;
        }
        $row = $this->active()->first();
        $brand = DB::table('brands')->where('workspace_id', $row->workspace_id)->find($row->brand_id);
        $intent = json_decode($row->intent, true);
        try {
            if (! $brand || ! DB::table('workspace_members as m')->join('roles as r', 'r.id', '=', 'm.role_id')->where('m.workspace_id', $row->workspace_id)->where('m.user_id', $row->user_id)->where('r.name', 'owner')->exists()) {
                throw ReferenceDenied::because('credentials_unavailable', 'Owner access unavailable.', []);
            }
            if (! $row->source_id) {
                if (! $this->transition('running', 'retrieve')) {
                    return;
                }
                // Re-derive the fetch address from current configuration; an approval removed since submission stops here.
                $file = $remote->fetch(Catalog::resolve(Catalog::detect($intent['url'])));
                try {
                    $row->source_id = DB::transaction(function () use ($row, $brand, $intent, $file) {
                        if (! $this->active()->lockForUpdate()->whereNull('source_id')->first()
                            || DB::table('clone_attempts')->where(['request_id' => $this->id, 'attempt' => $this->attempt])->value('lease_token') !== $this->token) {
                            return null;
                        }
                        $id = Research::record($brand, $row->user_id, [...$intent, 'url' => null, 'clip' => new UploadedFile($file['path'], 'reference.mp4', 'video/mp4', null, true)]);
                        $this->active()->update(['source_id' => $id]);
                        DB::table('source_permissions')->where('id', $row->permission_id)->whereNull('source_id')->update(['source_id' => $id, 'updated_at' => now()]);

                        return $id;
                    });
                } finally {
                    @unlink($file['path']);
                }
                if (! $row->source_id) {
                    return;
                }
            }
            if (! $this->transition('running', 'extract')) {
                return;
            }
            $source = ReferenceAnalysis::source($brand, $row->source_id);
            $evidence = (new ExtractScenes($source))->handle();
            if (! $this->transition('running', 'transcribe')) {
                return;
            }
            // Only the current attempt, holding its lease, can attach evidence or a result.
            $this->analyze($brand, $this->active()->first() ?? $row, $evidence);
        } catch (ReferenceDenied $e) {
            $this->transition('failed', $this->active()->value('stage') ?? 'retrieve', ['error_code' => $e->reason, 'error' => mb_substr($e->getMessage(), 0, 240)]);
        } catch (ValidationException $e) {
            $code = array_key_exists('clip', $e->errors()) ? 'processing_limit' : (array_key_exists('source', $e->errors()) ? 'rights_expired' : 'source_unavailable');
            $this->transition('failed', $this->active()->value('stage') ?? 'retrieve', ['error_code' => $code, 'error' => mb_substr($e->getMessage(), 0, 240)]);
        } catch (Throwable $e) {
            report($e);
            $this->transition('failed', $this->active()->value('stage') ?? 'retrieve', ['error_code' => 'interrupted', 'error' => null]);
        }
    }

    private function analyze(object $brand, object $row, array $evidence): void
    {
        $json = json_encode($evidence, JSON_THROW_ON_ERROR);
        $wait = fn (array $extra = []) => $this->transition('needs_input', 'analyze', ['evidence' => $json, ...$extra]);
        $planner = Planners::for($row->planner_kind);
        if (! $planner->automatic()) {
            $wait();

            return;
        }
        if ($evidence['language']['requires_choice'] && $row->language === 'auto') {
            $wait(['error_code' => 'output_language']);

            return;
        }
        try {
            $profile = Planners::profile($brand, $row->planner_kind, $row->planner_profile_id);
        } catch (HttpException) {
            throw ReferenceDenied::because('credentials_unavailable', 'The selected planner profile is no longer available in this brand.', []);
        }
        $status = $planner->status($brand, $profile, Planners::TASK);
        $transfer = $row->planner_kind === 'local_fixture' || (json_decode($row->intent, true)['permission']['allow_external_analysis'] ?? false);
        if (! $status->runnable() || ! $transfer) {
            $wait(['error_code' => 'planner_paused', 'error' => mb_substr($status->label().'. '.$status->remedy, 0, 240),
                'resets_at' => $status->resetAt ? Carbon::parse($status->resetAt) : null]);

            return;
        }
        if (! $this->transition('running', 'analyze')) {
            return;
        }
        try {
            $result = AnalysisContract::accept(
                fn (?array $errors) => $planner->propose($profile, AnalysisPrompt::build($evidence, $status->capabilities, $row->mode, $errors)),
                $evidence, $status->capabilities);
        } catch (ManualCorrectionRequired) {
            $wait(['error_code' => 'malformed_output', 'repairs' => 1]);

            return;
        } catch (PlannerPaused $paused) {
            $wait(['error_code' => 'planner_paused', 'error' => mb_substr($paused->remedy, 0, 240), 'resets_at' => $paused->resetAt ? Carbon::parse($paused->resetAt) : null]);

            return;
        }
        if (! $this->transition('running', 'patterns', ['repairs' => $result['repairs']])) {
            return;
        }
        // Build template and attach the result atomically, only while this attempt still holds its lease.
        DB::transaction(function () use ($brand, $evidence, $result, $status) {
            $row = $this->active()->lockForUpdate()->first();
            $attempt = DB::table('clone_attempts')->where(['request_id' => $this->id, 'attempt' => $this->attempt]);
            if (! $row || (clone $attempt)->value('lease_token') !== $this->token || ! CloneController::rightsCurrent($row)) {
                return;
            }
            $revision = ClonePlanner::register($brand, $row, $result['analysis'], $evidence, $status->capabilities, $row->planner_kind);
            $this->active()->update(['state' => 'succeeded', 'stage' => 'ready', 'revision_id' => $revision, 'evidence' => null, 'error' => null,
                'error_code' => null, 'resets_at' => null, 'next_attempt_at' => null, 'updated_at' => now()]);
            $attempt->update(['state' => 'succeeded', 'lease_token' => null, 'finished_at' => now(), 'updated_at' => now()]);
        });
    }

    /** Called by the queue when the job dies (timeout or crash). Fenced by attempt number only. */
    public function failed(?Throwable $e): void
    {
        DB::transaction(function () {
            if ($this->active()->lockForUpdate()->update(['state' => 'failed', 'error_code' => 'interrupted', 'next_attempt_at' => null, 'updated_at' => now()])) {
                DB::table('clone_attempts')->where(['request_id' => $this->id, 'attempt' => $this->attempt])
                    ->update(['state' => 'failed', 'error_code' => 'interrupted', 'lease_token' => null, 'finished_at' => now(), 'updated_at' => now()]);
            }
        });
    }
}
