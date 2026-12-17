<?php

namespace App\Jobs\Films;

use App\Services\Films\FilmWorker;
use Illuminate\Contracts\Queue\ShouldQueue;
use Illuminate\Foundation\Queue\Queueable;

/** One step of a film: the AI draft, the preview frames or the finished video. State lives in film_jobs. */
class RunFilmJob implements ShouldQueue
{
    use Queueable;

    /** A long video may take hours on this server. A repeated delivery finds the row claimed and stops. */
    public int $timeout = 11400;

    public int $tries = 1;

    public function __construct(public readonly string $id) {}

    public function handle(): void
    {
        FilmWorker::run($this->id);
    }
}
