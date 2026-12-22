<?php

namespace App\Services\Films;

use App\Services\Creative\Craft;

/**
 * film.v1 (contracts/film). The plan comes from an AI or from the owner's edits, so nothing in it is
 * trusted: unknown fields are dropped, cosmetic slips fall back to a default, and anything that would
 * change the story (lines, hooks, shots, cast) is reported as a problem instead of guessed.
 */
final class FilmContract
{
    public const VERSION = 'film.v1';

    /** The largest reply worth reading. */
    public const MAX_BYTES = 400000;

    private static ?array $words = null;

    /** @var list<string> */
    private array $problems = [];

    public static function vocabulary(): array
    {
        return self::$words ??= array_filter(json_decode(file_get_contents(base_path('contracts/film/vocabulary.v1.json')), true, 8, JSON_THROW_ON_ERROR), 'is_array');
    }

    /** Read the JSON object inside an AI reply, with or without a code fence or a sentence around it. */
    public static function parse(string $reply): array
    {
        return self::check(self::json($reply));
    }

    public static function json(string $reply): array
    {
        $start = strpos($reply, '{');
        $end = strrpos($reply, '}');
        $data = strlen($reply) <= self::MAX_BYTES && $start !== false && $end > $start
            ? json_decode(substr($reply, $start, $end - $start + 1), true, 32) : null;
        if (! is_array($data)) {
            throw new InvalidFilm(['The reply is not one complete JSON object.']);
        }

        return $data;
    }

    public static function check(array $data): array
    {
        $self = new self;
        $film = $self->film($data);
        if ($self->problems) {
            throw new InvalidFilm($self->problems);
        }

        return $film;
    }

    private function film(array $d): array
    {
        $v = self::vocabulary();
        $idea = $this->map($d['idea'] ?? null);
        $cast = [];
        foreach ($this->rows($d['cast'] ?? null, 4) as $i => $c) {
            $id = self::id($c['id'] ?? '');
            if ($id === '' || isset($cast[$id])) {
                $this->problems[] = 'Cast member '.($i + 1).' needs its own short id.';

                continue;
            }
            $cast[$id] = ['id' => $id, 'name' => self::text($c['name'] ?? '', 60), 'role' => self::text($c['role'] ?? '', 120), 'description' => self::text($c['description'] ?? '', 300),
                'outfit' => self::word($c, 'outfit', 'plain'), 'coat' => self::color($c['coat'] ?? null, '#26304A'), 'trousers' => self::color($c['trousers'] ?? null, '#2E3440'),
                'accent' => self::color($c['accent'] ?? null, '#C9A23A'), 'hat' => self::word($c, 'hat', 'none'), 'hat_color' => self::color($c['hat_color'] ?? null, '#1A2036'),
                'head' => self::word($c, 'head', 'bean'), 'build' => self::word($c, 'build', 'bean'), 'facial_hair' => self::word($c, 'facial_hair', 'none'),
                'hair' => self::word($c, 'hair', 'none'), 'hair_color' => self::color($c['hair_color'] ?? null, '#3A2A20'), 'glasses' => ($c['glasses'] ?? false) === true];
        }
        if (! $cast) {
            $this->problems[] = 'Add at least one character to cast.';
        }
        $objects = [];
        foreach ($this->rows($d['objects'] ?? null, 4) as $o) {
            $id = self::id($o['id'] ?? '');
            $parts = [];
            foreach ($this->rows($o['parts'] ?? null, 24) as $p) {
                $parts[] = ['shape' => self::word($p, 'shape', 'box'), 'size' => self::triple($p['size'] ?? null, .02, 6, .3), 'at' => self::triple($p['at'] ?? null, -6, 8, 0),
                    'turn' => self::triple($p['turn'] ?? null, -360, 360, 0), 'color' => self::color($p['color'] ?? null, '#888888'), 'material' => self::word($p, 'material', 'matte')];
            }
            if ($id !== '' && $parts && ! isset($objects[$id]) && ! isset($cast[$id]) && ! in_array($id, $v['prop'], true)) {
                $objects[$id] = ['id' => $id, 'name' => self::text($o['name'] ?? '', 60), 'parts' => $parts];
            }
        }
        $hooks = [];
        foreach ($this->rows($d['hooks'] ?? null, 3) as $h) {
            $text = self::text($h['text'] ?? '', 200);
            if ($text !== '') {
                $hooks[] = ['formula' => isset(Craft::HOOKS[$h['formula'] ?? '']) ? $h['formula'] : 'contradiction', 'text' => $text];
            }
        }
        if (count($hooks) !== 3) {
            $this->problems[] = 'Give exactly three hooks.';
        }
        $hook = self::number($d['hook'] ?? 0, 0, 2, 0);
        $shots = [];
        foreach (is_array($d['shots'] ?? null) ? array_values($d['shots']) : [] as $n => $s) {
            if (! is_array($s) || $n >= 40) {
                $this->problems[] = $n >= 40 ? 'Use at most 40 shots.' : 'Shot '.($n + 1).' is not an object.';

                break;
            }
            $shots[] = $this->shot($s, $n + 1, $cast, $objects);
        }
        // One note per place and time the shots use: what the set looks like, for the designs and the scene.
        $sets = [];
        foreach ($this->rows($d['sets'] ?? null, 24) as $row) {
            $key = self::word($row, 'set', 'village').':'.self::word($row, 'time', 'day').':'.self::word($row, 'light', 'sun');
            $note = self::text($row['description'] ?? '', 300);
            if ($note !== '' && in_array($key, array_map(fn ($s) => self::setKey($s), $shots), true)) {
                $sets[$key] = ['set' => $row['set'], 'time' => $row['time'], 'light' => $row['light'], 'description' => $note];
            }
        }
        if (count($shots) < 6) {
            $this->problems[] = 'Use at least 6 shots.';
        }
        $title = self::text($d['title'] ?? '', 100);
        if ($title === '') {
            $this->problems[] = 'Give the video a title.';
        }

        return ['schema' => self::VERSION, 'language' => ($d['language'] ?? 'en') === 'ms' ? 'ms' : 'en', 'title' => $title,
            'titles' => self::list($d['titles'] ?? null, 3, 100), 'story' => self::word($d, 'story', 'inside'),
            'idea' => ['summary' => self::text($idea['summary'] ?? '', 600), 'mechanism' => self::text($idea['mechanism'] ?? '', 600), 'looks_wrong' => self::text($idea['looks_wrong'] ?? '', 400),
                'imagined' => ($idea['imagined'] ?? false) === true,
                'facts' => array_values(array_filter(array_map(fn ($f) => ['text' => self::text($f['text'] ?? '', 400), 'source' => self::url($f['source'] ?? '')], $this->rows($idea['facts'] ?? null, 8)), fn ($f) => $f['text'] !== '')),
                'invented' => self::list($idea['invented'] ?? null, 8, 300), 'unverified' => self::list($idea['unverified'] ?? null, 8, 300)],
            'hooks' => $hooks, 'hook' => $hook, 'caption' => self::text($d['caption'] ?? '', 1500, true),
            'hashtags' => array_values(array_unique(array_filter(array_map(fn ($t) => ($t = preg_replace('/[^\pL\pN_]/u', '', $t)) === '' ? '' : '#'.$t, self::list($d['hashtags'] ?? null, 8, 60))))),
            'cast' => array_values($cast), 'objects' => array_values($objects), 'sets' => array_values($sets), 'shots' => $shots];
    }

    /** The set group a shot belongs to: place, time and light. */
    public static function setKey(array $shot): string
    {
        return "{$shot['set']}:{$shot['time']}:{$shot['light']}";
    }

    /** Who says each line: "narrator" or a cast id. */
    public static function speakers(array $plan): array
    {
        $names = ['narrator' => 'Narrator'] + array_column(array_map(fn ($c) => ['id' => $c['id'], 'name' => $c['name'] ?: $c['id']], $plan['cast'] ?? []), 'name', 'id');
        $used = array_unique(array_map(fn ($s) => $s['speaker'] ?? 'narrator', $plan['shots'] ?? []));

        return array_intersect_key($names, array_flip($used));
    }

    private function shot(array $s, int $n, array $cast, array $objects): array
    {
        $line = self::text($s['line'] ?? '', 400);
        $words = Craft::words($line);
        if ($words < 2 || $words > 40) {
            $this->problems[] = "Shot $n needs a line of 2 to 40 words.";
        }
        $camera = $this->map($s['camera'] ?? null);
        $actors = [];
        foreach ($this->rows($s['actors'] ?? null, 4) as $a) {
            $id = self::id($a['id'] ?? '');
            if (! isset($cast[$id])) {
                $this->problems[] = "Shot $n uses a character that is not in cast.";

                continue;
            }
            $actors[$id] = ['id' => $id, 'at' => self::spot($a['at'] ?? null), 'facing' => ($a['facing'] ?? '') === 'left' ? 'left' : 'right',
                'mood' => self::word($a, 'mood', 'intent'), 'action' => self::word($a, 'action', 'stand'), 'held' => self::word($a, 'held', 'none')];
        }
        $props = [];
        foreach ($this->rows($s['props'] ?? null, 8) as $p) {
            $kind = is_string($p['kind'] ?? null) ? $p['kind'] : '';
            if (! isset($objects[$kind]) && ! in_array($kind, self::vocabulary()['prop'], true)) {
                continue; // A prop the template cannot draw. The story does not depend on it.
            }
            $props[] = ['kind' => $kind, 'at' => self::spot($p['at'] ?? null), 'scale' => self::number($p['scale'] ?? 1, .2, 4, 1.0), 'turn' => self::number($p['turn'] ?? 0, -360, 360, 0.0),
                'color' => self::color($p['color'] ?? null, ''), 'motion' => self::word($p, 'motion', 'none'), 'text' => self::text($p['text'] ?? '', 40)];
        }
        $focus = self::id($camera['focus'] ?? '');

        $speaker = is_string($s['speaker'] ?? null) && isset($cast[$s['speaker']]) ? $s['speaker'] : 'narrator';

        return ['beat' => self::text($s['beat'] ?? '', 40) ?: "Shot $n", 'speaker' => $speaker, 'line' => $line, 'direction' => str_replace(['[', ']'], '', self::text($s['direction'] ?? '', 80)),
            'visual' => self::text($s['visual'] ?? '', 300), 'set' => self::word($s, 'set', 'village'), 'time' => self::word($s, 'time', 'day'), 'light' => self::word($s, 'light', 'sun'),
            'camera' => ['framing' => self::word($camera, 'framing', 'medium'), 'move' => self::word($camera, 'move', 'push_in'),
                'focus' => isset($actors[$focus]) || in_array($focus, array_column($props, 'kind'), true) ? $focus : (array_key_first($actors) ?? 'scene')],
            'actors' => array_values($actors), 'props' => $props, 'effect' => self::word($s, 'effect', 'none'), 'sound' => self::text($s['sound'] ?? '', 120)];
    }

    private function map(mixed $value): array
    {
        return is_array($value) ? $value : [];
    }

    /** @return list<array> */
    private function rows(mixed $value, int $max): array
    {
        return is_array($value) ? array_slice(array_values(array_filter($value, 'is_array')), 0, $max) : [];
    }

    private static function word(array $row, string $key, string $default): string
    {
        $value = $row[$key] ?? null;

        return is_string($value) && in_array($value, self::vocabulary()[$key], true) ? $value : $default;
    }

    public static function text(mixed $value, int $max, bool $lines = false): string
    {
        if (! is_string($value) || ! mb_check_encoding($value, 'UTF-8')) {
            return '';
        }
        $value = preg_replace($lines ? '/[^\P{C}\n]+/u' : '/\p{C}+/u', ' ', $value);

        return trim(mb_substr($lines ? $value : preg_replace('/\s+/u', ' ', $value), 0, $max));
    }

    private static function id(mixed $value): string
    {
        return is_string($value) && preg_match('/^[a-z0-9_]{1,20}$/D', $value) ? $value : '';
    }

    private static function color(mixed $value, string $default): string
    {
        return is_string($value) && preg_match('/^#[0-9a-f]{6}$/iD', $value) ? strtoupper($value) : $default;
    }

    private static function url(mixed $value): string
    {
        return is_string($value) && strlen($value) <= 500 && preg_match('#^https?://[^\s<>"]+$#iD', $value) && filter_var($value, FILTER_VALIDATE_URL) ? $value : '';
    }

    private static function number(mixed $value, float|int $min, float|int $max, float|int $default): float|int
    {
        if (! is_int($value) && ! is_float($value)) {
            return $default;
        }
        $value = max($min, min($max, $value));

        return is_int($default) ? (int) $value : round((float) $value, 3);
    }

    private static function triple(mixed $value, float $min, float $max, float $default): array
    {
        return array_map(fn ($i) => self::number(is_array($value) ? ($value[$i] ?? null) : null, $min, $max, $default), [0, 1, 2]);
    }

    /** A place on the ground: x from left to right, z towards the camera. */
    private static function spot(mixed $value): array
    {
        return [self::number(is_array($value) ? ($value[0] ?? null) : null, -6, 6, 0.0), self::number(is_array($value) ? ($value[1] ?? null) : null, -10, 2, 0.0)];
    }

    /** @return list<string> */
    private static function list(mixed $value, int $max, int $length): array
    {
        return is_array($value) ? array_slice(array_values(array_filter(array_map(fn ($v) => self::text($v, $length), $value), fn ($v) => $v !== '')), 0, $max) : [];
    }
}
