<?php

namespace Tests\Feature;

use App\Services\ReferenceAnalysis;
use App\Services\Research;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;

trait PlanFixture
{
    /** An approved template revision for the brand, built through the research flow. */
    protected function approvedRevision(object $brand, int $userId, string $language = 'ms'): array
    {
        $source = Research::record($brand, $userId, ['title' => 'Ice in water', 'platform' => 'YouTube', 'purpose' => 'analysis', 'method' => 'notes', 'notes' => 'A question and an experiment', 'provenance' => 'Owner tutorial', 'observed_on' => today()->toDateString(), 'expires_on' => today()->addMonth()->toDateString()]);
        $analysis = ReferenceAnalysis::analyze($brand, $userId, $source, ['narrative' => ['premise' => 'Why frozen water floats', 'character' => 'teacher', 'action' => 'drops ice', 'location' => 'kitchen', 'payoff' => 'ice floats']]);
        $revision = $this->postJson("/v1/analyses/$analysis/templates", ['brand_id' => $brand->id, 'hook' => 'Ask a surprising question', 'audience' => 'Curious adults', 'format' => 'AI Pet Comedy', 'platform' => 'YouTube', 'beats' => ['Question', 'Demonstrate', 'Answer'], 'parameters' => ['duration_ms' => [30000, 60000], 'shots' => [3, 6], 'hook_ms' => [200, 1600]]])->assertCreated()->json('id');
        $family = DB::table('reference_templates')->find($revision)->family_id;
        $spec = json_decode(DB::table('template_specs')->find($revision)->spec, true);
        $spec['language'] = $language;
        $spec['topic'] = ['include' => ['everyday science', 'water'], 'exclude' => ['celebrity gossip']];
        $json = json_encode($spec);
        DB::table('template_specs')->where('id', $revision)->update(['spec' => $json, 'digest' => hash('sha256', $json)]);
        DB::table('reference_templates')->where('id', $revision)->update(['status' => 'approved']);
        DB::table('template_families')->where('id', $family)->update(['approved_id' => $revision, 'stage' => 'ready']);

        return ['revision' => $revision, 'family' => $family, 'source' => $source, 'spec' => $spec];
    }

    protected function connectedAccount(object $brand, int $userId, string $platform = 'youtube', bool $active = true): string
    {
        $id = (string) Str::uuid();
        DB::table('social_accounts')->insert(['id' => $id, 'workspace_id' => $brand->workspace_id, 'brand_id' => $brand->id, 'platform' => $platform, 'external_id' => Str::random(12), 'title' => 'Sains MY', 'state' => $active ? 'connected' : 'disconnected', 'user_id' => $userId, 'created_at' => now(), 'updated_at' => now()]);
        DB::table('account_connections')->insert(['id' => (string) Str::uuid(), 'workspace_id' => $brand->workspace_id, 'brand_id' => $brand->id, 'account_id' => $id, 'platform' => $platform, 'state' => $active ? 'active' : 'revoked', 'channel_id' => Str::random(8), 'channel_title' => 'Sains MY', 'scopes' => '[]', 'key_version' => 1, 'user_id' => $userId, 'created_at' => now(), 'updated_at' => now()]);

        return $id;
    }

    protected function manualProfile(object $brand, string $platform): string
    {
        $id = (string) Str::uuid();
        DB::table('studio_connections')->insert(['id' => $id, 'brand_id' => $brand->id, 'platform' => $platform, 'label' => ucfirst($platform).' MY', 'created_at' => now(), 'updated_at' => now()]);

        return $id;
    }
}
