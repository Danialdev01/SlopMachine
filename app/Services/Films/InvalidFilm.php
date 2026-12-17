<?php

namespace App\Services\Films;

/** A film plan that cannot be used. Each problem is safe to show and to send back to the writer. */
final class InvalidFilm extends \RuntimeException
{
    /** @param list<string> $problems */
    public function __construct(public readonly array $problems)
    {
        parent::__construct('The video plan needs changes: '.implode(' ', array_slice($problems, 0, 4)));
    }
}
