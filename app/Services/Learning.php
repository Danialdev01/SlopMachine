<?php

namespace App\Services;

use App\Services\Templates\Recommendations;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Validator;
use Illuminate\Support\Str;
use Illuminate\Validation\Rule;
use Illuminate\Validation\ValidationException;

/**
 * Phase 7. A hypothesis is registered and frozen before production. Fresh episodes are assigned
 * to arms in seeded pairs; history is kept. Evidence uses one creative unit per project and one
 * mature, permitted, organic observation on the registered account; everything else is excluded
 * with a reason. Arithmetic is bcmath over exact counts. A recommendation cites evidence IDs and a
 * rollback target. Acceptance needs a replication and writes a new strategy version; historic
 * projects are not touched and any earlier version can be restored as a new version.
 */
final class Learning
{
    public const STATS_SCALE = 8;

    /** Two-sided 95% Student t critical values for 1 to 30 degrees of freedom. */
    private const T95 = ['12.706', '4.303', '3.182', '2.776', '2.571', '2.447', '2.365', '2.306', '2.262', '2.228', '2.201', '2.179', '2.160',
        '2.145', '2.131', '2.120', '2.110', '2.101', '2.093', '2.086', '2.080', '2.074', '2.069', '2.064', '2.060', '2.056', '2.052', '2.048', '2.045', '2.042'];

    /** Fields frozen at registration. Changing any of them needs a new revision. */
    private const FROZEN = ['key', 'question', 'variants', 'primary_metric', 'primary_version', 'account_id', 'market', 'duration_min_ms', 'duration_max_ms',
        'matching', 'observation_minutes', 'min_effect_bp', 'cost_ceiling_minor', 'currency', 'stop_rules', 'decision_on', 'replicates_id'];

    public const INSTRUCTIONS = ['opening', 'ending', 'pacing', 'sound'];

    public static function experiments(object $brand)
    {
        return DB::table('experiments')->where('workspace_id', $brand->workspace_id)->where('brand_id', $brand->id);
    }

    private static function experiment(object $brand, string $id, bool $lock = false): object
    {
        $query = self::experiments($brand);
        $row = ($lock ? $query->lockForUpdate() : $query)->find($id);
        abort_unless($row, 404);

        return $row;
    }

    // ---- Registration ----------------------------------------------------------------------

    private static function validate(object $brand, array $input): array
    {
        $ratios = array_keys(array_filter(Metrics::definitions((int) ($input['primary_version'] ?? 1)), fn ($d) => $d->kind === 'ratio' && Metrics::allowed($d, 'calculate')));
        $data = Validator::make($input, [
            'key' => ['required', 'regex:/^[A-Z][A-Z0-9-]{0,19}$/'], 'question' => 'required|string|min:10|max:500',
            'variants' => 'required|array:A,B', 'variants.A' => 'required|string|max:200', 'variants.B' => 'required|string|max:200|different:variants.A',
            'primary_metric' => ['required', Rule::in($ratios)], 'primary_version' => 'nullable|integer|min:1',
            'account_id' => 'required|uuid', 'duration_min_ms' => 'required|integer|min:1000|max:600000',
            'duration_max_ms' => 'required|integer|gte:duration_min_ms|max:600000', 'matching' => 'required|array|min:1', 'matching.*' => 'string|max:200',
            'observation_minutes' => ['required', 'integer', Rule::in(array_filter(Metrics::CHECKPOINTS, fn ($m) => $m >= 1440))],
            'min_effect_bp' => 'required|integer|min:1|max:10000', 'cost_ceiling_minor' => 'required|integer|min:0|max:100000000',
            'currency' => 'required|in:MYR', 'stop_rules' => 'required|array|min:1', 'stop_rules.*' => 'string|max:200',
            'decision_on' => 'required|date_format:Y-m-d|after:today', 'replicates_id' => 'nullable|uuid',
        ])->validate();
        $account = Accounts::accounts($brand)->find($data['account_id']);
        abort_unless($account, 404);
        if ($account->state !== 'connected') {
            throw ValidationException::withMessages(['account_id' => 'Register against a connected account.']);
        }
        if (isset($data['replicates_id'])) {
            abort_unless(self::experiments($brand)->where('id', $data['replicates_id'])->exists(), 404);
        }

        return [...$data, 'primary_version' => $data['primary_version'] ?? 1, 'market' => $brand->market, 'replicates_id' => $data['replicates_id'] ?? null,
            'matching' => array_values($data['matching']), 'stop_rules' => array_values($data['stop_rules'])];
    }

    public static function digest(array $frozen): string
    {
        return hash('sha256', json_encode(array_map(fn ($f) => $frozen[$f] ?? null, self::FROZEN)));
    }

    /**
     * Earlier eligible observations on the same account at the same age, frozen at registration.
     * The candidate episodes cannot be in it because they are not yet produced.
     */
    public static function baseline(object $brand, string $account, string $metric, int $version, int $minutes): array
    {
        $definition = Metrics::definitions($version)[$metric];
        $channel = DB::table('social_accounts')->where('id', $account)->value('external_id');
        $entries = [];
        $publications = Publications::scoped($brand)->whereIn('state', Metrics::PUBLISHED)->where('external_channel', $channel)
            ->where('distribution', 'organic')->where('published_at', '<=', now())->orderByDesc('published_at')->limit(30)->get();
        foreach ($publications as $p) {
            $unit = self::observe($p, $definition, $minutes);
            if (isset($unit['rate'])) {
                $entries[] = ['publication_id' => $p->id, 'report_id' => $unit['report_id'], 'numerator' => $unit['numerator'],
                    'denominator' => $unit['denominator'], 'percent' => $unit['percent'], 'starts' => $unit['starts']];
            }
        }

        return self::summarizeBaseline($entries);
    }

    private static function summarizeBaseline(array $entries): array
    {
        return ['entries' => $entries, 'count' => count($entries), 'exploratory' => count($entries) < 10,
            'median_percent' => $entries ? Metrics::round(self::median(array_column($entries, 'percent')), 2) : null,
            'median_starts' => $entries ? Metrics::round(self::median(array_map('strval', array_column($entries, 'starts'))), 2) : null];
    }

    public static function register(object $brand, array $input, int $user, string $trace, ?string $supersedes = null, ?array $templateBaseline = null): object
    {
        $data = self::validate($brand, $input);

        return DB::transaction(function () use ($brand, $data, $user, $trace, $supersedes, $templateBaseline) {
            DB::table('brands')->where('id', $brand->id)->lockForUpdate()->first();
            $previous = $supersedes ? self::experiment($brand, $supersedes, true) : null;
            if ($previous) {
                abort_unless($previous->state === 'registered', 409, 'Only the current revision can be revised.');
                abort_if(self::templateTest($previous->id), 409, 'A template test is frozen with its recommendation. Reject it and start a new one.');
                if ($previous->key !== $data['key']) {
                    throw ValidationException::withMessages(['key' => 'A revision keeps the experiment key.']);
                }
                if (hash_equals($previous->frozen_digest, self::digest($data))) {
                    throw ValidationException::withMessages(['key' => 'Nothing changed. The registered revision stands.']);
                }
            } elseif (self::experiments($brand)->where('key', $data['key'])->exists()) {
                throw ValidationException::withMessages(['key' => 'This experiment exists. Register a revision instead.']);
            }
            $id = (string) Str::uuid();
            $baseline = $templateBaseline !== null ? self::summarizeBaseline($templateBaseline)
                : self::baseline($brand, $data['account_id'], $data['primary_metric'], $data['primary_version'], $data['observation_minutes']);
            DB::table('experiments')->insert([...array_intersect_key($data, array_flip(self::FROZEN)), 'id' => $id, 'workspace_id' => $brand->workspace_id,
                'brand_id' => $brand->id, 'revision' => ($previous->revision ?? 0) + 1, 'supersedes_id' => $previous?->id,
                'variants' => json_encode($data['variants']), 'matching' => json_encode($data['matching']), 'stop_rules' => json_encode($data['stop_rules']),
                'seed' => bin2hex(random_bytes(16)), 'baseline' => json_encode($baseline), 'frozen_digest' => self::digest($data), 'state' => 'registered',
                'user_id' => $user, 'trace_id' => $trace, 'created_at' => now(), 'updated_at' => now()]);
            if ($previous) {
                // Only the state changes. The earlier record, its assignments and its evidence stay intact.
                DB::table('experiments')->where('id', $previous->id)->update(['state' => 'superseded', 'updated_at' => now()]);
            }

            return DB::table('experiments')->find($id);
        });
    }

    public static function stop(object $brand, string $id, string $reason): object
    {
        return DB::transaction(function () use ($brand, $id, $reason) {
            $row = self::experiment($brand, $id, true);
            abort_unless($row->state === 'registered', 409, 'This experiment is not running.');
            if (! in_array($reason, json_decode($row->stop_rules, true), true)) {
                throw ValidationException::withMessages(['reason' => 'Stop only for a registered stop rule.']);
            }
            DB::table('experiments')->where('id', $id)->update(['state' => 'stopped', 'stop_reason' => $reason, 'updated_at' => now()]);

            return DB::table('experiments')->find($id);
        });
    }

    // ---- Assignment ------------------------------------------------------------------------

    /** The arm for a slot. The first episode of each pair is seeded; the second takes the other arm. */
    public static function arm(string $seed, int $pair, int $position): string
    {
        $first = hexdec(hash('sha256', "$seed|$pair")[0]) % 2 ? 'B' : 'A';

        return $position === 0 ? $first : ($first === 'A' ? 'B' : 'A');
    }

    public static function assign(object $brand, string $experiment, string $project, int $user, string $trace): array
    {
        return DB::transaction(function () use ($brand, $experiment, $project, $user, $trace) {
            $exp = self::experiment($brand, $experiment, true);
            $row = ProjectScripts::projects($brand)->where('p.id', $project)->first(['p.*']);
            abort_unless($row, 404);
            abort_if(self::templateTest($experiment), 409, 'This experiment tests a template version. Its arms are assigned to scheduled slots.');
            $active = DB::table('experiment_assignments')->where('project_id', $project)->where('state', 'active')->first();
            if ($active) {
                abort_unless($active->experiment_id === $experiment, 409, 'This episode is already assigned to another experiment.');

                return ['assignment' => $active, 'replayed' => true];
            }
            abort_unless($exp->state === 'registered', 409, 'This experiment no longer accepts episodes.');
            $produced = DB::table('fixture_cuts as c')->join('script_versions as s', 's.id', '=', 'c.script_id')->where('s.project_id', $project)->exists()
                || DB::table('publications')->where('project_id', $project)->exists();
            if ($produced) {
                throw ValidationException::withMessages(['project_id' => 'Only fresh episodes can be assigned. This one already has a cut or release.']);
            }
            if ($row->duration_ms < $exp->duration_min_ms || $row->duration_ms > $exp->duration_max_ms || $row->audience !== $exp->market) {
                throw ValidationException::withMessages(['project_id' => 'The episode is outside the registered duration band or market.']);
            }
            $slot = DB::table('experiment_assignments')->where('experiment_id', $experiment)->count();
            $pair = intdiv($slot, 2) + 1;
            $id = (string) Str::uuid();
            DB::table('experiment_assignments')->insert(['id' => $id, 'workspace_id' => $brand->workspace_id, 'brand_id' => $brand->id,
                'experiment_id' => $experiment, 'project_id' => $project, 'pair' => $pair, 'variant' => self::arm($exp->seed, $pair, $slot % 2),
                'state' => 'active', 'user_id' => $user, 'trace_id' => $trace, 'assigned_at' => now()]);

            return ['assignment' => DB::table('experiment_assignments')->find($id), 'replayed' => false];
        });
    }

    /** Whether an experiment tests a template version (PLAN2-31) rather than project variants. */
    public static function templateTest(string $experiment): bool
    {
        return DB::table('template_recommendations')->where('experiment_id', $experiment)->exists();
    }

    /**
     * The episode produced for an experiment slot joins the frozen experiment with the pair and arm
     * its slot was given before production. Runs inside the production transaction.
     *
     * @param  array{experiment_id: string, pair: int, variant: string}  $arm
     */
    public static function assignEpisode(object $brand, array $arm, string $project): void
    {
        $exp = self::experiment($brand, $arm['experiment_id'], true);
        abort_unless($exp->state === 'registered', 409, 'The experiment ended while this episode was being produced.');
        DB::table('experiment_assignments')->insert(['id' => (string) Str::uuid(), 'workspace_id' => $brand->workspace_id, 'brand_id' => $brand->id,
            'experiment_id' => $exp->id, 'project_id' => $project, 'pair' => $arm['pair'], 'variant' => $arm['variant'],
            'state' => 'active', 'user_id' => $exp->user_id, 'trace_id' => $exp->trace_id, 'assigned_at' => now()]);
    }

    public static function withdraw(object $brand, string $assignment, string $reason): object
    {
        return DB::transaction(function () use ($brand, $assignment, $reason) {
            $row = DB::table('experiment_assignments')->where('workspace_id', $brand->workspace_id)->where('brand_id', $brand->id)->lockForUpdate()->find($assignment);
            abort_unless($row, 404);
            abort_unless($row->state === 'active', 409, 'Already withdrawn.');
            DB::table('experiment_assignments')->where('id', $assignment)->update(['state' => 'withdrawn', 'reason' => $reason, 'withdrawn_at' => now()]);

            return DB::table('experiment_assignments')->find($assignment);
        });
    }

    // ---- Evidence --------------------------------------------------------------------------

    /**
     * One publication's primary outcome at the registered age, or an exclusion reason. The
     * earliest report at or beyond the age is used; its actual age is shown, never back-dated.
     */
    private static function observe(object $p, object $definition, int $minutes): array
    {
        $all = DB::table('metric_reports')->where('publication_id', $p->id)->orderBy('observed_minutes')->orderBy('fetched_at')->get();
        $report = $all->first(fn ($r) => $r->observed_minutes >= $minutes && $r->definition_version === (int) $definition->version);
        if (! $report) {
            $age = Metrics::age($minutes);

            return ['excluded' => match (true) {
                $all->contains(fn ($r) => $r->observed_minutes >= $minutes) => 'Incompatible metric definition version',
                strtotime($p->published_at.' UTC') > now()->subMinutes($minutes)->getTimestamp() => "Immature: younger than $age",
                default => "No observation at $age or later",
            }];
        }
        $definitions = Metrics::definitions($report->definition_version);
        foreach ([$definition, $definitions[$definition->numerator], $definitions[$definition->denominator]] as $d) {
            if (! Metrics::allowed($d, 'calculate')) {
                return ['excluded' => "Not authorized for calculation ($d->key)", 'report_id' => $report->id];
            }
        }
        $current = fn (string $key) => DB::table('metric_observations')->where('publication_id', $p->id)
            ->where('definition_id', $definitions[$key]->id)->where('source', $report->source)->where('effective_at', $report->observed_at)
            ->where('period_start', $report->period_start)->whereNull('superseded_at')->value('value');
        $ratio = Metrics::ratio(self::int($current($definition->numerator)), self::int($current($definition->denominator)));
        if ($ratio['reason']) {
            return ['excluded' => ucfirst($ratio['reason']), 'report_id' => $report->id];
        }

        return ['report_id' => $report->id, 'observed_minutes' => $report->observed_minutes, 'source' => $report->source,
            'numerator' => $ratio['numerator'], 'denominator' => $ratio['denominator'], 'percent' => $ratio['percent'],
            'starts' => self::int($current('starts')),
            // Basis points of the rate, kept at full scale for the paired analysis.
            'rate' => bcdiv(bcmul((string) $ratio['numerator'], '10000', 0), (string) $ratio['denominator'], self::STATS_SCALE)];
    }

    /**
     * The same outcome for a scheduled episode: shares over views pooled across the destinations of
     * one master, from real owner reports at the registered age or later. Simulated reports, younger
     * reports and unknown values never count. One episode is one creative unit.
     */
    private static function observeEpisode(object $brand, string $project, int $minutes): array
    {
        $episode = DB::table('episodes')->where('brand_id', $brand->id)->where('project_id', $project)->value('id');
        $all = DB::table('delivery_reports')->where('brand_id', $brand->id)->where('episode_id', $episode)->orderBy('age_minutes')->orderBy('created_at')->get();
        $used = [];
        foreach ($all->where('simulated', false)->where('age_minutes', '>=', $minutes) as $report) {
            $metrics = json_decode($report->metrics, true);
            if (! isset($used[$report->delivery_id]) && isset($metrics['views'], $metrics['shares'])) {
                $used[$report->delivery_id] = [...$metrics, 'id' => $report->id, 'age' => $report->age_minutes];
            }
        }
        if (! $used) {
            return ['excluded' => match (true) {
                $all->isEmpty() => 'Not reported yet',
                $all->where('simulated', false)->isEmpty() => 'Only simulated reports',
                default => 'No real report with views and shares at '.Metrics::age($minutes).' or later',
            }];
        }
        $ratio = Metrics::ratio(array_sum(array_column($used, 'shares')), array_sum(array_column($used, 'views')));
        if ($ratio['reason']) {
            return ['excluded' => ucfirst($ratio['reason'])];
        }
        $ids = array_values(array_column($used, 'id'));

        return ['report_id' => $ids[0], 'report_ids' => $ids, 'observed_minutes' => min(array_column($used, 'age')), 'source' => 'owner_reported',
            'numerator' => $ratio['numerator'], 'denominator' => $ratio['denominator'], 'percent' => $ratio['percent'], 'starts' => $ratio['denominator'],
            'rate' => bcdiv(bcmul((string) $ratio['numerator'], '10000', 0), (string) $ratio['denominator'], self::STATS_SCALE)];
    }

    /** Earlier episodes of the active version, frozen with a template test at registration. */
    public static function templateBaseline(object $brand, string $revision, int $minutes): array
    {
        $entries = [];
        foreach (DB::table('episodes')->where('brand_id', $brand->id)->where('revision_id', $revision)->orderByDesc('created_at')->limit(30)->pluck('project_id', 'id') as $episode => $project) {
            $unit = self::observeEpisode($brand, $project, $minutes);
            if (isset($unit['rate'])) {
                $entries[] = ['publication_id' => $episode, 'report_id' => $unit['report_id'], 'numerator' => $unit['numerator'],
                    'denominator' => $unit['denominator'], 'percent' => $unit['percent'], 'starts' => $unit['starts']];
            }
        }

        return $entries;
    }

    private static function int(mixed $v): ?int
    {
        return $v === null ? null : (int) $v;
    }

    public static function median(array $values): string
    {
        usort($values, fn ($a, $b) => bccomp((string) $a, (string) $b, self::STATS_SCALE));
        $n = count($values);

        return $n % 2 ? (string) $values[intdiv($n, 2)] : bcdiv(bcadd((string) $values[$n / 2 - 1], (string) $values[$n / 2], self::STATS_SCALE), '2', self::STATS_SCALE);
    }

    /** Mean, median, sample deviation and a two-sided 95% t interval over exact decimal strings. */
    public static function summary(array $values): array
    {
        $n = count($values);
        if ($n === 0) {
            return ['n' => 0, 'mean' => null, 'median' => null, 'sd' => null, 'low' => null, 'high' => null];
        }
        $s = self::STATS_SCALE;
        $mean = bcdiv(array_reduce($values, fn ($c, $v) => bcadd($c, (string) $v, $s), '0'), (string) $n, $s);
        if ($n < 2) {
            return ['n' => 1, 'mean' => $mean, 'median' => $mean, 'sd' => null, 'low' => null, 'high' => null];
        }
        $ss = array_reduce($values, fn ($c, $v) => bcadd($c, bcpow(bcsub((string) $v, $mean, $s), '2', $s), $s), '0');
        $sd = bcsqrt(bcdiv($ss, (string) ($n - 1), $s), $s);
        $margin = bcmul(self::T95[$n - 2] ?? '1.960', bcdiv($sd, bcsqrt((string) $n, $s), $s), $s);

        return ['n' => $n, 'mean' => $mean, 'median' => self::median($values), 'sd' => $sd, 'low' => bcsub($mean, $margin, $s), 'high' => bcadd($mean, $margin, $s)];
    }

    /** Relative breakout label from same-age starts against the baseline median. */
    public static function breakout(?int $starts, ?string $median): ?string
    {
        if ($starts === null || $median === null || bccomp($median, '0', self::STATS_SCALE) <= 0) {
            return null;
        }
        $x = bcdiv((string) $starts, $median, self::STATS_SCALE);

        return match (true) {
            bccomp($x, '0.5', 8) < 0 => 'underperforming', bccomp($x, '1.5', 8) < 0 => 'typical', bccomp($x, '3', 8) < 0 => 'promising',
            bccomp($x, '10', 8) < 0 => 'breakout', default => 'exceptional',
        };
    }

    /** Midrank percentile: 100 × (number lower + half the number equal) / cohort size. */
    public static function percentile(int|string $value, array $cohort): string
    {
        $lower = count(array_filter($cohort, fn ($c) => bccomp((string) $c, (string) $value, self::STATS_SCALE) < 0));
        $equal = count(array_filter($cohort, fn ($c) => bccomp((string) $c, (string) $value, self::STATS_SCALE) === 0));

        return Metrics::round(bcdiv(bcmul(bcadd((string) $lower, bcdiv((string) $equal, '2', 1), 1), '100', 1), (string) count($cohort), self::STATS_SCALE), 2);
    }

    /**
     * The scoring guide's creative index. Components are [weight percent, percentile or null].
     * Coverage is the observed weight. Below 70% coverage only the components are shown.
     */
    public static function creativeIndex(array $components): array
    {
        $weighted = '0';
        $coverage = 0;
        foreach ($components as [$weight, $percentile]) {
            if ($percentile !== null) {
                $weighted = bcadd($weighted, bcdiv(bcmul((string) $weight, (string) $percentile, 4), '100', 4), 4);
                $coverage += $weight;
            }
        }

        return ['weighted' => $coverage ? Metrics::round($weighted, 2) : null, 'coverage_percent' => $coverage,
            'index' => $coverage >= 70 ? Metrics::round(bcdiv(bcmul($weighted, '100', 4), (string) $coverage, self::STATS_SCALE), 2) : null,
            'display' => $coverage === 0 ? 'none' : ($coverage >= 70 ? 'index' : 'components')];
    }

    /**
     * Recorded costs per arm in their original currency, including failed attempts, over the
     * arm's accepted masters. Currencies are never added together.
     */
    private static function cost(array $projects): array
    {
        $totals = DB::table('cost_entries')->whereIn('project_id', $projects ?: ['-'])->groupBy('currency')->orderBy('currency')
            ->selectRaw('currency, sum(amount_minor) as minor')->pluck('minor', 'currency')->map(fn ($v) => (int) $v)->all();
        $masters = DB::table('fixture_cuts as c')->join('script_versions as s', 's.id', '=', 'c.script_id')->whereIn('s.project_id', $projects ?: ['-'])
            ->whereNotNull('c.reviewed_at')->where('c.state', 'ready')->count();

        return ['totals_minor' => $totals, 'accepted_masters' => $masters,
            'per_master_minor' => $masters ? array_map(fn ($t) => Metrics::round(bcdiv((string) $t, (string) $masters, self::STATS_SCALE), 2), $totals) : null];
    }

    private static function pp(?string $bp): ?string
    {
        return $bp === null ? null : Metrics::round(bcdiv($bp, '100', self::STATS_SCALE), 2);
    }

    public static function evidence(object $brand, string $id): array
    {
        $exp = self::experiment($brand, $id);
        $definition = Metrics::definitions($exp->primary_version)[$exp->primary_metric];
        $channel = DB::table('social_accounts')->where('id', $exp->account_id)->value('external_id');
        $baseline = json_decode($exp->baseline, true);
        $template = self::templateTest($exp->id);
        $units = [];
        foreach (DB::table('experiment_assignments')->where('experiment_id', $id)->orderBy('pair')->orderBy('assigned_at')->get() as $a) {
            $publications = DB::table('publications')->where('project_id', $a->project_id)->whereIn('state', Metrics::PUBLISHED)->orderBy('published_at')->get();
            $primary = $publications->first(fn ($p) => $p->external_channel === $channel && $p->distribution === 'organic');
            $unit = ['assignment_id' => $a->id, 'project_id' => $a->project_id, 'pair' => $a->pair, 'variant' => $a->variant, 'state' => $a->state,
                'premise' => DB::table('content_projects as p')->join('content_ideas as i', 'i.id', '=', 'p.idea_id')->where('p.id', $a->project_id)->value('i.premise'),
                'publication_id' => $primary?->id,
                'linked' => $publications->reject(fn ($p) => $p->id === $primary?->id)->map(fn ($p) => ['id' => $p->id, 'distribution' => $p->distribution,
                    'note' => $p->distribution === 'sponsored' ? 'Sponsored: analysed separately' : 'Linked cross-post: not an independent observation'])->values()->all()];
            $observed = match (true) {
                $a->state !== 'active' => ['excluded' => 'Withdrawn: '.$a->reason],
                $template => self::observeEpisode($brand, $a->project_id, $exp->observation_minutes),
                ! $primary && $publications->contains(fn ($p) => $p->external_channel === $channel) => ['excluded' => 'Only sponsored distribution on the registered account'],
                ! $primary && $publications->isNotEmpty() => ['excluded' => 'Published only on another account'],
                ! $primary => ['excluded' => 'Not published yet'],
                default => self::observe($primary, $definition, $exp->observation_minutes),
            };
            $observed['breakout'] = isset($observed['rate']) ? self::breakout($observed['starts'], $baseline['median_starts'] ?? null) : null;
            $units[] = [...$unit, ...$observed];
        }
        $pairs = [];
        foreach (collect($units)->groupBy('pair') as $pair => $members) {
            $a = $members->first(fn ($u) => $u['variant'] === 'A' && isset($u['rate']));
            $b = $members->first(fn ($u) => $u['variant'] === 'B' && isset($u['rate']));
            $pairs[] = ['pair' => $pair, 'complete' => $a && $b, 'difference_bp' => $a && $b ? bcsub($b['rate'], $a['rate'], self::STATS_SCALE) : null];
        }
        $complete = array_values(array_filter($pairs, fn ($p) => $p['complete']));
        $stats = self::summary(array_column($complete, 'difference_bp'));
        $min = (string) $exp->min_effect_bp;
        $outliers = [];
        if ($stats['n'] >= 3) {
            $mad = self::median(array_map(fn ($p) => ltrim(bcsub($p['difference_bp'], $stats['median'], self::STATS_SCALE), '-'), $complete));
            foreach ($complete as $p) {
                $distance = ltrim(bcsub($p['difference_bp'], $stats['median'], self::STATS_SCALE), '-');
                if (bccomp($mad, '0', 8) > 0 && bccomp($distance, bcmul('3', $mad, 8), 8) > 0) {
                    $outliers[] = $p['pair'];
                }
            }
        }
        $status = match (true) {
            $stats['n'] === 0 => 'no_evidence',
            $stats['n'] < config('studio.learning.min_pairs') => 'exploratory',
            bccomp($stats['low'], $min, 8) > 0 => 'actionable',
            bccomp($stats['high'], $min, 8) < 0 => 'not_worthwhile',
            default => 'inconclusive',
        };
        $sign = $stats['mean'] === null ? 0 : bccomp($stats['mean'], '0', 8);
        $arm = fn ($v) => array_values(array_column(array_filter($units, fn ($u) => $u['variant'] === $v && $u['state'] === 'active'), 'project_id'));
        $cost = ['A' => self::cost($arm('A')), 'B' => self::cost($arm('B'))];
        $spent = ($cost['A']['totals_minor'][$exp->currency] ?? 0) + ($cost['B']['totals_minor'][$exp->currency] ?? 0);

        return [
            'experiment_id' => $exp->id, 'status' => $status, 'units' => $units, 'pairs' => $pairs,
            'estimate' => ['n' => $stats['n'], 'mean_pp' => self::pp($stats['mean']), 'median_pp' => self::pp($stats['median']),
                'low_pp' => self::pp($stats['low']), 'high_pp' => self::pp($stats['high']), 'min_effect_pp' => self::pp($min), 'mean_bp' => $stats['mean']],
            'coverage' => ['eligible' => count(array_filter($units, fn ($u) => isset($u['rate']))), 'assigned' => count($units),
                'complete_pairs' => count($complete)],
            'counterexamples' => array_values(array_map(fn ($p) => $p['pair'], array_filter($complete, fn ($p) => $sign !== 0 && bccomp($p['difference_bp'], '0', 8) !== $sign))),
            'outliers' => $outliers,
            'excluded' => array_values(array_map(fn ($u) => ['project_id' => $u['project_id'], 'variant' => $u['variant'], 'reason' => $u['excluded']],
                array_filter($units, fn ($u) => isset($u['excluded'])))),
            'baseline' => $baseline, 'cost' => [...$cost, 'ceiling' => ['currency' => $exp->currency, 'limit_minor' => (int) $exp->cost_ceiling_minor,
                'spent_minor' => $spent, 'breached' => $spent > $exp->cost_ceiling_minor]],
            'ids' => ['experiments' => [$exp->id], 'assignments' => array_column($units, 'assignment_id'),
                'reports' => array_merge(...array_values(array_map(fn ($u) => isset($u['rate']) ? $u['report_ids'] ?? [$u['report_id']] : [], $units))) ?: []],
        ];
    }

    /** Another registered experiment, linked as a replication, that independently agrees. */
    public static function replicated(object $brand, object $exp, array $evidence): ?string
    {
        if ($evidence['status'] !== 'actionable') {
            return null;
        }
        $linked = self::experiments($brand)->whereIn('state', ['registered', 'stopped'])->where('id', '!=', $exp->id)
            ->where(fn ($q) => $q->where('replicates_id', $exp->id)->when($exp->replicates_id, fn ($q) => $q->orWhere('id', $exp->replicates_id)))->get();
        foreach ($linked as $other) {
            $e = self::evidence($brand, $other->id);
            if ($e['status'] === 'actionable' && bccomp($e['estimate']['mean_bp'], '0', 8) === bccomp($evidence['estimate']['mean_bp'], '0', 8)
                && ! array_intersect(array_column($e['units'], 'project_id'), array_column($evidence['units'], 'project_id'))) {
                return $other->id;
            }
        }

        return null;
    }

    // ---- Strategy and recommendations -------------------------------------------------------

    public static function strategies(object $brand)
    {
        return DB::table('strategy_versions')->where('workspace_id', $brand->workspace_id)->where('brand_id', $brand->id);
    }

    /** The approved strategy new briefs use. Version 1 records the template defaults. */
    public static function current(object $brand, string $trace = ''): object
    {
        $row = self::strategies($brand)->orderByDesc('version')->first();
        if ($row) {
            return $row;
        }
        DB::table('strategy_versions')->insertOrIgnore(['id' => (string) Str::uuid(), 'workspace_id' => $brand->workspace_id, 'brand_id' => $brand->id,
            'version' => 1, 'instructions' => json_encode(['opening' => 'Template default', 'ending' => 'Template default']),
            'note' => 'Template defaults before any learning', 'trace_id' => $trace ?: (string) Str::uuid(), 'created_at' => now()]);

        return self::strategies($brand)->orderByDesc('version')->first();
    }

    public static function recommend(object $brand, string $experiment, array $input, int $user, string $trace): object
    {
        $data = Validator::make($input, ['instruction' => ['required', Rule::in(self::INSTRUCTIONS)], 'proposed_change' => 'required|string|min:5|max:500',
            'audience' => 'required|string|max:200', 'alternative' => 'required|string|min:5|max:500',
            'review_on' => 'required|date_format:Y-m-d|after:today'])->validate();

        return DB::transaction(function () use ($brand, $experiment, $data, $user, $trace) {
            $exp = self::experiment($brand, $experiment, true);
            abort_if(self::templateTest($experiment), 409, 'Decide a template test in its refinement history.');
            $evidence = self::evidence($brand, $experiment);
            if ($evidence['status'] === 'no_evidence') {
                throw ValidationException::withMessages(['experiment' => 'No eligible paired evidence yet.']);
            }
            $replication = self::replicated($brand, $exp, $evidence);
            $rollback = self::current($brand, $trace);
            $id = (string) Str::uuid();
            DB::table('recommendations')->insert(['id' => $id, 'workspace_id' => $brand->workspace_id, 'brand_id' => $brand->id, 'experiment_id' => $experiment,
                'evidence' => json_encode([...$evidence['ids'], 'experiments' => array_values(array_filter([$exp->id, $replication]))]),
                'effect' => json_encode([...$evidence['estimate'], 'status' => $evidence['status'], 'metric' => $exp->primary_metric, 'instruction' => $data['instruction'],
                    'floor_percent' => json_decode($exp->baseline, true)['median_percent'], 'replication' => $replication,
                    'counterexamples' => $evidence['counterexamples'], 'outliers' => $evidence['outliers']]),
                'proposed_change' => trim($data['proposed_change']), 'audience' => trim($data['audience']), 'alternative' => trim($data['alternative']),
                'confidence' => $replication ? 'medium' : 'low', 'review_on' => $data['review_on'], 'rollback_version_id' => $rollback->id,
                'state' => 'proposed', 'user_id' => $user, 'trace_id' => $trace, 'created_at' => now(), 'updated_at' => now()]);

            return DB::table('recommendations')->find($id);
        });
    }

    /**
     * Accept, reject or ask for more evidence. Acceptance requires an independent replication and
     * an unchanged rollback target, and writes a new strategy version. Projects are not modified.
     */
    public static function decide(object $brand, string $id, array $input, int $user, string $trace): object
    {
        $data = Validator::make($input, ['decision' => 'required|in:accept,reject,more_evidence', 'reason' => 'required|string|min:3|max:500'])->validate();

        return DB::transaction(function () use ($brand, $id, $data, $user, $trace) {
            $rec = DB::table('recommendations')->where('workspace_id', $brand->workspace_id)->where('brand_id', $brand->id)->lockForUpdate()->find($id);
            abort_unless($rec, 404);
            abort_unless(in_array($rec->state, ['proposed', 'needs_evidence', 'rejected'], true), 409, 'This recommendation is closed.');
            $version = null;
            if ($data['decision'] === 'accept') {
                $exp = self::experiment($brand, $rec->experiment_id);
                $evidence = self::evidence($brand, $rec->experiment_id);
                if (! self::replicated($brand, $exp, $evidence)) {
                    throw ValidationException::withMessages(['decision' => 'Replicate the result on new episodes before promotion. Current evidence: '.$evidence['status'].'.']);
                }
                $current = self::strategies($brand)->orderByDesc('version')->lockForUpdate()->first();
                if ($current->id !== $rec->rollback_version_id) {
                    throw ValidationException::withMessages(['decision' => 'The strategy changed since this recommendation. Create a new one.']);
                }
                $instruction = json_decode($rec->effect, true)['instruction'];
                $version = (string) Str::uuid();
                DB::table('strategy_versions')->insert(['id' => $version, 'workspace_id' => $brand->workspace_id, 'brand_id' => $brand->id,
                    'version' => $current->version + 1, 'instructions' => json_encode([...json_decode($current->instructions, true), $instruction => $rec->proposed_change]),
                    'recommendation_id' => $rec->id, 'note' => 'Accepted recommendation', 'user_id' => $user, 'trace_id' => $trace, 'created_at' => now()]);
            }
            DB::table('recommendations')->where('id', $id)->update(['state' => ['accept' => 'accepted', 'reject' => 'rejected', 'more_evidence' => 'needs_evidence'][$data['decision']],
                'decision_reason' => trim($data['reason']), 'decided_by' => $user, 'decided_at' => now(), 'strategy_version_id' => $version, 'updated_at' => now()]);

            return DB::table('recommendations')->find($id);
        });
    }

    /** Restore an earlier approved version by writing it again as the newest version. */
    public static function restore(object $brand, string $version, int $user, string $trace): object
    {
        return DB::transaction(function () use ($brand, $version, $user, $trace) {
            $current = self::strategies($brand)->orderByDesc('version')->lockForUpdate()->first();
            $target = self::strategies($brand)->find($version);
            abort_unless($target && $current, 404);
            abort_if($target->id === $current->id, 409, 'This version is already current.');
            $id = (string) Str::uuid();
            DB::table('strategy_versions')->insert(['id' => $id, 'workspace_id' => $brand->workspace_id, 'brand_id' => $brand->id, 'version' => $current->version + 1,
                'instructions' => $target->instructions, 'restored_from_id' => $target->id, 'note' => "Restored version $target->version",
                'user_id' => $user, 'trace_id' => $trace, 'created_at' => now()]);

            return DB::table('strategy_versions')->find($id);
        });
    }

    /**
     * After promotion, compare mature organic publications made under the new version with the
     * rollback floor frozen in the recommendation. Below the floor is a regression.
     */
    public static function monitor(object $brand, string $recommendation): array
    {
        $rec = DB::table('recommendations')->where('workspace_id', $brand->workspace_id)->where('brand_id', $brand->id)->find($recommendation);
        abort_unless($rec && $rec->state === 'accepted', 404);
        $exp = self::experiment($brand, $rec->experiment_id);
        $effect = json_decode($rec->effect, true);
        $version = self::strategies($brand)->find($rec->strategy_version_id);
        $definition = Metrics::definitions($exp->primary_version)[$exp->primary_metric];
        $channel = DB::table('social_accounts')->where('id', $exp->account_id)->value('external_id');
        $rates = [];
        foreach (Publications::scoped($brand)->whereIn('state', Metrics::PUBLISHED)->where('external_channel', $channel)->where('distribution', 'organic')
            ->whereIn('project_id', DB::table('content_projects')->where('created_at', '>=', $version->created_at)->select('id'))->get() as $p) {
            $unit = self::observe($p, $definition, $exp->observation_minutes);
            if (isset($unit['percent'])) {
                $rates[] = $unit['percent'];
            }
        }
        $median = $rates ? Metrics::round(self::median($rates), 2) : null;
        $regression = $median !== null && $effect['floor_percent'] !== null && bccomp($median, $effect['floor_percent'], 2) < 0;

        return ['observations' => count($rates), 'median_percent' => $median, 'floor_percent' => $effect['floor_percent'],
            'regression' => $regression, 'restore' => $regression ? $rec->rollback_version_id : null];
    }

    /** Deleted reports leave frozen baselines and recommendation evidence. Dependents are invalidated. */
    public static function forget(array $reports): array
    {
        $baselines = 0;
        foreach (DB::table('experiments')->get(['id', 'baseline']) as $exp) {
            $baseline = json_decode($exp->baseline, true);
            $kept = array_values(array_filter($baseline['entries'], fn ($e) => ! in_array($e['report_id'], $reports, true)));
            if (count($kept) !== count($baseline['entries'])) {
                DB::table('experiments')->where('id', $exp->id)->update(['baseline' => json_encode([...self::summarizeBaseline($kept),
                    'deleted' => ($baseline['deleted'] ?? 0) + count($baseline['entries']) - count($kept)]), 'updated_at' => now()]);
                $baselines++;
            }
        }
        $recommendations = 0;
        foreach (DB::table('recommendations')->get(['id', 'evidence', 'state', 'effect']) as $rec) {
            $evidence = json_decode($rec->evidence, true);
            $kept = array_values(array_diff($evidence['reports'], $reports));
            if (count($kept) !== count($evidence['reports'])) {
                DB::table('recommendations')->where('id', $rec->id)->update(['evidence' => json_encode([...$evidence, 'reports' => $kept]),
                    'effect' => json_encode([...json_decode($rec->effect, true), 'evidence_deleted' => true]),
                    'state' => $rec->state === 'accepted' ? 'accepted' : 'invalidated', 'updated_at' => now()]);
                $recommendations++;
            }
        }

        return ['recommendations' => $recommendations, 'baselines' => $baselines];
    }

    // ---- Props -----------------------------------------------------------------------------

    /** Only include recommendations citing an assignment from this family's projects. */
    public static function familyHistory(object $brand, string $family): array
    {
        $scope = fn ($table) => DB::table($table)->where('workspace_id', $brand->workspace_id)->where('brand_id', $brand->id);
        abort_unless($scope('template_families')->whereNull('revoked_at')->find($family), 404);
        $projects = $scope('episodes')->where('family_id', $family)->pluck('revision_id', 'project_id');
        $versions = [];
        foreach ($scope('reference_templates')->where('family_id', $family)->whereNull('revoked_at')->get(['id', 'version', 'launches']) as $r) {
            $versions[$r->id] = $r->version;
            foreach (json_decode($r->launches ?? '[]', true) as $launch) {
                $projects[$launch['project_id']] = $r->id;
            }
        }
        $assignments = $scope('experiment_assignments')->whereIn('project_id', $projects->keys())->get(['id', 'project_id', 'experiment_id'])->keyBy('id');
        $rows = [];
        foreach ($scope('recommendations')->whereIn('experiment_id', $assignments->pluck('experiment_id'))->latest()->get() as $rec) {
            $evidence = json_decode($rec->evidence, true);
            $effect = json_decode($rec->effect, true);
            $linked = $assignments->only($evidence['assignments'] ?? [])->map(fn ($a) => $versions[$projects[$a->project_id]] ?? null)->filter()->unique()->values();
            if ($linked->isEmpty()) {
                continue;
            }
            $rows[] = ['id' => $rec->id, 'versions' => $linked, 'proposed_change' => $rec->proposed_change, 'state' => $rec->state,
                'confidence' => $rec->confidence, 'reports' => count($evidence['reports'] ?? []), 'metric' => $effect['metric'] ?? 'Unavailable',
                'low' => $effect['low_pp'] ?? null, 'high' => $effect['high_pp'] ?? null];
        }

        return $rows;
    }

    /** Template recommendations shown in a family's refinement history (PLAN2-31). */
    public static function templateRecommendations(object $brand, string $family): array
    {
        return Recommendations::overview($brand, $family);
    }

    public static function overview(object $brand): array
    {
        $experiments = self::experiments($brand)->orderByDesc('created_at')->orderByDesc('revision')->limit(20)->get();

        return [
            'experiments' => $experiments->map(fn ($e) => [...array_diff_key((array) $e, array_flip(['workspace_id', 'brand_id', 'seed', 'trace_id', 'user_id'])),
                'template' => self::templateTest($e->id), 'variants' => json_decode($e->variants, true), 'matching' => json_decode($e->matching, true), 'stop_rules' => json_decode($e->stop_rules, true),
                'baseline' => json_decode($e->baseline, true), 'evidence' => self::evidence($brand, $e->id)])->all(),
            'recommendations' => DB::table('recommendations')->where('workspace_id', $brand->workspace_id)->where('brand_id', $brand->id)
                ->orderByDesc('created_at')->limit(20)->get()->map(fn ($r) => [...array_diff_key((array) $r, array_flip(['workspace_id', 'brand_id', 'trace_id', 'user_id', 'decided_by'])),
                    'evidence' => json_decode($r->evidence, true), 'effect' => json_decode($r->effect, true),
                    'monitor' => $r->state === 'accepted' && $r->strategy_version_id ? self::monitor($brand, $r->id) : null])->all(),
            'strategies' => self::strategies($brand)->orderByDesc('version')->limit(20)->get(['id', 'version', 'instructions', 'recommendation_id', 'restored_from_id', 'note', 'created_at'])
                ->map(fn ($s) => [...(array) $s, 'instructions' => json_decode($s->instructions, true)])->all(),
            'fresh' => ProjectScripts::projects($brand)->whereNotExists(fn ($q) => $q->from('experiment_assignments as a')->whereColumn('a.project_id', 'p.id')->where('a.state', 'active'))
                ->whereNotExists(fn ($q) => $q->from('publications as u')->whereColumn('u.project_id', 'p.id'))
                ->whereNotExists(fn ($q) => $q->from('fixture_cuts as c')->join('script_versions as s', 's.id', '=', 'c.script_id')->whereColumn('s.project_id', 'p.id'))
                ->limit(50)->get(['p.id', 'i.premise'])->all(),
            'accounts' => Accounts::accounts($brand)->where('state', 'connected')->orderBy('created_at')->get(['id', 'title', 'external_id'])->all(),
            'min_pairs' => config('studio.learning.min_pairs'), 'checkpoints' => array_values(array_filter(Metrics::CHECKPOINTS, fn ($m) => $m >= 1440)),
            'instructions' => self::INSTRUCTIONS, 'today' => Carbon::today()->toDateString(),
        ];
    }
}
