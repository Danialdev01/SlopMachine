<?php

namespace App\Services\Templates;

use App\Services\Creative\Craft;
use App\Support\UntrustedText;
use Illuminate\Validation\ValidationException;

/**
 * Deterministic local script writer for a template.v1 revision and a subject (PLAN2-11).
 *
 * Every script written from one revision follows the same creative rules (beats, hook window,
 * timing, style, captions, motion, audio, exclusions), so two subjects share a rules digest while
 * their narration differs. The subject fills the {topic} slot; the hook and beats are instructions,
 * never source wording. A model-backed writer would replace the phrasing behind the same contract.
 */
final class Scripts
{
    /** Opening, middle and closing lines per output language. %s is the subject, %b the beat. */
    private const LINES = [
        'en' => [
            'open' => ['What really happens with %s?', 'Here is the surprising part of %s.', 'You have seen %s, but not like this.'],
            'middle' => ['%b: look closely at %s.', '%b: this is where %s changes.', '%b: one detail of %s explains it.', '%b: compare %s side by side.'],
            'close' => ['So that is %s, in one picture.', 'Next time you see %s, you will know why.', 'Remember this about %s.'],
        ],
        'ms' => [
            'open' => ['Apa sebenarnya berlaku pada %s?', 'Inilah bahagian mengejutkan tentang %s.', 'Anda pernah lihat %s, tetapi bukan begini.'],
            'middle' => ['%b: perhatikan %s dengan teliti.', '%b: di sinilah %s berubah.', '%b: satu butiran %s menerangkannya.', '%b: bandingkan %s sebelah-menyebelah.'],
            'close' => ['Itulah %s dalam satu gambar.', 'Lain kali anda lihat %s, anda tahu sebabnya.', 'Ingat perkara ini tentang %s.'],
        ],
    ];

    public static function draft(array $spec, string $subject): array
    {
        $spec = TemplateContract::validate($spec);
        $subject = trim(UntrustedText::clean($subject, 80));
        if (mb_strlen($subject) < 2 || preg_match('/[{}<>]/', $subject)) {
            throw ValidationException::withMessages(['subject' => 'Give a plain subject of 2 to 80 characters.']);
        }
        foreach ($spec['topic']['exclude'] as $excluded) {
            if (str_contains(mb_strtolower($subject), mb_strtolower($excluded))) {
                throw ValidationException::withMessages(['subject' => "This template excludes $excluded."]);
            }
        }
        $lines = self::LINES[$spec['language']];
        $seed = hexdec(substr(hash('sha256', $subject), 0, 6));
        $beats = $spec['beats'];
        $count = count($beats);
        $duration = $spec['parameters']['duration_ms'][0];
        $hook = $spec['parameters']['hook_ms'][1];
        // The hook beat ends inside the hook window; the remaining beats share the rest evenly.
        $rest = $duration - $hook;
        $bounds = [0, $hook];
        for ($i = 1; $i < $count; $i++) {
            $bounds[] = $hook + intdiv($rest * $i, $count - 1);
        }
        $scenes = [];
        // A chosen story structure supplies one line per beat; without one the neutral lines apply.
        $story = ($spec['story'] ?? 'neutral') !== 'neutral' ? Craft::lines($spec['story'], $count, $spec['language'], $subject) : null;
        foreach ($beats as $i => $beat) {
            $role = $i === 0 ? 'open' : ($i === $count - 1 ? 'close' : 'middle');
            $pattern = $lines[$role][($seed + $i) % count($lines[$role])];
            $label = trim(preg_replace('/\{[a-z]+\}/', $subject, $beat));
            $text = str_replace(['%s', '%b'], [$subject, mb_convert_case($label, MB_CASE_TITLE)], $pattern);
            $text = $story[$i] ?? $text;
            $scenes[] = ['beat' => $beat, 'start_ms' => $bounds[$i], 'end_ms' => $bounds[$i + 1], 'narration' => $text,
                'caption' => ['text' => $subject, 'highlight' => $spec['captions']['highlight'], 'position' => $spec['captions']['position']]];
        }
        $rules = TemplateContract::rules($spec);

        return ['subject' => $subject, 'language' => $spec['language'], 'style' => $spec['style'], 'duration_ms' => $duration,
            'hook' => str_replace(['{topic}', '{subject}', '{audience}'], [$subject, $subject, $spec['audience']], $spec['hook']),
            'scenes' => $scenes, 'rules' => $rules['rules'], 'rules_digest' => $rules['digest']];
    }
}
