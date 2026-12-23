<?php

namespace App\Console\Commands;

use App\Services\Films\FilmLog;
use Illuminate\Console\Command;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\File;

/** Reads what FilmLog kept: where a film's time went, what the AI was asked and answered, and what went wrong. */
class ReviewFilmLogs extends Command
{
    protected $signature = 'studio:film-log {job? : a job id for its details} {--film= : only this film} {--limit=20} {--json}';

    protected $description = 'Review the kept logs, AI replies and output of New video jobs';

    public function handle(): int
    {
        $jobs = array_values(array_filter(array_map($this->read(...), glob(FilmLog::root().'/*/*/job.json') ?: [])));
        if ($id = $this->argument('job')) {
            $job = collect($jobs)->firstWhere('job', $id);
            if (! $job) {
                $this->error('No log for that job. Jobs from before logging started have none.');

                return self::FAILURE;
            }

            return $this->show($job);
        }
        $jobs = collect($jobs)->when($this->option('film'), fn ($all, $film) => $all->where('film', $film))
            ->sortByDesc('started_at')->take(max(1, (int) $this->option('limit')))->values();
        if ($this->option('json')) {
            $this->line(json_encode($jobs, JSON_PRETTY_PRINT | JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES));

            return self::SUCCESS;
        }
        $this->table(['Started', 'Job', 'Film', 'Kind', 'State', 'Wait s', 'Total s', 'AI s', 'AI calls', 'Render s', 'Rejected', 'Error'], $jobs->map(fn ($j) => [
            substr($j['started_at'], 0, 19), $j['job'], mb_strimwidth($j['title'], 0, 28, '…'), $j['input']['task'] ?? $j['kind'], $j['state'], $j['waited'], $j['seconds'] ?? '-',
            round(array_sum(array_column($j['ai'], 'seconds')), 1), count($j['ai']), round(array_sum(array_column($j['renders'], 'seconds')), 1), $j['rejected'], mb_strimwidth((string) $j['error'], 0, 50, '…'),
        ])->all());
        $this->line('Kept in '.FilmLog::root().'. Free disk space: '.round(disk_free_space(storage_path()) / 1e9, 1).' GB.');

        return self::SUCCESS;
    }

    private function read(string $file): ?array
    {
        $job = json_decode((string) file_get_contents($file), true);
        if (! is_array($job)) {
            return null;
        }
        // A worker that was killed never wrote its ending, but the studio marked the job.
        if ($job['state'] === 'running' && $row = DB::table('film_jobs')->find($job['job'])) {
            $job = ['state' => $row->state, 'error' => $row->error] + $job;
        }
        $events = array_values(array_filter(array_map(fn ($line) => json_decode($line, true), @file(dirname($file).'/events.jsonl') ?: [])));

        return $job + ['folder' => dirname($file), 'stages' => $this->stages($events), 'rejected' => count(array_filter($events, fn ($e) => in_array($e['type'], ['reply_rejected', 'drawing_failed'], true))),
            'problems' => array_values(array_filter($events, fn ($e) => in_array($e['type'], ['reply_rejected', 'drawing_failed', 'exception'], true)))];
    }

    /** Seconds spent in each named step, from one timeline entry to the next. */
    private function stages(array $events): array
    {
        $spent = [];
        $stage = null;
        $at = 0;
        foreach ($events as $event) {
            if ($stage !== null) {
                $spent[$stage] = round(($spent[$stage] ?? 0) + $event['at'] - $at, 1);
            }
            $at = $event['at'];
            $stage = $event['type'] === 'progress' ? $event['stage'] : $stage;
        }

        return $spent;
    }

    private function show(array $job): int
    {
        $job['files'] = collect(File::allFiles($job['folder']))->map(fn ($f) => ['file' => $f->getRelativePathname(), 'bytes' => $f->getSize()])->sortBy('file')->values()->all();
        if ($this->option('json')) {
            $this->line(json_encode($job, JSON_PRETTY_PRINT | JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES));

            return self::SUCCESS;
        }
        $this->info("{$job['title']}: ".($job['input']['task'] ?? $job['kind'])." {$job['state']} after ".($job['seconds'] ?? '?')." s (waited {$job['waited']} s)");
        $job['error'] === null || $this->error($job['error']);
        $this->line($job['folder']);
        $this->table(['Step', 'Seconds'], collect($job['stages'])->map(fn ($s, $name) => [$name, $s])->values()->all());
        $job['ai'] && $this->table(['AI call', 'For', 'Model', 'State', 'Seconds', 'Prompt chars', 'Reply chars', 'Searches', 'Usage'], array_map(fn ($c) => [$c['folder'], $c['what'], $c['model'], $c['state'], $c['seconds'],
            $c['prompt_chars'], $c['reply_chars'], $c['searches'], json_encode(array_filter($c['usage'] ?? [], is_numeric(...)))], $job['ai']));
        $job['renders'] && $this->table(['Render', 'Mode', 'Template', 'Where', 'State', 'Seconds', 'Error'], array_map(fn ($r) => [$r['folder'], $r['mode'], $r['backend'], $r['where'], $r['state'], $r['seconds'], $r['error']], $job['renders']));
        foreach ($job['problems'] as $p) {
            $this->warn("{$p['at']} s {$p['type']}: ".implode(' | ', $p['problems'] ?? [$p['problem'] ?? implode(' < ', array_column($p['causes'] ?? [], 'message'))]));
        }
        $this->table(['File', 'Bytes'], array_map(array_values(...), $job['files']));

        return self::SUCCESS;
    }
}
