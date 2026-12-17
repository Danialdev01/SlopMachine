<?php

namespace App\Services;

use App\Support\DeliveryError;
use App\Support\OutboundPaused;
use DomainException;
use Illuminate\Http\Client\ConnectionException;
use Illuminate\Support\Carbon;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Validator;
use Illuminate\Support\Str;
use Illuminate\Validation\Rule;
use Illuminate\Validation\ValidationException;

/**
 * Publication metrics with provenance. A report is one receipt from the owner or the platform.
 * Observations are exact integers keyed by source, publication, definition, period and effective
 * time; a replay changes nothing and a correction appends a superseding revision. Null means
 * unsupported or missing. Ratios keep their numerator and denominator and are computed with
 * bcmath, so the same inputs always give the same digits. Cumulative windows are never summed.
 */
final class Metrics
{
    /** Requested ages in minutes: 15 min, 1, 3, 6, 12, 24, 48, 72 h, then 7, 14, 30 and 90 days. */
    public const CHECKPOINTS = [15, 60, 180, 360, 720, 1440, 2880, 4320, 10080, 20160, 43200, 129600];

    public const USES = ['display', 'calculate', 'pool', 'export', 'model'];

    public const SOURCES = ['owner_reported', 'youtube_api'];

    public const PUBLISHED = ['confirmed', 'restricted'];

    /** Stable ID so every database seeds the same catalogue. */
    public static function definitionId(string $platform, string $key, int $version): string
    {
        $h = sha1("metric|$platform|$key|$version");

        return substr($h, 0, 8).'-'.substr($h, 8, 4).'-5'.substr($h, 13, 3).'-8'.substr($h, 17, 3).'-'.substr($h, 20, 12);
    }

    /** Version 1 of the YouTube dictionary. A change in meaning needs a new version, never an edit. */
    public static function catalogue(): array
    {
        $uses = ['display' => true, 'calculate' => true, 'pool' => false, 'export' => false, 'model' => false];
        $count = fn (string $key, string $label, string $meaning, string $sources, array $extra = []) => [
            'id' => self::definitionId('youtube', $key, 1), 'key' => $key, 'version' => 1, 'platform' => 'youtube', 'label' => $label,
            'meaning' => $meaning, 'sources' => $sources, 'unit' => 'count', 'kind' => 'count', 'numerator' => null, 'denominator' => null,
            'aggregation' => 'cumulative', 'window' => 'since_publication', 'nonnegative' => true, 'uses' => $uses,
            'refresh_hours' => 24, 'retention_days' => 30, 'deletion' => 'delete_with_publication_or_revoked_grant', ...$extra,
        ];

        return [
            $count('starts', 'Public starts', 'YouTube Shorts views: every start or replay counted since publication', 'both'),
            $count('engaged_views', 'Engaged views', 'Shorts views that continued past the initial seconds (YouTube engaged views)', 'both'),
            $count('qualifying_views', 'Qualifying views', 'Views that qualify for the Shorts revenue share, from the owner\'s Studio report', 'owner'),
            $count('likes', 'Likes', 'Likes on this video since publication', 'both'),
            $count('comments', 'Comments', 'Comments on this video since publication', 'both'),
            $count('shares', 'Shares', 'Shares of this video since publication', 'both'),
            $count('subscribers_gained', 'Follows gained', 'Subscribers gained on this video\'s watch page, attributed by YouTube', 'both'),
            [...$count('share_rate', 'Share rate', 'Shares divided by public starts within the same report', 'derived'),
                'unit' => 'percent', 'kind' => 'ratio', 'numerator' => 'shares', 'denominator' => 'starts', 'aggregation' => 'ratio_of_cumulative'],
        ];
    }

    public static function definitions(int $version = 1, string $platform = 'youtube'): array
    {
        return DB::table('metric_definitions')->where('platform', $platform)->where('version', $version)->orderBy('id')->get()
            ->map(fn ($d) => (object) [...(array) $d, 'uses' => json_decode($d->uses, true)])->keyBy('key')->all();
    }

    /** Whether a definition may be used for one purpose. Missing authorization denies the use. */
    public static function allowed(object $definition, string $use): bool
    {
        abort_unless(in_array($use, self::USES, true), 500);

        return (bool) ($definition->uses[$use] ?? false);
    }

    // ---- Exact arithmetic ----------------------------------------------------------------

    /** Half-up rounding of a bcmath decimal string. */
    public static function round(string $value, int $places): string
    {
        $offset = '0.'.str_repeat('0', $places).'5';

        return bcadd($value, str_starts_with($value, '-') ? '-'.$offset : $offset, $places);
    }

    /** A rate as numerator over denominator, with a reproducible percentage. Unknown stays null with a reason. */
    public static function ratio(?int $numerator, ?int $denominator): array
    {
        $reason = match (true) {
            $numerator === null => 'missing numerator', $denominator === null => 'missing denominator',
            $denominator === 0 => 'zero denominator', default => null,
        };

        return ['numerator' => $numerator, 'denominator' => $denominator, 'reason' => $reason,
            'percent' => $reason ? null : self::round(bcdiv(bcmul((string) $numerator, '100', 0), (string) $denominator, 8), 2)];
    }

    /**
     * The change between two cumulative observations of the same publication, definition, source
     * and origin. The later minus the earlier; never their sum. A decrease is flagged as a revision.
     */
    public static function increment(array $earlier, array $later): array
    {
        foreach (['publication', 'key', 'version', 'source', 'period_start'] as $field) {
            if ($earlier[$field] !== $later[$field]) {
                throw new DomainException("Incompatible observations: $field differs.");
            }
        }
        if (strtotime($later['effective_at']) <= strtotime($earlier['effective_at'])) {
            throw new DomainException('The later observation must be newer.');
        }
        $delta = $earlier['value'] === null || $later['value'] === null ? null : $later['value'] - $earlier['value'];

        return ['delta' => $delta, 'hours' => bcdiv((string) (strtotime($later['effective_at']) - strtotime($earlier['effective_at'])), '3600', 2),
            'downward' => $delta !== null && $delta < 0];
    }

    /** Sum one value per publication. Two cumulative windows of the same publication are refused. */
    public static function total(array $observations): ?int
    {
        $seen = [];
        $sum = 0;
        foreach ($observations as $o) {
            $key = $o['publication'].'|'.$o['key'].'|'.$o['version'];
            if (isset($seen[$key])) {
                throw new DomainException('Cumulative windows of one publication cannot be summed.');
            }
            $seen[$key] = true;
            if ($o['value'] === null) {
                return null;
            }
            $sum += $o['value'];
        }

        return $sum;
    }

    // ---- Reports ---------------------------------------------------------------------------

    private static function published(object $brand, string $id, bool $lock = false): object
    {
        $query = Publications::scoped($brand);
        $row = ($lock ? $query->lockForUpdate() : $query)->find($id);
        abort_unless($row, 404);
        abort_unless(in_array($row->state, self::PUBLISHED, true) && $row->external_id && $row->published_at, 409, 'Only a confirmed publication has metrics.');

        return $row;
    }

    private static function minutes(string $from, string $to): int
    {
        return intdiv(strtotime($to.' UTC') - strtotime($from.' UTC'), 60);
    }

    /**
     * Validate and store one report. Owner reports need provenance. A mismatched account or post,
     * an incompatible period or an invalid negative count is refused before anything is stored.
     */
    public static function record(object $brand, string $publication, array $input, string $source, ?int $user, string $trace): array
    {
        abort_unless(in_array($source, self::SOURCES, true), 500);
        // A foreign or unknown publication is not found, before any field is validated.
        abort_unless(Publications::scoped($brand)->where('id', $publication)->exists(), 404);
        $definitions = self::definitions((int) ($input['definition_version'] ?? 1));
        $counts = array_filter($definitions, fn ($d) => $d->kind === 'count' && in_array($d->sources, ['both', $source === 'owner_reported' ? 'owner' : 'api'], true));
        $data = Validator::make($input, [
            'video_id' => 'required|string|max:64', 'channel_id' => 'required|string|max:64',
            'period_start' => 'required|date', 'period_end' => 'required|date', 'observed_at' => 'required|date',
            'requested_minutes' => ['nullable', 'integer', Rule::in(self::CHECKPOINTS)],
            'provenance' => [$source === 'owner_reported' ? 'required' : 'nullable', 'string', 'min:8', 'max:300'],
            'api_version' => 'nullable|string|max:20', 'definition_version' => 'nullable|integer|min:1',
            'metrics' => 'required|array|min:1',
            'metrics.*' => 'present|nullable|integer|between:-1000000000000,1000000000000',
        ], ['metrics.*.integer' => 'Counts must be whole numbers.'])->validate();
        if (! $definitions) {
            throw ValidationException::withMessages(['definition_version' => 'Unknown metric definition version.']);
        }
        foreach ($data['metrics'] as $key => $value) {
            if (! isset($counts[$key])) {
                throw ValidationException::withMessages(["metrics.$key" => "“{$key}” is not a reportable metric for this source and version."]);
            }
            if ($value !== null && $value < 0 && $counts[$key]->nonnegative) {
                throw ValidationException::withMessages(["metrics.$key" => "{$counts[$key]->label} cannot be negative."]);
            }
        }
        $utc = fn ($v) => Carbon::parse($v)->utc()->toDateTimeString();
        [$start, $end, $observed] = [$utc($data['period_start']), $utc($data['period_end']), $utc($data['observed_at'])];

        return DB::transaction(function () use ($brand, $publication, $data, $source, $user, $trace, $definitions, $start, $end, $observed) {
            $p = self::published($brand, $publication, true);
            if (! hash_equals($p->external_id, $data['video_id'])) {
                throw ValidationException::withMessages(['video_id' => 'This report is for a different video.']);
            }
            $account = $p->account_id ? DB::table('social_accounts')->find($p->account_id) : null;
            if (! hash_equals((string) $p->external_channel, $data['channel_id']) || ($account && $account->external_id !== $data['channel_id'])) {
                throw ValidationException::withMessages(['channel_id' => 'This report comes from a different channel than the publication.']);
            }
            $published = Carbon::parse($p->published_at.' UTC');
            $reason = match (true) {
                $observed > now()->utc()->toDateTimeString() => 'The observation time is in the future.',
                $observed < $p->published_at => 'The observation predates the publication.',
                $start > $end || $end > $observed => 'The period must end at or before the observation time.',
                // Cumulative definitions count since publication. A day-granular source may start on the publication date.
                $start > $p->published_at || $start < $published->copy()->subDay()->toDateTimeString() => 'Cumulative metrics must cover the period since publication. A partial or shifted window is incompatible.',
                $end <= $p->published_at => 'The period ends before the publication.',
                default => null,
            };
            if ($reason) {
                throw ValidationException::withMessages(['period_start' => $reason]);
            }
            $metrics = $data['metrics'];
            ksort($metrics);
            $digest = hash('sha256', json_encode([$source, $p->external_id, $start, $end, $observed, $data['definition_version'] ?? 1, $metrics]));
            $existing = DB::table('metric_reports')->where('publication_id', $p->id)->where('source', $source)->where('payload_digest', $digest)->first();
            if ($existing) {
                self::attach($p, $existing, $data['requested_minutes'] ?? null);

                return ['id' => $existing->id, 'duplicate' => true, 'corrected' => 0];
            }
            $id = (string) Str::uuid();
            DB::table('metric_reports')->insert(['id' => $id, 'workspace_id' => $brand->workspace_id, 'brand_id' => $brand->id, 'publication_id' => $p->id,
                'account_id' => $account?->id, 'platform' => $p->platform, 'external_id' => $p->external_id, 'external_channel' => $data['channel_id'],
                'source' => $source, 'provenance' => trim($data['provenance'] ?? 'YouTube Analytics API'), 'api_version' => $data['api_version'] ?? null,
                'definition_version' => $data['definition_version'] ?? 1, 'published_at' => $p->published_at, 'period_start' => $start, 'period_end' => $end,
                'observed_at' => $observed, 'fetched_at' => now(), 'requested_minutes' => $data['requested_minutes'] ?? null,
                'observed_minutes' => self::minutes($p->published_at, $observed), 'payload_digest' => $digest,
                'expires_at' => $source === 'owner_reported' ? null : now()->addDays(min(array_map(fn ($d) => $d->retention_days ?? PHP_INT_MAX, $definitions))),
                'user_id' => $user, 'trace_id' => $trace, 'created_at' => now()]);
            $corrected = 0;
            foreach ($metrics as $key => $value) {
                $key = (string) $key;
                $match = ['publication_id' => $p->id, 'definition_id' => $definitions[$key]->id, 'source' => $source,
                    'period_start' => $start, 'period_end' => $end, 'effective_at' => $observed];
                $current = DB::table('metric_observations')->where($match)->whereNull('superseded_at')->lockForUpdate()->first();
                if ($current && $current->value === $value) {
                    continue;
                }
                if ($current) {
                    DB::table('metric_observations')->where('id', $current->id)->update(['superseded_at' => now()]);
                    $corrected++;
                }
                DB::table('metric_observations')->insert([...$match, 'id' => (string) Str::uuid(), 'workspace_id' => $brand->workspace_id, 'brand_id' => $brand->id,
                    'report_id' => $id, 'value' => $value, 'revision' => ($current->revision ?? 0) + 1, 'supersedes_id' => $current?->id, 'created_at' => now()]);
            }
            self::attach($p, DB::table('metric_reports')->find($id), $data['requested_minutes'] ?? null);

            return ['id' => $id, 'duplicate' => false, 'corrected' => $corrected];
        });
    }

    /** A report taken for a requested checkpoint satisfies that checkpoint, recording the actual age. */
    private static function attach(object $p, object $report, ?int $requested): void
    {
        if ($requested === null) {
            return;
        }
        self::schedule($p);
        DB::table('metric_checkpoints')->where('publication_id', $p->id)->where('requested_minutes', $requested)->whereIn('state', ['pending', 'blocked'])
            ->update(['state' => 'collected', 'report_id' => $report->id, 'observed_minutes' => $report->observed_minutes, 'reason' => null, 'updated_at' => now()]);
    }

    /**
     * Compare two reports of the same publication field by field. Only reports for the same
     * period and observation time are comparable; anything else is refused, not interpolated.
     */
    public static function compare(string $first, string $second): array
    {
        [$a, $b] = [DB::table('metric_reports')->find($first), DB::table('metric_reports')->find($second)];
        abort_unless($a && $b, 404);
        foreach (['publication_id', 'period_start', 'period_end', 'observed_at', 'definition_version'] as $field) {
            if ($a->$field !== $b->$field) {
                return ['comparable' => false, 'reason' => "Different $field"];
            }
        }
        $definitions = self::definitions($a->definition_version);
        [$x, $y] = [self::values($a, $definitions), self::values($b, $definitions)];

        return ['comparable' => true, 'differences' => array_keys(array_filter($x, fn ($v, $k) => $v !== $y[$k], ARRAY_FILTER_USE_BOTH))];
    }

    // ---- Schedule and collection ----------------------------------------------------------

    /** Candidate observations anchored to the actual publication time. Idempotent. */
    public static function schedule(object $p): void
    {
        if (! $p->published_at || ! in_array($p->state, self::PUBLISHED, true)) {
            return;
        }
        $published = Carbon::parse($p->published_at.' UTC');
        DB::table('metric_checkpoints')->insertOrIgnore(array_map(fn ($m) => ['id' => (string) Str::uuid(), 'workspace_id' => $p->workspace_id,
            'brand_id' => $p->brand_id, 'publication_id' => $p->id, 'requested_minutes' => $m, 'due_at' => $published->copy()->addMinutes($m),
            'state' => 'pending', 'created_at' => now(), 'updated_at' => now()], self::CHECKPOINTS));
    }

    /** The connected account that controls the publication's channel, if any. */
    private static function account(object $p): ?object
    {
        return DB::table('social_accounts')->where('workspace_id', $p->workspace_id)->where('brand_id', $p->brand_id)
            ->where('platform', $p->platform)->where('external_id', $p->external_channel)->first();
    }

    /**
     * Fetch the cumulative report for one publication through the guarded HTTP client.
     * Returns the outcome; failures keep the last successful values, which become stale.
     */
    public static function fetch(object $brand, object $p, ?int $requested, string $trace): array
    {
        $account = self::account($p);
        if (! $account || $account->state !== 'connected') {
            return ['state' => 'owner_action', 'requested' => false, 'reason' => $account ? 'Reconnect the channel or record owner-reported counts.' : 'No connected channel. Record owner-reported counts.'];
        }
        $scopes = json_decode((string) DB::table('account_connections')->where('account_id', $account->id)->where('state', 'active')->value('scopes'), true) ?? [];
        if (! in_array('https://www.googleapis.com/auth/yt-analytics.readonly', $scopes, true)) {
            return ['state' => 'blocked', 'requested' => false, 'reason' => 'The channel grant does not permit analytics. Reconnect to allow it.'];
        }
        try {
            $token = Accounts::token($account->id);
            $published = Carbon::parse($p->published_at.' UTC');
            $columns = YouTube::analytics($token['token'], $p->external_id, $published->toDateString(), now()->utc()->toDateString());
        } catch (DeliveryError $e) {
            return [...match ($e->reason) {
                'quota' => ['state' => 'quota', 'reason' => 'Quota exhausted. The last values are stale.'],
                'revoked' => ['state' => 'blocked', 'reason' => 'Access revoked. The last values are stale.'],
                default => ['state' => 'blocked', 'reason' => 'The provider refused the report ('.$e->reason.'). The last values are stale.'],
            }, 'requested' => true];
        } catch (OutboundPaused) {
            return ['state' => 'paused', 'requested' => false, 'reason' => 'Outbound work is paused.'];
        } catch (ConnectionException) {
            return ['state' => 'quota', 'requested' => true, 'reason' => 'The provider did not answer. The last values are stale.'];
        }
        if ($columns === null) {
            return ['state' => 'delayed', 'requested' => true, 'reason' => 'The source has not reported this period yet.'];
        }
        if (($columns['video'] ?? null) !== $p->external_id) {
            return ['state' => 'blocked', 'requested' => true, 'reason' => 'The provider returned a different video. The last values are stale.'];
        }
        $observed = now()->utc()->startOfMinute()->toDateTimeString();
        $metrics = [];
        foreach (YouTube::ANALYTICS as $column => $key) {
            $metrics[$key] = array_key_exists($column, $columns) ? (int) $columns[$column] : null;
        }
        try {
            $report = self::record($brand, $p->id, ['video_id' => $p->external_id, 'channel_id' => $token['channel'],
                'period_start' => $p->published_at, 'period_end' => $observed, 'observed_at' => $observed, 'requested_minutes' => $requested,
                'api_version' => 'v2', 'provenance' => 'YouTube Analytics API v2'.(YouTube::fake() ? ' (simulated server)' : ''), 'metrics' => $metrics], 'youtube_api', null, $trace);
        } catch (ValidationException $e) {
            return ['state' => 'blocked', 'requested' => true, 'reason' => 'Rejected: '.collect($e->errors())->flatten()->first()];
        }

        return ['state' => 'collected', 'requested' => true, 'report' => $report['id'], 'duplicate' => $report['duplicate']];
    }

    /**
     * Collect due checkpoints. One request per publication per run serves the latest due
     * checkpoint; earlier due checkpoints are marked coalesced and are never reconstructed
     * from the later cumulative count. Scheduled runs keep a reserve for owner requests.
     */
    public static function collect(?object $brand, bool $owner, string $trace): array
    {
        $scope = fn ($q) => $brand ? $q->where('workspace_id', $brand->workspace_id)->where('brand_id', $brand->id) : $q;
        $scope(DB::table('publications'))->whereIn('state', self::PUBLISHED)->whereNotNull('published_at')
            ->whereNotIn('id', DB::table('metric_checkpoints')->select('publication_id'))->get()->each(fn ($p) => self::schedule($p));
        $budget = config('studio.metrics.quota_per_run') - ($owner ? 0 : config('studio.metrics.owner_reserve'));
        $ready = now()->subMinutes(config('studio.metrics.report_delay_minutes'))->toDateTimeString();
        $due = $scope(DB::table('metric_checkpoints'))->where('state', 'pending')->where('due_at', '<=', $ready)
            ->orderBy('due_at')->get()->groupBy('publication_id');
        $summary = ['requests' => 0, 'collected' => 0, 'coalesced' => 0, 'deferred' => 0, 'waiting' => 0, 'blocked' => 0];
        foreach ($due as $publication => $checkpoints) {
            $p = DB::table('publications')->find($publication);
            $latest = $checkpoints->last();
            $earlier = $checkpoints->slice(0, -1)->pluck('id');
            $note = fn (array $fields) => DB::table('metric_checkpoints')->where('id', $latest->id)->update([...$fields, 'updated_at' => now()]);
            if (! in_array($p->state, self::PUBLISHED, true)) {
                continue;
            }
            if ($budget <= 0) {
                $note(['reason' => 'Deferred to respect the request quota.']);
                $summary['deferred']++;

                continue;
            }
            $result = self::fetch($brand ?? DB::table('brands')->find($p->brand_id), $p, $latest->requested_minutes, $trace);
            if ($result['requested']) {
                $budget--;
                $summary['requests']++;
            }
            if ($result['state'] === 'collected') {
                DB::table('metric_checkpoints')->whereIn('id', $earlier)->update(['state' => 'coalesced', 'updated_at' => now(),
                    'reason' => 'Coalesced into the '.self::age($latest->requested_minutes).' request. Not reconstructed from a later count.']);
                $summary['coalesced'] += $earlier->count();
                $summary['collected']++;

                continue;
            }
            $note(['reason' => $result['reason'], 'attempts' => $latest->attempts + ($result['requested'] ? 1 : 0),
                'state' => $result['state'] === 'blocked' && str_contains($result['reason'], 'revoked') ? 'blocked' : 'pending']);
            $summary[$result['state'] === 'delayed' ? 'waiting' : 'blocked']++;
            if (in_array($result['state'], ['quota', 'paused'], true)) {
                $budget = 0;
            }
        }

        return $summary;
    }

    public static function age(?int $minutes): string
    {
        return match (true) {
            $minutes === null => 'unscheduled',
            $minutes < 60 => "$minutes min",
            $minutes < 4320 || $minutes % 1440 !== 0 => intdiv($minutes, 60).' h',
            default => intdiv($minutes, 1440).' d',
        };
    }

    // ---- Deletion --------------------------------------------------------------------------

    /**
     * Delete reports and their observations, then propagate to learning records that cite them.
     * Checkpoints that pointed at a deleted report are blocked so they are not refetched.
     */
    public static function forget(array $reports, string $reason): array
    {
        if (! $reports) {
            return ['reports' => 0, 'observations' => 0, 'recommendations' => 0, 'baselines' => 0];
        }

        return DB::transaction(function () use ($reports, $reason) {
            DB::table('metric_checkpoints')->whereIn('report_id', $reports)->update(['state' => 'blocked', 'report_id' => null, 'reason' => $reason, 'updated_at' => now()]);
            $observations = DB::table('metric_observations')->whereIn('report_id', $reports)->delete();
            $count = DB::table('metric_reports')->whereIn('id', $reports)->delete();

            return ['reports' => $count, 'observations' => $observations, ...Learning::forget($reports)];
        });
    }

    /** Owner-initiated deletion of every metric for one publication. */
    public static function purge(object $brand, string $publication): array
    {
        abort_unless(Publications::scoped($brand)->where('id', $publication)->exists(), 404);
        $result = self::forget(DB::table('metric_reports')->where('publication_id', $publication)->pluck('id')->all(), 'Metrics deleted by the owner.');
        DB::table('metric_checkpoints')->where('publication_id', $publication)->where('state', 'pending')->update(['state' => 'blocked', 'reason' => 'Metrics deleted by the owner.', 'updated_at' => now()]);

        return $result;
    }

    /** A revoked grant shortens the life of the platform data it produced. */
    public static function revoked(string $account): int
    {
        $deadline = now()->addDays(config('studio.metrics.revoked_retention_days'));

        return DB::table('metric_reports')->where('account_id', $account)->where('source', '!=', 'owner_reported')
            ->where(fn ($q) => $q->whereNull('expires_at')->orWhere('expires_at', '>', $deadline))->update(['expires_at' => $deadline]);
    }

    /** Delete platform data past its retention deadline. Owner-reported data has none. */
    public static function enforce(): array
    {
        return self::forget(DB::table('metric_reports')->whereNotNull('expires_at')->where('expires_at', '<=', now())->pluck('id')->all(), 'Deleted at its retention deadline.');
    }

    // ---- Dashboard -------------------------------------------------------------------------

    public static function filters(array $input): array
    {
        $v = Validator::make($input, ['account' => 'nullable|uuid', 'platform' => 'nullable|in:youtube', 'from' => 'nullable|date_format:Y-m-d',
            'to' => 'nullable|date_format:Y-m-d', 'family' => 'nullable|string|max:100', 'age' => ['nullable', Rule::in(array_map('strval', self::CHECKPOINTS))],
            'revision' => 'nullable|uuid', 'topic' => 'nullable|uuid', 'destination' => ['nullable', Rule::in(array_keys(Publishing\Destinations::ADAPTERS))]]);

        return $v->fails() ? [] : array_filter($v->validated(), fn ($x) => $x !== null && $x !== '');
    }

    /** Current values of one report. A correction elsewhere in the same key is reflected here. */
    private static function values(object $report, array $definitions): array
    {
        $rows = DB::table('metric_observations')->where('publication_id', $report->publication_id)->where('source', $report->source)
            ->where('period_start', $report->period_start)->where('period_end', $report->period_end)->where('effective_at', $report->observed_at)
            ->whereNull('superseded_at')->get()->keyBy('definition_id');
        $values = [];
        foreach ($definitions as $key => $d) {
            if ($d->kind === 'count') {
                $values[$key] = isset($rows[$d->id]) ? (is_null($rows[$d->id]->value) ? null : (int) $rows[$d->id]->value) : null;
            }
        }

        return $values;
    }

    /**
     * Dashboard props scoped by brand, account, platform, publication date, family and age.
     * One report per publication: the latest, or the one collected for the requested age.
     */
    public static function dashboard(object $brand, array $filters = []): array
    {
        $definitions = self::definitions();
        $accounts = Accounts::accounts($brand)->orderBy('created_at')->get(['id', 'title', 'external_id', 'state']);
        $selected = isset($filters['account']) ? $accounts->firstWhere('id', $filters['account']) : null;
        $query = DB::table('publications as u')->join('content_projects as p', 'p.id', '=', 'u.project_id')
            ->where('u.workspace_id', $brand->workspace_id)->where('u.brand_id', $brand->id)->whereIn('u.state', self::PUBLISHED)->whereNotNull('u.published_at');
        if (isset($filters['account'])) {
            $query->where('u.external_channel', $selected->external_id ?? '-');
        }
        foreach (['platform' => 'u.platform', 'family' => 'p.template'] as $filter => $column) {
            if (isset($filters[$filter])) {
                $query->where($column, $filters[$filter]);
            }
        }
        if (isset($filters['from'])) {
            $query->where('u.published_at', '>=', $filters['from'].' 00:00:00');
        }
        if (isset($filters['to'])) {
            $query->where('u.published_at', '<', Carbon::parse($filters['to'])->addDay()->toDateString().' 00:00:00');
        }
        $age = isset($filters['age']) ? (int) $filters['age'] : null;
        $rows = [];
        foreach ($query->orderByDesc('u.published_at')->orderBy('u.id')->get(['u.*', 'p.template']) as $p) {
            $reports = DB::table('metric_reports')->where('publication_id', $p->id)->when($age, fn ($q) => $q->where('requested_minutes', $age));
            // Same observation time: the platform report is preferred over an owner snapshot, deterministically.
            $report = $reports->orderByDesc('observed_at')->orderByDesc('source')->orderByDesc('fetched_at')->first();
            $values = $report ? self::values($report, $definitions) : array_fill_keys(array_keys(array_filter($definitions, fn ($d) => $d->kind === 'count')), null);
            $checkpoint = DB::table('metric_checkpoints')->where('publication_id', $p->id)->whereIn('state', ['pending', 'blocked'])->whereNotNull('reason')
                ->orderByDesc('updated_at')->first(['reason', 'state', 'updated_at']);
            $failed = $checkpoint && (! $report || $checkpoint->updated_at >= $report->fetched_at) && preg_match('/stale|revoked|refused|Rejected|Deferred/', $checkpoint->reason);
            $old = $report && strtotime($report->fetched_at.' UTC') < now()->subHours(min(array_map(fn ($d) => $d->refresh_hours, $definitions)))->getTimestamp();
            $rows[] = [
                'id' => $p->id, 'project_id' => $p->project_id, 'title' => $p->title, 'family' => $p->template, 'platform' => $p->platform, 'route' => $p->route,
                'distribution' => $p->distribution, 'external_id' => $p->external_id, 'channel' => $p->external_channel,
                'account' => $accounts->firstWhere('external_id', $p->external_channel)?->title, 'published_at' => $p->published_at,
                'report' => $report ? ['id' => $report->id, 'source' => $report->source, 'provenance' => $report->provenance, 'requested_minutes' => $report->requested_minutes,
                    'observed_minutes' => $report->observed_minutes, 'observed_at' => $report->observed_at, 'fetched_at' => $report->fetched_at] : null,
                'values' => $values,
                'missing' => $report ? array_keys(array_filter($values, fn ($v) => $v === null)) : [],
                'share_rate' => $report ? self::ratio($values['shares'], $values['starts']) : null,
                'stale' => $report && ($failed || $old), 'note' => $checkpoint?->reason,
            ];
        }
        $sampled = array_values(array_filter($rows, fn ($r) => $r['report']));
        $channels = array_unique(array_column($sampled, 'channel'));
        $totals = [];
        foreach ($definitions as $key => $d) {
            if ($d->kind !== 'count') {
                continue;
            }
            $known = array_filter($sampled, fn ($r) => $r['values'][$key] !== null);
            $reason = match (true) {
                ! self::allowed($d, 'display') || ! self::allowed($d, 'calculate') => 'not permitted',
                count($channels) > 1 && ! self::allowed($d, 'pool') => 'pooling across accounts is not permitted',
                ! $known => $sampled ? 'not reported' : 'no reports',
                default => null,
            };
            $totals[$key] = ['value' => $reason ? null : self::total(array_map(fn ($r) => ['publication' => $r['id'], 'key' => $key, 'version' => $d->version, 'value' => $r['values'][$key]], $known)),
                'known' => count($known), 'sample' => count($sampled), 'reason' => $reason];
        }
        $missing = [];
        foreach ($sampled as $r) {
            foreach ($r['missing'] as $key) {
                $missing[$key] = ($missing[$key] ?? 0) + 1;
            }
        }

        return [
            'filters' => $filters,
            'options' => ['accounts' => $accounts->map(fn ($a) => ['id' => $a->id, 'title' => $a->title])->values(), 'platforms' => ['youtube'],
                'families' => ProjectScripts::projects($brand)->reorder('p.template')->distinct()->pluck('p.template'), 'ages' => self::CHECKPOINTS],
            'definitions' => array_values(array_map(fn ($d) => ['key' => $d->key, 'version' => $d->version, 'label' => $d->label, 'meaning' => $d->meaning,
                'unit' => $d->unit, 'kind' => $d->kind, 'uses' => $d->uses], $definitions)),
            'rows' => $rows, 'totals' => $totals,
            'summary' => ['publications' => count($rows), 'sample' => count($sampled), 'stale' => count(array_filter($rows, fn ($r) => $r['stale'])),
                'last_refresh' => $sampled ? max(array_map(fn ($r) => $r['report']['fetched_at'], $sampled)) : null, 'missing' => $missing,
                'simulated' => YouTube::fake()],
            'attribution' => self::attribution($brand, $filters),
        ];
    }

    /** Overview figures. Unknown stays null; a value always names its source and refresh time. */
    public static function figures(object $brand): array
    {
        $board = self::dashboard($brand);
        $sources = array_unique(array_map(fn ($r) => $r['report']['source'], array_filter($board['rows'], fn ($r) => $r['report'])));
        $source = $sources ? implode(' and ', array_map(fn ($s) => $s === 'owner_reported' ? 'Owner reported' : 'YouTube Analytics'.(YouTube::fake() ? ' (simulated)' : ''), $sources)) : null;
        $refreshed = $board['summary']['last_refresh'] ? Carbon::parse($board['summary']['last_refresh'].' UTC')->toIso8601String() : null;

        return array_map(function ($key, $label) use ($board, $source, $refreshed) {
            $t = $board['totals'][$key];

            return ['key' => $key, 'label' => $label, 'value' => $t['value'],
                'source' => $t['value'] === null ? ($source ? ucfirst($t['reason']) : 'No connected account') : $source.' · '.$t['known'].' of '.$board['summary']['publications'].' releases',
                'refreshed_at' => $t['value'] === null ? null : $refreshed];
        }, ['starts', 'likes', 'subscribers_gained', 'shares'], ['Public starts', 'Likes', 'Follows gained', 'Shares']);
    }

    // ---- Plan 2 delivery attribution -------------------------------------------------------

    /** Counts a delivery report may carry. Null means unknown; basis points are 0–10000. */
    public const DELIVERY_METRICS = ['views', 'watch_time_s', 'average_view_ms', 'completion_bp', 'opening_retention_bp', 'likes', 'comments', 'shares', 'follower_change'];

    public const DIMENSIONS = ['revision', 'topic', 'account', 'age'];

    public const DELIVERY_SOURCES = ['owner_reported', 'simulated'];

    /**
     * Record one report for a delivery intent. A simulated report is only accepted for a simulated
     * release; an owner report only for an exported manual release, with provenance. The report is
     * attributed to the intent's episode, topic, family and exact revision. A replay is a duplicate.
     */
    public static function recordDelivery(object $brand, string $delivery, array $input, string $source, ?int $user, string $trace): array
    {
        abort_unless(in_array($source, self::DELIVERY_SOURCES, true), 422);
        $intent = Publications::intents($brand)->firstWhere('id', $delivery);
        abort_unless($intent, 404);
        $rules = ['published_at' => 'required|date', 'observed_at' => 'required|date|after_or_equal:published_at',
            'provenance' => [$source === 'owner_reported' ? 'required' : 'nullable', 'string', 'min:8', 'max:300'],
            'metrics' => 'required|array|min:1', 'currency' => 'nullable|required_with:cost_minor,revenue_minor|in:MYR,USD,SGD,IDR',
            'cost_minor' => 'nullable|integer|min:0|max:100000000000', 'revenue_minor' => 'nullable|integer|min:0|max:100000000000'];
        foreach (self::DELIVERY_METRICS as $key) {
            $rules["metrics.$key"] = ['nullable', 'integer', $key === 'follower_change' ? 'between:-1000000000,1000000000' : 'min:0',
                ...(str_ends_with($key, '_bp') ? ['max:10000'] : ['max:1000000000000'])];
        }
        $data = Validator::make($input, $rules, ['metrics.*.integer' => 'Counts must be whole numbers.'])->validate();
        if ($unknown = array_diff(array_keys($input['metrics']), self::DELIVERY_METRICS)) {
            throw ValidationException::withMessages(['metrics' => 'Unknown metric: '.implode(', ', $unknown).'.']);
        }
        $observed = Carbon::parse($data['observed_at'])->utc();
        $published = Carbon::parse($data['published_at'])->utc();
        if ($observed->isAfter(now())) {
            throw ValidationException::withMessages(['observed_at' => 'The observation time is in the future.']);
        }

        return DB::transaction(function () use ($brand, $intent, $data, $source, $user, $trace, $observed, $published) {
            $row = DB::table('occurrence_deliveries')->lockForUpdate()->find($intent->id);
            abort_unless($intent->episode_id && $intent->master_id, 409, 'This intent has no produced master yet.');
            if ($source === 'simulated') {
                abort_unless($row->simulated && $row->receipt && Publishing\Destinations::adapter($intent->platform)->simulated(), 409, 'Only a simulated release can have simulated metrics.');
            } else {
                abort_unless(! $row->simulated && $row->channel === 'export' && $row->state === 'exported', 409, 'Owner reports need an exported release that the owner posted.');
            }
            $metrics = array_replace(array_fill_keys(self::DELIVERY_METRICS, null), array_map(fn ($v) => $v === null ? null : (int) $v, $data['metrics']));
            $payload = [$source, $published->toDateTimeString(), $observed->toDateTimeString(), $metrics, $data['currency'] ?? null, $data['cost_minor'] ?? null, $data['revenue_minor'] ?? null];
            $digest = hash('sha256', json_encode($payload, JSON_THROW_ON_ERROR));
            $existing = DB::table('delivery_reports')->where('delivery_id', $intent->id)->where('source', $source)->where('payload_digest', $digest)->first();
            if ($existing) {
                return ['id' => $existing->id, 'duplicate' => true];
            }
            $id = (string) Str::uuid();
            DB::table('delivery_reports')->insert(['id' => $id, 'workspace_id' => $brand->workspace_id, 'brand_id' => $brand->id, 'delivery_id' => $intent->id,
                'episode_id' => $intent->episode_id, 'occurrence_id' => $intent->occurrence_id, 'family_id' => $intent->family_id, 'revision_id' => $intent->revision_id,
                'topic_id' => $intent->topic_id, 'platform' => $intent->platform, 'account_id' => $intent->account_id, 'profile_id' => $intent->profile_id,
                'source' => $source, 'simulated' => $source === 'simulated', 'provenance' => trim($data['provenance'] ?? 'Local fixture provider (simulated)'),
                'published_at' => $published->toDateTimeString(), 'observed_at' => $observed->toDateTimeString(),
                'age_minutes' => intdiv($observed->getTimestamp() - $published->getTimestamp(), 60), 'metrics' => json_encode($metrics),
                'currency' => $data['currency'] ?? null, 'cost_minor' => $data['cost_minor'] ?? null, 'revenue_minor' => $data['revenue_minor'] ?? null,
                'payload_digest' => $digest, 'user_id' => $user, 'trace_id' => $trace, 'created_at' => now()]);

            return ['id' => $id, 'duplicate' => false];
        });
    }

    /** The age bucket of an observation: the largest checkpoint it has reached. */
    public static function ageBucket(int $minutes): ?int
    {
        $reached = array_filter(self::CHECKPOINTS, fn ($m) => $m <= $minutes);

        return $reached ? max($reached) : null;
    }

    /**
     * Profit only from real, complete evidence in one currency. Missing reports, simulated
     * reports, missing revenue or cost and mixed currencies each leave real profit unknown.
     */
    public static function profit(array $rows): array
    {
        $reports = array_values(array_filter(array_map(fn ($r) => $r['report'], $rows)));
        $missing = count($rows) - count($reports);
        $simulated = count(array_filter($reports, fn ($r) => $r['simulated']));
        $incomplete = count(array_filter($reports, fn ($r) => $r['revenue_minor'] === null || $r['cost_minor'] === null || $r['currency'] === null));
        $currencies = array_values(array_unique(array_filter(array_column($reports, 'currency'))));
        $reason = match (true) {
            ! $rows => 'no_intents',
            $missing > 0 => 'missing_reports',
            $simulated > 0 => 'simulated',
            $incomplete > 0 => 'incomplete',
            count($currencies) > 1 => 'mixed_currency',
            default => null,
        };
        $text = match ($reason) {
            'no_intents' => 'No delivery intents match.',
            'missing_reports' => "$missing of ".count($rows).' releases have no report. Profit stays unknown.',
            'simulated' => "$simulated of ".count($rows).' reports are simulated. Simulated evidence never makes a profit claim.',
            'incomplete' => "$incomplete of ".count($rows).' reports lack revenue or cost. Profit stays unknown.',
            'mixed_currency' => 'Reports use '.implode(' and ', $currencies).'. Profit needs one currency.',
            default => 'Revenue minus cost from '.count($rows).' real reports.',
        };
        $sum = fn (string $field) => array_reduce($reports, fn ($c, $r) => bcadd($c, (string) $r[$field], 0), '0');

        return ['real' => $reason === null, 'reason' => $reason, 'text' => $text, 'currency' => $reason === null ? $currencies[0] : null,
            'value_minor' => $reason === null ? bcsub($sum('revenue_minor'), $sum('cost_minor'), 0) : null];
    }

    /**
     * Delivery intents with their latest report (or the latest at or before the requested age),
     * grouped by revision, topic, account and observation age, plus the master/intent reconciliation.
     */
    public static function attribution(object $brand, array $filters = []): array
    {
        $intents = Publications::intents($brand)
            ->when($filters['revision'] ?? null, fn ($c, $v) => $c->where('revision_id', $v))
            ->when($filters['topic'] ?? null, fn ($c, $v) => $c->where('topic_id', $v))
            ->when($filters['destination'] ?? null, fn ($c, $v) => $c->where('platform', $v))->values();
        $age = isset($filters['age']) ? (int) $filters['age'] : null;
        $versions = DB::table('reference_templates')->whereIn('id', $intents->pluck('revision_id')->filter()->unique())->pluck('version', 'id');
        $topics = DB::table('topic_candidates')->where('brand_id', $brand->id)->whereIn('id', $intents->pluck('topic_id')->filter()->unique())->pluck('title', 'id');
        $families = DB::table('template_families')->where('brand_id', $brand->id)->whereIn('id', $intents->pluck('family_id')->filter()->unique())->pluck('name', 'id');
        $rows = [];
        foreach ($intents as $i) {
            $report = DB::table('delivery_reports')->where('brand_id', $brand->id)->where('delivery_id', $i->id)
                ->when($age, fn ($q) => $q->where('age_minutes', '<=', $age))->orderByDesc('observed_at')->orderBy('source')->orderByDesc('created_at')->first();
            $values = $report ? json_decode($report->metrics, true) : array_fill_keys(self::DELIVERY_METRICS, null);
            $bucket = $report ? self::ageBucket((int) $report->age_minutes) : null;
            $rows[] = [
                'id' => $i->id, 'platform' => $i->platform, 'channel' => $i->channel, 'state' => $i->state, 'simulated_release' => (bool) $i->simulated,
                'destination' => $i->account_title ?? $i->profile_label ?? ucfirst($i->platform), 'manual' => (bool) $i->profile_id,
                'account_key' => $i->account_id ?? $i->profile_id, 'occurrence_id' => $i->occurrence_id, 'publish_at' => $i->publish_at,
                'episode_id' => $i->episode_id, 'master_id' => $i->master_id, 'master' => $i->master_digest ? substr($i->master_digest, 0, 12) : null,
                'revision_id' => $i->revision_id, 'revision' => $i->revision_id ? ($versions[$i->revision_id] ?? null) : null,
                'family' => $i->family_id ? ($families[$i->family_id] ?? null) : null, 'topic_id' => $i->topic_id, 'topic' => $i->topic_id ? ($topics[$i->topic_id] ?? null) : null,
                'report' => $report ? ['id' => $report->id, 'source' => $report->source, 'simulated' => (bool) $report->simulated, 'provenance' => $report->provenance,
                    'observed_at' => $report->observed_at, 'age_minutes' => (int) $report->age_minutes, 'age' => $bucket, 'age_label' => self::age($bucket),
                    'currency' => $report->currency, 'cost_minor' => $report->cost_minor === null ? null : (int) $report->cost_minor,
                    'revenue_minor' => $report->revenue_minor === null ? null : (int) $report->revenue_minor] : null,
                'values' => $values,
            ];
        }
        $key = fn (array $r, string $d) => match ($d) {
            'revision' => [$r['revision_id'] ?? 'none', $r['revision'] ? 'Revision '.$r['revision'].($r['family'] ? ' · '.$r['family'] : '') : 'Not produced'],
            'topic' => [$r['topic_id'] ?? 'none', $r['topic'] ?? 'No topic'],
            'account' => [$r['account_key'] ?? 'none', $r['destination'].' · '.ucfirst($r['platform']).($r['manual'] ? ' (manual)' : '')],
            'age' => [(string) ($r['report']['age'] ?? 'none'), $r['report'] ? ($r['report']['age'] ? self::age($r['report']['age']) : 'Under 15 min') : 'No report'],
        };
        $groups = [];
        foreach (self::DIMENSIONS as $dimension) {
            $buckets = [];
            foreach ($rows as $r) {
                [$id, $label] = $key($r, $dimension);
                $buckets[$id] ??= ['key' => $id, 'label' => $label, 'rows' => []];
                $buckets[$id]['rows'][] = $r;
            }
            $groups[$dimension] = array_values(array_map(fn ($b) => self::group($b['key'], $b['label'], $b['rows']), $buckets));
        }

        return ['dimensions' => self::DIMENSIONS, 'metrics' => self::DELIVERY_METRICS, 'rows' => $rows, 'groups' => $groups,
            'total' => self::group('all', 'All delivery intents', $rows), 'reconciliation' => self::reconcile($brand, $intents),
            'readiness' => Publishing\Destinations::readiness($brand)];
    }

    private static function group(string $key, string $label, array $rows): array
    {
        $reported = array_values(array_filter($rows, fn ($r) => $r['report']));
        $sum = function (array $reports): array {
            $totals = [];
            foreach (self::DELIVERY_METRICS as $metric) {
                $known = array_filter($reports, fn ($r) => $r['values'][$metric] !== null);
                // Counts are summed over known values only; rates and averages are never summed.
                $totals[$metric] = ['known' => count($known), 'value' => $known && ! str_ends_with($metric, '_bp') && $metric !== 'average_view_ms'
                    ? array_sum(array_map(fn ($r) => $r['values'][$metric], $known)) : null];
            }

            return $totals;
        };
        $real = array_values(array_filter($reported, fn ($r) => ! $r['report']['simulated']));
        $simulated = array_values(array_filter($reported, fn ($r) => $r['report']['simulated']));

        // Real and simulated evidence are totalled separately and never mixed.
        return ['key' => $key, 'label' => $label, 'intents' => count($rows), 'reported' => count($reported),
            'simulated' => count($simulated), 'real' => count($real), 'missing' => count($rows) - count($reported),
            'totals' => $sum($real), 'simulated_totals' => $sum($simulated), 'profit' => self::profit($rows)];
    }

    /**
     * Masters versus delivery intents. Each produced occurrence has exactly one master, every intent
     * of that occurrence points at it, each occurrence has one intent per snapshot target, no master is
     * shared across episodes and every report belongs to its intent's episode.
     */
    public static function reconcile(object $brand, ?Collection $intents = null): array
    {
        $intents ??= Publications::intents($brand);
        $byOccurrence = $intents->groupBy('occurrence_id');
        $masters = [];
        $checks = ['one_master_per_occurrence' => true, 'intent_per_target' => true, 'distinct_masters' => true, 'reports_match_episode' => true];
        foreach ($byOccurrence as $occurrence => $group) {
            $targets = count(json_decode((string) DB::table('schedule_occurrences')->where('brand_id', $brand->id)->where('id', $occurrence)->value('snapshot'), true)['targets'] ?? []);
            $checks['intent_per_target'] = $checks['intent_per_target'] && $targets === $group->count() && $group->pluck('target_id')->unique()->count() === $group->count();
            $ids = $group->pluck('master_id')->unique();
            if ($ids->filter()->isEmpty()) {
                continue;
            }
            $checks['one_master_per_occurrence'] = $checks['one_master_per_occurrence'] && $ids->count() === 1;
            $first = $group->first();
            $masters[] = ['episode_id' => $first->episode_id, 'occurrence_id' => $occurrence, 'master_id' => $first->master_id, 'master' => substr((string) $first->master_digest, 0, 12),
                'publish_at' => $first->publish_at, 'revision_id' => $first->revision_id, 'topic_id' => $first->topic_id, 'intents' => $group->count(),
                'platforms' => $group->pluck('platform')->values()->all(), 'states' => $group->countBy('state')->all()];
        }
        $checks['distinct_masters'] = count(array_unique(array_column($masters, 'master_id'))) === count($masters)
            && count(array_unique(array_column($masters, 'master'))) === count($masters);
        $episodes = $intents->pluck('episode_id', 'id');
        $checks['reports_match_episode'] = DB::table('delivery_reports')->where('brand_id', $brand->id)->whereIn('delivery_id', $intents->pluck('id'))->get(['delivery_id', 'episode_id'])
            ->every(fn ($r) => $episodes[$r->delivery_id] === $r->episode_id);
        $produced = $intents->whereNotNull('master_id');

        return ['masters' => count($masters), 'intents' => $intents->count(), 'produced_intents' => $produced->count(),
            'unproduced_intents' => $intents->count() - $produced->count(), 'by_channel' => $intents->countBy('channel')->sortKeys()->all(),
            'by_state' => $intents->countBy('state')->sortKeys()->all(), 'manual' => $intents->whereNotNull('profile_id')->count(),
            'checks' => $checks, 'balanced' => ! in_array(false, $checks, true), 'detail' => $masters];
    }
}
