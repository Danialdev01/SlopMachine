<?php

namespace App\Services\Films;

use App\Services\Creative\Craft;

/**
 * The "3D Animated Template": the owner's licensed skill folder, read where it lies. Its licence
 * forbids sharing any part, so its text reaches only the AI the owner picked and its drawing kit only
 * the renderer on this server. Nothing from it is stored or shown by the studio.
 */
final class SkillKit
{
    public const ID = 'animated_3d';

    /** Headings of SKILL.md that shape the story and the storyboard. Build and delivery steps are the renderer's job. */
    private const CHAPTERS = [1, 2, 3, 4, 5, 8, 11];

    private static function root(): string
    {
        return rtrim((string) config('films.animated_3d'), '/');
    }

    public static function source(): string
    {
        return self::root().'/references/source/src';
    }

    public static function installed(): bool
    {
        return is_file(self::root().'/SKILL.md') && is_file(self::source().'/draw.ts');
    }

    public static function reason(): ?string
    {
        return match (true) {
            ! self::installed() => 'Copy the licensed skill folder to this server first.',
            ! config('films.renderer') => 'The video renderer is switched off on this server (FILM_RENDERER).',
            default => null,
        };
    }

    /** The skill's own story chapters, or the studio's writing rules when the folder is missing. */
    public static function rules(): string
    {
        $text = self::installed() ? (string) file_get_contents(self::root().'/SKILL.md') : '';
        $chapters = [];
        foreach (preg_split('/^(?=## )/m', $text) ?: [] as $part) {
            if (preg_match('/^## (?:(\d+)\.|YOUR ROLE)/', $part, $m) && (! isset($m[1]) || in_array((int) $m[1], self::CHAPTERS, true))) {
                $chapters[] = trim($part, "\n- ");
            }
        }

        $chain = self::root().'/references/templates/build-chain-template.md';
        if ($chapters && is_file($chain)) {
            $chapters[] = trim((string) file_get_contents($chain));
        }

        return $chapters ? implode("\n\n", $chapters) : Craft::guidance();
    }
}
