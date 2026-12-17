<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('content_ideas', function (Blueprint $t) {
            $t->uuid('id')->primary();
            $t->uuid('workspace_id');
            $t->uuid('brand_id');
            $t->foreign(['workspace_id', 'brand_id'])->references(['workspace_id', 'id'])->on('brands');
            // Drafts can be hard deleted. Keep the source identity and text independently.
            $t->unsignedBigInteger('source_draft_id');
            $t->unsignedInteger('source_revision');
            $t->text('premise');
            $t->timestamps();
            $t->unique(['workspace_id', 'brand_id', 'source_draft_id', 'source_revision'], 'idea_source');
            $t->unique(['workspace_id', 'brand_id', 'id'], 'idea_scope');
        });

        Schema::create('content_projects', function (Blueprint $t) {
            $t->uuid('id')->primary();
            $t->uuid('workspace_id');
            $t->uuid('brand_id');
            $t->uuid('idea_id')->unique();
            $t->foreign(['workspace_id', 'brand_id', 'idea_id'], 'project_idea')->references(['workspace_id', 'brand_id', 'id'])->on('content_ideas');
            $t->unsignedInteger('revision')->default(1);
            $t->string('template');
            $t->unsignedInteger('template_version');
            $t->string('audience');
            $t->string('locale');
            $t->string('timezone');
            $t->unsignedInteger('brand_revision');
            $t->unsignedInteger('duration_ms');
            $t->string('aspect_ratio');
            $t->string('audio');
            $t->unsignedBigInteger('budget_limit_minor');
            $t->timestamps();
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('content_projects');
        Schema::dropIfExists('content_ideas');
    }
};
