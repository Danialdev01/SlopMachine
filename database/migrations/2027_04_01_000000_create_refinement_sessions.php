<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * PLAN2-13: template refinement. A session is opened on a family the first time the owner proposes
 * a change; each turn records the owner's chat message or direct edit, the canonical allowlisted
 * patch it became, the field and scene diff, and the revision appended when it was accepted.
 * Unique (session, client_turn_id) makes a resubmitted turn converge. Samples arrive with PLAN2-14.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::create('refinement_sessions', function (Blueprint $t) {
            $t->uuid('id')->primary();
            $t->uuid('workspace_id');
            $t->uuid('brand_id');
            $t->foreign(['workspace_id', 'brand_id'])->references(['workspace_id', 'id'])->on('brands');
            $t->foreignUuid('family_id')->constrained('template_families');
            $t->foreignId('user_id')->constrained();
            // The revision the session started from and the latest one it produced.
            $t->uuid('opened_on_id');
            $t->uuid('base_id');
            $t->string('state', 12)->default('open');
            $t->timestamps();
            $t->index(['brand_id', 'family_id', 'state']);
        });
        Schema::create('refinement_turns', function (Blueprint $t) {
            $t->uuid('id')->primary();
            $t->uuid('workspace_id');
            $t->uuid('brand_id');
            $t->foreign(['workspace_id', 'brand_id'])->references(['workspace_id', 'id'])->on('brands');
            $t->foreignUuid('session_id')->constrained('refinement_sessions');
            $t->uuid('client_turn_id');
            $t->foreignId('user_id')->constrained();
            $t->string('kind', 8);
            $t->string('planner', 20)->nullable();
            $t->text('message')->nullable();
            $t->uuid('base_id');
            $t->char('base_digest', 64);
            $t->char('request_digest', 64);
            $t->json('patch');
            $t->char('patch_digest', 64);
            $t->char('spec_digest', 64);
            $t->json('changes');
            $t->json('scenes');
            $t->json('notes');
            $t->string('state', 12)->default('proposed');
            $t->uuid('accepted_revision_id')->nullable();
            $t->timestamp('settled_at')->nullable();
            $t->timestamps();
            $t->unique(['session_id', 'client_turn_id'], 'refinement_turn_client');
            $t->index(['brand_id', 'state']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('refinement_turns');
        Schema::dropIfExists('refinement_sessions');
    }
};
