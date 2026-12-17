<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * PLAN2-22/23: topic discovery runs, source status, hold reasons, score inputs and per-occurrence
 * reservations. Additive only. The unique reserved_for index makes "one candidate per occurrence"
 * a database rule; the conditional available → reserved update makes "one occurrence per candidate" one.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::table('topic_sources', function (Blueprint $t) {
            $t->string('language', 8)->nullable();
            $t->string('state', 16)->default('active'); // active, paused
            $t->timestamp('last_fetched_at')->nullable();
            $t->string('last_status', 16)->nullable(); // succeeded, blocked, disabled, failed
            $t->string('last_error', 300)->nullable();
        });

        Schema::table('topic_candidates', function (Blueprint $t) {
            // Optional family pin: null means any template family of the brand may use the topic.
            $t->foreignUuid('family_id')->nullable()->constrained('template_families')->nullOnDelete();
            $t->string('summary', 500)->nullable();
            $t->string('hold_reason', 200)->nullable();
            $t->boolean('simulated')->default(false);
            $t->unsignedInteger('merged_count')->default(0);
            $t->uuid('scored_revision_id')->nullable();
            $t->timestamp('scored_at')->nullable();
            $t->json('selection')->nullable();
            $t->unsignedInteger('release_count')->default(0);
            $t->string('release_reason', 200)->nullable();
            $t->unique('reserved_for', 'topic_reservation_slot');
            $t->index(['brand_id', 'state', 'queue_position'], 'topic_queue_order');
        });

        Schema::create('topic_runs', function (Blueprint $t) {
            $t->uuid('id')->primary();
            $t->uuid('workspace_id');
            $t->uuid('brand_id');
            $t->foreign(['workspace_id', 'brand_id'])->references(['workspace_id', 'id'])->on('brands');
            $t->foreignId('user_id')->nullable()->constrained();
            $t->foreignUuid('source_id')->nullable()->constrained('topic_sources')->nullOnDelete();
            $t->string('kind', 16); // fetch, suggest, analytics
            $t->string('language', 8)->default('en');
            $t->char('request_key', 64);
            $t->char('digest', 64);
            $t->string('state', 16); // queued, running, succeeded, blocked, failed
            $t->json('result')->nullable();
            $t->string('error', 300)->nullable();
            $t->unsignedInteger('attempts')->default(0);
            $t->timestamps();
            $t->unique(['brand_id', 'request_key'], 'topic_run_key');
            $t->index(['brand_id', 'created_at']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('topic_runs');
        Schema::table('topic_candidates', function (Blueprint $t) {
            $t->dropUnique('topic_reservation_slot');
            $t->dropIndex('topic_queue_order');
            $t->dropConstrainedForeignId('family_id');
            $t->dropColumn(['summary', 'hold_reason', 'simulated', 'merged_count', 'scored_revision_id', 'scored_at', 'selection', 'release_count', 'release_reason']);
        });
        Schema::table('topic_sources', function (Blueprint $t) {
            $t->dropColumn(['language', 'state', 'last_fetched_at', 'last_status', 'last_error']);
        });
    }
};
