<?php

namespace App\Services\Films;

use App\Support\ServiceFailed;
use Illuminate\Support\Facades\DB;

/**
 * What a running film job is doing, as named steps with weights. The overall percentage never goes back.
 * Counts are real (stills drawn, voices found, characters received); when an AI cannot say how far it is,
 * the step carries an estimate from earlier runs that the page plays forward, stopping short of the end.
 */
final class Progress
{
    private int $index = 0;

    private float $share = 0;

    private float $percent = 0;

    private string $label;

    private int $done = 0;

    private int $total = 0;

    private string $detail = '';

    private ?int $stepStarted = null;

    private ?array $estimate = null;

    private float $saved = 0;

    /** @param  array<string, int>  $steps  label => weight, in order */
    public function __construct(private string $job, private array $steps)
    {
        $this->label = (string) array_key_first($steps);
    }

    /** Move to the named step (a label from the constructor). $label replaces the shown text. */
    public function step(string $name, ?string $label = null): self
    {
        $at = array_search($name, array_keys($this->steps), true);
        if ($at !== false && $at >= $this->index) {
            $this->index = $at;
            $this->share = 0;
        }
        $this->stepStarted = time();
        $this->label = $label ?? $name;
        [$this->done, $this->total, $this->detail, $this->estimate] = [0, 0, '', null];

        return $this->save(true);
    }

    /** @return array<string, int> */
    public function steps(): array
    {
        return $this->steps;
    }

    /** The current step's name. */
    public function current(): string
    {
        return (string) array_keys($this->steps)[$this->index];
    }

    /** The shown text of the current step, for example "Checking facts online, search 2". */
    public function label(string $label): self
    {
        $this->label = $label;

        return $this->save(true);
    }

    public function count(int $done, int $total, string $detail = ''): self
    {
        [$this->done, $this->total, $this->detail] = [$done, $total, $detail];
        $this->share = $total > 0 ? min(1, $done / $total) : $this->share;
        $this->estimate = null;

        return $this->save();
    }

    public function share(float $share, string $detail = ''): self
    {
        $this->share = max($this->share, min(1, $share));
        $this->detail = $detail;
        $this->estimate = null;

        return $this->save();
    }

    /** The current step should take about as long as this timing took before. The page plays it forward. */
    public function expect(string $timing, int $fallback): self
    {
        $this->estimate = ['since' => time(), 'seconds' => self::median($timing) ?? $fallback, 'from' => round($this->overall(0), 1), 'to' => round($this->overall(1), 1)];

        return $this->save(true);
    }

    /**
     * A tick for Writers::write: shows what the AI is doing and, when Claude streams its reply, how much of
     * the expected length has arrived.
     *
     * @param  callable(): bool  $active
     */
    public function writer(callable $active, int $expected, string $unit = 'lines'): callable
    {
        return function (?string $step, array $facts = []) use ($active, $expected, $unit) {
            if (! $active()) {
                throw new ServiceFailed('cancelled', 'Cancelled.');
            }
            if ($step !== null && $step !== $this->label) {
                $this->label = $step;
                $this->save(true);
            }
            if (isset($facts['chars'])) {
                $written = $unit === 'lines' ? (int) round($facts['chars'] / 70) : (int) $facts['chars'];
                $this->share(min(.97, $facts['chars'] / max(1, $expected)), "about $written $unit written");
            }
        };
    }

    /** The job is done: the bar is full. */
    public function finish(): void
    {
        $this->percent = 100;
        $this->share = 1;
        $this->save(true);
    }

    public static function record(string $timing, int $seconds): void
    {
        DB::table('film_timings')->insert(['timing_key' => mb_substr($timing, 0, 160), 'seconds' => max(1, $seconds), 'created_at' => now()]);
    }

    public static function median(string $timing): ?int
    {
        $seconds = DB::table('film_timings')->where('timing_key', mb_substr($timing, 0, 160))->latest('id')->limit(10)->pluck('seconds')->sort()->values();

        return $seconds->isEmpty() ? null : (int) $seconds[intdiv($seconds->count(), 2)];
    }

    private function overall(float $share): float
    {
        $weights = array_values($this->steps);
        $all = max(1, array_sum($weights));

        return 100 * (array_sum(array_slice($weights, 0, $this->index)) + ($weights[$this->index] ?? 0) * $share) / $all;
    }

    public function save(bool $now = false): self
    {
        $this->percent = max($this->percent, $this->overall($this->share));
        // Counts can arrive many times a second; the page reads every two.
        if (! $now && microtime(true) - $this->saved < 1) {
            return $this;
        }
        $this->saved = microtime(true);
        FilmLog::event('progress', ['stage' => $this->current(), 'label' => $this->label, 'done' => $this->done, 'total' => $this->total, 'detail' => $this->detail, 'percent' => round($this->percent, 1)]);
        DB::table('film_jobs')->where('id', $this->job)->where('state', 'running')->update(['progress' => json_encode([
            'step' => FilmContract::text($this->label, 80), 'index' => $this->index + 1, 'steps' => count($this->steps), 'percent' => round($this->percent, 1),
            'step_started' => $this->stepStarted, 'done' => $this->done, 'total' => $this->total, 'detail' => FilmContract::text($this->detail, 80), 'estimate' => $this->estimate,
        ], JSON_THROW_ON_ERROR), 'updated_at' => now()]);

        return $this;
    }
}
