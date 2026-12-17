<?php

namespace App\Console\Commands;

use App\Services\Films\FilmWorker;
use Illuminate\Console\Command;

/** Started by the New video page. Runs one lane's waiting film jobs in order, then ends. */
class RunFilmLane extends Command
{
    protected $signature = 'studio:film-worker {lane}';

    protected $description = 'Run the waiting New video work of one lane';

    protected $hidden = true;

    public function handle(): int
    {
        FilmWorker::drain($this->argument('lane'));

        return self::SUCCESS;
    }
}
