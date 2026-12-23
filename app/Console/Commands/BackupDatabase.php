<?php

namespace App\Console\Commands;

use Illuminate\Console\Command;
use Illuminate\Database\Connection;
use Illuminate\Support\Facades\DB;
use Symfony\Component\Process\Process;

/** Private, consistent database snapshot with a manifest of row counts and a checksum. */
final class BackupDatabase extends Command
{
    protected $signature = 'studio:backup {--connection= : Connection to back up (default: application connection)}';

    protected $description = 'Write a private database backup and manifest for an independent, encrypted copy off-host';

    public static function counts(Connection $db): array
    {
        $tables = array_column($db->getSchemaBuilder()->getTables(), 'name');
        sort($tables);

        return array_combine($tables, array_map(fn ($t) => $db->table($t)->count(), $tables));
    }

    public static function tool(string $name): string
    {
        return ($dir = config('studio.pg_bindir')) ? rtrim($dir, '/')."/$name" : $name;
    }

    public static function pgArgs(Connection $db): array
    {
        $c = $db->getConfig();

        return [['-h', $c['host'], '-p', (string) $c['port'], '-U', $c['username'], '-w'], ['PGPASSWORD' => (string) ($c['password'] ?? '')]];
    }

    public function handle(): int
    {
        $db = DB::connection($this->option('connection') ?: null);
        $dir = config('studio.backup.path');
        $old = umask(0077);
        try {
            if (! is_dir($dir)) {
                mkdir($dir, 0700, true);
            }
            $file = $dir.'/'.$db->getName().'-'.now()->format('Ymd-His').'-'.bin2hex(random_bytes(3));
            if ($db->getDriverName() === 'pgsql') {
                $file .= '.dump';
                [$args, $env] = self::pgArgs($db);
                (new Process([self::tool('pg_dump'), ...$args, '-Fc', '--no-owner', '-f', $file, $db->getDatabaseName()], null, $env))->setTimeout(3600)->mustRun();
            } elseif ($db->getDriverName() === 'sqlite') {
                $file .= '.sqlite';
                $db->statement('VACUUM INTO ?', [$file]);
            } else {
                $this->error('Unsupported driver.');

                return self::FAILURE;
            }
            // Counts are read after the snapshot; pause writes (php artisan down) for an exact match.
            $manifest = ['driver' => $db->getDriverName(), 'file' => basename($file), 'sha256' => hash_file('sha256', $file),
                'created_at' => now()->toIso8601String(), 'counts' => self::counts($db)];
            file_put_contents($file.'.json', json_encode($manifest, JSON_PRETTY_PRINT));
        } finally {
            umask($old);
        }
        $this->line($file);
        $this->info('Backup written with '.array_sum($manifest['counts']).' rows across '.count($manifest['counts']).' tables.');

        return self::SUCCESS;
    }
}
