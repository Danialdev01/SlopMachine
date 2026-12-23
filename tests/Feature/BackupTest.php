<?php

namespace Tests\Feature;

use App\Console\Commands\BackupDatabase;
use App\Services\OwnerProvisioner;
use Illuminate\Support\Facades\Artisan;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Tests\TestCase;

final class BackupTest extends TestCase
{
    private string $dir;

    protected function setUp(): void
    {
        parent::setUp();
        $this->dir = storage_path('app/private/backup-test-'.Str::random(8));
        mkdir($this->dir, 0700);
        foreach (['live', 'restored'] as $name) {
            touch("$this->dir/$name.sqlite");
            config(["database.connections.$name" => ['driver' => 'sqlite', 'database' => "$this->dir/$name.sqlite", 'foreign_key_constraints' => true, 'prefix' => '']]);
        }
        unlink("$this->dir/restored.sqlite");
        config(['studio.backup.path' => "$this->dir/backups"]);
    }

    protected function tearDown(): void
    {
        DB::purge('live');
        DB::purge('restored');
        exec('rm -rf '.escapeshellarg($this->dir));
        parent::tearDown();
    }

    public function test_backup_restores_in_isolation_only_while_outbound_is_paused(): void
    {
        $this->artisan('migrate', ['--database' => 'live', '--force' => true])->assertSuccessful();
        DB::setDefaultConnection('live');
        OwnerProvisioner::create('Owner', 'owner@example.test', 'backup-test-password');
        DB::table('drafts')->insert(['studio_id' => (string) Str::uuid(), 'title' => 'Oyen', 'format' => 'AI Pet Comedy', 'platform' => 'YouTube']);
        DB::setDefaultConnection('sqlite');

        $this->assertSame(0, Artisan::call('studio:backup', ['--connection' => 'live']));
        $file = strtok(Artisan::output(), "\n");
        $this->assertSame('0600', substr(sprintf('%o', fileperms($file)), -4));
        $manifest = json_decode(file_get_contents("$file.json"), true);
        $this->assertSame(1, $manifest['counts']['drafts']);

        config(['studio.outbound_paused' => false]);
        $this->artisan('studio:restore', ['file' => $file, 'target' => 'restored'])->assertFailed();
        $this->assertFileDoesNotExist("$this->dir/restored.sqlite");
        config(['studio.outbound_paused' => true]);
        $this->artisan('studio:restore', ['file' => $file, 'target' => 'sqlite'])->assertFailed();
        $this->artisan('studio:restore', ['file' => $file, 'target' => 'restored'])->assertSuccessful();
        $this->assertSame('Oyen', DB::connection('restored')->table('drafts')->value('title'));
        $this->assertSame(1, DB::connection('restored')->table('users')->count());
        $this->artisan('studio:restore', ['file' => $file, 'target' => 'restored'])->assertFailed();

        DB::purge('restored');
        unlink("$this->dir/restored.sqlite");
        file_put_contents($file, 'tampered', FILE_APPEND);
        $this->artisan('studio:restore', ['file' => $file, 'target' => 'restored'])->assertFailed();
        $this->assertFileDoesNotExist("$this->dir/restored.sqlite");
    }

    public function test_client_tools_come_from_config_so_a_cached_config_keeps_them(): void
    {
        config(['studio.pg_bindir' => '/opt/pg/bin/']);
        $this->assertSame('/opt/pg/bin/pg_dump', BackupDatabase::tool('pg_dump'));
        config(['studio.pg_bindir' => null]);
        $this->assertSame('pg_dump', BackupDatabase::tool('pg_dump'));
    }
}
