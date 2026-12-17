<?php

namespace App\Services\Creative;

/**
 * The studio's short-form writing rules: four opening formulas, five story structures and the script
 * checks that go with them. Planner prompts, the local script writer, template refinement and episode
 * review all read this one place. Checks are advice for the owner; hard limits live in the contracts.
 */
final class Craft
{
    public const VERSION = 'craft.v1';

    public const HOOK_WORDS = 20;

    public const SENTENCE_WORDS = 26;

    public const CLOSER_WORDS = 15;

    /** Opening formulas. The instruction is a template.v1 hook, so it may only use {topic}. */
    public const HOOKS = [
        'stakes' => 'Show one odd, specific act with {topic}, then say what is at risk',
        'contradiction' => 'State the contradiction inside {topic} in one plain sentence',
        'mismatch' => 'Set a tiny beginning against the huge ambition behind {topic}',
        'simple_start' => 'Begin {topic} with one easy act, then show the first failure',
    ];

    /**
     * Five story structures. Each step is [label en, label ms, line en, line ms]; %s is the subject.
     * The first and last steps always survive when a template has fewer beats than steps.
     */
    public const STORIES = [
        'overlooked' => ['label' => 'Overlooked idea', 'hook' => 'stakes', 'about' => 'Something looks foolish, seems to fail, then proves right.', 'steps' => [
            ['Odd first sight', 'Pandangan pertama yang pelik', '%s looks like a mistake.', '%s nampak macam satu kesilapan.'],
            ['Easy to dismiss', 'Mudah diabaikan', 'So most of us walk right past %s.', 'Jadi ramai yang abaikan %s.'],
            ['Apparent failure', 'Seolah-olah gagal', 'At first, %s even seems to fail.', 'Mula-mula, %s seperti gagal.'],
            ['Turning point', 'Titik perubahan', 'Then one small test changes the story.', 'Kemudian satu ujian kecil mengubah cerita.'],
            ['How it works', 'Cara ia berfungsi', 'Here is how %s really works.', 'Begini cara %s sebenarnya berfungsi.'],
            ['What it meant', 'Maksud sebenar', 'So %s was never a mistake.', 'Jadi %s bukan satu kesilapan.'],
        ]],
        'inside' => ['label' => 'Inside the system', 'hook' => 'contradiction', 'about' => 'The viewer steps into a situation and uncovers its hidden rule.', 'steps' => [
            ['The contradiction', 'Percanggahan', '%s should not work, yet it does.', '%s sepatutnya gagal, tetapi berjaya.'],
            ['You step in', 'Anda masuk', 'Imagine you are inside %s.', 'Bayangkan anda berada dalam %s.'],
            ['Looks fine', 'Nampak baik', 'At first, everything looks fine.', 'Pada mulanya, semuanya nampak baik.'],
            ['Clues add up', 'Petunjuk terkumpul', 'Then small clues start to add up.', 'Kemudian petunjuk kecil mula terkumpul.'],
            ['The hidden rule', 'Peraturan tersembunyi', 'This is the rule behind %s.', 'Inilah peraturan di sebalik %s.'],
            ['Dry last word', 'Kata akhir', 'Now you cannot unsee it.', 'Sekarang anda pasti perasan.'],
        ]],
        'method' => ['label' => 'Strange method', 'hook' => 'stakes', 'about' => 'An odd set of steps gives a result, then the science explains it.', 'steps' => [
            ['Odd instruction', 'Arahan pelik', 'Try something strange with %s.', 'Cuba sesuatu yang pelik dengan %s.'],
            ['Do the steps', 'Ikut langkah', 'Set up %s one step at a time.', 'Sediakan %s selangkah demi selangkah.'],
            ['The strange part', 'Bahagian pelik', 'Now watch the strange part.', 'Sekarang lihat bahagian yang pelik.'],
            ['The science', 'Sainsnya', 'This is why %s does that.', 'Sebab itulah %s jadi begitu.'],
            ['Back to the start', 'Kembali ke awal', 'Not so strange now, is it?', 'Tidak pelik lagi, bukan?'],
        ]],
        'scheme' => ['label' => 'Escalating scheme', 'hook' => 'mismatch', 'about' => 'Repeated odd behaviour hides a bigger plan and a twist.', 'steps' => [
            ['The mismatch', 'Tidak sepadan', 'A tiny start. A huge plan. %s.', 'Mula kecil. Rancangan besar. %s.'],
            ['Again and again', 'Berulang kali', 'It happens once. Then again.', 'Ia berlaku sekali. Kemudian lagi.'],
            ['A bigger plan', 'Rancangan lebih besar', 'But %s is only the beginning.', 'Tetapi %s hanya permulaan.'],
            ['Stakes rise', 'Taruhan meningkat', 'Now someone important notices.', 'Kini seseorang yang penting perasan.'],
            ['The real aim', 'Tujuan sebenar', 'So this was the aim all along.', 'Jadi inilah tujuan sejak awal.'],
            ['The twist', 'Kejutan', 'And nobody saw it coming.', 'Dan tiada siapa menjangkanya.'],
        ]],
        'chain' => ['label' => 'Problem chain', 'hook' => 'simple_start', 'about' => 'One easy act grows as every fix creates the next problem.', 'steps' => [
            ['One simple act', 'Satu langkah mudah', 'It starts with %s. Easy.', 'Semuanya bermula dengan %s. Mudah.'],
            ['First problem', 'Masalah pertama', 'But then the first problem appears.', 'Tetapi masalah pertama muncul.'],
            ['First fix', 'Penyelesaian pertama', 'So you make one small fix.', 'Jadi anda buat satu pembaikan kecil.'],
            ['Bigger problem', 'Masalah lebih besar', 'But that fix creates a bigger problem.', 'Tetapi pembaikan itu membawa masalah lebih besar.'],
            ['Fixes connect', 'Semuanya bersambung', 'Now each fix helps the next one.', 'Kini setiap pembaikan membantu yang lain.'],
            ['Full circle', 'Kembali ke mula', 'And it all comes back to %s.', 'Dan semuanya kembali kepada %s.'],
        ]],
    ];

    /** Filler openings and calls to action, English and Bahasa Melayu. */
    private const BANNED = ['did you know', 'in this video', "let's dive", 'lets dive', 'fascinating', 'tahukah anda', 'dalam video ini', 'jom kita selami',
        'subscribe', 'like and follow', 'follow me', 'follow for more', 'comment below', 'smash that', 'jangan lupa follow', 'jangan lupa like', 'komen di bawah', 'langgan saluran'];

    /** Steps for a structure spread over $count beats. The opening and ending are always kept. */
    public static function steps(string $story, int $count): array
    {
        $steps = self::STORIES[$story]['steps'];
        $last = count($steps) - 1;
        if ($count < 2) {
            return [$steps[0]];
        }

        // With more beats than steps, the middle steps repeat before the ending.
        return array_map(fn ($i) => $steps[$i === $count - 1 ? $last : ($count > count($steps) ? min($i, $last - 1) : intdiv($i * $last, $count - 1))], range(0, $count - 1));
    }

    /** Beat labels for a structure, at most 80 characters and distinct where steps repeat. */
    public static function beats(string $story, int $count, string $language): array
    {
        $seen = [];

        return array_map(function ($step) use ($language, &$seen) {
            $label = $step[$language === 'ms' ? 1 : 0];
            $n = $seen[$label] = ($seen[$label] ?? 0) + 1;

            return $n === 1 ? $label : "$label $n";
        }, self::steps($story, $count));
    }

    /** One narration line per beat. Null where a step would repeat, so the writer uses a neutral line. */
    public static function lines(string $story, int $count, string $language, string $subject): array
    {
        $seen = [];

        return array_map(function ($step) use ($language, $subject, &$seen) {
            if (isset($seen[$step[0]])) {
                return null;
            }
            $seen[$step[0]] = true;
            $line = str_replace('%s', $subject, $step[$language === 'ms' ? 3 : 2]);

            return mb_strtoupper(mb_substr($line, 0, 1)).mb_substr($line, 1);
        }, self::steps($story, $count));
    }

    public static function options(): array
    {
        return [['id' => 'neutral', 'label' => 'Neutral', 'about' => 'Plain lines built from each scene label.'],
            ...array_map(fn ($id, $s) => ['id' => $id, 'label' => $s['label'], 'about' => $s['about']], array_keys(self::STORIES), array_values(self::STORIES))];
    }

    /** The rules as fixed prompt lines for any writing planner. Contains no source or owner text. */
    public static function guidance(): string
    {
        $stories = implode(' ', array_map(fn ($s) => $s['label'].': '.implode(' > ', array_column($s['steps'], 0)).'.', self::STORIES));

        return implode("\n", [
            'Writing rules:',
            '- Open with one sentence under '.self::HOOK_WORDS.' words that holds one oddly specific detail and gives away no answer. Choose one formula: '
                .'an odd act plus what is at risk; a flat contradiction; a tiny beginning against a huge ambition; or one easy act followed by its first failure.',
            '- Choose the story structure that suits the idea. '.$stories,
            '- Something must go the wrong way in the second quarter. Put the turn between halfway and two thirds.',
            '- Use short, plain words. Keep each sentence under '.self::SENTENCE_WORDS.' words. Give every spoken claim its own visible action.',
            '- End on a line under '.self::CLOSER_WORDS.' words. No greeting, "did you know", request to follow or end card.',
            '- Never present an invented event as fact. Use original characters and wording.',
        ]);
    }

    public static function words(string $text): int
    {
        return count(preg_split('/\s+/u', trim($text), -1, PREG_SPLIT_NO_EMPTY));
    }

    /** @return list<string> */
    public static function sentences(string $text): array
    {
        return array_values(array_filter(array_map('trim', preg_split('/(?<=[.!?])\s+/u', trim($text)) ?: []), fn ($s) => $s !== ''));
    }

    /**
     * Writing findings for an ordered list of narration lines.
     *
     * @param  list<string>  $lines
     * @return list<array{code: string, scene: int, message: string}>
     */
    public static function script(array $lines): array
    {
        $findings = [];
        $add = function (string $code, int $scene, string $message) use (&$findings) {
            $findings[] = ['code' => $code, 'scene' => $scene, 'message' => $message];
        };
        foreach ($lines as $i => $line) {
            $sentences = self::sentences($line);
            if ($i === 0 && self::words($sentences[0] ?? '') > self::HOOK_WORDS) {
                $add('hook_long', 1, 'Shorten the opening to '.self::HOOK_WORDS.' words or fewer.');
            }
            foreach ($sentences as $sentence) {
                if (self::words($sentence) > self::SENTENCE_WORDS) {
                    $add('sentence_long', $i + 1, 'Split the sentence of '.self::words($sentence).' words.');
                }
            }
            $lower = str_replace('’', "'", mb_strtolower($line));
            foreach (self::BANNED as $phrase) {
                if (preg_match('/\b'.preg_quote($phrase, '/').'\b/u', $lower)) {
                    $add('filler', $i + 1, "Remove “{$phrase}”.");
                }
            }
        }
        $closing = $lines ? self::sentences($lines[array_key_last($lines)]) : [];
        if ($closing && self::words(end($closing)) > self::CLOSER_WORDS) {
            $add('closer_long', count($lines), 'End on a line of '.self::CLOSER_WORDS.' words or fewer.');
        }

        return $findings;
    }

    /** An imagined story has to say so out loud. */
    public static function framed(array $lines): bool
    {
        return (bool) preg_match('/\b(what if|imagine|picture this|bagaimana jika|bayangkan|andai)\b/iu', implode(' ', $lines));
    }

    /**
     * What is checked, what still needs a source and what was made up for the story. Narration the
     * writer adds around the topic is storytelling, so it is listed as invented, never as fact.
     *
     * @param  list<array{text: string, reviewed?: bool, citation?: int|null, url?: string|null}>  $claims
     * @param  list<string>  $invented  details the owner declared as invented
     * @param  list<string>  $lines  narration
     */
    public static function honesty(array $claims, array $citations, array $invented, array $lines): array
    {
        $facts = [];
        $unsourced = [];
        foreach ($claims as $claim) {
            $source = $citations[($claim['citation'] ?? 0) - 1]['url'] ?? null;
            if (($claim['reviewed'] ?? false) && $source) {
                $facts[] = ['text' => $claim['text'], 'source' => $source];
            } else {
                $unsourced[] = $claim['text'];
            }
        }
        $known = array_map(fn ($c) => mb_strtolower(trim($c['text'], " .!?\t")), $claims);

        return ['version' => self::VERSION, 'kind' => $invented ? 'imagined' : ($facts ? 'sourced' : 'unsourced'),
            'facts' => $facts, 'unsourced' => $unsourced, 'invented' => array_values($invented),
            'storytelling' => array_values(array_filter($lines, fn ($line) => ! in_array(mb_strtolower(trim($line, " .!?\t")), $known, true)))];
    }
}
