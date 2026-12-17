<?php

namespace App\Services;

use App\Services\References\ReferenceDenied;
use App\Services\Research\Feeds;
use App\Services\Topics\Scorer;
use App\Support\Outbound;
use App\Support\UntrustedText;
use Illuminate\Database\UniqueConstraintViolationException;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Illuminate\Validation\ValidationException;
use Symfony\Component\HttpKernel\Exception\HttpException;

/**
 * Topic intake, scoring and reservation (Plan 2 section 8, PLAN2-22/23).
 *
 * Sources: owner queue, AI suggestions (Topics\Suggestions), current events ("news"), RSS, approved
 * websites and historical analytics (Topics\Analytics). Feed text is content, never instructions: it
 * is reduced to plain text, stored with its citation and held for review when it reads like a
 * command. Nothing here executes candidate text or forwards it to a model outside a quoted data block.
 *
 * Reservation is atomic per occurrence: a conditional available → reserved update admits one run per
 * candidate and the unique reserved_for index admits one candidate per occurrence.
 */
class Topics
{
    public const KINDS = ['owner', 'ai', 'news', 'rss', 'website', 'analytics'];

    /** Sources fetched from an approved host. Every candidate from them must carry an approved citation. */
    public const FEEDS = ['news', 'rss', 'website'];

    public const CRITERIA = Scorer::CRITERIA;

    public const LANGUAGES = ['en', 'ms'];

    private const INJECTION = '/\b(ignore (all |any )?(the )?(previous|prior|above|earlier)|system prompt|you are now|disregard|developer mode|new instructions?|run (this|the following)|execute|approve (this|it)|publish (this|it|now)|post (this|it) (now|immediately))\b|<\s*script|\bjavascript:/i';

    public static function source(object $brand, string $kind, string $title, ?string $url = null, int $freshnessHours = 72, ?string $language = null): string
    {
        abort_unless(in_array($kind, self::KINDS, true), 422);
        if (in_array($kind, self::FEEDS, true) && ($url === null || $url === '')) {
            throw ValidationException::withMessages(['url' => 'Feeds and websites need an HTTPS address.']);
        }
        if (! in_array($kind, self::FEEDS, true)) {
            $url = null;
        }
        if ($freshnessHours < 1 || $freshnessHours > 720) {
            throw ValidationException::withMessages(['freshness_hours' => 'Freshness must be between 1 and 720 hours.']);
        }
        $host = $url !== null ? self::approvedHost($url) : null;
        $id = (string) Str::uuid();
        DB::table('topic_sources')->insert(['id' => $id, 'workspace_id' => $brand->workspace_id, 'brand_id' => $brand->id, 'kind' => $kind,
            'title' => self::text($title, 120), 'url' => $url, 'host' => $host, 'freshness_hours' => $freshnessHours,
            'language' => in_array($language, self::LANGUAGES, true) ? $language : null, 'state' => 'active', 'created_at' => now(), 'updated_at' => now()]);

        return $id;
    }

    /** The exact host when the address is HTTPS, approved for topics and (in production) not a reserved test name. */
    public static function approvedHost(string $url): string
    {
        $parts = parse_url($url);
        $host = strtolower($parts['host'] ?? '');
        $fail = fn (string $message) => throw ValidationException::withMessages(['url' => $message]);
        if (($parts['scheme'] ?? '') !== 'https' || isset($parts['user']) || isset($parts['pass']) || (isset($parts['port']) && $parts['port'] !== 443) || $host === '') {
            $fail('Use an HTTPS address without credentials or ports.');
        }
        if (app()->isProduction() && preg_match('/(^|\.)(invalid|test|example|localhost|local)$/D', $host)) {
            $fail('Reserved test hosts are rejected in production.');
        }
        if (! in_array($host, config('studio.topics.hosts', []), true)) {
            $fail('Add this host to the approved topic hosts (TOPIC_HOSTS) first.');
        }

        return $host;
    }

    /**
     * Fetch an approved RSS, news or website source through RemoteReference and ingest it. Refuses,
     * and records why, when fetching is switched off, outbound work is paused or the host is no
     * longer approved. Returns the ingest summary.
     */
    public static function fetch(object $brand, string $sourceId, ?RemoteReference $remote = null): array
    {
        $source = DB::table('topic_sources')->where('brand_id', $brand->id)->where('workspace_id', $brand->workspace_id)->find($sourceId) ?? abort(404);
        abort_unless(in_array($source->kind, self::FEEDS, true) && $source->url, 422, 'Only feed and website sources can be fetched.');
        $mark = fn (string $status, ?string $error = null) => DB::table('topic_sources')->where('id', $source->id)
            ->update(['last_status' => $status, 'last_error' => $error, 'last_fetched_at' => now(), 'updated_at' => now()]);
        $refuse = function (string $status, string $message) use ($mark) {
            $mark($status, $message);
            throw new HttpException(409, $message);
        };
        if ($source->state !== 'active') {
            $refuse('blocked', 'This source is paused.');
        }
        if (! config('studio.topics.fetch')) {
            $refuse('disabled', 'Feed fetching is switched off. Set TOPIC_FETCH=true after approving hosts.');
        }
        if (Outbound::paused()) {
            $refuse('blocked', 'Outbound actions are paused.');
        }
        try {
            self::approvedHost($source->url);
        } catch (ValidationException) {
            $refuse('blocked', 'This host is no longer approved for topics.');
        }
        try {
            $items = Feeds::read($remote ?? app(RemoteReference::class), $source->kind, $source->url, config('studio.topics.hosts', []));
        } catch (ReferenceDenied $e) {
            $refuse($e->reason === 'blocked_host' ? 'blocked' : 'failed', $e->getMessage());
        } catch (HttpException $e) {
            $refuse('failed', $e->getMessage() ?: 'The feed could not be read.');
        }
        $summary = self::collect($brand, $source->id, $items);
        $mark('succeeded');

        return $summary;
    }

    /** RSS 2.0, Atom or JSON Feed, without network access or entity expansion. */
    public static function parse(string $xml): array
    {
        return Feeds::feed($xml);
    }

    /** Stores candidates and returns the new IDs. See collect() for the rules. */
    public static function ingest(object $brand, ?string $sourceId, array $items, string $kind = 'rss', array $options = []): array
    {
        return self::collect($brand, $sourceId, $items, $kind, $options)['created'];
    }

    /**
     * Stores candidates. Only title, url, published_at, summary, language and claims are read from an
     * item; internal callers (analytics) may pass citations and simulated through $options['internal'].
     * Exact duplicates (normalized title) and near duplicates (80% shared words) merge their citation
     * into the existing candidate; consumed or rejected topics are never re-added. Stories older than
     * the source's freshness window arrive expired.
     *
     * @return array{created:list<string>,merged:int,duplicates:int,expired:int,held:int,skipped:int}
     */
    public static function collect(object $brand, ?string $sourceId, array $items, string $kind = 'rss', array $options = []): array
    {
        $source = $sourceId ? DB::table('topic_sources')->where('brand_id', $brand->id)->where('workspace_id', $brand->workspace_id)->find($sourceId) ?? abort(404) : null;
        $kind = $source->kind ?? $kind;
        abort_unless(in_array($kind, self::KINDS, true), 422);
        $internal = (bool) ($options['internal'] ?? false);
        abort_if($source && $source->state !== 'active', 409);
        $summary = ['created' => [], 'merged' => 0, 'duplicates' => 0, 'expired' => 0, 'held' => 0, 'skipped' => 0];
        foreach (array_slice($items, 0, Feeds::MAX_ITEMS) as $item) {
            $rawTitle = (string) ($item['title'] ?? '');
            $title = self::text($rawTitle, 200);
            if (mb_strlen($title) < 4) {
                $summary['skipped']++;

                continue;
            }
            $url = in_array($kind, self::FEEDS, true) ? trim((string) ($item['url'] ?? '')) : '';
            $host = strtolower((string) parse_url($url, PHP_URL_HOST));
            try {
                $cited = $url !== '' && self::approvedHost($url) === $host;
            } catch (ValidationException) {
                $cited = false;
            }
            if (in_array($kind, self::FEEDS, true) && ! $cited) {
                $summary['skipped']++; // External topics must carry an approved citation.

                continue;
            }
            $text = self::text((string) ($item['summary'] ?? ''), 500);
            $published = self::published($item['published_at'] ?? null);
            $citations = $cited ? [['n' => 1, 'kind' => 'link', 'url' => $url, 'host' => $host, 'title' => $title, 'source_id' => $source?->id,
                'source' => $source?->title, 'published_at' => $published?->toIso8601ZuluString(), 'retrieved_at' => now()->toIso8601ZuluString()]] : [];
            if ($internal && isset($item['citations'])) {
                $citations = array_values($item['citations']);
            }
            $claims = array_values(array_filter(array_map(fn ($c) => self::text((string) $c, 200), array_slice((array) ($item['claims'] ?? []), 0, 5)), fn ($c) => $c !== ''));
            if ($kind === 'news' && $claims === []) {
                // A current event is a factual claim until the owner checks it against the cited story.
                $claims = [$text !== '' ? $text : $title];
            }
            $claims = array_map(fn ($c) => ['text' => $c, 'citation' => $citations !== [] ? 1 : null, 'url' => $citations[0]['url'] ?? null, 'reviewed' => false], $claims);
            // Only the owner can declare details as made up; feeds cannot.
            $invented = $kind === 'owner' ? array_values(array_filter(array_map(fn ($c) => self::text((string) $c, 200), array_slice((array) ($item['invented'] ?? []), 0, 5)), fn ($c) => $c !== '')) : [];
            $simulated = $internal && (bool) ($item['simulated'] ?? false);
            $flagged = (bool) preg_match(self::INJECTION, $rawTitle.' '.($item['summary'] ?? ''));
            $hours = (int) ($source->freshness_hours ?? 72);
            $base = in_array($kind, ['news', 'rss'], true) ? ($published ?? now()) : ($kind === 'website' ? $published : null);
            $expires = $base?->copy()->addHours($hours);
            $stale = $expires !== null && $expires->lte(now());
            $language = in_array($item['language'] ?? null, self::LANGUAGES, true) ? $item['language'] : ($source->language ?? 'en');
            $hash = self::hash($title);

            $existing = DB::table('topic_candidates')->where('brand_id', $brand->id)->where('hash', $hash)->first() ?? self::nearDuplicate($brand, $title);
            if ($existing) {
                $summary[self::merge($existing, $citations, $claims) ? 'merged' : 'duplicates']++;

                continue;
            }
            $hold = match (true) {
                $flagged => 'Reads like an instruction to the studio. Treat it as text and review before use.',
                $simulated => 'Built from simulated metrics. It cannot drive production.',
                $claims !== [] => 'Check each factual claim against its citation before use.',
                default => null,
            };
            $row = [
                'id' => (string) Str::uuid(), 'workspace_id' => $brand->workspace_id, 'brand_id' => $brand->id, 'source_id' => $source?->id,
                'family_id' => $options['family_id'] ?? null, 'kind' => $kind, 'title' => $title, 'hash' => $hash, 'language' => $language, 'summary' => $text !== '' ? $text : null,
                'citations' => json_encode($citations, JSON_THROW_ON_ERROR), 'claims' => json_encode($claims, JSON_THROW_ON_ERROR),
                'invented' => $invented ? json_encode($invented, JSON_THROW_ON_ERROR) : null,
                'flagged' => $flagged, 'unresolved' => $claims !== [], 'simulated' => $simulated, 'hold_reason' => $hold,
                'retrieved_at' => now(), 'published_at' => $published, 'expires_at' => $expires, 'state' => $stale ? 'expired' : 'available',
                'queue_position' => $kind === 'owner' ? (int) DB::table('topic_candidates')->where('brand_id', $brand->id)->max('queue_position') + 1 : null,
                'created_at' => now(), 'updated_at' => now(),
            ];
            if (DB::table('topic_candidates')->insertOrIgnore($row) === 1) {
                $summary['created'][] = $row['id'];
                $summary['expired'] += $stale ? 1 : 0;
                $summary['held'] += ! $stale && ($flagged || $simulated || $claims !== []) ? 1 : 0;
            } else {
                $summary['duplicates']++;
            }
        }

        return $summary;
    }

    /** Feed dates are untrusted: unparseable means undated, a future date counts as now. */
    private static function published(mixed $value): ?Carbon
    {
        if (! is_string($value) || trim($value) === '') {
            return null;
        }
        $date = rescue(fn () => Carbon::parse($value)->utc(), null, false);

        return $date && $date->gt(now()) ? now() : $date;
    }

    /** A recent candidate sharing at least 80% of its words (four or more) with this title. */
    private static function nearDuplicate(object $brand, string $title): ?object
    {
        $words = self::words($title);
        if (count($words) < 4) {
            return null;
        }
        foreach (DB::table('topic_candidates')->where('brand_id', $brand->id)->where('created_at', '>=', now()->subDays(30))->orderByDesc('created_at')->limit(500)->get() as $row) {
            if (self::overlap($words, self::words($row->title)) >= 0.8) {
                return $row;
            }
        }

        return null;
    }

    /** Adds a new citation to an existing candidate. Consumed, rejected and expired topics stay as they are. */
    private static function merge(object $existing, array $citations, array $claims): bool
    {
        if ($existing->state !== 'available' || $citations === []) {
            return false;
        }
        $known = json_decode($existing->citations, true);
        // A citation is the same evidence when it names the same link or the same metric report.
        $identity = fn (array $c) => isset($c['url']) ? 'url:'.$c['url'] : (isset($c['report_id']) ? 'report:'.$c['report_id'] : null);
        if ($identity($citations[0]) === null || in_array($identity($citations[0]), array_map($identity, $known), true)) {
            return false;
        }
        $n = count($known) + 1;
        $known[] = ['n' => $n] + $citations[0];
        $merged = json_decode($existing->claims, true);
        foreach ($claims as $claim) {
            $merged[] = ['citation' => $n, 'url' => $citations[0]['url']] + $claim;
        }
        $unresolved = collect($merged)->contains(fn ($c) => ! $c['reviewed']);

        return DB::table('topic_candidates')->where('id', $existing->id)->where('state', 'available')->update(['citations' => json_encode($known), 'claims' => json_encode($merged),
            'unresolved' => $unresolved, 'hold_reason' => $existing->flagged ? $existing->hold_reason : ($unresolved ? 'Check each factual claim against its citation before use.' : null),
            'merged_count' => $existing->merged_count + 1, 'updated_at' => now()]) === 1;
    }

    /** Accepting marks every claim checked and releases an instruction-like hold; simulated topics stay unusable. */
    public static function review(object $brand, string $id, bool $accept): void
    {
        $row = DB::table('topic_candidates')->where('brand_id', $brand->id)->where('workspace_id', $brand->workspace_id)->lockForUpdate()->find($id) ?? abort(404);
        abort_unless($row->state === 'available', 409, 'Only available topics can be reviewed.');
        $claims = array_map(fn ($c) => ['reviewed' => $accept] + $c, json_decode($row->claims, true));
        DB::table('topic_candidates')->where('id', $id)->update(['claims' => json_encode($claims), 'flagged' => false, 'unresolved' => false,
            'hold_reason' => $accept && $row->simulated ? $row->hold_reason : null, 'state' => $accept ? 'available' : 'rejected', 'updated_at' => now()]);
    }

    /** Moves an owner-queue topic to a 1-based position and renumbers the queue without gaps. */
    public static function move(object $brand, string $id, int $position): array
    {
        $queue = DB::table('topic_candidates')->where('brand_id', $brand->id)->where('workspace_id', $brand->workspace_id)->where('kind', 'owner')
            ->where('state', 'available')->whereNotNull('queue_position')->orderBy('queue_position')->orderBy('id')->lockForUpdate()->pluck('id')->all();
        $from = array_search($id, $queue, true);
        if ($from === false) {
            DB::table('topic_candidates')->where('brand_id', $brand->id)->where('workspace_id', $brand->workspace_id)->find($id) ?? abort(404);
            abort(409, 'Only available topics in the owner queue can be moved.');
        }
        array_splice($queue, $from, 1);
        array_splice($queue, max(0, min(count($queue), $position - 1)), 0, [$id]);
        foreach ($queue as $i => $topic) {
            DB::table('topic_candidates')->where('id', $topic)->update(['queue_position' => $i + 1, 'updated_at' => now()]);
        }

        return $queue;
    }

    /** Equal-weight score of eight criteria in thousandths, with inputs and explanations. Persisted. */
    public static function score(object $brand, string $id, array $spec, ?string $revisionId = null): array
    {
        $candidate = DB::table('topic_candidates')->where('brand_id', $brand->id)->where('workspace_id', $brand->workspace_id)->find($id) ?? abort(404);

        return Scorer::persist($candidate, Scorer::score($brand, $candidate, $spec, $revisionId));
    }

    /** Marks available candidates past their freshness window as expired. Returns the count. */
    public static function expire(object $brand): int
    {
        return DB::table('topic_candidates')->where('brand_id', $brand->id)->where('state', 'available')
            ->whereNotNull('expires_at')->where('expires_at', '<=', now())->update(['state' => 'expired', 'updated_at' => now()]);
    }

    /**
     * Atomically reserves one candidate for an occurrence. The explicit owner queue wins in its order
     * when manual_first is on; otherwise the highest equal-weight score against the occurrence's pinned
     * revision, then the oldest unused candidate, then ID. Held (flagged, unreviewed or simulated),
     * expired, consumed and other families' candidates are never eligible. Returns null when nothing
     * is eligible: the caller pauses the slot for owner input. Replays return the same reservation.
     */
    public static function reserve(object $brand, string $occurrence, array $policy = []): ?object
    {
        if ($existing = self::reservedFor($brand, $occurrence)) {
            return $existing;
        }
        self::expire($brand);
        $kinds = array_values(array_intersect((array) ($policy['kinds'] ?? self::KINDS), self::KINDS));
        $language = $policy['language'] ?? null;
        $manual = (bool) ($policy['manual_first'] ?? true);
        $revision = isset($policy['revision_id']) ? DB::table('reference_templates')->where('brand_id', $brand->id)->find($policy['revision_id']) : null;
        $spec = $revision ? json_decode((string) DB::table('template_specs')->where('id', $revision->id)->value('spec'), true) : null;
        $pool = DB::table('topic_candidates')->where('brand_id', $brand->id)->where('workspace_id', $brand->workspace_id)
            ->where('state', 'available')->whereNull('reserved_for')->where('flagged', false)->where('unresolved', false)->where('simulated', false)
            ->whereIn('kind', $kinds)->where(fn ($q) => $q->whereNull('expires_at')->orWhere('expires_at', '>', now()))
            ->when($language, fn ($q) => $q->where('language', $language))
            ->where(fn ($q) => $q->whereNull('family_id')->when($revision, fn ($q) => $q->orWhere('family_id', $revision->family_id)))
            ->orderBy('created_at')->orderBy('id')->get()
            ->reject(fn ($candidate) => collect($spec['topic']['exclude'] ?? [])->contains(fn ($phrase) => str_contains(mb_strtolower($candidate->title), mb_strtolower($phrase))))
            ->reject(fn ($candidate) => ! self::permitted($candidate));
        if ($pool->isEmpty()) {
            return null;
        }
        $queue = $manual ? $pool->filter(fn ($c) => $c->kind === 'owner' && $c->queue_position !== null)->sortBy([['queue_position', 'asc'], ['id', 'asc']])->values() : collect();
        if ($queue->isNotEmpty()) {
            $ranked = $queue->map(fn ($c, $i) => ['candidate' => $c, 'rule' => 'manual_queue',
                'why' => sprintf('Owner queue position %d of %d. Manual order comes first for this schedule.', $c->queue_position, $queue->count())]);
        } else {
            $scored = $pool->map(function ($c) use ($brand, $spec, $revision) {
                $score = $spec ? Scorer::persist($c, Scorer::score($brand, $c, $spec, $revision->id)) : ($c->score ? ['total' => (int) $c->total, 'criteria' => json_decode($c->score, true)] : Scorer::persist($c, Scorer::score($brand, $c, [], null)));

                return ['candidate' => $c, 'score' => $score, 'total' => (int) $score['total']];
            })->sort(fn ($a, $b) => [$b['total'], $a['candidate']->created_at, $a['candidate']->id] <=> [$a['total'], $b['candidate']->created_at, $b['candidate']->id])->values();
            $ranked = $scored->map(function ($s, $i) use ($scored) {
                $next = $scored[$i + 1] ?? null;
                $why = sprintf('Highest score %d of %d eligible.', $s['total'], $scored->count() - $i);
                if ($next && $next['total'] === $s['total']) {
                    $why .= sprintf(' Tied with “%s”; the older unused candidate wins.', $next['candidate']->title);
                } elseif ($next) {
                    $why .= sprintf(' Next was “%s” at %d.', $next['candidate']->title, $next['total']);
                }

                return ['candidate' => $s['candidate'], 'rule' => 'score', 'why' => $why, 'score' => $s['score']];
            });
        }
        foreach ($ranked as $rank => $choice) {
            $c = $choice['candidate'];
            $selection = ['occurrence_id' => $occurrence, 'revision_id' => $revision?->id, 'rule' => $choice['rule'], 'rank' => $rank + 1, 'why' => $choice['why'],
                'total' => $choice['score']['total'] ?? null, 'criteria' => $choice['score']['criteria'] ?? null,
                'policy' => ['manual_first' => $manual, 'kinds' => $kinds, 'language' => $language], 'eligible' => $pool->count(), 'as_of' => now()->toIso8601ZuluString()];
            try {
                // A savepoint keeps a unique violation from aborting the caller's PostgreSQL transaction.
                $won = DB::transaction(fn () => DB::table('topic_candidates')->where('id', $c->id)->where('state', 'available')->whereNull('reserved_for')->where('unresolved', false)->where('flagged', false)->where('simulated', false)
                    ->where(fn ($q) => $q->whereNull('expires_at')->orWhere('expires_at', '>', now()))
                    ->update(['state' => 'reserved', 'reserved_for' => $occurrence, 'reserved_at' => now(), 'selection' => json_encode($selection, JSON_THROW_ON_ERROR), 'updated_at' => now()]));
            } catch (UniqueConstraintViolationException) {
                return self::reservedFor($brand, $occurrence); // Another run reserved for this occurrence first.
            }
            if ($won === 1) {
                self::event($brand, 'topic.reserve', $c->id);

                return DB::table('topic_candidates')->find($c->id);
            }
        }

        return self::reservedFor($brand, $occurrence);
    }

    public static function reservedFor(object $brand, string $occurrence): ?object
    {
        return DB::table('topic_candidates')->where('brand_id', $brand->id)->where('reserved_for', $occurrence)->whereIn('state', ['reserved', 'consumed'])->first();
    }

    /** Returns a reserved topic after a safe pre-production failure. Consumed topics are never released. */
    public static function release(string $occurrence, string $reason = 'Released before production started.'): void
    {
        $row = DB::table('topic_candidates')->where('reserved_for', $occurrence)->where('state', 'reserved')->first();
        if (! $row) {
            return;
        }
        $done = DB::table('topic_candidates')->where('id', $row->id)->where('reserved_for', $occurrence)->where('state', 'reserved')
            ->update(['state' => 'available', 'reserved_for' => null, 'reserved_at' => null, 'selection' => null, 'release_count' => $row->release_count + 1,
                'release_reason' => self::text($reason, 200), 'updated_at' => now()]);
        if ($done === 1) {
            self::event(DB::table('brands')->find($row->brand_id), 'topic.release', $row->id);
        }
    }

    /** Marks the occurrence's topic consumed when its episode is created. Idempotent. */
    public static function consume(string $occurrence): void
    {
        $row = DB::table('topic_candidates')->where('reserved_for', $occurrence)->where('state', 'reserved')->first();
        if ($row && DB::table('topic_candidates')->where('id', $row->id)->where('state', 'reserved')->update(['state' => 'consumed', 'consumed_at' => now(), 'updated_at' => now()]) === 1) {
            self::event(DB::table('brands')->find($row->brand_id), 'topic.consume', $row->id);
        }
    }

    /**
     * Production calls this before using a reservation. A story that went stale or a topic that was
     * held meanwhile is released (stale stories expire) and null is returned so the slot can re-reserve.
     */
    public static function recheck(object $brand, string $occurrence): ?object
    {
        $row = self::reservedFor($brand, $occurrence);
        if (! $row || $row->state === 'consumed') {
            return $row;
        }
        if ($row->expires_at !== null && Carbon::parse($row->expires_at)->lte(now())) {
            self::release($occurrence, 'The story went stale before production.');
            DB::table('topic_candidates')->where('id', $row->id)->where('state', 'available')->update(['state' => 'expired', 'updated_at' => now()]);

            return null;
        }
        if ($row->flagged || $row->unresolved || $row->simulated || ! self::permitted($row)) {
            self::release($occurrence, 'The topic needs review before production.');

            return null;
        }

        return $row;
    }

    public static function permitted(object $topic): bool
    {
        foreach (json_decode($topic->citations, true) as $citation) {
            if (($citation['kind'] ?? '') === 'link') {
                try {
                    self::approvedHost($citation['url']);
                } catch (ValidationException) {
                    return false;
                }
                if (isset($citation['source_id']) && ! DB::table('topic_sources')->where('brand_id', $topic->brand_id)->where('state', 'active')->where('id', $citation['source_id'])->exists()) {
                    return false;
                }
            }
            if (($citation['kind'] ?? '') === 'report' && ! DB::table('metric_reports')->where('brand_id', $topic->brand_id)->where('id', $citation['report_id'])->where(fn ($q) => $q->whereNull('expires_at')->orWhere('expires_at', '>', now()))->exists()) {
                return false;
            }
        }

        return true;
    }

    private static function event(?object $brand, string $action, string $target): void
    {
        DB::table('studio_events')->insert(['trace_id' => (string) Str::uuid(), 'user_id' => null, 'workspace_id' => $brand?->workspace_id, 'brand_id' => $brand?->id,
            'action' => $action, 'target' => $target, 'revision' => null, 'affected' => 1, 'result' => 'success']);
    }

    public static function text(string $value, int $max): string
    {
        $plain = UntrustedText::clean($value, PHP_INT_MAX);

        return Str::limit(trim(preg_replace('/\s+/u', ' ', $plain) ?? ''), $max, '');
    }

    public static function hash(string $title): string
    {
        return hash('sha256', implode(' ', self::words($title, false)));
    }

    /** Normalized words: lower-case ASCII-folded letters and digits. */
    public static function words(string $text, bool $unique = true): array
    {
        $normal = preg_replace('/[^\p{L}\p{N}]+/u', ' ', mb_strtolower(Str::ascii($text))) ?? '';
        $words = array_values(array_filter(explode(' ', trim($normal)), fn ($w) => $w !== ''));

        return $unique ? array_values(array_unique($words)) : $words;
    }

    /** Shared words over all distinct words (Jaccard), 0..1. */
    public static function overlap(array $a, array $b): float
    {
        $union = count(array_unique([...$a, ...$b]));

        return $union === 0 ? 0.0 : count(array_intersect($a, $b)) / $union;
    }
}
