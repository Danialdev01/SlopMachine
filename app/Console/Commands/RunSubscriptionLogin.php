<?php

namespace App\Console\Commands;

use App\Services\SubscriptionLogin;
use Illuminate\Console\Command;

/** Started by the AI providers page. Prints nothing, because sign-in output is secret. */
class RunSubscriptionLogin extends Command
{
    protected $signature = 'studio:subscription-login {connection} {attempt}';

    protected $description = 'Run one browser sign-in for a Codex or Claude Code profile';

    protected $hidden = true;

    public function handle(): int
    {
        return SubscriptionLogin::run($this->argument('connection'), $this->argument('attempt')) ? self::SUCCESS : self::FAILURE;
    }
}
