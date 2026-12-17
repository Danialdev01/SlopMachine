<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * Phase 7 learning. A hypothesis is registered and frozen before production; a change after
 * results is a new revision. Assignments keep their history. Recommendations cite evidence IDs
 * and a rollback target. Strategy versions are append-only; a restore writes a new version.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::create('experiments', function (Blueprint $t) {
            $t->uuid('id');
            $t->primary('id');
            $t->uuid('workspace_id');
            $t->uuid('brand_id');
            $t->foreign(['workspace_id', 'brand_id'])->references(['workspace_id', 'id'])->on('brands');
            $t->string('key');
            $t->unsignedInteger('revision');
            $t->uuid('supersedes_id')->nullable();
            $t->uuid('replicates_id')->nullable();
            $t->text('question');
            $t->json('variants');
            $t->string('primary_metric');
            $t->unsignedInteger('primary_version');
            $t->uuid('account_id');
            $t->foreign(['workspace_id', 'account_id'])->references(['workspace_id', 'id'])->on('social_accounts');
            $t->string('market');
            $t->unsignedInteger('duration_min_ms');
            $t->unsignedInteger('duration_max_ms');
            $t->json('matching');
            $t->unsignedInteger('observation_minutes');
            // Minimum worthwhile improvement in basis points of the primary rate.
            $t->integer('min_effect_bp');
            $t->unsignedBigInteger('cost_ceiling_minor');
            $t->char('currency', 3);
            $t->json('stop_rules');
            $t->date('decision_on');
            $t->string('seed', 64);
            $t->json('baseline');
            $t->string('frozen_digest', 64);
            // registered, superseded, stopped
            $t->string('state');
            $t->string('stop_reason')->nullable();
            $t->foreignId('user_id')->constrained();
            $t->uuid('trace_id');
            $t->timestamps();
            $t->unique(['workspace_id', 'brand_id', 'key', 'revision']);
            $t->unique(['workspace_id', 'id']);
        });

        Schema::create('experiment_assignments', function (Blueprint $t) {
            $t->uuid('id');
            $t->primary('id');
            $t->uuid('workspace_id');
            $t->uuid('brand_id');
            $t->foreign(['workspace_id', 'brand_id'])->references(['workspace_id', 'id'])->on('brands');
            $t->foreignUuid('experiment_id')->constrained();
            $t->foreignUuid('project_id')->constrained('content_projects');
            $t->unsignedInteger('pair');
            $t->string('variant', 1);
            // active or withdrawn. Rows are never deleted.
            $t->string('state');
            $t->string('reason')->nullable();
            $t->foreignId('user_id')->constrained();
            $t->uuid('trace_id');
            $t->timestamp('assigned_at');
            $t->timestamp('withdrawn_at')->nullable();
            $t->index(['experiment_id', 'state']);
            $t->index(['project_id', 'state']);
        });

        Schema::create('strategy_versions', function (Blueprint $t) {
            $t->uuid('id');
            $t->primary('id');
            $t->uuid('workspace_id');
            $t->uuid('brand_id');
            $t->foreign(['workspace_id', 'brand_id'])->references(['workspace_id', 'id'])->on('brands');
            $t->unsignedInteger('version');
            $t->json('instructions');
            $t->uuid('recommendation_id')->nullable();
            $t->uuid('restored_from_id')->nullable();
            $t->string('note');
            $t->foreignId('user_id')->nullable()->constrained();
            $t->uuid('trace_id');
            $t->timestamp('created_at')->nullable();
            $t->unique(['workspace_id', 'brand_id', 'version']);
        });

        Schema::create('recommendations', function (Blueprint $t) {
            $t->uuid('id');
            $t->primary('id');
            $t->uuid('workspace_id');
            $t->uuid('brand_id');
            $t->foreign(['workspace_id', 'brand_id'])->references(['workspace_id', 'id'])->on('brands');
            $t->foreignUuid('experiment_id')->constrained();
            $t->json('evidence');
            $t->json('effect');
            $t->text('proposed_change');
            $t->string('audience');
            $t->text('alternative');
            $t->string('confidence');
            $t->date('review_on');
            $t->foreignUuid('rollback_version_id')->constrained('strategy_versions');
            // proposed, accepted, rejected, needs_evidence, invalidated
            $t->string('state');
            $t->string('decision_reason', 500)->nullable();
            $t->foreignId('decided_by')->nullable()->constrained('users');
            $t->timestamp('decided_at')->nullable();
            $t->uuid('strategy_version_id')->nullable();
            $t->foreignId('user_id')->constrained();
            $t->uuid('trace_id');
            $t->timestamps();
        });
    }

    public function down(): void
    {
        foreach (['recommendations', 'strategy_versions', 'experiment_assignments', 'experiments'] as $table) {
            Schema::dropIfExists($table);
        }
    }
};
