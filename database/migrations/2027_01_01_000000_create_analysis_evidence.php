<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * PLAN2-05 to 08. Additive only.
 * - reference_analyses gains the semantic analysis.v1 document and its schema, planner, model and prompt versions.
 * - analysis_evidence keeps each measured, imported or unavailable evidence item separately from interpretations,
 *   unique per (analysis, evidence key) and deleted with its analysis (and so with its source).
 * - clone_requests records the single permitted schema repair and a planner pause reset time when one is known.
 * - planner_probes keeps the last observed capability, sign-in and quota state per subscription profile.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::table('reference_analyses', function (Blueprint $t) {
            $t->string('schema_version', 20)->nullable();
            $t->string('evidence_version', 20)->nullable();
            $t->json('semantic')->nullable();
            $t->string('planner_kind', 20)->nullable();
            $t->string('model_version', 80)->nullable();
            $t->string('prompt_version', 40)->nullable();
            $t->timestamp('measured_at')->nullable();
        });

        Schema::create('analysis_evidence', function (Blueprint $t) {
            $t->uuid('id')->primary();
            $t->uuid('workspace_id');
            $t->uuid('brand_id');
            $t->foreign(['workspace_id', 'brand_id'])->references(['workspace_id', 'id'])->on('brands');
            $t->foreignUuid('analysis_id')->constrained('reference_analyses')->cascadeOnDelete();
            $t->string('evidence_key', 40);
            $t->string('kind', 20);
            $t->string('basis', 12);
            $t->unsignedInteger('start_ms')->nullable();
            $t->unsignedInteger('end_ms')->nullable();
            $t->decimal('confidence', 4, 3)->nullable();
            $t->string('engine', 40)->nullable();
            $t->string('artifact', 200)->nullable();
            $t->json('data')->nullable();
            $t->timestamp('created_at');
            $t->unique(['analysis_id', 'evidence_key']);
            $t->index(['brand_id', 'kind']);
        });

        Schema::table('clone_requests', function (Blueprint $t) {
            $t->unsignedTinyInteger('repairs')->default(0);
            $t->timestamp('resets_at')->nullable();
        });

        Schema::create('planner_probes', function (Blueprint $t) {
            $t->foreignUuid('connection_id')->primary()->constrained('studio_connections')->cascadeOnDelete();
            $t->uuid('workspace_id');
            $t->uuid('brand_id');
            $t->foreign(['workspace_id', 'brand_id'])->references(['workspace_id', 'id'])->on('brands');
            $t->string('status', 30);
            $t->json('capabilities');
            $t->string('version', 40)->nullable();
            $t->unsignedTinyInteger('used_percent')->nullable();
            $t->timestamp('reset_at')->nullable();
            $t->timestamp('checked_at');
            $t->timestamps();
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('planner_probes');
        Schema::table('clone_requests', function (Blueprint $t) {
            $t->dropColumn(['repairs', 'resets_at']);
        });
        Schema::dropIfExists('analysis_evidence');
        Schema::table('reference_analyses', function (Blueprint $t) {
            $t->dropColumn(['schema_version', 'evidence_version', 'semantic', 'planner_kind', 'model_version', 'prompt_version', 'measured_at']);
        });
    }
};
