<?php

namespace App\Services\Publishing\Adapters;

use App\Services\Accounts;
use Illuminate\Support\Facades\Validator;
use Illuminate\Validation\ValidationException;

/**
 * One destination platform. An adapter only shapes scoped, private-by-default metadata, reports
 * whether its local fixture transport may run and states its real readiness. No adapter holds a
 * provider session or makes a network call; YouTube uploads stay in Publications/YouTube.php.
 */
abstract class Adapter
{
    /** Local field limits used before packaging. They are conservative studio limits, not a provider claim. */
    public const TITLE = 100;

    public const CAPTION = 2200;

    public const HASHTAGS = 30;

    abstract public function platform(): string;

    abstract public function label(): string;

    abstract public function host(): string;

    /** Platform fields from validated common metadata. Nothing outside this list is packaged. */
    abstract protected function fields(string $title, string $caption): array;

    public function metadata(array $data): array
    {
        abort_unless(($data['platform'] ?? null) === $this->platform(), 422);
        // A missing privacy value defaults to private; any other value is refused, never widened.
        $safe = Validator::make($data + ['privacy' => 'private'], [
            'title' => 'required|string|max:'.static::TITLE, 'description' => 'present|string|max:5000',
            'hashtags' => 'array|max:'.static::HASHTAGS, 'hashtags.*' => 'string|max:100', 'language' => 'required|in:ms,en', 'privacy' => 'required|in:private',
        ])->validate();
        $caption = trim($safe['description'].' '.implode(' ', $safe['hashtags'] ?? []));
        $fields = $this->fields($safe['title'], $caption);
        foreach (['caption', 'description'] as $key) {
            if (isset($fields[$key]) && mb_strlen($fields[$key]) > static::CAPTION) {
                throw ValidationException::withMessages(['description' => $this->label().' allows at most '.static::CAPTION.' caption characters.']);
            }
        }

        return ['platform' => $this->platform(), 'language' => $safe['language'], 'visibility' => 'private'] + $fields;
    }

    /** The deterministic fixture transport runs only in local and testing environments. */
    public function simulated(): bool
    {
        return app()->environment('testing', 'local');
    }

    /** Whether this build has a server-side upload route for the platform. */
    public function apiRoute(): bool
    {
        return false;
    }

    /**
     * Real readiness is never inferred from the simulator. Without a live client, verified
     * credentials, an authorized sample and owner approval it stays not ready.
     *
     * @return array{state: string, reason: string}
     */
    public function real(): array
    {
        return ['state' => 'not_ready', 'reason' => $this->label().' has no live API client in this build. Use the export package.'];
    }

    /** Why an API delivery to this account is not authorized, or null when it is. */
    public function authorization(object $brand, ?object $account): ?string
    {
        return $this->apiRoute() ? Accounts::authorization($brand, $account) : 'no_api_route';
    }
}
