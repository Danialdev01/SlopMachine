<?php

namespace App\Jobs;

use App\Services\Probe;
use Illuminate\Contracts\Queue\ShouldQueue;
use Illuminate\Foundation\Queue\Queueable;

final class RunProbe implements ShouldQueue
{
    use Queueable;

    public int $tries = 3;

    public int $timeout = 45;

    public function __construct(public readonly string $id)
    {
        $this->onQueue('probes');
    }

    public function handle(): void
    {
        $generation = Probe::claim($this->id);
        if ($generation === null) {
            return;
        }
        event('probe.claimed', [$this->id, $generation]);
        Probe::complete($this->id, $generation, hash('sha256', 'probe.v1/'.$this->id));
    }
}
