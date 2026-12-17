<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * PLAN2-29..31. Delivery intents (occurrence_deliveries) keep the provider identity reported by a
 * signed callback; every callback event is recorded once so a duplicate or stale event changes
 * nothing. Simulated and real readiness are separate rows per platform. Delivery reports attribute
 * metrics to the intent, episode, topic, family and exact revision and keep the simulation flag and
 * observation age. Template recommendations cite report evidence and propose a new revision; their
 * experiment assignments pin future occurrences to an arm. Additive only.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::table('occurrence_deliveries', function (Blueprint $t) {
            $t->string('external_id')->nullable();
            $t->string('provider_state', 24)->nullable();
            $t->timestamp('provider_at')->nullable();
            $t->string('visibility', 16)->nullable();
        });

        Schema::create('delivery_callbacks', function (Blueprint $t) {
            $t->uuid('id')->primary();
            $t->uuid('workspace_id');
            $t->uuid('brand_id');
            $t->foreign(['workspace_id', 'brand_id'])->references(['workspace_id', 'id'])->on('brands');
            $t->foreignUuid('delivery_id')->constrained('occurrence_deliveries')->cascadeOnDelete();
            $t->string('event_id', 100);
            $t->char('digest', 64);
            $t->string('status', 24);
            // applied, duplicate, stale or held
            $t->string('outcome', 16);
            $t->timestamp('occurred_at');
            $t->timestamp('created_at');
            $t->unique(['delivery_id', 'event_id']);
        });

        Schema::create('delivery_readiness', function (Blueprint $t) {
            $t->uuid('id')->primary();
            $t->uuid('workspace_id');
            $t->uuid('brand_id');
            $t->foreign(['workspace_id', 'brand_id'])->references(['workspace_id', 'id'])->on('brands');
            $t->string('platform', 16);
            // simulated or real, never mixed
            $t->string('mode', 16);
            $t->string('state', 16);
            $t->string('reason', 300)->nullable();
            $t->string('evidence', 300)->nullable();
            $t->timestamp('checked_at');
            $t->unique(['brand_id', 'platform', 'mode']);
        });

        Schema::create('delivery_reports', function (Blueprint $t) {
            $t->uuid('id')->primary();
            $t->uuid('workspace_id');
            $t->uuid('brand_id');
            $t->foreign(['workspace_id', 'brand_id'])->references(['workspace_id', 'id'])->on('brands');
            $t->foreignUuid('delivery_id')->constrained('occurrence_deliveries');
            $t->foreignUuid('episode_id')->constrained('episodes');
            $t->uuid('occurrence_id');
            $t->uuid('family_id');
            $t->uuid('revision_id');
            $t->uuid('topic_id');
            $t->string('platform', 16);
            $t->uuid('account_id')->nullable();
            $t->uuid('profile_id')->nullable();
            // owner_reported or simulated
            $t->string('source', 16);
            $t->boolean('simulated');
            $t->string('provenance', 300);
            $t->timestamp('published_at');
            $t->timestamp('observed_at');
            $t->unsignedInteger('age_minutes');
            // Exact integers; null means unknown, never zero.
            $t->json('metrics');
            $t->char('currency', 3)->nullable();
            $t->bigInteger('cost_minor')->nullable();
            $t->bigInteger('revenue_minor')->nullable();
            $t->char('payload_digest', 64);
            $t->foreignId('user_id')->nullable()->constrained();
            $t->uuid('trace_id');
            $t->timestamp('created_at');
            $t->unique(['delivery_id', 'source', 'payload_digest']);
            $t->index(['brand_id', 'revision_id']);
            $t->index(['brand_id', 'topic_id']);
        });

        Schema::create('template_recommendations', function (Blueprint $t) {
            $t->uuid('id')->primary();
            $t->uuid('workspace_id');
            $t->uuid('brand_id');
            $t->foreign(['workspace_id', 'brand_id'])->references(['workspace_id', 'id'])->on('brands');
            $t->uuid('family_id');
            $t->foreignUuid('base_revision_id')->constrained('reference_templates');
            $t->string('dimension', 16);
            $t->string('metric', 32);
            $t->json('change');
            $t->string('rationale', 500);
            $t->json('evidence');
            $t->unsignedInteger('sample_size');
            // proposed, accepted, rejected or rolled_back
            $t->string('state', 16);
            $t->uuid('candidate_revision_id')->nullable();
            $t->uuid('rollback_revision_id')->nullable();
            $t->char('seed', 32);
            $t->string('decision_reason', 500)->nullable();
            $t->foreignId('decided_by')->nullable()->constrained('users');
            $t->timestamp('decided_at')->nullable();
            $t->foreignId('user_id')->constrained();
            $t->uuid('trace_id');
            $t->timestamps();
            $t->index(['brand_id', 'family_id', 'state']);
        });

        Schema::create('template_experiment_assignments', function (Blueprint $t) {
            $t->uuid('id')->primary();
            $t->uuid('workspace_id');
            $t->uuid('brand_id');
            $t->foreign(['workspace_id', 'brand_id'])->references(['workspace_id', 'id'])->on('brands');
            $t->foreignUuid('recommendation_id')->constrained('template_recommendations');
            $t->foreignUuid('occurrence_id')->constrained('schedule_occurrences');
            $t->unsignedInteger('pair');
            $t->char('arm', 1);
            $t->uuid('revision_id');
            $t->string('state', 16);
            $t->string('reason')->nullable();
            $t->timestamp('assigned_at');
            $t->timestamp('withdrawn_at')->nullable();
            $t->unique(['recommendation_id', 'occurrence_id']);
        });
    }

    public function down(): void
    {
        foreach (['template_experiment_assignments', 'template_recommendations', 'delivery_reports', 'delivery_readiness', 'delivery_callbacks'] as $table) {
            Schema::dropIfExists($table);
        }
        Schema::table('occurrence_deliveries', function (Blueprint $t) {
            $t->dropColumn(['external_id', 'provider_state', 'provider_at', 'visibility']);
        });
    }
};
