<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        // Deleted with its source: revocation and expiry remove derived evidence.
        Schema::create('reference_analyses', function (Blueprint $t) {
            $t->uuid('id')->primary();
            $t->uuid('workspace_id');
            $t->uuid('brand_id');
            $t->foreign(['workspace_id', 'brand_id'])->references(['workspace_id', 'id'])->on('brands');
            $t->uuid('source_id');
            $t->foreign('source_id')->references('id')->on('research_sources')->cascadeOnDelete();
            $t->unsignedInteger('version');
            $t->string('basis');
            $t->json('observed');
            $t->json('inferred');
            $t->json('texts');
            $t->json('narrative');
            $t->foreignId('user_id')->constrained();
            $t->timestamps();
            $t->unique(['source_id', 'version']);
        });

        // Templates keep the source ID for audit after revocation, but lose the analysis and any reuse.
        Schema::create('reference_templates', function (Blueprint $t) {
            $t->uuid('id')->primary();
            $t->uuid('workspace_id');
            $t->uuid('brand_id');
            $t->foreign(['workspace_id', 'brand_id'])->references(['workspace_id', 'id'])->on('brands');
            $t->uuid('family_id');
            $t->unsignedInteger('version');
            $t->uuid('source_id');
            $t->uuid('analysis_id')->nullable();
            $t->foreign('analysis_id')->references('id')->on('reference_analyses')->nullOnDelete();
            $t->string('format');
            $t->string('platform');
            $t->text('hook');
            $t->json('beats');
            $t->json('parameters');
            $t->json('exclusions');
            $t->string('audience');
            $t->json('premises');
            $t->json('originality');
            $t->string('status');
            $t->json('review')->nullable();
            $t->json('launches');
            $t->foreignId('user_id')->constrained();
            $t->timestamp('revoked_at')->nullable();
            $t->timestamps();
            $t->unique(['family_id', 'version']);
            $t->index(['brand_id', 'status']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('reference_templates');
        Schema::dropIfExists('reference_analyses');
    }
};
