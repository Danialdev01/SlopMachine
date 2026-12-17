<?php

namespace App\Services\Production;

use App\Services\Creative\Craft;
use App\Services\Learning;
use App\Services\PlanAssets;
use App\Services\PlanRenderer;
use App\Services\PlanTemplates;
use App\Services\Projects;
use App\Services\ReferenceAnalysis;
use App\Services\ReferenceTemplates;
use App\Services\Rendering\HyperFrames;
use App\Services\Spend;
use App\Services\Storyboards;
use App\Services\Templates\Mapper;
use App\Services\Templates\Recommendations;
use App\Services\Templates\Scripts;
use App\Services\Topics;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Str;

/** Prepare under lock, render outside the transaction, then recheck before committing the project. */
final class Episodes
{
    public static function produce(object $brand, string $occurrenceId): object
    {
        self::refresh($brand, $occurrenceId);
        $prepare = fn () => self::prepare($brand, $occurrenceId);
        $work = DB::transaction($prepare, 3);
        if (is_object($work)) {
            return $work;
        }
        $script = $work['script'];
        $master = $work['snapshot']['mode'] === 'draft' ? null : PlanRenderer::produce($brand, $work['template']['id'], $script['subject'], $script['scenes'], 'episode:'.$occurrenceId);

        $stored = null;
        $commit = function () use ($prepare, $work, $brand, $master, $occurrenceId, &$stored) {
            $current = $prepare();
            if (is_object($current)) {
                return $current;
            }
            abort_unless($current === $work, 409, 'Production inputs changed. Review the slot before continuing.');
            $t = $work['template'];
            $script = $work['script'];
            $s = $work['snapshot'];
            if ($master) {
                abort_unless($master['qa'] && hash_equals($t['digest'], $master['digest']), 409);
            }
            $project = self::project($brand, $script, $t, $s);
            $id = (string) Str::uuid();
            $state = $master ? 'ready' : 'draft';
            $json = fn ($value) => json_encode($value, JSON_THROW_ON_ERROR);
            $review = $work['review'];
            $report = $master['report'] ?? [];
            $cues = $script['subtitles'];
            if (($report['build'] ?? null) === HyperFrames::BUILD && $report['audio']) {
                $cues = Subtitles::renderedCues($report['captions']);
                $index = array_key_last($review['provenance']);
                $review['provenance'][$index]['origin'] = 'WebVTT exported from the signed rendered caption track';
            }
            $vtt = Subtitles::vtt($cues, $script['language']);
            $subtitleDigest = hash('sha256', $vtt);
            $review['provenance'][array_key_last($review['provenance'])]['sha256'] = $subtitleDigest;
            if ($stored) {
                Storage::disk('local')->delete('plan-assets/'.$stored); // A retried transaction writes it again.
            }
            $stored = PlanAssets::storeCaptions($brand, $t['id'], $vtt);
            DB::table('episodes')->insert([
                'subtitle_id' => $stored, 'subtitle_digest' => $subtitleDigest,
                'id' => $id, 'brand_id' => $brand->id, 'workspace_id' => $brand->workspace_id, 'occurrence_id' => $occurrenceId,
                'family_id' => $t['family_id'], 'revision_id' => $t['id'], 'topic_id' => $work['topic_id'], 'project_id' => $project,
                'state' => $state, 'master_id' => $master['asset_id'] ?? null, 'cover_id' => $master['cover_id'] ?? null,
                'master_digest' => $master['report']['video'] ?? null, 'style' => $script['style'], 'language' => $script['language'],
                'script' => $json($script), 'review' => $json($review), 'metadata' => $json($work['metadata']),
                'qa' => $json($master['report'] ?? ['qa' => false, 'reason' => 'Draft only']), 'created_at' => now(), 'updated_at' => now(),
            ]);
            if ($work['arm']) {
                Learning::assignEpisode($brand, $work['arm'], $project);
            }
            Topics::consume($occurrenceId);
            DB::table('schedule_occurrences')->where('id', $occurrenceId)->update(['state' => $state, 'project_id' => $project, 'version' => DB::raw('version + 1'), 'reason' => null, 'updated_at' => now()]);

            return DB::table('episodes')->find($id);
        };
        try {
            return DB::transaction($commit, 3);
        } catch (\Throwable $e) {
            if ($stored) {
                Storage::disk('local')->delete('plan-assets/'.$stored);
            }
            throw $e;
        }
    }

    /**
     * A reservation that went stale or needs review is released (a safe pre-production failure) in its
     * own committed transaction, so a later production hold cannot roll the release back. The slot then
     * re-reserves under its pinned topic policy, exactly as the scheduler reserved it. When nothing is
     * eligible the slot keeps its old reference and prepare() refuses with "Reserve a topic first".
     */
    private static function refresh(object $brand, string $occurrenceId): void
    {
        DB::transaction(function () use ($brand, $occurrenceId) {
            $slot = DB::table('schedule_occurrences')->where('brand_id', $brand->id)->where('workspace_id', $brand->workspace_id)->lockForUpdate()->find($occurrenceId);
            if (! $slot || $slot->state !== 'reserved' || DB::table('episodes')->where('occurrence_id', $occurrenceId)->exists() || Topics::recheck($brand, $occurrenceId)) {
                return;
            }
            $snapshot = json_decode($slot->snapshot, true, flags: JSON_THROW_ON_ERROR);
            $topic = Topics::reserve($brand, $occurrenceId, ['revision_id' => $snapshot['revision_id']] + ($snapshot['topic_policy'] ?? []));
            if ($topic) {
                DB::table('schedule_occurrences')->where('id', $slot->id)->update(['topic_id' => $topic->id, 'updated_at' => now()]);
            }
        }, 3);
    }

    private static function prepare(object $brand, string $occurrenceId): array|object
    {
        $scope = ['brand_id' => $brand->id, 'workspace_id' => $brand->workspace_id];
        $slot = DB::table('schedule_occurrences')->where($scope)->lockForUpdate()->find($occurrenceId) ?? abort(404);
        $prior = DB::table('episodes')->where($scope)->where('occurrence_id', $occurrenceId)->first();
        if ($prior) {
            return $prior;
        }
        abort_unless($slot->state === 'reserved' && Carbon::parse($slot->due_at)->lte(now()) && Carbon::parse($slot->publish_at)->isFuture(), 409, 'This slot is not open for production.');
        $schedule = DB::table('template_schedules')->where($scope)->lockForUpdate()->find($slot->schedule_id) ?? abort(404);
        $controls = Spend::controls($brand->workspace_id, true);
        abort_if($schedule->state !== 'active' || $controls->work_paused || $controls->spending_frozen, 409, 'Production is paused.');
        $snapshot = json_decode($slot->snapshot, true, flags: JSON_THROW_ON_ERROR);
        // A slot in a running experiment renders its arm's version; every other slot keeps its pin.
        $arm = Recommendations::arm($brand, $slot->id, $snapshot['revision_id']);
        $template = PlanTemplates::producible($brand, $arm['revision_id'] ?? $snapshot['revision_id']);
        abort_unless($template['id'] !== $snapshot['revision_id'] || hash_equals($template['digest'], $snapshot['digest']), 409, 'Pinned template changed.');
        ReferenceAnalysis::source($brand, $template['source_id'], true);
        $revision = ReferenceTemplates::scoped($brand)->lockForUpdate()->find($template['id']) ?? abort(404);
        $topic = DB::table('topic_candidates')->where($scope)->where('reserved_for', $slot->id)->where('state', 'reserved')->lockForUpdate()->find($slot->topic_id) ?? abort(409, 'Reserve a topic first.');
        $spec = $template['spec'];
        abort_unless(Topics::recheck($brand, $slot->id) && $spec['language'] === $topic->language, 409, 'The topic expired or requires review.');
        $claims = json_decode($topic->claims, true, flags: JSON_THROW_ON_ERROR);
        $citations = json_decode($topic->citations, true, flags: JSON_THROW_ON_ERROR);
        foreach ($claims as $claim) {
            abort_unless($claim['reviewed'] && (! $spec['qa']['require_sources'] || isset($citations[($claim['citation'] ?? 0) - 1])), 409, 'Review and cite each factual claim.');
        }
        $script = Scripts::draft($spec, $topic->title);
        $subject = $script['subject'];
        $ms = $script['language'] === 'ms';
        $script['hooks'] = [$script['scenes'][0]['narration'], $ms ? "Mengapa $subject penting?" : "Why does $subject matter?", $ms ? "Lihat $subject dari dekat." : "Take a closer look at $subject.", "$subject?"];
        $silent = $spec['audio']['voice'] === 'silent';
        $script['hook_choice'] = 0;
        if (! $silent) {
            // The opening is the first alternative hook that can be spoken inside the hook window.
            $opening = $script['scenes'][0];
            $choice = collect($script['hooks'])->search(fn ($hook) => self::fits($hook, $opening['end_ms'] - $opening['start_ms']));
            abort_if($choice === false, 409, 'No opening line fits the hook window. Choose a shorter topic.');
            $script['scenes'][0]['narration'] = $script['hooks'][$choice];
            $script['hook_choice'] = $choice;
            foreach ($script['scenes'] as $scene) {
                abort_unless(self::fits($scene['narration'], $scene['end_ms'] - $scene['start_ms']), 409, 'Narration does not fit its scene. Choose a shorter topic.');
            }
        }
        $script['subtitles'] = array_map(fn ($scene) => ['start_ms' => $scene['start_ms'], 'end_ms' => $scene['end_ms'], 'text' => $scene['narration']], $script['scenes']);
        Storyboards::renderClips($script['scenes']);
        foreach (Mapper::context($revision)['source_texts'] as $source) {
            foreach ([$subject, ...$script['hooks'], ...array_column($script['scenes'], 'narration')] as $line) {
                abort_if(ReferenceTemplates::copies($line, $source), 409, 'Choose a topic with original wording.');
            }
        }
        $lines = array_column($script['scenes'], 'narration');
        $invented = json_decode((string) $topic->invented, true) ?: [];
        $checks = [...Craft::script($lines), ...Storyboards::review(array_map(fn ($s) => ['text' => $s['narration'], 'duration_ms' => $s['end_ms'] - $s['start_ms'],
            'visuals' => Storyboards::visuals($s['end_ms'] - $s['start_ms'], $s['narration'])], $script['scenes']))];
        if ($invented && ! Craft::framed($lines)) {
            $checks[] = ['code' => 'frame_imagined', 'scene' => 1, 'message' => 'Say that the story is imagined, for example “What if…”.'];
        }
        $review = ['source_id' => $template['source_id'], 'kind' => $topic->kind, 'claims' => $claims, 'citations' => $citations, 'assets' => HyperFrames::assets($spec),
            'provenance' => self::provenance($spec, $silent, Subtitles::vtt($script['subtitles'], $script['language'])), 'original' => true,
            'honesty' => Craft::honesty($claims, $citations, $invented, $lines), 'checks' => $checks, 'revision_digest' => $template['digest']];
        $metadata = [];
        foreach ($snapshot['targets'] as $target) {
            $platform = $target['platform'];
            $metadata[$target['id']] = ['platform' => $platform, 'title' => $subject, 'description' => $script['hooks'][$platform === 'youtube' ? 1 : 2].($invented ? ($ms ? ' Cerita ini mengandungi butiran rekaan.' : ' This story includes invented details.') : ''),
                'hashtags' => [$ms ? '#Belajar' : '#Learn', match ($platform) {
                    'youtube' => '#Shorts','tiktok' => '#TikTok',default => '#Reels'
                }], 'privacy' => 'private', 'language' => $script['language']];
        }

        return compact('snapshot', 'template', 'script', 'review', 'metadata', 'arm') + ['topic_id' => $topic->id];
    }

    /**
     * Whether local narration of $line can be spoken in $ms. The worker time-stretches speech up to
     * 2x and fails beyond that. Measured espeak-ng output at 162 wpm is about 13.5 characters per
     * second in Bahasa Melayu and 15 in English, so 12 characters per second at 1.8x keeps a margin
     * for both languages and the check fails before any render instead of inside the worker.
     */
    private static function fits(string $line, int $ms): bool
    {
        return mb_strlen($line) <= intdiv($ms * 12 * 18, 10000);
    }

    /** Every input that can appear in the master, with its origin and licence. No external media. */
    private static function provenance(array $spec, bool $silent, string $vtt): array
    {
        $origins = ['font_default' => ['origin' => '@fontsource/inter 5.2.8, Inter Bold latin, bundled in the worker', 'license' => 'OFL-1.1']];
        $rows = array_map(fn ($asset) => $asset + ($origins[$asset['id']] ?? ['origin' => 'Original studio composition registered in workers/hyperframes/compositions', 'license' => 'studio-original']), HyperFrames::assets($spec));
        $rows[] = ['id' => 'narration', 'sha256' => null, 'origin' => $silent ? 'None. Silent motion piece.' : ($spec['audio']['voice'] === 'licensed_voice' ? 'ElevenLabs narration of the original script from the connected account, verified per clip in the render report' : 'Local espeak-ng synthesis of the original script, signed per clip in the render report'), 'license' => $silent ? 'none' : ($spec['audio']['voice'] === 'licensed_voice' ? 'elevenlabs-subscription' : 'generated-locally')];
        $rows[] = ['id' => 'music', 'sha256' => null, 'origin' => 'None', 'license' => 'none'];
        $rows[] = ['id' => 'subtitles', 'sha256' => hash('sha256', $vtt), 'origin' => 'WebVTT written from the original narration cue track', 'license' => 'studio-original'];

        return $rows;
    }

    private static function project(object $brand, array $script, array $template, array $snapshot): string
    {
        $spec = $template['spec'];
        $draft = DB::table('drafts')->insertGetId(['studio_id' => (string) Str::uuid(), 'workspace_id' => $brand->workspace_id, 'brand_id' => $brand->id, 'title' => $script['subject'], 'format' => $spec['format'], 'platform' => $spec['platform'], 'updated_at' => now()]);
        $silent = $spec['audio']['voice'] === 'silent';
        $id = Projects::promote($brand, $draft, 1, $snapshot['budget_minor'], $silent ? 'silent' : 'voiceover')['project_id'];
        DB::table('content_projects')->where('id', $id)->update(['template_version' => $template['version'], 'locale' => $spec['language'], 'timezone' => $snapshot['timezone'], 'audience' => $spec['audience'], 'duration_ms' => Projects::templateDuration($spec, $script['duration_ms'])]);
        $scenes = array_map(fn ($scene) => ['start_ms' => $scene['start_ms'], 'end_ms' => $scene['end_ms'], 'action' => $scene['beat'], 'camera' => 'Portrait 9:16', 'lighting' => $spec['style'], 'sound' => $silent ? 'Silence' : $scene['narration'], 'constraints' => [$scene['caption']['text'], $scene['caption']['position']], 'character_version' => $spec['design']['characters'][0] ?? 'none', 'transition' => 'cut', 'overlap_ms' => 0], $script['scenes']);
        Storyboards::save($brand, $id, 1, 0, $scenes);

        return $id;
    }
}
