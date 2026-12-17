<?php

namespace Tests\Feature;

use App\Services\Cuts;
use App\Services\Projects;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Illuminate\Testing\TestResponse;

/**
 * Synthetic episodes, publications and owner reports for phases 6 and 7. Every number here is
 * a fixture. Publications are inserted as confirmed releases on the simulated channel.
 */
trait LearningFixture
{
    use DeliveryFixture;

    protected string $account;

    protected const CHANNEL = 'UCsimOyenStudio000000001';

    protected const WEEK = 10080;

    protected function setUpLearning(): void
    {
        $this->setUpDelivery();
        $this->account = $this->connect();
    }

    /** A fresh project promoted from a new draft. */
    protected function episode(string $premise, array $project = []): string
    {
        $draft = DB::table('drafts')->insertGetId(['studio_id' => (string) Str::uuid(), 'title' => $premise, 'format' => $project['template'] ?? 'AI Pet Comedy',
            'platform' => 'YouTube', 'workspace_id' => $this->brand->workspace_id, 'brand_id' => $this->brand->id, 'updated_at' => now()]);
        $id = Projects::promote($this->brand, $draft, 1, 0, 'no_dialogue')['project_id'];
        if ($project) {
            DB::table('content_projects')->where('id', $id)->update($project);
        }

        return $id;
    }

    /** A reviewed stand-in cut for the project. No media files are needed for metrics. */
    protected function produce(string $project): string
    {
        $base = DB::table('script_versions')->where('project_id', $this->project)->first();
        $script = DB::table('script_versions')->where('project_id', $project)->value('id');
        if (! $script) {
            $script = (string) Str::uuid();
            DB::table('script_versions')->insert([...(array) $base, 'id' => $script, 'project_id' => $project, 'version' => 1, 'created_at' => now()]);
        }
        $id = (string) Str::uuid();
        DB::table('fixture_cuts')->insert(['id' => $id, 'script_id' => $script, 'user_id' => 1, 'trace_id' => (string) Str::uuid(),
            'attempt' => DB::table('fixture_cuts')->where('script_id', $script)->count() + 1, 'state' => 'ready', 'folder' => null,
            'manifest' => json_encode(['master' => ['sha256' => hash('sha256', $id)], 'cover_sha256' => hash('sha256', "cover$id"), 'beats' => []]),
            'reviewed_at' => now(), 'review' => json_encode(['checks' => Cuts::CHECKS]), 'created_at' => now(), 'updated_at' => now()]);

        return $id;
    }

    /** A confirmed publication. Defaults: organic, private, on the simulated channel, eight days old. */
    protected function publish(string $project, array $overrides = []): string
    {
        $cut = DB::table('fixture_cuts as c')->join('script_versions as s', 's.id', '=', 'c.script_id')->where('s.project_id', $project)->value('c.id')
            ?? $this->produce($project);
        $id = (string) Str::uuid();
        DB::table('publications')->insert([...['id' => $id, 'workspace_id' => $this->brand->workspace_id, 'brand_id' => $this->brand->id, 'project_id' => $project,
            'cut_id' => $cut, 'platform' => 'youtube', 'route' => 'manual', 'intent_key' => (string) Str::uuid(), 'request_digest' => hash('sha256', $id),
            'master_digest' => hash('sha256', 'm'.$id), 'cover_digest' => hash('sha256', 'c'.$id), 'metadata_revision' => 1, 'title' => 'Oyen episode',
            'description' => '', 'audience' => 'not_made_for_kids', 'privacy' => 'private', 'disclosure' => 'synthetic', 'disclosure_notes' => 'Animated',
            'state' => 'confirmed', 'external_id' => substr(str_replace(['+', '/', '='], ['-', '_', ''], base64_encode(random_bytes(9))), 0, 11),
            'external_channel' => self::CHANNEL, 'actual_visibility' => 'private', 'published_at' => now()->subDays(8)->startOfMinute(),
            'verification' => 'owner_checked_studio', 'confirmed_at' => now(), 'user_id' => 1, 'trace_id' => (string) Str::uuid(),
            'distribution' => 'organic', 'created_at' => now(), 'updated_at' => now()], ...$overrides]);

        return $id;
    }

    /** An owner-reported cumulative snapshot taken at the given age after publication. */
    protected function report(string $publication, array $metrics, int $age = self::WEEK + 30, ?int $requested = self::WEEK, array $extra = []): TestResponse
    {
        $p = DB::table('publications')->find($publication);
        $observed = now()->parse($p->published_at.' UTC')->addMinutes($age)->toIso8601String();

        return $this->postJson("/v1/publications/$publication/reports", ['brand_id' => $this->brand->id, 'video_id' => $p->external_id,
            'channel_id' => $p->external_channel, 'period_start' => now()->parse($p->published_at.' UTC')->toIso8601String(), 'period_end' => $observed,
            'observed_at' => $observed, 'requested_minutes' => $requested, 'provenance' => 'Synthetic fixture typed from a fictional Studio report', 'metrics' => $metrics, ...$extra]);
    }

    /** Shares over starts for one published episode in one call. */
    protected function episodeWithRate(string $premise, int $shares, int $starts = 1000, array $overrides = []): array
    {
        $project = $this->episode($premise);
        $publication = $this->publish($project, $overrides);
        $this->report($publication, ['starts' => $starts, 'shares' => $shares])->assertCreated();

        return [$project, $publication];
    }

    protected function props(string $query = ''): array
    {
        return $this->get('/analytics'.$query)->assertOk()->viewData('page')['props'];
    }
}
