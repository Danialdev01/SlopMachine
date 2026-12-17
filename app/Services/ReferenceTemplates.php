<?php

namespace App\Services;

use App\Http\Requests\SaveDraft;
use App\Support\UntrustedText;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Validator;
use Illuminate\Support\Str;
use Illuminate\Validation\ValidationException;

/**
 * Versioned templates abstracted from an analysis. Each version carries three new premises and an
 * automated originality check against the source and the brand's recent catalogue. Similarity routes
 * review; a person approves. Reuse needs a live, unexpired source and never passes reference media on.
 */
final class ReferenceTemplates
{
    public const ATTEMPTS = 3;

    public const SIMILAR = 0.6;

    public const FIELDS = ['character', 'action', 'location', 'payoff'];

    public const EXCLUSIONS = ['Source wording, captions and dialogue', 'Source shot order', 'Source soundtrack and audio',
        'Recognizable characters, logos and visual design from the source'];

    /** Deterministic local premise pools. A model-backed writer would replace these behind the same checks. */
    private const POOLS = [
        'character' => ['Oyen the orange cat', 'A rabbit grocer', 'A capybara chairperson', 'A tortoise courier', 'A goat librarian', 'A hen night guard'],
        'action' => ['keeps a counter tidy during a rush', 'restocks a display after every sale', 'chairs a meeting that will not end',
            'delivers one parcel across a busy road', 'shelves returns before closing', 'patrols a quiet car park'],
        'location' => ['a mamak counter', 'a produce stall', 'a rooftop office', 'a night market', 'a village library', 'a hospital car park'],
        'payoff' => ['quietly slides the menu back', 'reveals a mountain of carrot tops', 'closes the laptop and hands out pillows',
            'arrives to find the recipient asleep', 'stamps its own paw on the last card', 'salutes a moth and clocks off'],
    ];

    public static function create(object $brand, int $user, string $analysisId, array $input): array
    {
        $range = fn (int $max) => ['required', 'array', 'size:2', function ($attr, $value, $fail) use ($max) {
            if (! is_int($value[0] ?? null) || ! is_int($value[1] ?? null) || $value[0] < 0 || $value[0] > $value[1] || $value[1] > $max) {
                $fail("$attr must be an ordered range within 0 and $max.");
            }
        }];
        $data = Validator::make($input, [
            'family_id' => 'nullable|uuid', 'hook' => 'required|string|max:200', 'audience' => 'required|string|max:120',
            'format' => ['required', 'in:'.implode(',', SaveDraft::FORMATS)], 'platform' => ['required', 'in:'.implode(',', SaveDraft::PLATFORMS)],
            'beats' => 'required|array|min:3|max:8', 'beats.*' => 'required|string|max:160',
            'parameters' => 'required|array', 'parameters.duration_ms' => $range(180000), 'parameters.shots' => $range(30), 'parameters.hook_ms' => $range(5000),
            'exclusions' => 'sometimes|array|max:10', 'exclusions.*' => 'required|string|max:160',
            'premises' => 'sometimes|array|size:3', 'premises.*' => 'required|array',
            ...collect(self::FIELDS)->mapWithKeys(fn ($f) => ["premises.*.$f" => 'required|string|max:120'])->all(),
        ])->validate();

        return DB::transaction(function () use ($brand, $user, $analysisId, $data) {
            $analysis = DB::table('reference_analyses')->where('workspace_id', $brand->workspace_id)->where('brand_id', $brand->id)->lockForUpdate()->find($analysisId);
            abort_unless($analysis, 404);
            $source = ReferenceAnalysis::source($brand, $analysis->source_id, true);
            $family = $data['family_id'] ?? (string) Str::uuid();
            $versions = DB::table('reference_templates')->where('brand_id', $brand->id)->where('family_id', $family)->lockForUpdate()->get();
            if (isset($data['family_id']) && ($versions->isEmpty() || $versions->first()->source_id !== $source->id)) {
                abort(404);
            }
            if ($versions->count() >= self::ATTEMPTS) {
                throw ValidationException::withMessages(['family_id' => 'The attempt limit is reached. Hold this reference or start from a different one.']);
            }
            $narrative = json_decode($analysis->narrative, true);
            $premises = isset($data['premises']) ? array_map(fn ($p) => array_map(fn ($v) => UntrustedText::clean($v, 120), array_intersect_key($p, array_flip(self::FIELDS))), $data['premises'])
                : self::premises($narrative, $family.':'.$versions->count());
            self::distinct($premises, $narrative);
            $clean = fn (array $list) => array_values(array_map(fn ($v) => UntrustedText::clean($v, 160), $list));
            $template = ['hook' => UntrustedText::clean($data['hook'], 200), 'beats' => $clean($data['beats']), 'premises' => $premises];
            $originality = self::originality($brand, $source, $analysis, $template, $family);
            $id = (string) Str::uuid();
            DB::table('reference_templates')->insert(['id' => $id, 'workspace_id' => $brand->workspace_id, 'brand_id' => $brand->id,
                'family_id' => $family, 'version' => $versions->count() + 1, 'source_id' => $source->id, 'analysis_id' => $analysis->id,
                'format' => $data['format'], 'platform' => $data['platform'], 'hook' => $template['hook'], 'beats' => json_encode($template['beats']),
                'parameters' => json_encode(array_intersect_key($data['parameters'], array_flip(['duration_ms', 'shots', 'hook_ms']))),
                'exclusions' => json_encode(array_values(array_unique([...self::EXCLUSIONS, ...$clean($data['exclusions'] ?? [])]))),
                'audience' => UntrustedText::clean($data['audience'], 120), 'premises' => json_encode($premises),
                'originality' => json_encode($originality), 'status' => $originality['passed'] ? 'pending_review' : 'too_similar',
                'launches' => '[]', 'user_id' => $user, 'created_at' => now(), 'updated_at' => now()]);

            return ['id' => $id, 'family_id' => $family, 'version' => $versions->count() + 1, 'status' => $originality['passed'] ? 'pending_review' : 'too_similar', 'originality' => $originality];
        });
    }

    /** Three premises that each change character, action, location and payoff from the source and from each other. */
    private static function premises(array $narrative, string $seed): array
    {
        $offset = hexdec(substr(hash('sha256', $seed), 0, 6));
        $result = [];
        foreach (self::FIELDS as $field) {
            $pool = array_values(array_filter(self::POOLS[$field], fn ($v) => self::jaccard($v, $narrative[$field]) < self::SIMILAR));
            for ($i = 0; $i < 3; $i++) {
                $result[$i][$field] = $pool[($offset + $i) % count($pool)];
            }
        }

        return $result;
    }

    /** Each premise changes every field from the reference (when known) and from the other premises. */
    public static function distinct(array $premises, ?array $narrative): void
    {
        foreach ($premises as $i => $premise) {
            foreach (self::FIELDS as $field) {
                if ($narrative && self::jaccard($premise[$field], (string) ($narrative[$field] ?? '')) >= self::SIMILAR) {
                    throw ValidationException::withMessages(["premises.$i.$field" => "Change the $field from the reference."]);
                }
                foreach (array_slice($premises, $i + 1, null, true) as $j => $other) {
                    if (self::jaccard($premise[$field], $other[$field]) >= self::SIMILAR) {
                        throw ValidationException::withMessages(["premises.$j.$field" => "Each premise needs a different $field."]);
                    }
                }
            }
        }
    }

    private static function sentence(array $premise): string
    {
        return "{$premise['character']} {$premise['action']} at {$premise['location']} and {$premise['payoff']}";
    }

    /** Compare against source text and the brand's recent catalogue. Scores route review and do not establish rights. */
    private static function originality(object $brand, object $source, object $analysis, array $template, string $family): array
    {
        $narrative = json_decode($analysis->narrative, true);
        $reference = array_filter([$source->title, $source->notes, $narrative['premise'], self::sentence($narrative),
            ...array_column(json_decode($analysis->texts, true), 'text')]);
        $since = now()->subDays(90);
        $catalogue = [
            ...DB::table('drafts')->where('brand_id', $brand->id)->where('updated_at', '>=', $since)->pluck('title')->all(),
            ...DB::table('content_ideas')->where('brand_id', $brand->id)->where('created_at', '>=', $since)->pluck('premise')->all(),
        ];
        // Versions derived from the same reference (restores, duplicates) are compared against the source itself instead.
        foreach (DB::table('reference_templates')->where('brand_id', $brand->id)->where('family_id', '!=', $family)
            ->where('source_id', '!=', $source->id)->whereNull('revoked_at')->where('created_at', '>=', $since)->get(['hook', 'premises']) as $other) {
            $catalogue[] = $other->hook;
            foreach (json_decode($other->premises, true) as $p) {
                $catalogue[] = self::sentence($p);
            }
        }
        $candidates = ['hook' => $template['hook'], ...collect($template['beats'])->mapWithKeys(fn ($b, $i) => ["beat:$i" => $b]),
            ...collect($template['premises'])->mapWithKeys(fn ($p, $i) => ["premise:$i" => self::sentence($p)])];
        $findings = [];
        $max = 0.0;
        foreach ($candidates as $key => $text) {
            foreach (['source' => $reference, 'catalogue' => $catalogue] as $against => $corpus) {
                foreach ($corpus as $other) {
                    $score = self::jaccard($text, $other);
                    $max = max($max, $score);
                    $copied = $against === 'source' && self::sharesSequence($text, $other);
                    if ($score >= self::SIMILAR || $copied) {
                        $findings[] = ['candidate' => $key, 'against' => $against, 'score' => round($score, 2),
                            'reason' => $copied ? 'copied_sequence' : 'near_duplicate'];
                    }
                }
            }
        }

        return ['passed' => ! $findings, 'max_similarity' => round($max, 2), 'threshold' => self::SIMILAR, 'findings' => $findings,
            'compared' => ['source' => count($reference), 'catalogue' => count($catalogue)], 'checked_at' => now()->toIso8601String()];
    }

    private static function words(string $text): array
    {
        preg_match_all('/[\p{L}\p{N}]+/u', mb_strtolower($text), $m);

        return $m[0];
    }

    public static function jaccard(string $a, string $b): float
    {
        $stop = ['the', 'and', 'for', 'with', 'its', 'his', 'her', 'their', 'that', 'this', 'from', 'into', 'at', 'a', 'an', 'of', 'to', 'in', 'on'];
        $a = array_unique(array_diff(self::words($a), $stop));
        $b = array_unique(array_diff(self::words($b), $stop));
        $union = count(array_unique([...$a, ...$b]));

        return $union ? count(array_intersect($a, $b)) / $union : 0.0;
    }

    /** Reusable text that repeats reference wording: a copied five-word run, or a near duplicate of three or more words. */
    public static function copies(string $text, string $source): bool
    {
        $short = min(count(array_unique(self::words($text))), count(array_unique(self::words($source))));

        return self::sharesSequence($text, $source) || ($short >= 3 && self::jaccard($text, $source) >= self::SIMILAR);
    }

    /** Any run of five words copied from the source. */
    private static function sharesSequence(string $a, string $b): bool
    {
        $grams = fn (array $w) => array_map(fn ($i) => implode(' ', array_slice($w, $i, 5)), range(0, max(0, count($w) - 5)));
        $a = self::words($a);
        $b = self::words($b);

        return count($a) >= 5 && count($b) >= 5 && array_intersect($grams($a), $grams($b));
    }

    public static function review(object $brand, int $user, string $id, array $input): object
    {
        $data = Validator::make($input, ['decision' => 'required|in:approve,reject', 'differences' => 'required_if:decision,approve|nullable|string|max:1000',
            'concerns' => 'nullable|string|max:1000', 'permitted_use' => 'required_if:decision,approve|nullable|in:new_original_project'])->validate();

        return DB::transaction(function () use ($brand, $user, $id, $data) {
            $template = self::scoped($brand)->lockForUpdate()->find($id);
            abort_unless($template, 404);
            if ($template->status !== 'pending_review') {
                throw ValidationException::withMessages(['decision' => "This version is $template->status and cannot be reviewed."]);
            }
            ReferenceAnalysis::source($brand, $template->source_id);
            $status = $data['decision'] === 'approve' ? 'approved' : 'rejected';
            self::scoped($brand)->where('id', $id)->update(['status' => $status, 'updated_at' => now(),
                'review' => json_encode(['by' => $user, 'at' => now()->toIso8601String(), ...array_map(fn ($v) => $v === null ? null : UntrustedText::clean($v, 1000), $data)])]);

            return self::scoped($brand)->find($id);
        });
    }

    /** One project per premise. The project receives only the authored premise, never reference media. */
    public static function launch(object $brand, string $id, int $premise, int $limit, string $audio): array
    {
        return DB::transaction(function () use ($brand, $id, $premise, $limit, $audio) {
            $template = self::scoped($brand)->lockForUpdate()->find($id);
            abort_unless($template, 404);
            if ($template->status !== 'approved' || $template->revoked_at) {
                throw ValidationException::withMessages(['template' => 'Only an approved, unrevoked template can start a project.']);
            }
            ReferenceAnalysis::source($brand, $template->source_id);
            $launches = json_decode($template->launches, true);
            if (isset($launches[$premise])) {
                return [...Projects::promote($brand, $launches[$premise]['draft_id'], 1, $limit, $audio), 'template_id' => $id];
            }
            $chosen = json_decode($template->premises, true)[$premise] ?? abort(404);
            $draft = DB::table('drafts')->insertGetId(['studio_id' => (string) Str::uuid(), 'workspace_id' => $brand->workspace_id, 'brand_id' => $brand->id,
                'title' => Str::limit(self::sentence($chosen), 97), 'format' => $template->format, 'platform' => $template->platform, 'updated_at' => now()]);
            $result = Projects::promote($brand, $draft, 1, $limit, $audio);
            $launches[$premise] = ['draft_id' => $draft, 'project_id' => $result['project_id']];
            self::scoped($brand)->where('id', $id)->update(['launches' => json_encode($launches, JSON_FORCE_OBJECT), 'updated_at' => now()]);

            return [...$result, 'template_id' => $id];
        });
    }

    public static function scoped(object $brand)
    {
        return DB::table('reference_templates')->where('workspace_id', $brand->workspace_id)->where('brand_id', $brand->id);
    }

    /** Read model for the Research view. */
    public static function library(object $brand): array
    {
        $analyses = DB::table('reference_analyses')->where('workspace_id', $brand->workspace_id)->where('brand_id', $brand->id)
            ->orderByDesc('created_at')->limit(20)->get()->map(function ($a) {
                foreach (['observed', 'inferred', 'texts', 'narrative'] as $k) {
                    $a->$k = json_decode($a->$k, true);
                }

                return $a;
            });
        $templates = self::scoped($brand)->orderByDesc('created_at')->limit(20)->get()->map(function ($t) {
            foreach (['beats', 'parameters', 'exclusions', 'premises', 'originality', 'review', 'launches'] as $k) {
                $t->$k = json_decode($t->$k ?? 'null', true);
            }

            return $t;
        });

        return ['analyses' => $analyses, 'templates' => $templates];
    }
}
