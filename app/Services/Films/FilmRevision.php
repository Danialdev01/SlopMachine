<?php

namespace App\Services\Films;

/**
 * What the owner may ask the AI for in each step, and what its reply may touch. A reply only ever lands in
 * the fields of its task, so asking for new pictures cannot rewrite the script.
 */
final class FilmRevision
{
    public const TASKS = ['idea' => 'Improving the idea', 'script' => 'Changing the script', 'look' => 'Changing the pictures', 'voice' => 'Directing the voice', 'post' => 'Writing the post text'];

    /** @var array<string, array{plan: list<string>, shot: list<string>}> */
    public const FIELDS = [
        'look' => ['plan' => ['cast', 'objects'], 'shot' => ['visual', 'set', 'time', 'light', 'camera', 'actors', 'props', 'effect']],
        'voice' => ['plan' => [], 'shot' => ['direction', 'sound']],
        'post' => ['plan' => ['title', 'titles', 'caption', 'hashtags'], 'shot' => []],
    ];

    /** Fields that never reach the finished video. */
    private const POST = ['title' => 1, 'titles' => 1, 'caption' => 1, 'hashtags' => 1];

    /**
     * The whole plan after the reply, checked.
     *
     * @param  list<int>  $only  shots the owner picked, from 0; empty means all
     */
    public static function apply(array $plan, string $task, string $reply, array $only = []): array
    {
        if ($task === 'script') {
            $next = ['language' => $plan['language']] + FilmContract::parse($reply);
        } else {
            $given = FilmContract::json($reply);
            $next = array_intersect_key($given, array_flip(self::FIELDS[$task]['plan'])) + $plan;
            $allowed = array_flip(self::FIELDS[$task]['shot']);
            foreach ($allowed && is_array($given['shots'] ?? null) ? $given['shots'] : [] as $row) {
                $i = is_array($row) && is_int($row['shot'] ?? null) ? $row['shot'] - 1 : -1;
                if (isset($plan['shots'][$i]) && (! $only || in_array($i, $only, true))) {
                    if (is_array($row['camera'] ?? null)) {
                        $row['camera'] += $next['shots'][$i]['camera'];
                    }
                    $next['shots'][$i] = array_intersect_key($row, $allowed) + $next['shots'][$i];
                }
            }
        }
        $next = FilmContract::check($next);
        if ($next === FilmContract::check($plan)) {
            throw new InvalidFilm(['The reply changed nothing. Return the changed fields in the requested format.']);
        }

        return $next;
    }

    /** @return array{title: string, description: string} */
    public static function idea(string $reply): array
    {
        $given = FilmContract::json($reply);
        $idea = ['title' => FilmContract::text($given['title'] ?? '', 100), 'description' => FilmContract::text($given['description'] ?? '', 4000, true)];
        if (in_array('', $idea, true)) {
            throw new InvalidFilm(['Give both a title and a description.']);
        }

        return $idea;
    }

    /**
     * Film fields for a plan that replaces the current one. The approval stays while every still matches,
     * and the video stays current while only the post text differs.
     */
    public static function replaced(object $film, array $plan): array
    {
        $version = (int) $film->version + 1;
        $next = ['plan' => json_encode($plan, JSON_THROW_ON_ERROR), 'version' => $version, 'approved' => null];
        if ($film->approved !== null && (int) $film->approved === (int) $film->version && Films::stale((object) ($next + (array) $film)) === []) {
            $next['approved'] = $version;
        }
        $video = json_decode((string) $film->video, true);
        $shown = fn (array $p) => FilmContract::check(array_diff_key($p, self::POST) + ['title' => '-']);
        if ($video && $video['version'] === (int) $film->version && $shown($plan) === $shown(json_decode($film->plan, true))) {
            $next['video'] = json_encode(['version' => $version] + $video, JSON_THROW_ON_ERROR);
        }

        return $next;
    }
}
