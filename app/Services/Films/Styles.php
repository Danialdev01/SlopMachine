<?php

namespace App\Services\Films;

/**
 * The video styles of doorlessai/explainer-video (MIT), read from contracts/film/styles.v1.json.
 * scripts/explainer-styles.mjs builds that file and the preview frames in public/styles.
 * A film without a style is on Auto: the AI picks one when it improves the idea or writes the draft.
 */
final class Styles
{
    private static ?array $catalog = null;

    public static function catalog(): array
    {
        return self::$catalog ??= json_decode((string) file_get_contents(base_path('contracts/film/styles.v1.json')), true, 16, JSON_THROW_ON_ERROR);
    }

    /** Props for the picker, in catalog order. */
    public static function page(): array
    {
        $catalog = self::catalog();

        return ['collections' => $catalog['collections'], 'source' => $catalog['source'],
            'styles' => array_map(fn ($s) => ['id' => $s['id'], 'collection' => $s['collection'], 'title' => $s['title'], 'tagline' => $s['tagline'],
                'best_for' => $s['best_for'], 'inspired_by' => $s['inspired_by']['name'] ?? null, 'image' => "/styles/{$s['id']}.webp"], $catalog['styles'])];
    }

    /** @return list<string> */
    public static function ids(): array
    {
        return array_column(self::catalog()['styles'], 'id');
    }

    public static function find(?string $id): ?array
    {
        foreach ($id === null ? [] : self::catalog()['styles'] as $style) {
            if ($style['id'] === $id) {
                return $style;
            }
        }

        return null;
    }

    /** Every style on one short line, for an AI that has to choose. */
    public static function choices(): string
    {
        return implode("\n", array_map(fn ($s) => "{$s['id']}: {$s['title']}. ".implode('; ', $s['best_for']), self::catalog()['styles']));
    }

    /** How the chosen style should steer the writing. The renderer cannot copy the look yet, so this guides colour, light, sets and pace. */
    public static function direction(array $style): string
    {
        return "VIDEO STYLE: {$style['title']}. {$style['tagline']}\nBest for: ".implode('; ', $style['best_for'])
            ."\nPalette: ".implode(' ', $style['palette'])
            ."\nUse this palette for the cast, objects and props, and choose sets, light, camera moves and pacing that suit this style.";
    }

    /**
     * The style the AI chose in a reply, for a film on Auto. A film that already has a style keeps it.
     * A missing choice leaves the film on Auto; an unknown one is sent back to the AI to fix.
     */
    public static function picked(array $reply, object $film): ?string
    {
        if ($film->style !== null) {
            return null;
        }
        $id = is_string($reply['style'] ?? null) ? trim($reply['style']) : '';
        if ($id !== '' && ! self::find($id)) {
            throw new InvalidFilm(['"style" must be one of the style ids in the list.']);
        }

        return $id === '' ? null : $id;
    }
}
