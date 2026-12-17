<?php

namespace App\Services;

use App\Support\Detached;
use App\Support\Outbound;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\File;
use Illuminate\Support\Str;
use Illuminate\Validation\ValidationException;
use Symfony\Component\Process\InputStream;
use Throwable;

/**
 * Browser sign-in for a subscription profile. The vendor's own CLI runs its login command in a detached
 * process, because a login outlives the request that starts it. The two sides share one private folder per
 * attempt: the process writes state.json and the web side drops the pasted code in `input`. Deleting the
 * folder cancels the attempt. The link and codes never reach a log, the database or the cache.
 *
 * The login is made in a staging folder and replaces the profile's login only once the CLI confirms a
 * subscription, so a cancelled or failed attempt leaves the old sign-in working.
 */
final class SubscriptionLogin
{
    public const TOOLS = ['codex' => CodexSubscription::class, 'claude-code' => ClaudeSubscription::class];

    /** A shorter life than either vendor gives its codes. */
    public const SECONDS = 600;

    /** Claude's code has two parts joined by #. Control characters would reach the terminal. */
    private const CODE = '~^[A-Za-z0-9_\-.+/=%]{4,1000}#[A-Za-z0-9_\-.+/=%]{4,1000}$~D';

    private const HOSTS = ['codex' => 'openai\.com|chatgpt\.com', 'claude-code' => 'claude\.ai|claude\.com|anthropic\.com'];

    /** @return array<string, mixed> */
    public static function start(object $row, int $user): array
    {
        $tool = self::TOOLS[$row->platform];
        $reason = match (true) {
            Outbound::paused() => 'Outbound work is paused on the server.',
            ! $tool::installed() => ($row->platform === 'codex' ? 'Codex is not installed on the studio server (CODEX_BINARY).' : 'Claude Code is not installed on the studio server (CLAUDE_BINARY).'),
            default => null,
        };
        $lock = Cache::lock(self::lock($row), 10);
        if (! $reason && ! $lock->get()) {
            $reason = 'This account is writing now. Sign in when it finishes.';
        }
        if ($reason) {
            throw ValidationException::withMessages(['connection' => $reason]);
        }
        $lock->release();
        self::cancel($row->id);
        $attempt = (string) Str::uuid();
        File::makeDirectory(self::folder($row->id, $attempt).'/home', 0700, true);
        self::write($row->id, $attempt, ['state' => 'starting', 'user' => $user, 'expires' => time() + self::SECONDS]);
        // The process ends itself after SECONDS.
        Detached::artisan('studio:subscription-login', $row->id, $attempt);

        return self::read($row, $attempt, $user);
    }

    /** What the person who started this attempt may see. */
    public static function read(object $row, string $attempt, int $user): array
    {
        $state = self::state($row->id, $attempt);
        abort_unless($state && $state['user'] === $user, 404);
        // The process reports its own end. Past the deadline it was lost with the server.
        $left = $state['expires'] - time();
        if (! in_array($state['state'], ['done', 'failed'], true) && $left < -30) {
            $state = ['state' => 'failed', 'message' => 'The sign-in expired. Start again for a new link.'];
        } elseif ($state['state'] === 'starting' && $left < self::SECONDS - 60) {
            $state = ['state' => 'failed', 'message' => 'The sign-in did not start. Check the server connection, then try again.'];
        }

        return ['id' => $attempt, 'state' => $state['state'], 'link' => $state['link'] ?? null, 'code' => $state['code'] ?? null, 'message' => $state['message'] ?? null];
    }

    public static function submit(object $row, string $attempt, int $user, #[\SensitiveParameter] string $code): array
    {
        $state = self::read($row, $attempt, $user);
        $code = preg_replace('/[\s\p{Cf}]+/u', '', $code) ?? '';
        if ($row->platform !== 'claude-code' || ! preg_match(self::CODE, $code)) {
            throw ValidationException::withMessages(['code' => 'Copy the whole code from Claude, including the # in the middle.']);
        }
        if ($state['state'] !== 'waiting') {
            throw ValidationException::withMessages(['code' => 'This sign-in is not waiting for a code. Start again.']);
        }
        self::put($row->id, $attempt, 'input', $code);

        return [...$state, 'state' => 'checking', 'message' => null];
    }

    /** Ends every attempt for a profile: its process stops when the folder is gone. */
    public static function cancel(string $id): void
    {
        if (Str::isUuid($id)) {
            File::deleteDirectory(storage_path('app/private/logins/'.$id));
        }
    }

    /** The detached process. Drives the CLI until it signs in, fails, expires or is cancelled. */
    public static function run(string $id, string $attempt): bool
    {
        $row = DB::table('studio_connections')->whereIn('platform', array_keys(self::TOOLS))->find($id);
        $state = self::state($id, $attempt);
        if (! $row || ! $state || $state['state'] !== 'starting') {
            return false;
        }
        $tool = self::TOOLS[$row->platform];
        $folder = self::folder($id, $attempt);
        $show = function (array $change) use (&$state, $id, $attempt) {
            $state = [...$state, ...$change];

            return self::write($id, $attempt, $state);
        };
        $end = fn (?string $problem) => $show(['state' => $problem ? 'failed' : 'done', 'message' => $problem, 'link' => null, 'code' => null]);
        $work = storage_path('app/private/login-'.Str::uuid());
        $input = new InputStream;
        $process = null;
        try {
            File::makeDirectory($work, 0700, true);
            $process = $tool::signIn($folder.'/home', $work)->setTimeout(null)->setInput($input);
            $process->start();
            $text = '';
            while ($process->isRunning()) {
                $text = substr($text.$process->getIncrementalOutput(), -65536);
                clearstatcache(); // PHP remembers that a file exists after another process deletes it
                if (! is_file($folder.'/state.json')) {
                    return false; // cancelled
                }
                if (time() > $state['expires']) {
                    $end('The sign-in expired. Start again for a new link.');

                    return false;
                }
                if ($state['state'] === 'starting' && ($found = self::prompt($row->platform, $text)) && ! $show(['state' => 'waiting', ...$found])) {
                    return false;
                }
                if ($state['state'] === 'waiting' && is_file($folder.'/input')) {
                    $code = (string) file_get_contents($folder.'/input');
                    File::delete($folder.'/input');
                    $text = '';
                    $show(['state' => 'checking', 'message' => null]);
                    $input->write($code."\r");
                    unset($code);
                } elseif ($state['state'] === 'checking' && preg_match('/invalid code|paste code here/i', $text)) {
                    // Only output after the code counts, so this is a second request for it.
                    $show(['state' => 'waiting', 'message' => 'Claude did not accept that code. Copy all of it, including the #.']);
                }
                usleep(200_000);
            }
            if (! $process->isSuccessful() || ! $tool::signedIn($folder.'/home')) {
                $end($row->platform === 'codex'
                    ? 'ChatGPT did not finish the sign-in. Check that device code login is on in ChatGPT under Settings, Security, then try again.'
                    : 'Claude did not finish the sign-in. A code works once and only with the link it came from. Start again for a new link.');

                return false;
            }
            $saved = Cache::lock(self::lock($row), 60)->block(60, fn () => DB::transaction(function () use ($tool, $row, $folder) {
                clearstatcache();
                // Signing in replaces a saved setup token, so one profile never has two identities.
                if (! is_file($folder.'/state.json') || ! DB::table('studio_connections')->where('id', $row->id)->lockForUpdate()->exists()) {
                    return false;
                }
                DB::table('studio_connections')->where('id', $row->id)->update(['secret' => null, 'updated_at' => now()]);
                $tool::adopt($row->id, $folder.'/home');

                return true;
            }));

            return $saved && $end(null);
        } catch (Throwable) {
            // Process errors can contain the link or the code.
            $end('The sign-in could not be completed. Try again.');

            return false;
        } finally {
            $input->close();
            $process?->stop(3);
            File::deleteDirectory($work);
            File::deleteDirectory($folder.'/home');
            clearstatcache();
            if (! is_file($folder.'/state.json')) {
                File::deleteDirectory($folder);
            }
        }
    }

    /** The link, and for Codex the device code, once the CLI has printed them completely. */
    private static function prompt(string $platform, string $text): ?array
    {
        $host = '~^https://(?:[a-z0-9-]+\.)*(?:'.self::HOSTS[$platform].')/[\x21-\x7E]*$~D';
        // A terminal hyperlink (OSC 8) is never wrapped, unlike the visible text.
        preg_match('/\e\]8;[^;\a\e]*;(https:[^\s\a\e]+)(?:\a|\e\\\\)/', $text, $found);
        $plain = preg_replace(['/\e\][^\a\e]*(?:\a|\e\\\\)/', '/\e\[[0-?]*[ -\/]*[@-~]/'], '', $text);
        if (! $found) {
            preg_match('~(https://\S+)\s~', $plain, $found);
        }
        $link = $found[1] ?? '';
        if (! preg_match($host, $link)) {
            return null;
        }
        if ($platform !== 'codex') {
            return ['link' => $link, 'code' => null];
        }

        return preg_match('/\b([A-Z0-9]{4}-[A-Z0-9]{4,6})\s/', Str::after($plain, $link), $code) ? ['link' => $link, 'code' => $code[1]] : null;
    }

    public static function lock(object $row): string
    {
        return ($row->platform === 'claude-code' ? 'claude' : 'codex').'-profile:'.$row->id;
    }

    private static function folder(string $id, string $attempt): string
    {
        abort_unless(Str::isUuid($id) && Str::isUuid($attempt), 404);

        return storage_path("app/private/logins/$id/$attempt");
    }

    private static function state(string $id, string $attempt): ?array
    {
        $state = json_decode((string) @file_get_contents(self::folder($id, $attempt).'/state.json'), true);

        return is_array($state) ? $state : null;
    }

    private static function write(string $id, string $attempt, array $state): bool
    {
        return self::put($id, $attempt, 'state.json', json_encode($state, JSON_THROW_ON_ERROR));
    }

    /** Written whole or not at all. Fails when the attempt was cancelled. */
    private static function put(string $id, string $attempt, string $name, #[\SensitiveParameter] string $content): bool
    {
        $path = self::folder($id, $attempt).'/'.$name;
        $mask = umask(0077);
        try {
            return @file_put_contents($path.'.new', $content) !== false && @rename($path.'.new', $path);
        } finally {
            umask($mask);
        }
    }
}
