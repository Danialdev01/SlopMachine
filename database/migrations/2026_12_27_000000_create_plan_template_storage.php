<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('template_families', function (Blueprint $table) {
            $table->uuid('id')->primary();
            $table->uuid('workspace_id');
            $table->uuid('brand_id');
            $table->foreign(['workspace_id', 'brand_id'])->references(['workspace_id', 'id'])->on('brands');
            $table->string('name');
            $table->uuid('working_id');
            $table->uuid('approved_id')->nullable();
            $table->uuid('cover_id')->nullable();
            $table->string('stage')->default('not_refined');
            $table->timestamps();
            $table->index(['brand_id', 'stage']);
        });
        Schema::create('template_specs', function (Blueprint $table) {
            $table->uuid('id')->primary();
            $table->foreign('id')->references('id')->on('reference_templates')->cascadeOnDelete();
            $table->json('spec');
            $table->char('digest', 64);
            $table->timestamp('created_at');
        });
        Schema::create('plan_assets', function (Blueprint $table) {
            $table->uuid('id')->primary();
            $table->uuid('brand_id');
            $table->uuid('workspace_id');
            $table->foreign(['workspace_id', 'brand_id'])->references(['workspace_id', 'id'])->on('brands');
            $table->uuid('revision_id')->index();
            $table->foreign('revision_id')->references('id')->on('reference_templates');
            $table->string('mime');
            $table->char('digest', 64);
            $table->timestamp('created_at');
        });

        // Older research reviews did not include a complete production sample.
        DB::table('reference_templates as r')->join('research_sources as s', 's.id', '=', 'r.source_id')
            ->whereNull('r.revoked_at')->where('s.expires_on', '>', today()->toDateString())
            ->select('r.*')->orderBy('r.family_id')->orderBy('r.version')->chunk(100, function ($rows) {
                foreach ($rows as $r) {
                    $spec = json_encode(['name' => $r->hook, 'style' => 'faceless', 'language' => 'en', 'mode' => 'formula', 'audience' => $r->audience, 'hook' => $r->hook, 'beats' => json_decode($r->beats, true), 'parameters' => ['duration_ms' => [15000, 30000], 'shots' => [3, 8], 'hook_ms' => [0, 2000]]], JSON_THROW_ON_ERROR);
                    DB::table('template_specs')->insert(['id' => $r->id, 'spec' => $spec, 'digest' => hash('sha256', $spec), 'created_at' => $r->created_at]);
                    DB::table('template_families')->updateOrInsert(['id' => $r->family_id], ['workspace_id' => $r->workspace_id, 'brand_id' => $r->brand_id, 'name' => $r->hook, 'working_id' => $r->id, 'created_at' => $r->created_at, 'updated_at' => $r->updated_at]);
                }
            });
    }

    public function down(): void
    {
        Schema::dropIfExists('plan_assets');
        Schema::dropIfExists('template_specs');
        Schema::dropIfExists('template_families');
    }
};
