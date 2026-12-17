<?php

namespace App\Services\Templates;

use App\Services\Accounts;
use App\Services\Learning;
use App\Services\ReferenceAnalysis;
use App\Services\ReferenceTemplates;
use Illuminate\Support\Arr;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Validator;
use Illuminate\Support\Str;
use Illuminate\Validation\Rule;
use Illuminate\Validation\ValidationException;

/**
 * Template recommendations (PLAN2-31). A recommendation cites mature, real (never simulated)
 * delivery reports of the family's approved revision. Testing or accepting one appends a new
 * immutable revision; the approved (active) pointer is never written here, so publishing only
 * changes when the owner tests and approves the new version. Rejection and rollback append a copy
 * of the base as the working revision. Every step runs under the family row lock.
 */
final class Recommendations
{
    public const METRICS = ['completion_bp', 'opening_retention_bp', 'average_view_ms', 'views', 'likes', 'shares'];

    /** Dimensions that edit the template, and the spec fields each may change. */
    public const TEMPLATE_DIMENSIONS = [
        'hook' => ['hook'],
        'pacing' => ['parameters.shots', 'parameters.duration_ms', 'parameters.hook_ms'],
        'language' => ['language'],
        'topic' => ['topic.include', 'topic.exclude'],
    ];

    /** Advice about the schedule or spending: recorded and decided, but no revision is created. */
    public const ADVISORY = ['posting_time', 'cost'];

    /** Observations younger than this are not comparable yet. */
    private const MATURE_MINUTES = 1440;

    public static function dimensions(): array
    {
        return [...array_keys(self::TEMPLATE_DIMENSIONS), ...self::ADVISORY];
    }

    public static function required(): int
    {
        return max(2, (int) config('studio.learning.min_episodes', 3));
    }

    private static function family(object $brand, string $id, bool $lock = false): object
    {
        $query = DB::table('template_families')->where('workspace_id', $brand->workspace_id)->where('brand_id', $brand->id);
        $family = ($lock ? $query->lockForUpdate() : $query)->find($id);
        abort_unless($family && ! $family->revoked_at, 404);

        return $family;
    }

    private static function scoped(object $brand)
    {
        return DB::table('template_recommendations')->where('workspace_id', $brand->workspace_id)->where('brand_id', $brand->id);
    }

    private static function revision(object $brand, string $id): object
    {
        $revision = ReferenceTemplates::scoped($brand)->find($id);
        abort_unless($revision && ! $revision->revoked_at, 404);

        return $revision;
    }

    private static function spec(string $id): array
    {
        $row = DB::table('template_specs')->find($id);
        abort_unless($row, 409, 'This version has no production spec.');

        return json_decode($row->spec, true, 512, JSON_THROW_ON_ERROR);
    }

    /**
     * Comparable evidence for one revision and metric. One value per episode (a master), so three
     * destinations of the same video never count as three samples.
     */
    public static function evidence(object $brand, string $revision, string $metric): array
    {
        $all = DB::table('delivery_reports')->where('brand_id', $brand->id)->where('revision_id', $revision)
            ->orderByDesc('observed_at')->orderByDesc('created_at')->get();
        $excluded = ['simulated' => $all->where('simulated', true)->count(), 'immature' => 0, 'unknown' => 0];
        $latest = [];
        foreach ($all->where('simulated', false) as $report) {
            if (isset($latest[$report->delivery_id])) {
                continue;
            }
            if ($report->age_minutes < self::MATURE_MINUTES) {
                $excluded['immature']++;

                continue;
            }
            if ((json_decode($report->metrics, true)[$metric] ?? null) === null) {
                $excluded['unknown']++;

                continue;
            }
            $latest[$report->delivery_id] = $report;
        }
        $rate = str_ends_with($metric, '_bp') || $metric === 'average_view_ms';
        $values = [];
        foreach (collect($latest)->groupBy('episode_id') as $episode => $reports) {
            $numbers = $reports->map(fn ($r) => (int) json_decode($r->metrics, true)[$metric]);
            $values[$episode] = $rate ? intdiv($numbers->sum(), $numbers->count()) : $numbers->sum();
        }
        $sorted = array_values($values);
        sort($sorted);
        $n = count($sorted);
        $median = $n ? intdiv($sorted[intdiv($n - 1, 2)] + $sorted[intdiv($n, 2)], 2) : null;

        return [
            'metric' => $metric, 'episodes' => $n, 'required' => self::required(), 'sufficient' => $n >= self::required(),
            'reports' => array_values(array_map(fn ($r) => $r->id, $latest)), 'episode_values' => $values,
            'median' => $median, 'low' => $sorted[0] ?? null, 'high' => $n ? $sorted[$n - 1] : null,
            'excluded' => $excluded, 'observation_minutes' => self::MATURE_MINUTES,
        ];
    }

    public static function propose(object $brand, int $user, string $familyId, array $input, string $key, string $trace): array
    {
        $data = Validator::make($input, [
            'dimension' => ['required', Rule::in(self::dimensions())], 'metric' => ['required', Rule::in(self::METRICS)],
            'field' => 'nullable|string|max:40', 'value' => 'present', 'rationale' => 'required|string|min:10|max:500',
        ])->validate();

        return DB::transaction(function () use ($brand, $user, $familyId, $data, $key, $trace) {
            $family = self::family($brand, $familyId, true);
            $digest = hash('sha256', json_encode([$familyId, $data]));
            if ($previous = Families::replay($brand, 'rec.propose', $key, $digest)) {
                return [...self::find($brand, $previous), 'replayed' => true];
            }
            abort_unless($family->approved_id && ! $family->archived_at, 409, 'Approve a revision before collecting recommendations.');
            $base = self::revision($brand, $family->approved_id);
            ReferenceAnalysis::source($brand, $base->source_id, true);
            $evidence = self::evidence($brand, $base->id, $data['metric']);
            if (! $evidence['sufficient']) {
                throw ValidationException::withMessages(['evidence' => "Insufficient data: {$evidence['episodes']} of {$evidence['required']} episodes have a mature real report for this metric. Simulated and unknown values do not count."]);
            }
            $change = self::change($base, $data);
            abort_if(self::scoped($brand)->where('family_id', $familyId)->where('state', 'proposed')->where('dimension', $data['dimension'])->exists(), 409, 'Decide the open '.$data['dimension'].' recommendation first.');
            $id = (string) Str::uuid();
            DB::table('template_recommendations')->insert([
                'id' => $id, 'workspace_id' => $brand->workspace_id, 'brand_id' => $brand->id, 'family_id' => $familyId,
                'base_revision_id' => $base->id, 'dimension' => $data['dimension'], 'metric' => $data['metric'],
                'change' => json_encode($change), 'rationale' => trim($data['rationale']), 'evidence' => json_encode($evidence),
                'sample_size' => $evidence['episodes'], 'state' => 'proposed', 'seed' => bin2hex(random_bytes(16)),
                'user_id' => $user, 'trace_id' => $trace, 'created_at' => now(), 'updated_at' => now()]);
            Families::record($brand, $user, 'rec.propose', $key, $digest, $familyId, $id);

            return [...self::find($brand, $id), 'replayed' => false];
        });
    }

    /** The before and after of one allowlisted field, validated as a full production spec. */
    private static function change(object $base, array $data): array
    {
        $fail = fn (string $message) => throw ValidationException::withMessages(['value' => $message]);
        if (in_array($data['dimension'], self::ADVISORY, true)) {
            if (! is_string($data['value']) || Str::length(trim($data['value'])) < 5 || Str::length($data['value']) > 300) {
                $fail('Describe the suggested change in 5 to 300 characters.');
            }

            return ['path' => null, 'before' => null, 'after' => trim($data['value'])];
        }
        $allowed = self::TEMPLATE_DIMENSIONS[$data['dimension']];
        $path = $data['field'] ?? $allowed[0];
        if (! in_array($path, $allowed, true)) {
            throw ValidationException::withMessages(['field' => 'Choose one of: '.implode(', ', $allowed).'.']);
        }
        $spec = self::spec($base->id);
        $before = Arr::get($spec, $path);
        if ($before === $data['value']) {
            $fail('This is the current value.');
        }
        Arr::set($spec, $path, $data['value']);
        TemplateContract::validate($spec, Mapper::context($base));

        return ['path' => $path, 'before' => $before, 'after' => $data['value']];
    }

    /** Dimensions whose two versions make a different video from the same topic. */
    public const TESTABLE = ['hook', 'pacing'];

    /** Append the candidate revision when it does not exist yet. The base must still be the working one. */
    private static function candidate(object $brand, int $user, object $family, object $rec): ?string
    {
        if ($rec->candidate_revision_id || in_array($rec->dimension, self::ADVISORY, true)) {
            return $rec->candidate_revision_id;
        }
        abort_unless($family->working_id === $rec->base_revision_id, 409, 'The template changed since this recommendation. Reject it and create a new one.');
        $base = self::revision($brand, $rec->base_revision_id);
        $change = json_decode($rec->change, true);
        $spec = self::spec($base->id);
        Arr::set($spec, $change['path'], $change['after']);
        $id = Families::append($brand, $user, $family, $base, $spec, 'recommendation');
        DB::table('template_recommendations')->where('id', $rec->id)->update(['candidate_revision_id' => $id, 'updated_at' => now()]);

        return $id;
    }

    /** Create version B as the working revision so the owner can render and review it. */
    public static function prepare(object $brand, int $user, string $id, string $key): array
    {
        return DB::transaction(function () use ($brand, $user, $id, $key) {
            [$rec, $family] = self::lock($brand, $id);
            $digest = hash('sha256', "candidate|$id");
            if (Families::replay($brand, 'rec.cand', $key, $digest)) {
                return [...self::find($brand, $id), 'replayed' => true];
            }
            abort_unless($rec->state === 'proposed' && ! $rec->candidate_revision_id, 409, 'This recommendation cannot create another version.');
            abort_unless(in_array($rec->dimension, self::TESTABLE, true), 409, 'Only hook and pacing changes can be tested side by side.');
            ReferenceAnalysis::source($brand, self::revision($brand, $rec->base_revision_id)->source_id, true);
            self::candidate($brand, $user, $family, $rec);
            Families::record($brand, $user, 'rec.cand', $key, $digest, $family->id, $id);

            return [...self::find($brand, $id), 'replayed' => false];
        });
    }

    /** Version B passes the production checks as a test revision. The active version stays. */
    public static function approveTest(object $brand, int $user, string $id, array $input, string $key): array
    {
        $data = Validator::make($input, ['job_id' => 'required|uuid', 'digest' => 'required|string|size:64',
            'confirm' => 'accepted', 'playback_reviewed' => 'accepted'])->validate();

        return DB::transaction(function () use ($brand, $user, $id, $data, $key) {
            [$rec] = self::lock($brand, $id);
            abort_unless($rec->state === 'proposed' && $rec->candidate_revision_id, 409, 'Create version B first.');
            $result = Approval::approveForTest($brand, $user, $rec->candidate_revision_id, $data['job_id'], $data['digest'], $key);

            return [...self::find($brand, $id), 'replayed' => $result['replayed']];
        });
    }

    /**
     * Register a frozen Learning experiment with arm A the active version and arm B the tested
     * candidate, then give the schedule's future, unproduced slots of the active version seeded
     * pairs. Each slot renders its arm's version; the pinned schedule and pointers stay unchanged.
     */
    public static function assign(object $brand, int $user, string $id, array $input, string $key, string $trace): array
    {
        $data = Validator::make($input, ['account_id' => 'nullable|uuid', 'observation_minutes' => 'nullable|integer',
            'min_effect_bp' => 'nullable|integer|min:1|max:10000', 'decision_on' => 'nullable|date_format:Y-m-d|after:today'])->validate();

        return DB::transaction(function () use ($brand, $user, $id, $data, $key, $trace) {
            [$rec] = self::lock($brand, $id);
            $digest = hash('sha256', json_encode(["assign|$id", $data]));
            if (Families::replay($brand, 'rec.assign', $key, $digest)) {
                return [...self::find($brand, $id), 'replayed' => true];
            }
            abort_unless($rec->state === 'proposed', 409, 'Only an open recommendation can be tested.');
            abort_if($rec->experiment_id, 409, 'This recommendation already has an experiment.');
            $review = $rec->candidate_revision_id ? DB::table('template_reviews')->where('revision_id', $rec->candidate_revision_id)->first() : null;
            abort_unless($review && $review->purpose === 'test', 409, 'Approve version B for testing first: originality review and a passed full sample.');
            $base = self::revision($brand, $rec->base_revision_id);
            ReferenceAnalysis::source($brand, $base->source_id, true);
            $family = self::family($brand, $rec->family_id);
            abort_unless($family->approved_id === $base->id, 409, 'The active version changed. Reject this recommendation and create a new one.');
            $slots = DB::table('schedule_occurrences as o')->where('o.workspace_id', $brand->workspace_id)->where('o.brand_id', $brand->id)
                ->whereIn('o.state', ['pending', 'reserved'])->where('o.publish_at', '>', now())
                ->whereNotExists(fn ($q) => $q->from('episodes as e')->whereColumn('e.occurrence_id', 'o.id'))
                ->whereNotExists(fn ($q) => $q->from('template_experiment_assignments as a')->whereColumn('a.occurrence_id', 'o.id')->where('a.state', 'assigned'))
                ->orderBy('o.publish_at')->orderBy('o.id')->get(['o.id', 'o.snapshot'])
                ->filter(fn ($o) => (json_decode($o->snapshot, true)['revision_id'] ?? null) === $base->id)->values();
            $pairs = min(intdiv($slots->count(), 2), 20);
            if ($pairs < 1) {
                throw ValidationException::withMessages(['experiment' => 'Schedule at least two future episodes of the approved version first.']);
            }
            $experiment = self::register($brand, $user, $rec, $data, $trace);
            DB::table('template_recommendations')->where('id', $id)->update(['experiment_id' => $experiment->id, 'updated_at' => now()]);
            for ($pair = 1; $pair <= $pairs; $pair++) {
                foreach ([0, 1] as $position) {
                    $arm = Learning::arm($experiment->seed, $pair, $position);
                    DB::table('template_experiment_assignments')->insert([
                        'id' => (string) Str::uuid(), 'workspace_id' => $brand->workspace_id, 'brand_id' => $brand->id, 'recommendation_id' => $id,
                        'occurrence_id' => $slots[($pair - 1) * 2 + $position]->id, 'pair' => $pair, 'arm' => $arm,
                        'revision_id' => $arm === 'A' ? $base->id : $rec->candidate_revision_id, 'state' => 'assigned', 'assigned_at' => now()]);
                }
            }
            Families::record($brand, $user, 'rec.assign', $key, $digest, $family->id, $id);

            return [...self::find($brand, $id), 'replayed' => false];
        });
    }

    private static function register(object $brand, int $user, object $rec, array $data, string $trace): object
    {
        $spec = self::spec($rec->base_revision_id);
        $change = json_decode($rec->change, true);
        $show = fn ($v) => Str::limit(is_array($v) ? implode(' to ', $v) : (string) $v, 150, '…');
        $versions = DB::table('reference_templates')->whereIn('id', [$rec->base_revision_id, $rec->candidate_revision_id])->pluck('version', 'id');
        $minutes = (int) ($data['observation_minutes'] ?? 1440);
        $account = $data['account_id'] ?? Accounts::accounts($brand)->where('state', 'connected')->orderBy('created_at')->value('id');
        if (! $account) {
            throw ValidationException::withMessages(['account_id' => 'Connect an account before registering an experiment.']);
        }

        return Learning::register($brand, [
            'key' => 'T-'.strtoupper(substr(str_replace('-', '', $rec->id), 0, 12)),
            'question' => Str::limit('Does this '.$rec->dimension.' change raise the share rate? '.$rec->rationale, 500, '…'),
            'variants' => ['A' => "Version {$versions[$rec->base_revision_id]}: ".$show($change['before']), 'B' => "Version {$versions[$rec->candidate_revision_id]}: ".$show($change['after'])],
            'primary_metric' => 'share_rate', 'account_id' => $account,
            'duration_min_ms' => $spec['parameters']['duration_ms'][0], 'duration_max_ms' => $spec['parameters']['duration_ms'][1],
            'matching' => ['Same schedule and destinations', 'Adjacent release slots'], 'observation_minutes' => $minutes,
            'min_effect_bp' => (int) ($data['min_effect_bp'] ?? 10), 'cost_ceiling_minor' => 0, 'currency' => 'MYR',
            'stop_rules' => ['Rights issue', 'Owner ends the test'], 'decision_on' => $data['decision_on'] ?? today()->addDays(30)->toDateString(),
        ], $user, $trace, null, Learning::templateBaseline($brand, $rec->base_revision_id, $minutes));
    }

    /**
     * The experiment arm of one scheduled slot, or null when the slot keeps its pinned version:
     * not assigned, withdrawn, a different pin or an experiment that has ended.
     *
     * @return array{experiment_id: string, revision_id: string, pair: int, variant: string}|null
     */
    public static function arm(object $brand, string $occurrence, string $pinned): ?array
    {
        $a = DB::table('template_experiment_assignments as a')->join('template_recommendations as t', 't.id', '=', 'a.recommendation_id')
            ->join('experiments as e', 'e.id', '=', 't.experiment_id')->where('a.brand_id', $brand->id)->where('a.occurrence_id', $occurrence)
            ->where('a.state', 'assigned')->where('e.state', 'registered')->where('t.base_revision_id', $pinned)
            ->first(['t.experiment_id', 'a.revision_id', 'a.pair', 'a.arm']);

        return $a ? ['experiment_id' => $a->experiment_id, 'revision_id' => $a->revision_id, 'pair' => (int) $a->pair, 'variant' => $a->arm] : null;
    }

    /** Slots not yet produced go back to the pinned version and the experiment stops. History stays. */
    private static function end(object $rec, string $reason): void
    {
        DB::table('template_experiment_assignments as a')->where('recommendation_id', $rec->id)->where('state', 'assigned')
            ->whereNotExists(fn ($q) => $q->from('episodes as e')->whereColumn('e.occurrence_id', 'a.occurrence_id'))
            ->update(['state' => 'withdrawn', 'reason' => $reason, 'withdrawn_at' => now()]);
        if ($rec->experiment_id) {
            DB::table('experiments')->where('id', $rec->experiment_id)->where('state', 'registered')->update(['state' => 'stopped', 'stop_reason' => $reason, 'updated_at' => now()]);
        }
    }

    private static function lock(object $brand, string $id): array
    {
        $rec = self::scoped($brand)->find($id);
        abort_unless($rec, 404);
        // Family first, then the recommendation: the same order as every other template change.
        $family = self::family($brand, $rec->family_id, true);
        $rec = self::scoped($brand)->lockForUpdate()->find($id);

        return [$rec, $family];
    }

    /** accept, reject or rollback. None of them writes the approved pointer. */
    public static function decide(object $brand, int $user, string $id, array $input, string $key): array
    {
        $data = Validator::make($input, ['decision' => 'required|in:accept,reject,rollback', 'reason' => 'required|string|min:3|max:500'])->validate();

        return DB::transaction(function () use ($brand, $user, $id, $data, $key) {
            [$rec, $family] = self::lock($brand, $id);
            $digest = hash('sha256', json_encode([$id, $data]));
            if (Families::replay($brand, 'rec.decide', $key, $digest)) {
                return [...self::find($brand, $id), 'replayed' => true];
            }
            $decision = $data['decision'];
            abort_unless($rec->state === ($decision === 'rollback' ? 'accepted' : 'proposed'), 409, 'This recommendation cannot '.$decision.' from '.str_replace('_', ' ', $rec->state).'.');
            $update = ['state' => ['accept' => 'accepted', 'reject' => 'rejected', 'rollback' => 'rolled_back'][$decision],
                'decision_reason' => trim($data['reason']), 'decided_by' => $user, 'decided_at' => now(), 'updated_at' => now()];
            if ($decision === 'accept') {
                abort_if($family->archived_at, 409, 'This template is archived.');
                if (in_array($rec->dimension, self::TESTABLE, true)) {
                    self::requireEvidence($brand, $rec);
                }
                ReferenceAnalysis::source($brand, self::revision($brand, $rec->base_revision_id)->source_id, true);
                self::candidate($brand, $user, $family, $rec);
                self::end($rec, 'Accepted');
            } else {
                // Put the base back as the working revision if the candidate still is it.
                if ($rec->candidate_revision_id && $family->working_id === $rec->candidate_revision_id) {
                    $base = self::revision($brand, $rec->base_revision_id);
                    $update['rollback_revision_id'] = Families::append($brand, $user, $family, $base, self::spec($base->id), 'restore');
                } elseif ($decision === 'rollback' && $rec->candidate_revision_id) {
                    abort(409, 'The template has newer edits. Restore an earlier version from its history instead.');
                }
                self::end($rec, $decision === 'reject' ? 'Rejected' : 'Rolled back');
            }
            DB::table('template_recommendations')->where('id', $id)->update($update);
            Families::record($brand, $user, 'rec.decide', $key, $digest, $family->id, $id);

            return [...self::find($brand, $id), 'replayed' => false];
        });
    }

    /** A testable change is adopted only on real paired evidence, whatever direction it points. */
    private static function requireEvidence(object $brand, object $rec): void
    {
        $evidence = $rec->experiment_id ? Learning::evidence($brand, $rec->experiment_id) : null;
        $pairs = $evidence['coverage']['complete_pairs'] ?? 0;
        if (! $evidence || in_array($evidence['status'], ['no_evidence', 'exploratory'], true)) {
            throw ValidationException::withMessages(['decision' => "Insufficient evidence: $pairs of ".max(2, (int) config('studio.learning.min_pairs')).' complete test pairs. Keep testing or reject.']);
        }
    }

    private static function experimentSummary(object $brand, object $rec): ?array
    {
        if (! $rec->experiment_id) {
            return null;
        }
        $exp = DB::table('experiments')->find($rec->experiment_id);
        $evidence = Learning::evidence($brand, $rec->experiment_id);

        return ['id' => $exp->id, 'key' => $exp->key, 'state' => $exp->state, 'metric' => $exp->primary_metric, 'observation_minutes' => (int) $exp->observation_minutes,
            'status' => $evidence['status'], 'estimate' => Arr::only($evidence['estimate'], ['n', 'mean_pp', 'low_pp', 'high_pp', 'min_effect_pp']),
            'coverage' => $evidence['coverage'], 'required_pairs' => max(2, (int) config('studio.learning.min_pairs'))];
    }

    public static function find(object $brand, string $id): array
    {
        $rec = self::scoped($brand)->find($id);
        abort_unless($rec, 404);
        $versions = DB::table('reference_templates')->whereIn('id', array_filter([$rec->base_revision_id, $rec->candidate_revision_id, $rec->rollback_revision_id]))->pluck('version', 'id');
        $evidence = json_decode($rec->evidence, true);
        $family = DB::table('template_families')->find($rec->family_id);
        $review = $rec->candidate_revision_id ? DB::table('template_reviews')->where('revision_id', $rec->candidate_revision_id)->first() : null;

        return [
            'id' => $rec->id, 'family_id' => $rec->family_id, 'dimension' => $rec->dimension, 'metric' => $rec->metric,
            'change' => json_decode($rec->change, true), 'rationale' => $rec->rationale, 'state' => $rec->state,
            'sample_size' => (int) $rec->sample_size, 'confidence' => $rec->sample_size >= 2 * self::required() ? 'medium' : 'low',
            'evidence' => Arr::except($evidence, ['episode_values']),
            'base_version' => $versions[$rec->base_revision_id] ?? null,
            'candidate_revision_id' => $rec->candidate_revision_id, 'candidate_version' => $versions[$rec->candidate_revision_id] ?? null,
            'rollback_revision_id' => $rec->rollback_revision_id, 'rollback_version' => $versions[$rec->rollback_revision_id] ?? null,
            'candidate_approved' => $review?->purpose === 'release',
            'test_approved' => $review?->purpose === 'test',
            'testable' => in_array($rec->dimension, self::TESTABLE, true),
            'candidate_digest' => $rec->candidate_revision_id ? DB::table('template_specs')->where('id', $rec->candidate_revision_id)->value('digest') : null,
            'experiment' => self::experimentSummary($brand, $rec),
            'active_version' => (int) DB::table('reference_templates')->where('id', $family->approved_id)->value('version') ?: null,
            'decision_reason' => $rec->decision_reason,
            'assignments' => DB::table('template_experiment_assignments as a')->join('schedule_occurrences as o', 'o.id', '=', 'a.occurrence_id')
                ->where('a.recommendation_id', $rec->id)->orderBy('a.pair')->orderBy('a.arm')
                ->get(['a.occurrence_id', 'a.pair', 'a.arm', 'a.revision_id', 'a.state', 'o.publish_at'])->map(fn ($a) => (array) $a)->all(),
        ];
    }

    /** The family's recommendations with the evidence readiness of its approved revision. */
    public static function overview(object $brand, string $familyId): array
    {
        $family = self::family($brand, $familyId);
        $approved = $family->approved_id;

        return [
            'active_version' => $approved ? (int) DB::table('reference_templates')->where('id', $approved)->value('version') : null,
            'required_episodes' => self::required(),
            'readiness' => $approved ? array_map(function ($metric) use ($brand, $approved) {
                $e = self::evidence($brand, $approved, $metric);

                return ['metric' => $metric, 'episodes' => $e['episodes'], 'sufficient' => $e['sufficient'], 'excluded' => $e['excluded']];
            }, self::METRICS) : [],
            'current' => $approved ? Arr::only(Arr::dot(self::spec($approved)), ['hook', 'language']) + ['parameters' => self::spec($approved)['parameters'], 'topic' => self::spec($approved)['topic'] ?? null] : null,
            'accounts' => Accounts::accounts($brand)->where('state', 'connected')->orderBy('created_at')->get(['id', 'title'])->map(fn ($a) => (array) $a)->all(),
            'items' => self::scoped($brand)->where('family_id', $familyId)->orderByDesc('created_at')->orderByDesc('id')->limit(20)->pluck('id')
                ->map(fn ($id) => self::find($brand, $id))->all(),
        ];
    }
}
