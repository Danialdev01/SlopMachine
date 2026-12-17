<?php

namespace App\Services;

use App\Services\Publishing\Destinations;
use App\Support\DeliveryError;
use App\Support\Outbound;
use App\Support\OutboundPaused;
use Illuminate\Database\Query\Builder;
use Illuminate\Http\Client\ConnectionException;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\Crypt;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Validator;
use Illuminate\Support\Str;
use Illuminate\Validation\Rule;
use Illuminate\Validation\ValidationException;

/**
 * Independent release intents for one verified cut. Each intent targets one destination and
 * keeps its own attempts. Approval binds the exact master and cover digests, metadata revision,
 * account and channel, audience, privacy, disclosure, rights review and schedule window. Any
 * change or expiry invalidates it. An API submit happens once per intent; a lost response is
 * reconciled against provider evidence before any retry. The master itself is never modified.
 */
final class Publications
{
    public const ROUTES = ['manual', 'youtube'];

    public const AUDIENCES = ['not_made_for_kids', 'made_for_kids'];

    public const PRIVACY = ['private', 'unlisted', 'public'];

    public const DISCLOSURES = ['synthetic', 'none'];

    public const VERIFICATIONS = ['owner_reported', 'owner_checked_studio'];

    public const HANDOFF = ['Upload master.mp4 from this package without re-encoding', 'Paste the packaged title and description',
        'Set the audience exactly as packaged', 'Apply the altered or synthetic content setting as noted', 'Choose the approved visibility',
        'Use cover.png as the thumbnail where available', 'Copy the returned video URL back to the studio'];

    /** States in which nothing has been sent and the decision can still change. */
    private const OPEN = ['draft', 'approved', 'failed', 'held'];

    /**
     * Scheduled mode gate per destination (PLAN2-26). Manual connections only ever receive export
     * packages. Automatic upload needs an authorized account and the scheduled delivery switch.
     *
     * @return array{0: string, 1: string, 2: ?string}
     */
    public static function scheduledGate(object $brand, string $mode, array $target): array
    {
        if ($target['profile_id']) {
            return ['export', $mode === 'draft' ? 'draft' : 'export_ready', 'Manual destination: download the export package and post it yourself.'];
        }
        $account = Accounts::accounts($brand)->find($target['account_id']);
        $connected = $account && $account->state === 'connected' && DB::table('account_connections')->where('account_id', $account->id)->where('state', 'active')->exists();
        if (! $connected) {
            return ['api', 'blocked', 'Account is disconnected. Reconnect it; other destinations continue.'];
        }

        return match ($mode) {
            'draft' => ['api', 'draft', null],
            'review' => ['api', 'awaiting_review', null],
            default => Accounts::allowsScheduledUpload($brand, $account) && config('studio.scheduling.automatic_delivery') && ! Outbound::paused()
                ? ['api', 'queued', null]
                : ['api', 'awaiting_review', 'Automatic delivery is switched off; review before upload.'],
        };
    }

    /**
     * Why a scheduled release may not be sent right now, or null. Checked for every send, by the
     * scheduler and by the owner: manual connections, the outbound, work and spending freezes, the
     * public release control, the account grant and an approval that no longer matches the output.
     *
     * @return array{0: 'manual'|'paused'|'public_release'|'account'|'stale', 1: string}|null
     */
    public static function scheduledBlock(object $brand, object $target, array $metadata, ?string $approved, string $current): ?array
    {
        if ($target->profile_id || ! $target->account_id) {
            return ['manual', 'Manual destination: download the export package and post it yourself.'];
        }
        $controls = Spend::controls($brand->workspace_id);
        if (Outbound::paused() || $controls->work_paused || $controls->spending_frozen) {
            return ['paused', 'Outbound work or spending is paused. Nothing was sent; delivery resumes only inside the release window.'];
        }
        if (($metadata['visibility'] ?? 'private') !== 'private' && ! config('studio.publishing.youtube.public_allowed')) {
            return ['public_release', 'Public release is switched off. Only private releases can be sent.'];
        }
        $account = Accounts::accounts($brand)->where('platform', $target->platform)->find($target->account_id);
        if (! $account || ! Accounts::allowsScheduledUpload($brand, $account)) {
            return ['account', 'Account is disconnected or lacks scheduled upload permission. Reconnect it; other destinations continue.'];
        }
        if ($approved === null || ! hash_equals($approved, $current)) {
            return ['stale', 'The approval no longer matches this release. Review it again.'];
        }

        return null;
    }

    public static function scoped(object $brand): Builder
    {
        return DB::table('publications')->where('workspace_id', $brand->workspace_id)->where('brand_id', $brand->id);
    }

    public static function list(object $brand, string $project): array
    {
        return self::scoped($brand)->where('project_id', $project)->orderByDesc('created_at')->orderByDesc('id')->get()->map(function ($p) {
            $attempts = DB::table('publication_attempts')->where('publication_id', $p->id)->orderBy('ordinal')
                ->get(['ordinal', 'state', 'error_code', 'evidence', 'external_id', 'created_at']);

            return [...array_diff_key((array) $p, array_flip(['request_digest', 'approval_digest', 'trace_id', 'user_id', 'approved_by', 'workspace_id', 'brand_id'])),
                'approval_valid' => $p->state === 'approved' && self::invalid($p) === null, 'attempts' => $attempts,
                'account' => $p->account_id ? DB::table('social_accounts')->where('id', $p->account_id)->first(['title', 'handle', 'external_id', 'state']) : null];
        })->all();
    }

    /** The cut, its manifest and private folder. Only the current reviewed master can be delivered. */
    public static function master(object $brand, string $project, string $cut): array
    {
        $row = DB::table('fixture_cuts as c')->join('script_versions as s', 's.id', '=', 'c.script_id')
            ->join('content_projects as p', 'p.id', '=', 's.project_id')
            ->where('p.workspace_id', $brand->workspace_id)->where('p.brand_id', $brand->id)->where('p.id', $project)->where('c.id', $cut)
            ->first(['c.*', 's.version', 'p.revision']);
        abort_unless($row, 404);
        $manifest = json_decode($row->manifest ?? 'null', true);
        $folder = storage_path('app/private/fixtures/'.$row->folder);
        $current = $row->state === 'ready' && $row->reviewed_at && $row->revision === $row->version + 1 && $manifest
            && is_file("$folder/master.mp4") && hash_equals($manifest['master']['sha256'], hash_file('sha256', "$folder/master.mp4"))
            && is_file("$folder/cover.png") && hash_equals($manifest['cover_sha256'], hash_file('sha256', "$folder/cover.png"));

        return ['cut' => $row, 'current' => (bool) $current, 'folder' => $folder, 'master' => $manifest['master']['sha256'] ?? null,
            'cover' => $manifest['cover_sha256'] ?? null, 'bytes' => $current ? filesize("$folder/master.mp4") : 0];
    }

    private static function metadata(array $input, bool $create): array
    {
        $rules = [
            'title' => ['required', 'string', 'max:100', 'not_regex:/[<>]/'], 'description' => 'present|nullable|string|max:5000',
            'audience' => ['required', Rule::in(self::AUDIENCES)], 'privacy' => ['required', Rule::in(self::PRIVACY)],
            'disclosure' => ['required', Rule::in(self::DISCLOSURES)], 'disclosure_notes' => 'required|string|max:500',
            'window_start' => 'nullable|date', 'window_end' => 'nullable|date|after:now'.(empty($input['window_start']) ? '' : '|after:window_start'),
        ];
        if ($create) {
            $rules += ['cut_id' => 'required|uuid', 'route' => ['required', Rule::in(self::ROUTES)], 'account_id' => 'nullable|required_if:route,youtube|uuid',
                'request_key' => 'required|string|max:100'];
        } else {
            $rules += ['metadata_revision' => 'required|integer|min:1'];
        }
        $data = Validator::make($input, $rules)->validate();
        if ($data['privacy'] !== 'private' && ! config('studio.publishing.youtube.public_allowed')) {
            throw ValidationException::withMessages(['privacy' => 'Start with a private test. A wider audience needs a separate owner decision.']);
        }
        $data['description'] ??= '';
        foreach (['title', 'description', 'disclosure_notes'] as $field) {
            $data[$field] = trim(preg_replace('/[\x00-\x08\x0B\x0C\x0E-\x1F\x7F]/u', '', $data[$field]));
        }
        foreach (['window_start', 'window_end'] as $field) {
            $data[$field] = isset($data[$field]) ? now()->parse($data[$field])->utc()->toDateTimeString() : null;
        }

        return $data;
    }

    private const FIELDS = ['title', 'description', 'audience', 'privacy', 'disclosure', 'disclosure_notes', 'window_start', 'window_end'];

    public static function create(object $brand, string $project, array $input, int $user, string $trace): array
    {
        $data = self::metadata($input + ['privacy' => 'private'], true);
        $data['platform'] = $input['platform'] ?? 'youtube';
        abort_unless(is_string($data['platform']) && isset(Destinations::HOSTS[$data['platform']]), 422);
        abort_if($data['platform'] !== 'youtube' && ($data['route'] !== 'manual' || $data['privacy'] !== 'private'), 422);

        return DB::transaction(function () use ($brand, $project, $data, $user, $trace) {
            DB::table('content_projects')->where('id', $project)->lockForUpdate()->first();
            $digest = hash('sha256', json_encode([$project, $data['cut_id'], $data['platform'], $data['route'], $data['account_id'] ?? null, ...array_map(fn ($f) => $data[$f], self::FIELDS)]));
            $existing = self::scoped($brand)->where('intent_key', $data['request_key'])->lockForUpdate()->first();
            if ($existing) {
                abort_unless(hash_equals($existing->request_digest, $digest), 409, 'This request key was used for a different release.');

                return ['id' => $existing->id, 'replayed' => true];
            }
            if (DB::table('publications')->where('workspace_id', $brand->workspace_id)->where('intent_key', $data['request_key'])->exists()) {
                abort(409, 'This request key was used for a different release.');
            }
            $master = self::master($brand, $project, $data['cut_id']);
            if (! $master['current']) {
                throw ValidationException::withMessages(['cut_id' => 'Only the current reviewed master can be delivered.']);
            }
            if ($data['route'] === 'youtube') {
                $account = Accounts::accounts($brand)->where('platform', 'youtube')->where('id', $data['account_id'])->first();
                abort_unless($account, 404);
                if ($account->state !== 'connected') {
                    throw ValidationException::withMessages(['account_id' => 'Reconnect this channel first.']);
                }
            }
            $id = (string) Str::uuid();
            DB::table('publications')->insert([...array_intersect_key($data, array_flip(self::FIELDS)), 'id' => $id,
                'workspace_id' => $brand->workspace_id, 'brand_id' => $brand->id, 'project_id' => $project, 'cut_id' => $data['cut_id'],
                'platform' => $data['platform'], 'route' => $data['route'], 'account_id' => $data['route'] === 'youtube' ? $data['account_id'] : null,
                'intent_key' => $data['request_key'], 'request_digest' => $digest, 'master_digest' => $master['master'], 'cover_digest' => $master['cover'],
                'metadata_revision' => 1, 'state' => 'draft', 'user_id' => $user, 'trace_id' => $trace, 'created_at' => now(), 'updated_at' => now()]);

            return ['id' => $id, 'replayed' => false];
        });
    }

    private static function locked(object $brand, string $id): object
    {
        $row = self::scoped($brand)->lockForUpdate()->find($id);
        abort_unless($row, 404);

        return $row;
    }

    private const CLEAR = ['approval_digest' => null, 'approved_at' => null, 'approved_by' => null, 'approval_expires_at' => null];

    /** A meaningful edit writes a new metadata revision and withdraws any approval. */
    public static function edit(object $brand, string $id, array $input): int
    {
        $data = self::metadata($input, false);

        return DB::transaction(function () use ($brand, $id, $data) {
            $row = self::locked($brand, $id);
            if ($row->metadata_revision !== $data['metadata_revision']) {
                throw ValidationException::withMessages(['metadata_revision' => 'This release changed. Reload before editing.']);
            }
            abort_if($row->platform !== 'youtube' && $data['privacy'] !== 'private', 422);
            abort_unless(in_array($row->state, self::OPEN, true) && $row->hold_reason !== 'Account disconnected', 409, 'Sent or exported releases cannot be edited.');
            $revision = $row->metadata_revision + 1;
            self::scoped($brand)->where('id', $id)->update([...array_intersect_key($data, array_flip(self::FIELDS)), ...self::CLEAR,
                'metadata_revision' => $revision, 'state' => $row->state === 'held' ? 'held' : 'draft', 'updated_at' => now()]);

            return $revision;
        });
    }

    /** Everything the decision covers. Changing any of these changes the digest. */
    public static function binding(object $p): string
    {
        $cut = DB::table('fixture_cuts')->find($p->cut_id);
        $account = $p->account_id ? DB::table('social_accounts')->find($p->account_id) : null;

        return hash('sha256', json_encode([$p->platform, $p->route, $p->master_digest, $p->cover_digest, $p->metadata_revision,
            ...array_map(fn ($f) => $p->$f, self::FIELDS), $p->account_id, $account?->external_id,
            'rights' => hash('sha256', ($cut->review ?? '').'|'.$cut->reviewed_at)]));
    }

    /** Why the stored approval no longer holds, or null when it is still valid. */
    public static function invalid(object $p): ?string
    {
        $cut = DB::table('fixture_cuts as c')->join('script_versions as s', 's.id', '=', 'c.script_id')
            ->join('content_projects as p', 'p.id', '=', 's.project_id')->where('c.id', $p->cut_id)->first(['c.*', 's.version', 'p.revision']);
        $account = $p->account_id ? DB::table('social_accounts')->find($p->account_id) : null;

        return match (true) {
            ! $p->approval_digest => 'Not approved',
            $cut->state !== 'ready' || ! $cut->reviewed_at || $cut->revision !== $cut->version + 1
                || json_decode($cut->manifest, true)['master']['sha256'] !== $p->master_digest => 'The master changed after approval',
            $p->account_id && $account?->state !== 'connected' => 'Reconnect the channel',
            ! hash_equals($p->approval_digest, self::binding($p)) => 'Approved details changed',
            $p->window_end && $p->window_end <= now()->toDateTimeString() => 'The approved window closed',
            $p->approval_expires_at <= now()->toDateTimeString() => 'The approval expired',
            default => null,
        };
    }

    public static function approve(object $brand, string $id, array $input, int $user): object
    {
        $data = Validator::make($input, ['metadata_revision' => 'required|integer', 'master_digest' => 'required|string|size:64', 'rights' => 'accepted'])->validate();

        return DB::transaction(function () use ($brand, $id, $data, $user) {
            $row = self::locked($brand, $id);
            abort_unless(in_array($row->state, ['draft', 'failed'], true), 409, 'Only an unsent draft can be approved.');
            if ($row->metadata_revision !== $data['metadata_revision'] || ! hash_equals($row->master_digest, $data['master_digest'])) {
                throw ValidationException::withMessages(['metadata_revision' => 'The details you reviewed changed. Reload and review again.']);
            }
            $master = self::master($brand, $row->project_id, $row->cut_id);
            if (! $master['current'] || $master['master'] !== $row->master_digest) {
                throw ValidationException::withMessages(['master_digest' => 'The master changed. Create a release for the current cut.']);
            }
            if ($row->account_id && Accounts::accounts($brand)->where('id', $row->account_id)->value('state') !== 'connected') {
                throw ValidationException::withMessages(['account_id' => 'Reconnect the channel first.']);
            }
            if ($row->window_end && $row->window_end <= now()->toDateTimeString()) {
                throw ValidationException::withMessages(['window_end' => 'The schedule window has closed. Edit the window first.']);
            }
            $expires = now()->addHours(config('studio.publishing.approval_hours'));
            if ($row->window_end && $row->window_end < $expires->toDateTimeString()) {
                $expires = now()->parse($row->window_end);
            }
            self::scoped($brand)->where('id', $id)->update(['approval_digest' => self::binding($row), 'approved_by' => $user, 'approved_at' => now(),
                'approval_expires_at' => $expires, 'state' => 'approved', 'hold_reason' => null, 'updated_at' => now()]);

            return self::scoped($brand)->find($id);
        });
    }

    /** Withdraw approvals that depended on a cut the owner has since replaced. */
    public static function invalidateCut(string|array $cuts): int
    {
        return DB::table('publications')->whereIn('cut_id', (array) $cuts)->whereIn('state', ['draft', 'approved', 'failed'])
            ->update([...self::CLEAR, 'state' => 'held', 'hold_reason' => 'The master changed after approval', 'updated_at' => now()]);
    }

    public static function cancel(object $brand, string $id): object
    {
        return DB::transaction(function () use ($brand, $id) {
            $row = self::locked($brand, $id);
            abort_unless(in_array($row->state, [...self::OPEN, 'handed_off'], true), 409, 'Sent releases are reconciled, not cancelled.');
            self::scoped($brand)->where('id', $id)->update([...self::CLEAR, 'state' => 'cancelled', 'updated_at' => now()]);

            return $row;
        });
    }

    /**
     * Manual hand-off: a zip with the verified master, cover, metadata and owner checklist.
     * The first download records a pending hand-off. Nothing is uploaded by the studio.
     */
    public static function package(object $brand, string $id): array
    {
        return DB::transaction(function () use ($brand, $id) {
            $row = self::locked($brand, $id);
            abort_unless($row->route === 'manual' && in_array($row->state, ['approved', 'handed_off'], true), 409, 'Approve this package first.');
            if ($row->state === 'approved' && ($reason = self::invalid($row))) {
                self::scoped($brand)->where('id', $id)->update([...self::CLEAR, 'state' => 'draft', 'hold_reason' => $reason, 'updated_at' => now()]);

                return ['invalid' => $reason];
            }
            $master = self::master($brand, $row->project_id, $row->cut_id);
            abort_unless(is_file($master['folder'].'/master.mp4') && hash_equals($row->master_digest, hash_file('sha256', $master['folder'].'/master.mp4')), 409, 'The packaged master is no longer available.');
            $zip = new \ZipArchive;
            $path = tempnam(storage_path('app/private'), 'handoff');
            $zip->open($path, \ZipArchive::OVERWRITE);
            $zip->addFile($master['folder'].'/master.mp4', 'master.mp4');
            $zip->addFile($master['folder'].'/cover.png', 'cover.png');
            $zip->addFromString('metadata.json', json_encode(['release' => $row->id, 'platform' => $row->platform, 'metadata_revision' => $row->metadata_revision,
                'master_sha256' => $row->master_digest, 'cover_sha256' => $row->cover_digest, 'title' => $row->title, 'description' => $row->description,
                'audience' => $row->audience, 'visibility' => $row->privacy, 'disclosure' => $row->disclosure, 'disclosure_notes' => $row->disclosure_notes,
                'window' => [$row->window_start, $row->window_end]], JSON_PRETTY_PRINT | JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE));
            $zip->addFromString('checklist.txt', "Owner checklist for release $row->id\n\n".implode("\n", array_map(fn ($c) => "[ ] $c", self::HANDOFF))
                ."\n\nRecord the returned URL, channel ID, video ID, actual visibility and time in the studio.\n");
            $zip->close();
            if ($row->state === 'approved') {
                self::scoped($brand)->where('id', $id)->update(['state' => 'handed_off', 'handed_off_at' => now(), 'updated_at' => now()]);
            }

            return ['path' => $path, 'name' => 'release-'.substr($row->id, 0, 8).'.zip', 'first' => $row->state === 'approved'];
        });
    }

    /** Record what the owner actually published. Each fact is kept in its own column. */
    public static function confirm(object $brand, string $id, array $input): object
    {
        $platform = self::scoped($brand)->where('id', $id)->value('platform');
        abort_unless(isset(Destinations::HOSTS[$platform]), 404);
        $youtube = $platform === 'youtube';
        $data = Validator::make($input, [
            'url' => ['required', 'url:https', 'max:300'], 'channel_id' => ['required', $youtube ? 'regex:/^UC[A-Za-z0-9_-]{22}$/' : 'regex:/^[A-Za-z0-9_.-]{1,64}$/'],
            'video_id' => ['required', $youtube ? 'regex:/^[A-Za-z0-9_-]{11}$/' : 'regex:/^[A-Za-z0-9_-]{3,64}$/'], 'visibility' => ['required', Rule::in(self::PRIVACY)],
            'published_at' => 'required|date|before_or_equal:now', 'verification' => ['required', Rule::in(self::VERIFICATIONS)],
            'checklist' => 'required|array|size:'.count(self::HANDOFF), 'checklist.*' => ['distinct', Rule::in(self::HANDOFF)],
        ])->validate();
        $host = parse_url($data['url'], PHP_URL_HOST);
        $domain = Destinations::HOSTS[$platform];
        if (! in_array($host, $youtube ? ['www.youtube.com', 'youtube.com', 'm.youtube.com', 'youtu.be', 'studio.youtube.com'] : [$domain, 'www.'.$domain], true) || ! str_contains($data['url'], $data['video_id'])) {
            throw ValidationException::withMessages(['url' => 'Paste the destination link that contains this video ID.']);
        }

        return DB::transaction(function () use ($brand, $id, $data) {
            $row = self::locked($brand, $id);
            abort_unless($row->route === 'manual' && $row->state === 'handed_off', 409, 'Download the package before recording the upload.');
            if (DB::table('publications')->where('platform', $row->platform)->where('external_id', $data['video_id'])->exists()) {
                throw ValidationException::withMessages(['video_id' => 'This video is already recorded for another release.']);
            }
            if (now()->parse($data['published_at'])->lt(now()->parse($row->handed_off_at)->subMinutes(5))) {
                throw ValidationException::withMessages(['published_at' => 'The upload cannot predate the hand-off.']);
            }
            self::scoped($brand)->where('id', $id)->update(['state' => 'confirmed', 'external_id' => $data['video_id'], 'external_channel' => $data['channel_id'],
                'external_url' => $data['url'], 'actual_visibility' => $data['visibility'], 'published_at' => now()->parse($data['published_at'])->utc(),
                'verification' => $data['verification'], 'checklist' => json_encode($data['checklist']), 'confirmed_at' => now(), 'updated_at' => now()]);

            return self::scoped($brand)->find($id);
        });
    }

    private static function resource(object $p): array
    {
        return ['snippet' => ['title' => $p->title, 'description' => $p->description, 'categoryId' => '23',
            'tags' => ['slopmachine', self::tag($p)]],
            'status' => ['privacyStatus' => $p->privacy, 'selfDeclaredMadeForKids' => $p->audience === 'made_for_kids',
                'containsSyntheticMedia' => $p->disclosure === 'synthetic', 'embeddable' => true]];
    }

    /** Non-secret marker that ties an upload to its intent when the session is gone. */
    public static function tag(object $p): string
    {
        return 'sm-'.substr(hash('sha256', $p->workspace_id.'|'.$p->intent_key), 0, 16);
    }

    /**
     * Submit once. The first transaction reserves the only attempt and records the binding.
     * Network work happens afterwards; every outcome is persisted before returning.
     */
    public static function submit(object $brand, string $id, string $trace): array
    {
        $reserved = DB::transaction(function () use ($brand, $id, $trace) {
            $row = self::locked($brand, $id);
            abort_unless($row->route === 'youtube', 404);
            if (in_array($row->state, ['processing', 'confirmed', 'restricted', 'submitting'], true)) {
                return ['replayed' => true, 'state' => $row->state];
            }
            abort_if($row->state === 'unknown', 409, 'The last upload has no recorded outcome. Reconcile it before any retry.');
            abort_unless(in_array($row->state, ['approved', 'failed'], true), 409, 'Approve this release first.');
            if (! config('studio.publishing.youtube.api_enabled')) {
                throw ValidationException::withMessages(['submit' => 'API delivery is disabled on this server. Use the manual hand-off.']);
            }
            if (Outbound::paused() || Spend::controls($brand->workspace_id)->work_paused) {
                throw ValidationException::withMessages(['submit' => 'Outbound work is paused. Nothing was sent.']);
            }
            if ($row->state === 'failed' && DB::table('publication_attempts')->where('publication_id', $id)->whereNotIn('state', ['failed', 'not_accepted'])->exists()) {
                abort(409, 'A previous attempt may have been accepted. Reconcile first.');
            }
            if ($reason = self::invalid($row)) {
                self::scoped($brand)->where('id', $id)->update([...self::CLEAR, 'state' => 'draft', 'hold_reason' => $reason, 'updated_at' => now()]);

                return ['invalid' => $reason];
            }
            $ordinal = DB::table('publication_attempts')->where('publication_id', $id)->count() + 1;
            $attempt = (string) Str::uuid();
            DB::table('publication_attempts')->insert(['id' => $attempt, 'publication_id' => $id, 'ordinal' => $ordinal, 'state' => 'submitting',
                'approval_digest' => $row->approval_digest, 'trace_id' => $trace, 'created_at' => now(), 'updated_at' => now()]);
            self::scoped($brand)->where('id', $id)->update(['state' => 'submitting', 'hold_reason' => null, 'updated_at' => now()]);

            return ['attempt' => $attempt, 'row' => $row];
        });
        if (! isset($reserved['attempt'])) {
            return $reserved;
        }
        ['attempt' => $attempt, 'row' => $row] = $reserved;
        $master = self::master($brand, $row->project_id, $row->cut_id);
        $session = null;
        try {
            $token = Accounts::token($row->account_id);
            if ($token['channel'] !== DB::table('social_accounts')->where('id', $row->account_id)->value('external_id')) {
                throw new DeliveryError('channel_changed');
            }
            $session = YouTube::createSession($token['token'], self::resource($row), $master['bytes']);
            DB::table('publication_attempts')->where('id', $attempt)->update(['upload_session' => Crypt::encryptString($session), 'updated_at' => now()]);
            $video = YouTube::upload($token['token'], $session, $master['folder'].'/master.mp4');
            self::accept($id, $attempt, $video, 'upload_response');

            return ['state' => 'processing', 'external_id' => $video['id']];
        } catch (DeliveryError|ConnectionException|OutboundPaused $e) {
            $reason = match (true) {
                $e instanceof DeliveryError => $e->reason, $e instanceof OutboundPaused => 'paused', default => 'network',
            };
            [$attempted, $published, $hold] = match ($reason) {
                'unknown' => ['unknown', 'unknown', 'Upload response lost. Reconcile before any retry.'],
                'quota' => ['failed', 'failed', 'Quota exhausted before acceptance. Retry after it resets.'],
                'revoked', 'channel_changed' => ['failed', 'held', 'Reconnect the channel'],
                'paused' => ['not_accepted', 'approved', 'Outbound work was paused before sending.'],
                default => ['failed', 'failed', 'Refused before acceptance.'],
            };
            if ($reason === 'channel_changed') {
                Accounts::lose(DB::table('account_connections')->where('account_id', $row->account_id)->where('state', 'active')->first(), 'channel_changed');
            }
            DB::transaction(function () use ($id, $attempt, $attempted, $published, $hold, $reason) {
                DB::table('publication_attempts')->where('id', $attempt)->where('state', 'submitting')->update(['state' => $attempted, 'error_code' => $reason, 'updated_at' => now()]);
                DB::table('publications')->where('id', $id)->where('state', 'submitting')->update(['state' => $published, 'hold_reason' => $hold,
                    ...($published === 'held' ? self::CLEAR : []), 'updated_at' => now()]);
            });

            return ['state' => $published, 'error' => $reason];
        }
    }

    /** Record a provider-confirmed upload once. A repeated notice or lookup changes nothing. */
    private static function accept(string $id, string $attempt, array $video, string $evidence): bool
    {
        return DB::transaction(function () use ($id, $attempt, $video, $evidence) {
            $done = DB::table('publication_attempts')->where('id', $attempt)->whereIn('state', ['submitting', 'unknown'])
                ->update(['state' => 'accepted', 'external_id' => $video['id'], 'evidence' => $evidence, 'updated_at' => now()]);
            if (! $done) {
                return false;
            }
            DB::table('publications')->where('id', $id)->whereIn('state', ['submitting', 'unknown'])->update(['state' => 'processing', 'hold_reason' => null,
                'external_id' => $video['id'], 'external_channel' => $video['snippet']['channelId'] ?? null,
                'processing' => $video['processingDetails']['processingStatus'] ?? 'uploaded', 'actual_visibility' => $video['status']['privacyStatus'] ?? null,
                'external_url' => 'https://www.youtube.com/watch?v='.$video['id'], 'updated_at' => now()]);

            return true;
        });
    }

    /**
     * Resolve an unknown outcome from provider evidence, or check processing and the actual
     * visibility of an accepted upload. Inconclusive evidence keeps the release on hold.
     */
    public static function reconcile(object $brand, string $id): array
    {
        $row = self::scoped($brand)->find($id);
        abort_unless($row && $row->route === 'youtube', 404);
        $stale = $row->state === 'submitting' && $row->updated_at <= now()->subSeconds(config('studio.publishing.stale_submit_seconds'))->toDateTimeString();
        if (! in_array($row->state, ['unknown', 'processing'], true) && ! $stale) {
            return ['state' => $row->state, 'changed' => false];
        }
        try {
            $token = Accounts::token($row->account_id)['token'];
            if ($row->state === 'processing') {
                return self::processed($row, YouTube::videos($token, [$row->external_id])[0] ?? null);
            }
            $attempt = DB::table('publication_attempts')->where('publication_id', $id)->latest('ordinal')->first();
            if (! $attempt->upload_session) {
                // The session URI is stored before any byte is sent, so no upload can exist.
                return self::notAccepted($row, $attempt, 'no_session');
            }
            try {
                $video = YouTube::sessionStatus($token, Crypt::decryptString($attempt->upload_session), self::master($brand, $row->project_id, $row->cut_id)['bytes']);
                if ($video === null) {
                    return self::notAccepted($row, $attempt, 'session_incomplete');
                }
                self::accept($id, $attempt->id, $video, 'session_status');

                return ['state' => 'processing', 'changed' => true, 'evidence' => 'session_status'];
            } catch (DeliveryError $e) {
                if ($e->reason !== 'not_found') {
                    throw $e;
                }
            }
            $account = DB::table('social_accounts')->find($row->account_id);
            $match = collect(YouTube::recent($token, 'UU'.substr($account->external_id, 2)))->first(fn ($v) => in_array(self::tag($row), $v['snippet']['tags'] ?? [], true));
            if ($match) {
                self::accept($id, $attempt->id, $match, 'owned_uploads');

                return ['state' => 'processing', 'changed' => true, 'evidence' => 'owned_uploads'];
            }
            DB::table('publications')->where('id', $id)->update(['state' => 'unknown', 'hold_reason' => 'Evidence is inconclusive. Kept on hold; no retry.', 'updated_at' => now()]);
            DB::table('publication_attempts')->where('id', $attempt->id)->update(['state' => 'unknown', 'evidence' => 'inconclusive', 'updated_at' => now()]);

            return ['state' => 'unknown', 'changed' => false, 'evidence' => 'inconclusive'];
        } catch (DeliveryError|ConnectionException|OutboundPaused $e) {
            $reason = $e instanceof DeliveryError ? $e->reason : ($e instanceof OutboundPaused ? 'paused' : 'network');
            DB::table('publications')->where('id', $id)->update(['hold_reason' => "Reconciliation blocked: $reason. Still on hold.", 'updated_at' => now()]);

            return ['state' => $row->state, 'changed' => false, 'error' => $reason];
        }
    }

    private static function notAccepted(object $row, object $attempt, string $evidence): array
    {
        DB::transaction(function () use ($row, $attempt, $evidence) {
            DB::table('publication_attempts')->where('id', $attempt->id)->update(['state' => 'not_accepted', 'evidence' => $evidence, 'updated_at' => now()]);
            DB::table('publications')->where('id', $row->id)->whereIn('state', ['unknown', 'submitting'])
                ->update(['state' => 'failed', 'hold_reason' => 'Provider evidence shows no upload. A retry is safe.', 'updated_at' => now()]);
        });

        return ['state' => 'failed', 'changed' => true, 'evidence' => $evidence];
    }

    private static function processed(object $row, ?array $video): array
    {
        if (! $video) {
            DB::table('publications')->where('id', $row->id)->update(['state' => 'held', 'hold_reason' => 'The video is no longer found on the channel.', 'updated_at' => now()]);

            return ['state' => 'held', 'changed' => true];
        }
        $status = $video['processingDetails']['processingStatus'] ?? 'processing';
        if ($status === 'processing') {
            DB::table('publications')->where('id', $row->id)->update(['processing' => 'processing', 'updated_at' => now()]);

            return ['state' => 'processing', 'changed' => false];
        }
        $actual = $video['status']['privacyStatus'];
        $rank = array_flip(self::PRIVACY);
        $state = $status !== 'succeeded' ? 'held' : ($rank[$actual] < $rank[$row->privacy] ? 'restricted' : 'confirmed');
        DB::table('publications')->where('id', $row->id)->where('state', 'processing')->update(['state' => $state, 'processing' => $status,
            'actual_visibility' => $actual, 'published_at' => now()->parse($video['snippet']['publishedAt'])->utc(), 'verification' => 'api_status',
            'confirmed_at' => $state === 'held' ? null : now(), 'hold_reason' => match ($state) {
                'restricted' => "YouTube kept this video $actual. A new owner decision is needed before changing it.",
                'held' => "Processing ended as $status.", default => null
            }, 'updated_at' => now()]);

        return ['state' => $state, 'changed' => true, 'visibility' => $actual];
    }

    /**
     * Plan 2 delivery intents: one per occurrence and destination, linked to the episode, its single
     * master and the exact revision. Scoped by workspace and brand. Read model for attribution.
     */
    public static function intents(object $brand): Collection
    {
        return DB::table('occurrence_deliveries as d')->join('schedule_occurrences as o', 'o.id', '=', 'd.occurrence_id')
            ->join('schedule_targets as t', 't.id', '=', 'd.target_id')
            ->leftJoin('episodes as e', fn ($j) => $j->on('e.occurrence_id', '=', 'o.id')->where('e.brand_id', $brand->id))
            ->leftJoin('social_accounts as a', 'a.id', '=', 't.account_id')->leftJoin('studio_connections as c', 'c.id', '=', 't.profile_id')
            ->where('o.workspace_id', $brand->workspace_id)->where('o.brand_id', $brand->id)
            ->orderBy('o.publish_at')->orderBy('t.platform')->orderBy('d.id')
            ->get(['d.id', 'd.occurrence_id', 'd.target_id', 'd.channel', 'd.state', 'd.reason', 'd.simulated', 'd.receipt', 'd.provider_state', 'd.external_id',
                'o.publish_at', 'o.local_date', 'o.slot', 'o.state as occurrence_state', 't.platform', 't.account_id', 't.profile_id',
                'e.id as episode_id', 'e.state as episode_state', 'e.master_id', 'e.master_digest', 'e.revision_id', 'e.family_id', 'e.topic_id', 'e.language',
                'a.title as account_title', 'c.label as profile_label']);
    }
}
