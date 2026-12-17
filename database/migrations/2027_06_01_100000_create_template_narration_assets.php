<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * PLAN2-14: per-scene narration produced by a template test render, kept privately per brand so a
 * later test whose scene has the same build, voice, language, text and frame length reuses it
 * instead of synthesizing again. The key binds those inputs; sha256 binds the stored PCM bytes.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::create('template_narration_assets', function (Blueprint $t) {
            $t->uuid('id')->primary();
            $t->uuid('workspace_id');
            $t->uuid('brand_id');
            $t->foreign(['workspace_id', 'brand_id'])->references(['workspace_id', 'id'])->on('brands');
            $t->char('narration_key', 64);
            $t->char('sha256', 64);
            $t->unsignedInteger('bytes');
            $t->uuid('job_id');
            $t->timestamp('created_at');
            $t->unique(['brand_id', 'narration_key'], 'template_narration_key');
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('template_narration_assets');
    }
};
