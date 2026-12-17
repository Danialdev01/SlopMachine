<?php

namespace App\Console\Commands;

use App\Services\CodexSubscription;
use Illuminate\Console\Command;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Symfony\Component\Console\Output\OutputInterface;

class CodexLogin extends Command
{
    protected $signature = 'studio:codex-login {id : Studio connection UUID}';

    protected $description = 'Sign in to a studio Codex connection using a ChatGPT device code';

    public function handle(): int
    {
        $id = $this->argument('id');
        if (! Str::isUuid($id)) {
            $this->error('Invalid connection ID.');

            return self::FAILURE;
        }

        $result = Cache::lock('codex-profile:'.$id, 960)->get(function () use ($id) {
            if (! DB::table('studio_connections')->where('id', $id)->where('platform', 'codex')->exists()) {
                $this->error('Codex connection not found.');

                return self::FAILURE;
            }

            if (! CodexSubscription::login($id, function (string $type, string $chunk) {
                $this->output->write($chunk, false, OutputInterface::OUTPUT_RAW);
            })) {
                $this->error('ChatGPT sign-in failed. Check the Codex CLI installation and try again.');

                return self::FAILURE;
            }

            $this->info('ChatGPT connected.');

            return self::SUCCESS;
        });
        if ($result === false) {
            $this->error('This connection is busy. Try again later.');

            return self::FAILURE;
        }

        return $result;
    }
}
