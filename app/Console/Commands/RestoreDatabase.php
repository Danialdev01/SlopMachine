<?php

namespace App\Console\Commands;

use App\Support\Outbound;
use Illuminate\Console\Command;
use Illuminate\Support\Facades\DB;
use Symfony\Component\Process\Process;

/** Restore a backup into a separate, empty database and compare counts with its manifest. */
final class RestoreDatabase extends Command
{
    protected $signature = 'studio:restore {file : Backup file written by studio:backup} {target : Empty connection to restore into}';

    protected $description = 'Restore a backup in isolation while outbound actions are paused, then verify row counts';

    public function handle(): int
    {
        $file = $this->argument('file');
        $target = $this->argument('target');
        $fail = function (string $message) {
            $this->error($message);

            return self::FAILURE;
        };
        if (! Outbound::paused()) {
            return $fail('Set OUTBOUND_PAUSED=true before restoring so restored work cannot repeat external actions.');
        }
        if ($target === config('database.default') || ! is_array(config("database.connections.$target"))) {
            return $fail('Restore into a separate, configured connection, never the application connection.');
        }
        $manifest = is_file($file.'.json') ? json_decode(file_get_contents($file.'.json'), true) : null;
        if (! $manifest || ! is_file($file) || ! hash_equals($manifest['sha256'], hash_file('sha256', $file))) {
            return $fail('Backup is missing, unreadable or does not match its manifest checksum.');
        }
        $db = DB::connection($target);
        if ($db->getDriverName() !== $manifest['driver']) {
            return $fail('Target driver differs from the backup.');
        }
        if ($manifest['driver'] === 'sqlite') {
            $path = $db->getConfig('database');
            if ($path === ':memory:' || (is_file($path) && filesize($path) > 0)) {
                return $fail('Target is not empty. Refusing to overwrite.');
            }
            DB::purge($target);
            copy($file, $path);
            chmod($path, 0600);
        } else {
            if ($db->getSchemaBuilder()->getTables() !== []) {
                return $fail('Target is not empty. Refusing to overwrite.');
            }
            [$args, $env] = BackupDatabase::pgArgs($db);
            (new Process([BackupDatabase::tool('pg_restore'), ...$args, '--exit-on-error', '--no-owner', '-d', $db->getDatabaseName(), $file], null, $env))->setTimeout(3600)->mustRun();
        }
        $counts = BackupDatabase::counts(DB::connection($target));
        if ($counts !== $manifest['counts']) {
            return $fail('Restored row counts differ from the manifest.');
        }
        $this->info('Restored and verified '.array_sum($counts).' rows across '.count($counts).' tables. Outbound actions remain paused.');

        return self::SUCCESS;
    }
}
