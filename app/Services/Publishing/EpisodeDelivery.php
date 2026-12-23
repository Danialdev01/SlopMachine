<?php

namespace App\Services\Publishing;

use App\Services\Accounts;
use App\Services\PlanAssets;
use App\Services\Publications;
use App\Services\Scheduling;
use App\Services\Scheduling\Notices;
use App\Services\Topics;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\File;
use Illuminate\Support\Facades\Validator;
use Illuminate\Support\Str;
use ZipArchive;

/**
 * Release actions for one delivery intent (occurrence x destination). Every action is scoped to one
 * episode, one immutable target and the exact reviewed output. API destinations need an authorized
 * account; manual destinations only receive export packages. Simulated receipts are deterministic,
 * and signed fixture callbacks are applied once, so a lost response or a repeated callback never
 * creates a second release.
 */
final class EpisodeDelivery
{
    public const CALLBACK_STATUSES = ['processing' => 1, 'failed' => 2, 'published' => 2];

    public static function binding(object $episode, object $target, array $metadata): string
    {
        return hash('sha256', json_encode([$episode->occurrence_id, $episode->revision_id, $episode->master_digest, $episode->cover_id, $target->id, $target->account_id, $target->profile_id, $metadata], JSON_THROW_ON_ERROR));
    }

    /** The intent, its occurrence and target, scoped to the brand. Foreign or unknown intents are not found. */
    private static function intent(object $brand, string $id): array
    {
        $d = DB::table('occurrence_deliveries')->lockForUpdate()->find($id);
        abort_unless($d, 404);
        $slot = DB::table('schedule_occurrences')->where('workspace_id', $brand->workspace_id)->where('brand_id', $brand->id)->find($d->occurrence_id);
        abort_unless($slot, 404);
        $target = DB::table('schedule_targets')->where('schedule_id', $slot->schedule_id)->find($d->target_id);
        abort_unless($target, 404);

        return [$d, $slot, $target];
    }

    /** Scope every action to one episode, one immutable target and the exact reviewed output. */
    private static function context(object $brand, string $id): array
    {
        [$d, $slot, $target] = self::intent($brand, $id);
        $e = DB::table('episodes')->where('workspace_id', $brand->workspace_id)->where('brand_id', $brand->id)->where('occurrence_id', $d->occurrence_id)->where('state', 'ready')->first();
        abort_unless($e, 404);
        abort_unless($slot->state === 'ready' && Scheduling::approved($brand, $e->revision_id), 409);
        $topic = DB::table('topic_candidates')->where('brand_id', $brand->id)->find($e->topic_id);
        abort_unless($topic && ! $topic->flagged && ! $topic->unresolved && Topics::permitted($topic), 409);
        $meta = Destinations::metadata($target->platform, json_decode($e->metadata, true)[$target->id] ?? []);
        $digest = self::binding($e, $target, $meta);
        $master = PlanAssets::path($brand, $e->master_id);
        abort_unless(hash_equals($e->master_digest, hash_file('sha256', $master)), 409, 'Master changed.');

        return [$d, $e, $target, $meta, $digest, $master];
    }

    /**
     * Check API authorization before approval. A failed authorization is recorded on this intent
     * only (blocked with a reason) and committed on its own, so the other destinations continue.
     */
    public static function authorize(object $brand, string $id): ?string
    {
        return DB::transaction(function () use ($brand, $id) {
            [$d, $slot, $target] = self::intent($brand, $id);
            if ($target->profile_id) {
                return null;
            }
            $account = $target->account_id ? Accounts::accounts($brand)->find($target->account_id) : null;
            $reason = Destinations::adapter($target->platform)->authorization($brand, $account);
            if ($reason && in_array($d->state, ['awaiting_review', 'queued', 'approved', 'blocked'], true)) {
                DB::table('occurrence_deliveries')->where('id', $id)->update(['state' => 'blocked', 'approval_digest' => null, 'approved_at' => null,
                    'reason' => Accounts::AUTHORIZATION[$reason], 'updated_at' => now()]);
                Notices::record($brand, $slot->schedule_id, 'blocked', $slot->id, Accounts::AUTHORIZATION[$reason]);
            }

            return $reason;
        });
    }

    public static function approve(object $brand, string $id, string $expected): array
    {
        if ($reason = self::authorize($brand, $id)) {
            abort(409, Accounts::AUTHORIZATION[$reason]);
        }

        return DB::transaction(function () use ($brand, $id, $expected) {
            [$d, $e, $target, $meta, $digest] = self::context($brand, $id);
            abort_unless(hash_equals($digest, $expected), 409, 'Refresh the changed release.');
            abort_unless(in_array($d->state, ['export_ready', 'awaiting_review', 'queued', 'approved', 'exported', 'simulated', 'blocked', 'missed'], true), 409);
            if ($d->approval_digest) {
                abort_unless(hash_equals($d->approval_digest, $digest), 409);

                return ['state' => $d->state, 'replayed' => true];
            }
            if ($target->profile_id) {
                abort_unless(DB::table('studio_connections')->where('brand_id', $brand->id)->where('platform', $target->platform)->find($target->profile_id), 409);
            } else {
                $account = Accounts::accounts($brand)->where('platform', $target->platform)->find($target->account_id);
                abort_unless($account && Accounts::allowsScheduledUpload($brand, $account), 409, 'Reconnect an authorized account.');
            }
            DB::table('occurrence_deliveries')->where('id', $id)->update(['approval_digest' => $digest, 'approved_at' => now(), 'state' => 'approved', 'reason' => null, 'updated_at' => now()]);

            return ['state' => 'approved', 'replayed' => false];
        });
    }

    /** The fixture receipt is deterministic, so retrying a lost response never creates another release. */
    public static function simulate(object $brand, string $id): array
    {
        return DB::transaction(function () use ($brand, $id) {
            [$d, $e, $target, $meta, $digest] = self::context($brand, $id);
            abort_unless($d->channel === 'api' && $target->account_id && ! $target->profile_id, 409);
            $receipt = Destinations::simulate($target->platform, $id, $digest);
            if ($d->receipt) {
                abort_unless(hash_equals($receipt, $d->receipt), 409);

                return ['receipt' => $receipt, 'replayed' => true];
            }
            $block = Publications::scheduledBlock($brand, $target, $meta, $d->approval_digest, $digest);
            abort_if($block !== null, 409, $block[1] ?? '');
            abort_unless($d->state === 'approved', 409, 'Approve this release first.');
            DB::table('occurrence_deliveries')->where('id', $id)->update(['state' => 'simulated', 'simulated' => true, 'receipt' => $receipt,
                'provider_state' => 'submitted', 'visibility' => 'private', 'updated_at' => now()]);

            return ['receipt' => $receipt, 'replayed' => false];
        });
    }

    /**
     * Apply one signed provider callback for a simulated release. The event is recorded once:
     * a repeated event changes nothing, an older or regressing event is stale, and a wider
     * visibility than the private approval holds the intent for owner review.
     */
    public static function callback(object $brand, string $id, array $event, string $signature): array
    {
        return DB::transaction(function () use ($brand, $id, $event, $signature) {
            [$d, $slot, $target] = self::intent($brand, $id);
            abort_unless(Destinations::verify($target->platform, $event, $signature), 403, 'The callback signature is invalid.');
            $data = Validator::make($event, ['event_id' => 'required|string|max:100', 'receipt' => 'required|string|max:255',
                'status' => 'required|in:'.implode(',', array_keys(self::CALLBACK_STATUSES)), 'occurred_at' => 'required|date',
                'visibility' => 'required|in:private,unlisted,public', 'external_id' => 'required|string|max:100'])->validate();
            abort_unless($d->simulated && $d->receipt && hash_equals($d->receipt, $data['receipt']), 409, 'This callback is for an unknown release.');
            ksort($event);
            $digest = hash('sha256', json_encode($event, JSON_THROW_ON_ERROR));
            $seen = DB::table('delivery_callbacks')->where('delivery_id', $id)->where('event_id', $data['event_id'])->first();
            if ($seen) {
                abort_unless(hash_equals($seen->digest, $digest), 409, 'This event ID was used with a different payload.');

                return ['outcome' => 'duplicate', 'state' => $d->state, 'provider_state' => $d->provider_state];
            }
            $at = Carbon::parse($data['occurred_at'])->utc()->toDateTimeString();
            $terminal = in_array($d->provider_state, ['published', 'failed'], true);
            $stale = ($d->provider_at && $at < $d->provider_at) || ($terminal && $data['status'] !== $d->provider_state)
                || (isset(self::CALLBACK_STATUSES[$d->provider_state ?? '']) && self::CALLBACK_STATUSES[$data['status']] < self::CALLBACK_STATUSES[$d->provider_state]);
            $outcome = match (true) {
                $stale => 'stale',
                $data['visibility'] !== 'private' => 'held',
                default => 'applied',
            };
            DB::table('delivery_callbacks')->insert(['id' => (string) Str::uuid(), 'workspace_id' => $brand->workspace_id, 'brand_id' => $brand->id,
                'delivery_id' => $id, 'event_id' => $data['event_id'], 'digest' => $digest, 'status' => $data['status'], 'outcome' => $outcome,
                'occurred_at' => $at, 'created_at' => now()]);
            if ($outcome === 'stale') {
                return ['outcome' => 'stale', 'state' => $d->state, 'provider_state' => $d->provider_state];
            }
            $state = match (true) {
                $outcome === 'held' => 'needs_review',
                $data['status'] === 'failed' => 'failed',
                default => 'simulated',
            };
            DB::table('occurrence_deliveries')->where('id', $id)->update(['state' => $state, 'provider_state' => $data['status'], 'provider_at' => $at,
                'external_id' => $data['external_id'], 'visibility' => $data['visibility'],
                'reason' => match ($state) {
                    'needs_review' => 'The provider reported '.$data['visibility'].' visibility but the approval was private. Review before any change.',
                    'failed' => 'The simulated provider reported a failed release.',
                    default => null,
                }, 'updated_at' => now()]);
            if ($state !== 'simulated') {
                Notices::record($brand, $slot->schedule_id, $state, $slot->id,
                    $state === 'failed' ? 'The simulated provider reported a failed release.' : 'The provider reported a wider visibility than approved. Review before any change.');
            }
            if ($data['status'] === 'published' && $outcome === 'applied') {
                Destinations::record($brand);
            }

            return ['outcome' => $outcome, 'state' => $state, 'provider_state' => $data['status']];
        });
    }

    public static function package(object $brand, string $id): string
    {
        return DB::transaction(function () use ($brand, $id) {
            [$d, $e, $target, $meta, $digest, $master] = self::context($brand, $id);
            abort_unless($d->channel === 'export' && $target->profile_id && in_array($d->state, ['approved', 'exported'], true) && hash_equals((string) $d->approval_digest, $digest), 409);
            abort_unless(DB::table('studio_connections')->where('brand_id', $brand->id)->where('platform', $target->platform)->find($target->profile_id), 409);
            $cover = PlanAssets::path($brand, $e->cover_id);
            $asset = DB::table('plan_assets')->where('revision_id', $e->revision_id)->find($e->cover_id);
            abort_unless($asset && hash_equals($asset->digest, hash_file('sha256', $cover)), 409);
            // Episodes produced before subtitle files existed have none to include.
            $subtitles = $e->subtitle_id ? PlanAssets::path($brand, $e->subtitle_id) : null;
            abort_unless(! $subtitles || hash_equals($e->subtitle_digest, hash_file('sha256', $subtitles)), 409, 'Subtitles changed.');
            $directory = storage_path('app/private');
            File::ensureDirectoryExists($directory, 0700);
            abort_unless(is_writable($directory), 503);
            $path = tempnam($directory, 'release');
            abort_if($path === false, 503);
            try {
                $zip = new ZipArchive;
                abort_unless($zip->open($path, ZipArchive::OVERWRITE) === true, 503);
                $zip->addFile($master, 'master.mp4');
                $zip->addFile($cover, $asset->mime === 'image/jpeg' ? 'cover.jpg' : 'cover.png');
                if ($subtitles) {
                    $zip->addFile($subtitles, 'subtitles.'.$e->language.'.vtt');
                }
                $zip->addFromString('metadata.json', json_encode($meta + ['profile_id' => $target->profile_id, 'sha256' => $e->master_digest], JSON_THROW_ON_ERROR | JSON_PRETTY_PRINT | JSON_UNESCAPED_UNICODE));
                $zip->addFromString('checklist.txt', 'Check the destination account, rights, audience and synthetic media disclosure. Keep the release private until authorized.');
                abort_unless($zip->close(), 503);
                DB::table('occurrence_deliveries')->where('id', $id)->update(['state' => 'exported', 'updated_at' => now()]);

                return $path;
            } catch (\Throwable $error) {
                @unlink($path);
                throw $error;
            }
        });
    }
}
