<?php

namespace App\Console\Commands;

use App\Services\External\Modal;
use App\Services\External\ModalBudget;
use App\Services\External\Services;
use Illuminate\Console\Command;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;

/**
 * Live Modal benchmark of one saved film: an N-container CPU split or one GPU, called directly so a GPU
 * failure is never re-run on CPU. Spending is estimated from container-seconds and capped across runs by a ledger.
 */
class ModalBenchmark extends Command
{
    protected $signature = 'studio:modal-benchmark {film} {--hardware=cpu : cpu, L4 or T4} {--parts=8} {--cut=0 : seconds of narration to keep, 0 for all}
        {--wall=600 : seconds before the job is cancelled} {--cap-usd=2} {--ledger=} {--poll=5}';

    protected $description = 'Time one film on Modal (CPU split, L4 or T4) within an estimated dollar cap';

    public function handle(): int
    {
        $hardware = (string) $this->option('hardware');
        if (! in_array($hardware, ['cpu', 'L4', 'T4'], true)) {
            $this->error('Hardware must be cpu, L4 or T4.');

            return self::INVALID;
        }
        $parts = $hardware === 'cpu' ? max(1, min(8, (int) $this->option('parts'))) : 1;
        $wall = max(1, (int) $this->option('wall'));
        $ledgerPath = (string) ($this->option('ledger') ?: storage_path('app/private/modal-benchmark.json'));
        $ledger = is_file($ledgerPath) ? json_decode(file_get_contents($ledgerPath), true, flags: JSON_THROW_ON_ERROR) : [];

        $film = DB::table('films')->where('id', $this->argument('film'))->first();
        if (! $film || ! $film->plan) {
            $this->error('Unknown film or no plan.');

            return self::FAILURE;
        }
        $plan = json_decode($film->plan, true, flags: JSON_THROW_ON_ERROR);
        if (($cut = (int) $this->option('cut')) > 0) {
            // The worker reckons about 15 spoken characters a second.
            $kept = [];
            $characters = 0;
            foreach ($plan['shots'] as $shot) {
                if (count($kept) >= 2 && $characters >= $cut * 15) {
                    break;
                }
                $kept[] = $shot;
                $characters += mb_strlen($shot['line'] ?? '');
            }
            $plan['shots'] = $kept;
        }
        $cast = array_column($plan['cast'] ?? [], 'id');
        $request = ['mode' => 'video', 'film' => $plan,
            'speakers' => array_map(fn ($s) => ($s['speaker'] ?? 'narrator') === 'narrator' ? 0 : array_search($s['speaker'], $cast, true) + 1, $plan['shots']),
            'width' => 1080, 'height' => 1920, 'fps' => 30, 'kit' => '/opt/studio/kit'];

        // Worst case: every container runs to the wall, plus a join container for a split.
        $containerSeconds = $wall * $parts + ($parts > 1 ? $wall : 0);
        $rate = ModalBudget::RATE[$hardware];
        $worst = $containerSeconds * $rate;
        $spent = array_sum(array_column($ledger, 'est_micro'));
        $cap = (int) round((float) $this->option('cap-usd') * 1_000_000);
        $this->line(sprintf('Shots %d, characters %d, %s x%d, wall %ds. Spent $%.3f, worst case $%.3f, cap $%.2f.',
            count($plan['shots']), array_sum(array_map(fn ($s) => mb_strlen($s['line'] ?? ''), $plan['shots'])), $hardware, $parts, $wall, $spent / 1e6, $worst / 1e6, $cap / 1e6));
        if ($spent + $worst > $cap) {
            $this->error('Refused: this run could take the benchmark over its cap.');

            return self::FAILURE;
        }

        $brand = (object) ['id' => $film->brand_id, 'workspace_id' => $film->workspace_id];
        $connection = Services::guard($brand, 'modal');
        $client = fn () => Modal::benchClient($connection);
        $job = (string) Str::uuid();
        $hold = Services::hold($brand, 'modal', "modal-bench:$job", $containerSeconds, $hardware, 'benchmark');
        $entry = ['job' => $job, 'film' => $film->id, 'hardware' => $hardware, 'parts' => $parts, 'cut' => $cut, 'shots' => count($plan['shots']),
            'wall_limit' => $wall, 'at' => now()->toIso8601String()];
        $record = function (array $more) use (&$ledger, $ledgerPath, $entry) {
            $ledger[] = $entry + $more;
            @mkdir(dirname($ledgerPath), 0700, true);
            file_put_contents($ledgerPath, json_encode($ledger, JSON_PRETTY_PRINT | JSON_UNESCAPED_SLASHES));
        };

        $payload = ['job' => $job, 'request' => $request, 'voices' => (object) []]
            + ($hardware === 'cpu' ? ['parts' => $parts] : ['hardware' => $hardware]);
        $started = microtime(true);
        try {
            $response = $client()->timeout(120)->post('/films', $payload);
        } catch (\Throwable $e) {
            Services::unknown($hold);
            $record(['state' => 'unknown', 'error' => 'submit: '.$e->getMessage(), 'est_micro' => $worst]);
            $this->error('Submit failed: '.$e->getMessage());

            return self::FAILURE;
        }
        if (! $response->successful()) {
            Services::release($hold);
            $record(['state' => 'refused', 'error' => 'HTTP '.$response->status().' '.mb_substr($response->body(), 0, 200), 'est_micro' => 0]);
            $this->error('Modal refused the request: HTTP '.$response->status().' '.mb_substr($response->body(), 0, 200));

            return self::FAILURE;
        }

        $firstProgress = null;
        $seen = null;
        $result = null;
        $misses = 0;
        while (true) {
            $elapsed = microtime(true) - $started;
            $waiting = $hardware !== 'cpu' && $seen === null && $elapsed >= Modal::GPU_START_SECONDS;
            if ($waiting || $elapsed > $wall) {
                rescue(fn () => $client()->timeout(30)->delete("/films/$job"), null, false);
                Services::unknown($hold);
                $record(['state' => 'timeout', 'wall_seconds' => round($elapsed, 1), 'cold_start' => $firstProgress, 'progress' => $seen, 'est_micro' => $worst]);
                $this->error($waiting
                    ? "No $hardware progress within 120 seconds. Cancellation requested. Check Modal capacity."
                    : sprintf('Cancellation requested at the %ds wall limit. Last progress: %s', $wall, json_encode($seen)));

                return self::FAILURE;
            }
            try {
                $poll = $client()->timeout(30)->get("/films/$job");
            } catch (\Throwable) {
                $poll = null;
            }
            if (! $poll || $poll->serverError() || in_array($poll->status(), [404, 408, 429], true)) {
                if (++$misses > 10) {
                    rescue(fn () => $client()->timeout(30)->delete("/films/$job"), null, false);
                    Services::unknown($hold);
                    $record(['state' => 'unknown', 'error' => 'polling failed', 'wall_seconds' => round($elapsed, 1), 'est_micro' => $worst]);
                    $this->error('Modal stopped answering.');

                    return self::FAILURE;
                }
                sleep((int) $this->option('poll'));

                continue;
            }
            $misses = 0;
            if ($poll->status() !== 202) {
                $result = $poll;
                break;
            }
            $p = $poll->json('progress');
            if (is_array($p) && $p !== $seen) {
                $seen = $p;
                if ($firstProgress === null && (int) ($p['done'] ?? 0) > 0) {
                    $firstProgress = round($elapsed, 1);
                }
                $this->line(sprintf('%6.1fs %s %d/%d', $elapsed, $p['step'] ?? '', $p['done'] ?? 0, $p['total'] ?? 0));
            }
            sleep((int) $this->option('poll'));
        }

        $wallSeconds = round(microtime(true) - $started, 1);
        $state = $result->json('state');
        $seconds = $result->json('seconds');
        $billed = is_numeric($seconds) && $seconds >= 0 && ! $result->json('uncertain') ? (float) $seconds : (float) $containerSeconds;
        $est = (int) ceil(min($billed, $containerSeconds) * $rate);
        Services::settle($hold, max(1, (int) ceil(min($billed, $containerSeconds))), $job);
        $output = is_array($result->json('output')) ? $result->json('output') : [];
        $more = ['state' => $state, 'reported_hardware' => $result->json('hardware'), 'wall_seconds' => $wallSeconds, 'cold_start' => $firstProgress,
            'container_seconds' => $billed, 'est_micro' => $est, 'est_usd' => round($est / 1e6, 4),
            'frames' => $output['frames'] ?? null, 'duration_ms' => $output['duration_ms'] ?? null,
            'graphics' => $output['graphics'] ?? $result->json('graphics'), 'error' => $result->json('error'),
            'performance' => $output['performance'] ?? null, 'output_keys' => array_keys($output)];
        if ($state === 'succeeded' && in_array('film.mp4', (array) $result->json('files'), true)) {
            $dir = storage_path('app/private/modal-benchmark');
            @mkdir($dir, 0700, true);
            $file = "$dir/$job.mp4";
            $download = $client()->timeout(600)->sink($file)->get("/films/$job/files/film.mp4");
            $more['mp4'] = $download->successful() ? $file : null;
        }
        rescue(fn () => $client()->timeout(30)->delete("/films/$job"), null, false);
        $record($more);
        $this->line(json_encode($more, JSON_PRETTY_PRINT | JSON_UNESCAPED_SLASHES));

        return $state === 'succeeded' && ($hardware === 'cpu' || $result->json('hardware') === $hardware) ? self::SUCCESS : self::FAILURE;
    }
}
