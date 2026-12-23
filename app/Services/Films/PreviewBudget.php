<?php

namespace App\Services\Films;

use App\Support\ServiceFailed;

/**
 * A worker drains one job at a time. Repairs share the original deadline.
 *
 * Cast and sets keeps two clocks. Queue time and drawing share the five-minute drawing budget. Writing the
 * film's scene module is slow with some models (eight to nine minutes for a 16-shot film), so the writer has
 * its own clock (films.design_writer_seconds) and the drawing clock pauses while the AI writes. A writer only
 * starts while at least a minute of drawing time is left.
 */
final class PreviewBudget
{
    public const SECONDS = 300;

    public const DESIGN_SECONDS = 300;

    /** The longest a design writer may run in total. Subscription writers stop their process at 900 s. */
    public const DESIGN_WRITER_CEILING = 840;

    /** Drawing time a design writer always leaves. */
    public const DRAWING_RESERVE = 60;

    private static bool $designs = false;

    private static ?float $start = null;

    /** Seconds the design writer has used so far, and when its current call began. */
    private static float $writerSpent = 0.0;

    private static ?float $writerSince = null;

    public static function start(int $queuedSeconds = 0, bool $designs = false): void
    {
        self::$designs = $designs;
        self::$writerSpent = 0.0;
        self::$writerSince = null;
        self::$start = self::now() - max(0, $queuedSeconds);
    }

    public static function clear(): void
    {
        self::$designs = false;
        self::$start = null;
        self::$writerSpent = 0.0;
        self::$writerSince = null;
    }

    public static function isDesign(): bool
    {
        return self::$designs;
    }

    /** The design writer's limit in seconds. */
    public static function designWriterSeconds(): int
    {
        return max(1, min(self::DESIGN_WRITER_CEILING, (int) config('films.design_writer_seconds', self::DESIGN_WRITER_CEILING)));
    }

    /** The AI starts writing: the drawing clock pauses for a design sheet. */
    public static function writing(): void
    {
        if (self::$designs && self::$start !== null && self::$writerSince === null) {
            self::$writerSince = self::now();
        }
    }

    /** The AI stopped writing: the drawing clock runs again. */
    public static function written(): void
    {
        if (self::$writerSince !== null) {
            self::$writerSpent += self::now() - self::$writerSince;
            self::$writerSince = null;
        }
    }

    /** Seconds the design writer has used, including a call in progress. */
    private static function writerUsed(): float
    {
        return self::$writerSpent + (self::$writerSince === null ? 0.0 : self::now() - self::$writerSince);
    }

    public static function remaining(bool $writer = false): float
    {
        if (self::$start === null) {
            return INF;
        }
        if (self::$designs) {
            // Writer time does not count against drawing.
            $drawing = self::$start + self::DESIGN_SECONDS + self::writerUsed() - self::now();
            if (! $writer) {
                return $drawing;
            }

            // A writer only starts while a minute of drawing is left; then only its own clock counts.
            $reserve = $drawing - self::DRAWING_RESERVE;

            return self::$writerSince === null && $reserve <= 0 ? $reserve : self::designWriterSeconds() - self::writerUsed();
        }
        $limit = $writer ? min(120, config('films.preview_writer_seconds', 120)) : self::SECONDS;

        return self::$start + $limit - self::now();
    }

    public static function check(bool $writer = false): void
    {
        if (self::remaining($writer) <= 0) {
            if (self::$designs) {
                if ($writer && self::$writerSince === null && self::remaining() <= self::DRAWING_RESERVE) {
                    throw new ServiceFailed('design_timeout', 'The queue left less than a minute for drawing. Try again. Your saved designs are unchanged.');
                }
                throw new ServiceFailed('design_timeout', $writer
                    ? 'The scene writer took more than '.self::minutes(self::designWriterSeconds()).'. Choose a faster model and try again. Your saved designs are unchanged.'
                    : 'Cast and sets reached the five-minute drawing limit. Try again.');
            }
            throw new ServiceFailed($writer ? 'preview_writer_timeout' : 'preview_timeout', 'The preview ran out of time. Try again.');
        }
    }

    /** Seconds a job may still be working, for its lease: the writer's time left, then the drawing time left. */
    public static function leaseSeconds(): ?int
    {
        if (self::$start === null) {
            return null;
        }
        $writer = self::$designs && self::$writerSince !== null ? max(0, self::designWriterSeconds() - self::writerUsed()) : 0;

        return (int) ceil($writer + max(0, self::remaining()));
    }

    private static function minutes(int $seconds): string
    {
        return $seconds >= 120 ? intdiv($seconds, 60).' minutes' : ($seconds === 1 ? '1 second' : "$seconds seconds");
    }

    private static function now(): float
    {
        return hrtime(true) / 1e9;
    }
}
