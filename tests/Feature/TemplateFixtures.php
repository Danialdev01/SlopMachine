<?php

namespace Tests\Feature;

use App\Services\PlanTemplates;
use App\Services\ReferenceAnalysis;
use App\Services\ReferenceTemplates;
use App\Services\Research;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;

/** Template families built through the research services, for PLAN2-09 to 12 tests. */
trait TemplateFixtures
{
    protected function family(object $brand, int $user, string $title, array $spec = []): array
    {
        // The reference is unrelated wording; the family name and hook are the owner's own.
        $source = Research::record($brand, $user, ['title' => 'Reference clip '.substr(md5($title), 0, 6), 'platform' => 'YouTube', 'purpose' => 'analysis', 'method' => 'notes',
            'notes' => 'Owner notes', 'provenance' => 'Owner tutorial', 'observed_on' => today()->toDateString(), 'expires_on' => today()->addMonth()->toDateString()]);
        $analysis = ReferenceAnalysis::analyze($brand, $user, $source, ['narrative' => ['premise' => 'A teacher explains density',
            'character' => 'teacher', 'action' => 'drops ice into a jar', 'location' => 'kitchen', 'payoff' => 'the ice floats']]);
        $template = ReferenceTemplates::create($brand, $user, $analysis, ['hook' => 'Open on '.$title, 'audience' => 'Curious adults',
            'format' => 'AI Pet Comedy', 'platform' => 'YouTube', 'beats' => ['Question', 'Demonstrate', 'Answer'],
            'parameters' => ['duration_ms' => [30000, 45000], 'shots' => [3, 6], 'hook_ms' => [200, 1600]]]);
        PlanTemplates::register($brand, $template['id'], ['name' => $title, ...$spec]);

        return ['revision' => $template['id'], 'family' => $template['family_id'], 'source' => $source, 'analysis' => $analysis];
    }

    protected function approve(string $revision): void
    {
        DB::table('reference_templates')->where('id', $revision)->update(['status' => 'approved']);
        DB::table('template_families')->where('id', DB::table('reference_templates')->find($revision)->family_id)
            ->update(['approved_id' => $revision, 'stage' => 'ready']);
    }

    protected function schedule(object $brand, int $user, string $revision, string $state = 'active'): string
    {
        $id = (string) Str::uuid();
        DB::table('template_schedules')->insert(['id' => $id, 'workspace_id' => $brand->workspace_id, 'brand_id' => $brand->id, 'revision_id' => $revision,
            'user_id' => $user, 'name' => 'Weekday', 'timezone' => 'Asia/Kuala_Lumpur', 'generate_at' => '06:00', 'publish_slots' => '["12:00"]',
            'weekdays' => '[1,2,3,4,5]', 'daily_count' => 1, 'topic_policy' => '{}', 'mode' => 'review', 'state' => $state, 'created_at' => now(), 'updated_at' => now()]);

        return $id;
    }

    /** A valid analysis.v1 for a 2 s, 48 × 64 silent clip (as in CloneWorkflowTest). */
    protected function cloneAnalysis(): array
    {
        return json_decode('{"schema": "analysis.v1", "media": {"duration_ms": 2000, "width": 48, "height": 64, "fps": 30, "language": "none"}, "overview": {"topic": "Why ice floats", "niche": "science", "purpose": "explain density", "audience": "curious beginners"}, "hook": {"statement": null, "visual": "ice cube at a waterline", "technique": "question", "end_ms": 1800, "evidence": ["frame1"]}, "trend": {"type": "evergreen", "viral_hypothesis": "A familiar observation has a surprising cause", "confidence": 0.65, "basis": "inferred"}, "story": {"beats": ["question", "demonstration", "answer"], "retention": ["reveal at 10 seconds"], "ending": "return to waterline", "cta": null}, "visual": {"style": "flat_cartoon", "palette": ["#E6F5FF", "#183642"], "type": "bold sans", "layout": "centered diagram"}, "editing": {"shots": 1, "pace": "continuous reveal", "transitions": ["scale"]}, "audio": {"voice": null, "music": null, "effects": [], "rhythm_bpm": null}, "captions": {"placement": "lower safe area", "emphasis": "key noun", "animation": "word highlight"}, "production": {"assets": ["original vector diagram"], "complexity": "low", "fit": "flat_cartoon"}, "originality": {"reuse": ["question then reveal"], "replace": ["script", "art", "audio"]}, "scenes": [{"id": "s1", "start_ms": 0, "end_ms": 2000, "purpose": "show density", "transcript": null, "visual": "cube floats", "background": "plain", "objects": ["cube", "glass"], "characters": [], "motion": "slow rise", "camera": "fixed", "captions": "highlight density", "audio_cues_ms": [], "transition": "loop", "rule": "reveal cause after effect", "evidence": ["frame1"]}], "evidence": [{"id": "frame1", "at_ms": 1000, "kind": "frame", "basis": "measured"}], "unknown": ["voice", "music", "rhythm_bpm", "transcript", "cta", "statement"]}', true);
    }
}
