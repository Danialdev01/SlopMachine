<?php

namespace App\Services\Templates;

use App\Services\AI\LocalFixturePlanner;
use App\Services\AI\LocalRefinementPlanner;
use App\Services\Creative\Craft;
use App\Services\ReferenceAnalysis;
use App\Services\Research;
use App\Services\Storyboards;
use Illuminate\Support\Arr;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Illuminate\Validation\ValidationException;
use JsonException;

/**
 * Template refinement (PLAN2-13): chat and direct edits become one canonical, allowlisted patch.
 *
 * A chat message goes through a deterministic local planner that proposes set operations; a direct
 * edit sends the operations itself. Both pass the same normalize(): only allowlisted template.v1
 * paths, last write per path wins, no-ops dropped, canonical order. The patched spec must pass
 * TemplateContract with the base's private reference context, so the same edit from either path
 * yields the same patch digest, the same proposed spec digest and the same field and scene diff.
 *
 * Every proposal is recorded as a turn of the family's open session (unique per client turn ID)
 * with its diff. Accepting re-applies the patch to the base under the family row lock, checks the
 * base is still the working revision (an outdated base is a conflict with a comparison link) and
 * appends one version through Families::append. Scenes the patch does not touch keep their beat,
 * narration, caption and timing. Rendering samples is PLAN2-14; approval is PLAN2-15.
 */
final class TemplateRefinement
{
    /** Editable template.v1 paths, in canonical patch order. "beats.*" edits one existing scene label. */
    public const PATHS = [
        'name', 'language', 'audience', 'topic.include', 'topic.exclude', 'story', 'hook', 'beats.*',
        'parameters.duration_ms', 'parameters.shots', 'parameters.hook_ms',
        'design.palette', 'motion.entrance', 'motion.transition', 'motion.easing',
        'captions.position', 'captions.max_lines', 'captions.highlight',
        'audio.voice', 'audio.music', 'audio.duck_under_speech',
    ];

    /** Paths that restyle every scene rather than one. */
    private const GLOBAL = ['language', 'story', 'design.palette', 'motion.entrance', 'motion.transition', 'motion.easing',
        'captions.position', 'captions.max_lines', 'captions.highlight', 'audio.voice', 'audio.music', 'audio.duck_under_speech'];

    public const PLANNERS = [LocalRefinementPlanner::KIND, 'local_fixture'];

    public const MAX_OPS = 24;

    private static function fail(string $field, string $message): never
    {
        throw ValidationException::withMessages([$field => $message]);
    }

    private static function spec(string $revisionId): array
    {
        $row = DB::table('template_specs')->find($revisionId);
        abort_unless($row, 409, 'This version has no production spec.');

        return json_decode($row->spec, true, 512, JSON_THROW_ON_ERROR);
    }

    private static function digest(string $revisionId): string
    {
        return (string) DB::table('template_specs')->where('id', $revisionId)->value('digest');
    }

    private static function order(string $path): array
    {
        if (preg_match('/^beats\.(\d+)$/', $path, $m)) {
            return [array_search('beats.*', self::PATHS, true), (int) $m[1]];
        }

        return [array_search($path, self::PATHS, true), 0];
    }

    /**
     * The canonical patch: allowlisted paths only, values cleaned, last write wins, no-ops dropped,
     * canonical order. Direct edits and planner proposals both pass through here.
     *
     * @return list<array{op: string, path: string, value: mixed}>
     */
    public static function normalize(array $base, mixed $ops): array
    {
        if (! is_array($ops) || ! array_is_list($ops) || count($ops) > self::MAX_OPS) {
            self::fail('patch', 'Send a list of at most '.self::MAX_OPS.' changes.');
        }
        $latest = [];
        foreach ($ops as $i => $op) {
            if (! is_array($op) || array_diff(array_keys($op), ['op', 'path', 'value']) || ($op['op'] ?? null) !== 'set' || ! is_string($op['path'] ?? null) || ! array_key_exists('value', $op)) {
                self::fail("patch.$i", 'Each change is {"op": "set", "path", "value"}.');
            }
            $path = $op['path'];
            $beat = preg_match('/^beats\.(\d)$/', $path, $m) ? (int) $m[1] : null;
            if ($path === 'beats.*' || ! in_array($path, self::PATHS, true) && ($beat === null || ! array_key_exists($beat, $base['beats']))) {
                self::fail("patch.$i.path", "$path cannot be changed here.");
            }
            $value = $op['value'];
            if (is_string($value)) {
                $value = trim($value);
            } elseif (is_array($value)) {
                if (! array_is_list($value) || count($value) > 12) {
                    self::fail("patch.$i.value", 'Use a short list.');
                }
                $value = array_map(fn ($v) => is_string($v) ? trim($v) : $v, $value);
            } elseif (! is_int($value) && ! is_bool($value)) {
                self::fail("patch.$i.value", 'Use text, a whole number, true or false, or a list.');
            }
            if ($path === 'design.palette') {
                $value = array_map(fn ($v) => is_string($v) ? strtoupper($v) : $v, $value);
            }
            unset($latest[$path]);
            $latest[$path] = $value;
        }
        $patch = [];
        foreach ($latest as $path => $value) {
            if (Arr::get($base, $path) !== $value) {
                $patch[] = ['op' => 'set', 'path' => $path, 'value' => $value];
            }
        }
        usort($patch, fn ($a, $b) => self::order($a['path']) <=> self::order($b['path']));

        return $patch;
    }

    public static function apply(array $base, array $patch): array
    {
        foreach ($patch as $op) {
            Arr::set($base, $op['path'], $op['value']);
        }

        return $base;
    }

    /** The sample subject used to lay out scenes: the template's first included topic. */
    public static function subject(array $spec): string
    {
        return (string) ($spec['topic']['include'][0] ?? 'sample topic');
    }

    /** Scene layout for a spec and subject; the same writer every episode uses (Scripts::draft). */
    public static function scenes(array $spec, string $subject): array
    {
        try {
            return Scripts::draft($spec, $subject);
        } catch (ValidationException) {
            return Scripts::draft($spec, 'sample topic');
        }
    }

    /** Field changes and per-scene impact of a patch. */
    public static function impact(array $before, array $after, array $patch): array
    {
        $a = Arr::dot($before);
        $b = Arr::dot($after);
        $changes = [];
        foreach (array_unique([...array_keys($a), ...array_keys($b)]) as $path) {
            if (($a[$path] ?? null) !== ($b[$path] ?? null)) {
                $changes[] = ['path' => $path, 'before' => $a[$path] ?? null, 'after' => $b[$path] ?? null];
            }
        }
        $subject = self::subject($before);
        $old = self::scenes($before, $subject)['scenes'];
        $new = self::scenes($after, $subject)['scenes'];
        $scenes = [];
        foreach ($new as $i => $scene) {
            $prior = $old[$i] ?? null;
            $content = ! $prior || $prior['beat'] !== $scene['beat'] || $prior['narration'] !== $scene['narration'] || $prior['caption'] !== $scene['caption'];
            $timing = ! $prior || $prior['start_ms'] !== $scene['start_ms'] || $prior['end_ms'] !== $scene['end_ms'];
            $scenes[] = ['index' => $i, 'status' => $content ? 'changed' : ($timing ? 'retimed' : 'unchanged'),
                'before' => $prior, 'after' => $scene];
        }
        $global = array_values(array_filter(array_column($patch, 'path'), fn ($p) => in_array($p, self::GLOBAL, true)));

        return ['changes' => $changes, 'scenes' => $scenes, 'global' => $global];
    }

    /** Chat: the selected planner proposes operations; its output is untrusted until normalized. */
    private static function plan(string $planner, array $spec, string $message): array
    {
        if ($planner === LocalRefinementPlanner::KIND) {
            return LocalRefinementPlanner::propose($spec, $message);
        }
        // Test-only scripted planner output, to prove model output gets the same allowlist.
        abort_unless(LocalFixturePlanner::allowed(), 422, 'This planner is not available for refinement.');
        try {
            $raw = json_decode((new LocalFixturePlanner)->propose(null, "REFINE\n".$message), true, 16, JSON_THROW_ON_ERROR);
        } catch (JsonException|\RuntimeException) {
            self::fail('message', 'The planner returned no usable change.');
        }

        return ['ops' => $raw['ops'] ?? null, 'understood' => [['clause' => $message, 'summary' => 'Planner proposal']], 'ignored' => []];
    }

    public static function open(object $brand, int $user, string $id): array
    {
        return DB::transaction(function () use ($brand, $user, $id) {
            [$revision,$family] = Families::locate($brand, $id, true);
            ReferenceAnalysis::source($brand, $revision->source_id, true);
            if (! $family->archived_at && $family->working_id === $id && ! DB::table('refinement_sessions')->where('family_id', $family->id)->where('state', 'open')->exists()) {
                self::openSession($brand, $user, $revision, $family);
            }

            return self::studio($brand, $id);
        });
    }

    private static function openSession(object $brand, int $user, object $revision, object $family): object
    {
        $session = (object) ['id' => (string) Str::uuid()];
        DB::table('refinement_sessions')->insert(['id' => $session->id, 'workspace_id' => $brand->workspace_id, 'brand_id' => $brand->id,
            'family_id' => $family->id, 'user_id' => $user, 'opened_on_id' => $revision->id, 'base_id' => $revision->id, 'state' => 'open',
            'created_at' => now(), 'updated_at' => now()]);
        // Opening refinement moves a Not refined family to Refining; the working pointer is unchanged.
        if ($family->stage === 'not_refined') {
            DB::table('template_families')->where('id', $family->id)->update(['stage' => 'refining', 'updated_at' => now()]);
        }

        return $session;
    }

    /**
     * Record a chat message or direct edit as a proposed turn. {id} is the client's base revision; it must
     * still be the working revision. Same client turn ID and payload returns the same turn.
     *
     * @param  array{client_turn_id: string, base_digest: string, message?: ?string, patch?: ?array, planner?: ?string}  $input
     * @return array{turn?: array, replayed?: bool, conflict?: array}
     */
    public static function propose(object $brand, int $user, string $revisionId, array $input): array
    {
        $chat = isset($input['message']);
        $planner = $chat ? ($input['planner'] ?? LocalRefinementPlanner::KIND) : null;
        $request = hash('sha256', json_encode([$revisionId, $input['base_digest'], $chat ? ['chat', $planner, $input['message']] : ['direct', $input['patch']]], JSON_THROW_ON_ERROR));

        return DB::transaction(function () use ($brand, $user, $revisionId, $input, $chat, $planner, $request) {
            [$revision, $family] = Families::locate($brand, $revisionId, true);
            $session = DB::table('refinement_sessions')->where('brand_id', $brand->id)->where('family_id', $family->id)->where('state', 'open')->first();
            if ($session && ($previous = DB::table('refinement_turns')->where('session_id', $session->id)->where('client_turn_id', $input['client_turn_id'])->first())) {
                abort_unless(hash_equals($previous->request_digest, $request), 409, 'This turn was already sent with different content.');

                return ['turn' => self::turn($previous), 'replayed' => true];
            }
            abort_if((bool) $family->archived_at, 409, 'This template is archived. Restore it before refining.');
            if ($revision->id !== $family->working_id || ! hash_equals(self::digest($revision->id), $input['base_digest'])) {
                return ['conflict' => ['code' => 'stale_base', 'message' => 'This template changed since you opened it. Compare the versions before trying again.',
                    'working_id' => $family->working_id, 'base_id' => $revision->id, 'compare' => "/templates/$family->working_id?compare=$revision->id"]];
            }
            ReferenceAnalysis::source($brand, $revision->source_id, true);
            $base = self::spec($revision->id);
            $notes = ['understood' => [], 'ignored' => []];
            if ($chat) {
                $proposal = self::plan($planner, $base, $input['message']);
                $notes = ['understood' => $proposal['understood'], 'ignored' => $proposal['ignored']];
                $ops = $proposal['ops'];
            } else {
                $ops = $input['patch'];
            }
            $patch = self::normalize($base, $ops);
            if (! $patch) {
                throw ValidationException::withMessages([$chat ? 'message' : 'patch' => $chat
                    ? 'No change recognised. Try one of the examples or use the Settings controls.'
                    : 'Nothing changed. Edit a field first.']);
            }
            $after = TemplateContract::validate(self::apply($base, $patch), Mapper::context($revision));
            $impact = self::impact($base, $after, $patch);
            $session ??= self::openSession($brand, $user, $revision, $family);
            $patchJson = json_encode($patch, JSON_THROW_ON_ERROR);
            $id = (string) Str::uuid();
            DB::table('refinement_turns')->insert(['id' => $id, 'workspace_id' => $brand->workspace_id, 'brand_id' => $brand->id,
                'session_id' => $session->id, 'client_turn_id' => $input['client_turn_id'], 'user_id' => $user, 'kind' => $chat ? 'chat' : 'direct',
                'planner' => $planner, 'message' => $chat ? $input['message'] : null, 'base_id' => $revision->id, 'base_digest' => $input['base_digest'],
                'request_digest' => $request, 'patch' => $patchJson, 'patch_digest' => hash('sha256', $patchJson),
                'spec_digest' => hash('sha256', json_encode($after, JSON_THROW_ON_ERROR)),
                'changes' => json_encode($impact['changes'], JSON_THROW_ON_ERROR), 'scenes' => json_encode(['scenes' => $impact['scenes'], 'global' => $impact['global']], JSON_THROW_ON_ERROR),
                'notes' => json_encode($notes, JSON_THROW_ON_ERROR), 'state' => 'proposed', 'created_at' => now(), 'updated_at' => now()]);

            return ['turn' => self::turn(DB::table('refinement_turns')->find($id)), 'replayed' => false];
        });
    }

    private static function locateTurn(object $brand, object $family, string $turnId, bool $lock = false): object
    {
        $query = DB::table('refinement_turns as t')->join('refinement_sessions as s', 's.id', '=', 't.session_id')
            ->where('t.workspace_id', $brand->workspace_id)->where('t.brand_id', $brand->id)->where('s.family_id', $family->id)->where('t.id', $turnId)->select('t.*');
        $turn = ($lock ? $query->lockForUpdate() : $query)->first();
        abort_unless($turn, 404);

        return $turn;
    }

    /**
     * Accept a proposed turn: one new version under the family lock, or a conflict when the base moved.
     * Same Idempotency-Key and turn returns the first result; accepting an accepted turn converges.
     *
     * @return array{id?: string, version?: int, replayed?: bool, conflict?: array}
     */
    public static function accept(object $brand, int $user, string $revisionId, string $turnId, string $key): array
    {
        return DB::transaction(function () use ($brand, $user, $revisionId, $turnId, $key) {
            [, $family] = Families::locate($brand, $revisionId, true);
            $turn = self::locateTurn($brand, $family, $turnId, true);
            abort_unless($turn->base_id === $revisionId, 409, 'This proposal belongs to another revision.');
            $digest = hash('sha256', "refinement|$revisionId|$turnId");
            if ($previous = Families::replay($brand, 'refinement', $key, $digest)) {
                return ['id' => $previous, 'version' => self::version($previous), 'replayed' => true];
            }
            if ($turn->state === 'accepted') {
                return ['id' => $turn->accepted_revision_id, 'version' => self::version($turn->accepted_revision_id), 'replayed' => true];
            }
            abort_unless($turn->state === 'proposed', 409, 'This change was '.$turn->state.'. Propose it again on the current version.');
            abort_if((bool) $family->archived_at, 409, 'This template is archived. Restore it before refining.');
            $base = DB::table('reference_templates')->where('brand_id', $brand->id)->find($turn->base_id);
            ReferenceAnalysis::source($brand, $base->source_id, true);
            if ($turn->base_id !== $family->working_id) {
                DB::table('refinement_turns')->where('id', $turn->id)->update(['state' => 'stale', 'settled_at' => now(), 'updated_at' => now()]);

                return ['conflict' => ['code' => 'stale_base', 'message' => 'Another change was accepted first. Compare the versions, then propose this change again.',
                    'working_id' => $family->working_id, 'base_id' => $turn->base_id, 'compare' => "/templates/$family->working_id?compare=$turn->base_id"]];
            }
            $spec = self::apply(self::spec($base->id), json_decode($turn->patch, true, 64, JSON_THROW_ON_ERROR));
            abort_unless(hash_equals($turn->spec_digest, hash('sha256', json_encode($spec, JSON_THROW_ON_ERROR))), 409, 'This change no longer matches its base. Propose it again.');
            $id = Families::append($brand, $user, $family, $base, $spec, 'refinement');
            DB::table('refinement_turns')->where('id', $turn->id)->update(['state' => 'accepted', 'accepted_revision_id' => $id, 'settled_at' => now(), 'updated_at' => now()]);
            DB::table('refinement_sessions')->where('id', $turn->session_id)->update(['base_id' => $id, 'updated_at' => now()]);
            // Other proposals from the same base can no longer be accepted.
            DB::table('refinement_turns')->where('session_id', $turn->session_id)->where('state', 'proposed')->where('base_id', $turn->base_id)
                ->update(['state' => 'stale', 'settled_at' => now(), 'updated_at' => now()]);
            Families::record($brand, $user, 'refinement', $key, $digest, $family->id, $id);

            return ['id' => $id, 'version' => self::version($id), 'replayed' => false];
        });
    }

    /** Discard a proposed turn. Repeated requests converge. */
    public static function discard(object $brand, string $revisionId, string $turnId): array
    {
        return DB::transaction(function () use ($brand, $revisionId, $turnId) {
            [, $family] = Families::locate($brand, $revisionId, true);
            $turn = self::locateTurn($brand, $family, $turnId, true);
            if ($turn->state === 'proposed') {
                DB::table('refinement_turns')->where('id', $turn->id)->update(['state' => 'discarded', 'settled_at' => now(), 'updated_at' => now()]);

                return ['turn' => self::turn(DB::table('refinement_turns')->find($turn->id)), 'replayed' => false];
            }
            abort_unless($turn->state === 'discarded', 409, 'This change was already '.$turn->state.'.');

            return ['turn' => self::turn($turn), 'replayed' => true];
        });
    }

    private static function version(string $id): int
    {
        return (int) DB::table('reference_templates')->where('id', $id)->value('version');
    }

    private static function turn(object $t): array
    {
        $scenes = json_decode($t->scenes, true);

        return ['id' => $t->id, 'client_turn_id' => $t->client_turn_id, 'kind' => $t->kind, 'planner' => $t->planner, 'message' => $t->message,
            'base_id' => $t->base_id, 'base_digest' => $t->base_digest, 'patch' => json_decode($t->patch, true), 'patch_digest' => $t->patch_digest,
            'spec_digest' => $t->spec_digest, 'changes' => json_decode($t->changes, true), 'scenes' => $scenes['scenes'], 'global' => $scenes['global'],
            ...json_decode($t->notes, true), 'state' => $t->state, 'accepted_revision_id' => $t->accepted_revision_id, 'created_at' => $t->created_at];
    }

    /** The open session's turns, oldest first. */
    public static function session(object $brand, object $family): ?array
    {
        $session = DB::table('refinement_sessions')->where('brand_id', $brand->id)->where('family_id', $family->id)->where('state', 'open')->first();
        if (! $session) {
            return null;
        }
        $turns = DB::table('refinement_turns')->where('session_id', $session->id)->orderByDesc('created_at')->orderByDesc('id')->limit(200)->get()->reverse()->values()->map(fn ($t) => self::turn($t))->all();

        return ['id' => $session->id, 'opened_on_id' => $session->opened_on_id, 'base_id' => $session->base_id, 'turns' => $turns];
    }

    /** Everything /templates/{id}/refine needs: spec, scenes, session, history, evidence and control options. */
    public static function studio(object $brand, string $revisionId): array
    {
        [$revision, $family] = Families::locate($brand, $revisionId);
        $spec = self::spec($revision->id);
        $source = Research::scoped($brand)->find($revision->source_id);
        $analysis = $revision->analysis_id ? DB::table('reference_analyses')->where('brand_id', $brand->id)->find($revision->analysis_id) : null;
        $evidence = $analysis ? DB::table('analysis_evidence')->where('brand_id', $brand->id)->where('analysis_id', $analysis->id)
            ->orderBy('start_ms')->orderBy('evidence_key')->limit(40)->get(['evidence_key', 'kind', 'basis', 'start_ms', 'end_ms', 'confidence', 'engine'])->all() : [];
        $schema = TemplateContract::schema()['properties'];
        $enum = fn (string $group, string $field) => $schema[$group]['properties'][$field]['enum'];
        $rights = (bool) $source && $source->expires_on > today()->toDateString();
        $archived = (bool) $family->archived_at;
        $draft = self::scenes($spec, self::subject($spec));

        return [
            'revision' => ['id' => $revision->id, 'version' => $revision->version, 'status' => $revision->status, 'digest' => self::digest($revision->id),
                'working' => $revision->id === $family->working_id],
            'spec' => $spec,
            'subject' => self::subject($spec),
            'draft' => $draft,
            'session' => self::session($brand, $family),
            'editable' => ! $archived && $rights && $revision->id === $family->working_id,
            'locked_reason' => $archived ? 'Archived templates are read-only. Restore it first.'
                : (! $rights ? 'Source permission expired. Renew it in Research before refining.'
                    : ($revision->id !== $family->working_id ? 'This is an older version. Open the working version to refine it.' : null)),
            'rights' => ['current' => $rights, 'expires_on' => $source?->expires_on],
            'evidence' => [
                'source' => $source ? ['platform' => $source->platform, 'provenance' => Str::limit((string) $source->provenance, 120), 'expires_on' => $source->expires_on] : null,
                'analysis' => $analysis ? ['version' => $analysis->version, 'basis' => $analysis->basis, 'measured_at' => $analysis->measured_at ?? null] : null,
                'items' => $evidence,
            ],
            'checks' => self::checks($draft['scenes']),
            'options' => [
                'story' => Craft::options(),
                'motion' => ['entrance' => $enum('motion', 'entrance'), 'transition' => $enum('motion', 'transition'), 'easing' => $enum('motion', 'easing')],
                'captions' => ['position' => $enum('captions', 'position'), 'highlight' => $enum('captions', 'highlight')],
                'audio' => ['voice' => $enum('audio', 'voice'), 'music' => $enum('audio', 'music')],
            ],
            'planner' => ['kind' => LocalRefinementPlanner::KIND, 'label' => 'Local rules · offline, no cost', 'examples' => LocalRefinementPlanner::EXAMPLES],
            'approved' => $family->approved_id === $revisionId, 'cover' => $family->cover_id,
            'approval' => self::approval($brand, $family, $revisionId),
        ];
    }

    /** Writing and pacing advice for the sample script. */
    private static function checks(array $scenes): array
    {
        return [...Craft::script(array_column($scenes, 'narration')), ...Storyboards::review(array_map(fn ($s) => ['text' => $s['narration'],
            'duration_ms' => $s['end_ms'] - $s['start_ms'], 'visuals' => Storyboards::visuals($s['end_ms'] - $s['start_ms'], $s['narration'])], $scenes))];
    }

    /** The approved full sample, for the cover frame scrubber (PLAN2-16). Null before approval. */
    private static function approval(object $brand, object $family, string $revisionId): ?array
    {
        if ($family->approved_id !== $revisionId) {
            return null;
        }
        $review = DB::table('template_reviews')->where('brand_id', $brand->id)->where('revision_id', $revisionId)->first();
        $job = $review ? DB::table('plan_render_attempts')->where('brand_id', $brand->id)->find($review->job_id) : null;
        if (! $job) {
            return null;
        }
        $report = json_decode((string) $job->report, true) ?: [];

        return ['job_id' => $job->id, 'sample_id' => $job->asset_id, 'duration_ms' => intdiv((int) ($report['frames'] ?? 0) * 1000, 30),
            'approved_at' => $review->created_at, 'sample_digest' => $review->sample_digest];
    }
}
