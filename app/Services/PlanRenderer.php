<?php

namespace App\Services;

use App\Jobs\Rendering\RenderTemplatePreview;
use App\Services\External\ElevenLabs;
use App\Services\External\Modal;
use App\Services\External\Services;
use App\Services\Rendering\HyperFrames;
use App\Services\Rendering\Narration;
use App\Services\Templates\Scripts;
use App\Support\ServiceFailed;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\File;
use Illuminate\Support\Facades\Log;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Str;
use Symfony\Component\HttpKernel\Exception\HttpException;
use Symfony\Component\Process\Exception\ProcessTimedOutException;
use Symfony\Component\Process\Process;

final class PlanRenderer
{
    /** Refusals that certainly did no outside work, so the same production may be tried again. */
    private const RETRYABLE = ['elevenlabs_blocked', 'elevenlabs_cap', 'elevenlabs_busy', 'elevenlabs_key', 'elevenlabs_credits', 'elevenlabs_voice',
        'modal_blocked', 'modal_cap', 'modal_busy', 'modal_key', 'modal_build', 'modal_missing', 'modal_address'];

    private static function table(object $brand)
    {
        return DB::table('plan_render_attempts')->where('brand_id', $brand->id)->where('workspace_id', $brand->workspace_id);
    }

    private static function lookup(object $brand, string $job): object
    {
        $row = self::table($brand)->find($job);
        abort_unless($row, 404);
        PlanTemplates::read($brand, $row->revision_id);

        return $row;
    }

    public static function status(object $brand, string $job, bool $cancel = false): array
    {
        $row = self::lookup($brand, $job);
        abort_if($row->scope === 'master', 404);
        $active = self::table($brand)->where('id', $job)->whereIn('state', ['queued', 'running']);
        if ($cancel) {
            $active->update(['state' => 'cancelled', 'fence' => (string) Str::uuid(), 'updated_at' => now()]);
        } elseif ($row->state === 'running') {
            $active->where('lease_until', '<', now())->update(['state' => 'failed', 'error' => 'lease_expired', 'updated_at' => now()]);
        }
        $row = self::lookup($brand, $job);
        $manifest = json_decode($row->manifest, true, 512, JSON_THROW_ON_ERROR);
        $report = json_decode($row->report ?? '{}', true, 512, JSON_THROW_ON_ERROR);

        return array_intersect_key((array) $row, array_flip(['id', 'state', 'asset_id', 'cover_id', 'error', 'scope'])) + ['topic' => $manifest['topic'], 'digest' => $manifest['digest'], 'qa' => $row->state === 'succeeded' && ($report['qa'] ?? false) === true,
            'runner' => $row->runner, 'message' => $row->state === 'failed' ? ($report['message'] ?? null) : null]
            + Narration::summary($manifest, $row->state === 'succeeded' ? $report : null, $row->state);
    }

    public static function preview(object $brand, string $revision, array $input, string $key): object
    {
        $template = PlanTemplates::read($brand, $revision);
        $spec = $template['spec'];
        abort_if(isset($input['digest']) && $input['digest'] !== $template['digest'], 409);
        $script = Scripts::draft($spec, $input['topic']);
        $scenes = Storyboards::renderClips($script['scenes']);
        if ($input['scope'] === 'scene') {
            $index = (int) ($input['scene'] ?? 0);
            abort_unless(isset($scenes[$index]), 422, 'Unknown scene.');
            $scenes = [$scenes[$index]];
        }

        return self::create($brand, $template, $input['topic'], $scenes, $key, $input['scope'], $input);
    }

    public static function produce(object $brand, string $revision, string $topic, array $scenes, string $key): array
    {
        $template = PlanTemplates::producible($brand, $revision);

        $row = self::create($brand, $template, $topic, $scenes, $key, 'master', []);
        if ($row->state === 'failed' && in_array($row->error, self::RETRYABLE, true)) {
            self::table($brand)->where('id', $row->id)->where('state', 'failed')->update(['state' => 'queued', 'fence' => (string) Str::uuid(),
                'runner' => self::runner($brand), 'error' => null, 'report' => null, 'updated_at' => now()]);
        }
        self::run($row->id);
        $row = self::lookup($brand, $row->id);
        if ($row->state === 'failed' && ($message = json_decode($row->report ?? '{}', true)['message'] ?? null)) {
            throw new ServiceFailed($row->error, $message);
        }

        return self::result($brand, $revision, $row->id, 'master');
    }

    /** Modal runs the render when it is switched on and connected for this brand. Otherwise this server does. */
    private static function runner(object $brand): string
    {
        return config('studio.modal.enabled') && Services::connection($brand, 'modal') ? 'modal' : 'local';
    }

    private static function create(object $brand, array $template, string $topic, array $scenes, string $key, string $scope, array $input): object
    {
        $runner = self::runner($brand);
        abort_unless($runner === 'modal' || config('hyperframes.enabled'), 503, 'HyperFrames is disabled.');
        abort_if($template['stage'] === 'archived', 409);
        abort_unless(trim($key) !== '' && strlen($key) <= 200, 422);
        $manifest = HyperFrames::manifest($template, $topic, $scenes, $scope, $input);
        $encoded = json_encode($manifest, JSON_THROW_ON_ERROR);
        $requestKey = hash('sha256', ($scope === 'master' ? 'master' : 'preview').':'.$key);
        $narrator = null;
        if (! self::table($brand)->where('request_key', $requestKey)->exists()) {
            // Decide the voice and the renderer now, so a blocked service is reported before anything is queued.
            foreach (array_keys(array_filter(['elevenlabs' => $manifest['voice'] === 'licensed', 'modal' => $runner === 'modal'])) as $service) {
                if ($reason = Services::blocked($brand, $service)) {
                    throw $scope === 'master' ? new ServiceFailed($service.'_blocked', $reason) : new HttpException(409, $reason);
                }
            }
            $narrator = $manifest['voice'] === 'licensed' ? ElevenLabs::narrator($brand) : null;
        }

        return DB::transaction(function () use ($brand, $template, $manifest, $encoded, $scope, $requestKey, $narrator, $runner) {
            DB::table('brands')->where('id', $brand->id)->lockForUpdate()->first();
            $existing = self::table($brand)->where('request_key', $requestKey)->first();
            if ($existing) {
                // Planned narration reuse depends on the cache at submission, so it is not part of the request identity.
                $stored = json_decode($existing->manifest, true);
                unset($stored['reuse'], $stored['narrator']);
                $wanted = json_decode($encoded, true);
                if (($stored['build'] ?? null) !== HyperFrames::BUILD && in_array($stored['build'] ?? null, HyperFrames::BUILDS, true)) {
                    // An older renderer's job for the same request is still the same request.
                    foreach (['build', 'mix', 'assets', 'voice', 'visuals'] as $field) {
                        unset($stored[$field], $wanted[$field]);
                    }
                }
                abort_unless($existing->revision_id === $template['id'] && $stored === $wanted, 409, 'Request key already used.');

                return $existing;
            }
            if ($narrator) {
                $encoded = json_encode($manifest + compact('narrator'), JSON_THROW_ON_ERROR);
            } elseif ($scope !== 'master' && ($reuse = Narration::plan($brand, $manifest))) {
                $encoded = json_encode($manifest + ['reuse' => $reuse], JSON_THROW_ON_ERROR);
            }
            $id = (string) Str::uuid();
            DB::table('plan_render_attempts')->insert(['id' => $id, 'workspace_id' => $brand->workspace_id, 'brand_id' => $brand->id, 'revision_id' => $template['id'], 'request_key' => $requestKey, 'scope' => $scope, 'manifest' => $encoded, 'fence' => (string) Str::uuid(), 'runner' => $runner, 'state' => 'queued', 'created_at' => now(), 'updated_at' => now()]);
            if ($scope !== 'master') {
                RenderTemplatePreview::dispatch($id)->afterCommit();
            }

            return self::lookup($brand, $id);
        });
    }

    public static function sample(object $brand, string $revision, string $job): array
    {
        return self::result($brand, $revision, $job, 'full');
    }

    private static function result(object $brand, string $revision, string $job, string $scope): array
    {
        $row = self::lookup($brand, $job);
        abort_unless($row->revision_id === $revision && $row->scope === $scope && $row->state === 'succeeded', 409, 'A completed render of this revision is required.');
        $report = json_decode($row->report, true, 512, JSON_THROW_ON_ERROR);
        abort_unless($report['qa'] === true && $report['fence'] === $row->fence && $report['digest'] === PlanTemplates::read($brand, $revision)['digest'], 409);
        foreach (['video' => $row->asset_id, 'cover' => $row->cover_id] as $type => $asset) {
            abort_unless(hash_equals($report[$type], hash_file('sha256', PlanAssets::path($brand, $asset))), 409, 'Media integrity check failed.');
        }

        return ['asset_id' => $row->asset_id, 'cover_id' => $row->cover_id, 'qa' => true, 'digest' => $report['digest'], 'report' => $report];
    }

    public static function frame(object $brand, string $revision, string $job, int $ms): string
    {
        $result = self::sample($brand, $revision, $job);
        $report = json_decode(self::lookup($brand, $job)->report, true);
        abort_unless($ms >= 0 && $ms * 30 < $report['frames'] * 1000, 422);
        $dir = self::scratch();
        try {
            $path = PlanAssets::path($brand, $result['asset_id']);
            (new Process(['/usr/bin/ffmpeg', '-nostdin', '-v', 'error', '-ss', (string) (intdiv($ms * 30, 1000) / 30), '-i', $path, '-frames:v', '1', $dir.'/frame.png'], timeout: 20))->mustRun();

            return PlanAssets::store($brand, $revision, $dir.'/frame.png');
        } finally {
            File::deleteDirectory($dir);
        }
    }

    private static function scratch(): string
    {
        $dir = storage_path('app/private/hf-'.Str::uuid());
        File::makeDirectory($dir, 0700, true);

        return $dir;
    }

    public static function run(string $id): void
    {
        $query = DB::table('plan_render_attempts')->where('id', $id);
        if (! (clone $query)->where('state', 'queued')->update(['state' => 'running', 'lease_until' => now()->addSeconds(1800), 'updated_at' => now()])) {
            return;
        }
        $row = $query->first();
        $brand = (object) ['id' => $row->brand_id, 'workspace_id' => $row->workspace_id];
        $active = $query->where('state', 'running')->where('fence', $row->fence);
        $dir = null;
        try {
            abort_unless($row->runner === 'modal' || config('hyperframes.enabled'), 503);
            $revision = $row->revision_id;
            $manifest = json_decode($row->manifest, true, 512, JSON_THROW_ON_ERROR) + ['attempt' => 1, 'fence' => $row->fence, 'job' => $id];
            self::authorize($brand, $revision, $manifest);
            $secret = bin2hex(random_bytes(32));
            $running = fn () => $active->exists();
            if (isset($manifest['narrator'])) {
                // Buy or reuse each line here. The worker only ever receives finished audio and its digest.
                $voice = ElevenLabs::clips($brand, $manifest, $id.':'.$row->fence, $running);
                $manifest['reuse'] = $voice['reuse'];
                $cache = $voice['cache'];
            } else {
                $cache = Narration::payload($brand, $manifest);
            }
            $dir = self::scratch();
            $envelope = $row->runner === 'modal'
                ? Modal::render($brand, $manifest, $secret, $cache, $dir, $running)
                : self::local($manifest, $secret, $cache, $dir, $running);
            if ($envelope === null) {
                return; // Cancelled.
            }
            $report = RenderJobs::verifyComposition($manifest, $envelope, $secret, $dir);
            Narration::verify($manifest, $report, $dir);
            $stored = [];
            $voices = [];
            try {
                DB::transaction(function () use ($active, $brand, $revision, $manifest, $dir, $envelope, $report, $id, &$stored, &$voices) {
                    abort_unless((clone $active)->where('lease_until', '>', now())->lockForUpdate()->first(), 409);
                    self::authorize($brand, $revision, $manifest);
                    $stored = MediaLibrary::ingestComposition($brand, $revision, $dir, $report);
                    $voices = Narration::store($brand, $id, $manifest, $report, $dir);
                    $active->update($stored + ['state' => 'succeeded', 'report' => $envelope['result'], 'updated_at' => now()]);
                });
            } catch (\Throwable $e) {
                foreach ($stored as $asset) {
                    Storage::disk('local')->delete('plan-assets/'.$asset);
                }
                Storage::disk('local')->delete($voices);
                throw $e;
            }
        } catch (\Throwable $e) {
            // The owner sees a short code. The server log keeps the cause.
            Log::warning('Render failed', ['attempt' => $id, 'runner' => $row->runner, 'cause' => class_basename($e).': '.$e->getMessage()]);
            $active->update(['state' => 'failed', 'error' => match (true) {
                $e instanceof ServiceFailed => $e->reason,
                $e instanceof ProcessTimedOutException => 'render_timeout',
                default => 'render_failed',
            }, 'report' => $e instanceof ServiceFailed ? json_encode(['message' => $e->getMessage()], JSON_THROW_ON_ERROR) : null, 'updated_at' => now()]);
        } finally {
            if ($dir) {
                File::deleteDirectory($dir);
            }
        }
    }

    /** The sandboxed worker on this server. Returns its signed envelope, or null when cancelled. */
    private static function local(array $manifest, string $secret, array $cache, string $dir, callable $active): ?array
    {
        $process = new Process(['/usr/bin/python3', '-I', base_path('workers/hyperframes/src/limits.py')], $dir, array_fill_keys(array_keys(getenv()), false), json_encode(compact('manifest', 'secret') + ($cache ? ['cache' => $cache] : []), JSON_THROW_ON_ERROR), 1200);
        try {
            $process->start();
            while ($process->isRunning()) {
                usleep(500000);
                $process->checkTimeout();
                if (! $active()) {
                    return null;
                }
            }
            abort_unless($process->isSuccessful(), 422, 'Worker stopped: '.(preg_match('/^\w*(?:Error|Exception)\b.*$/m', $process->getErrorOutput(), $found) ? mb_substr($found[0], 0, 300) : 'exit '.$process->getExitCode()));

            return json_decode($process->getOutput(), true, 512, JSON_THROW_ON_ERROR);
        } finally {
            if ($process->isRunning()) {
                $process->stop(1);
            }
        }
    }

    private static function authorize(object $brand, string $revision, array $manifest): void
    {
        $template = $manifest['profile'] === 'master' ? PlanTemplates::producible($brand, $revision) : PlanTemplates::read($brand, $revision);
        abort_unless($template['stage'] !== 'archived' && hash_equals($template['digest'], $manifest['digest']) && $manifest['assets'] === HyperFrames::assets($template['spec']) && in_array($manifest['build'], HyperFrames::BUILDS, true), 409);
    }
}
