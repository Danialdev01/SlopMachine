<?php

use App\Services\OwnerProvisioner;
use App\Services\Topics;
use Illuminate\Support\Facades\Artisan;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Symfony\Component\Process\Process;

require __DIR__.'/support.php';
chdir(dirname(__DIR__, 2));
if (isset($argv[1])) {
    bootDrill([]);
    $brand = DB::table('brands')->sole();
    usleep(max(0, (int) getenv('DRILL_AT') - (int) (microtime(true) * 1000)) * 1000);
    echo Topics::reserve($brand, $argv[1])?->id ?? 'empty';
    exit;
}

$name = drillName();
$config = pgConnection($name);
$env = ['APP_ENV' => 'testing', 'APP_KEY' => 'base64:'.base64_encode(random_bytes(32)),
    'APP_CONFIG_CACHE' => getcwd()."/storage/app/private/$name.config.php", 'CACHE_STORE' => 'array',
    'QUEUE_CONNECTION' => 'sync', 'DB_CONNECTION' => 'pgsql', 'DB_URL' => '', 'DB_HOST' => $config['host'],
    'DB_PORT' => (string) $config['port'], 'DB_DATABASE' => $name, 'DB_USERNAME' => $config['username'], 'DB_PASSWORD' => '', 'OUTBOUND_PAUSED' => 'false'];
$admin = pgServer()['admin'];
$admin->exec("CREATE DATABASE $name TEMPLATE template0");

try {
    bootDrill($env);
    checkDrill(Artisan::call('migrate', ['--force' => true]) === 0, Artisan::output());
    OwnerProvisioner::create('Owner', 'owner@example.test', Str::random(32));
    $brand = DB::table('brands')->sole();

    $spawn = function (array $commands) use ($env) {
        $at = (string) ((int) (microtime(true) * 1000) + 1500);
        $processes = array_map(fn ($args) => new Process([PHP_BINARY, __FILE__, ...$args], getcwd(), [...$env, 'DRILL_AT' => $at]), $commands);
        array_map(fn (Process $p) => $p->start(), $processes);
        $out = array_map(fn (Process $p) => $p->wait() === 0 ? trim($p->getOutput()) : throw new RuntimeException($p->getErrorOutput()), $processes);
        sort($out);

        return $out;
    };

    [$one] = Topics::ingest($brand, null, [['title' => 'Ice in a glass']], 'owner');
    $output = $spawn(array_map(fn () => [(string) Str::uuid()], range(1, 5)));
    checkDrill(count(array_keys($output, $one)) === 1 && count(array_keys($output, 'empty')) === 4, 'One candidate must serve only one slot.');
    Topics::ingest($brand, null, [['title' => 'The open ocean'], ['title' => 'A lamp in the dark'], ['title' => 'Rain on glass']], 'ai');
    $slot = (string) Str::uuid();
    $output = $spawn(array_fill(0, 5, [$slot]));
    checkDrill(count(array_unique($output)) === 1 && $output[0] !== 'empty' && DB::table('topic_candidates')->where('reserved_for', $slot)->count() === 1, 'The same slot must converge on one candidate.');
    // Two ranked candidates, five different slots: two distinct winners, the losers see an empty queue.
    DB::table('topic_candidates')->where('state', 'available')->delete();
    $pair = Topics::ingest($brand, null, [['title' => 'Snow on the roof'], ['title' => 'A candle flame']], 'ai');
    $output = $spawn(array_map(fn () => [(string) Str::uuid()], range(1, 5)));
    $won = array_values(array_diff($output, ['empty']));
    sort($pair);
    sort($won);
    checkDrill($won === $pair && DB::table('topic_candidates')->whereIn('id', $pair)->where('state', 'reserved')->distinct()->count('reserved_for') === 2, 'Each candidate must go to exactly one slot.');
    echo "PASS PostgreSQL topics. Five competing slots claimed one owner topic once. Five simultaneous retries converged on one ranked topic. Five slots shared two ranked topics without a double claim.\n";
} finally {
    DB::purge('pgsql');
    if (is_file($env['APP_CONFIG_CACHE'])) {
        unlink($env['APP_CONFIG_CACHE']);
    }
    $admin->exec("DROP DATABASE $name WITH (FORCE)");
}
