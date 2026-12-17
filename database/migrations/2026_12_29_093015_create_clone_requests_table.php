<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('clone_requests', function (Blueprint $t) {
            $t->uuid('id')->primary();
            $t->uuid('workspace_id');
            $t->uuid('brand_id');
            $t->unsignedBigInteger('user_id');
            $t->string('request_key', 128);
            $t->string('digest', 64);
            $t->unique(['brand_id', 'user_id', 'request_key'], 'clone_intent');
            $t->foreignUuid('source_id')->nullable()->constrained('research_sources')->cascadeOnDelete();
            $t->uuid('revision_id')->nullable();
            $t->json('intent');
            $t->json('evidence')->nullable();
            $t->string('state');
            $t->string('stage');
            $t->unsignedInteger('attempt');
            $t->string('error')->nullable();
            $t->timestamp('cancelled_at')->nullable();
            $t->timestamp('next_attempt_at')->nullable();
            $t->index(['state', 'next_attempt_at']);
            $t->timestamps();
        });
        Schema::create('clone_attempts', function (Blueprint $t) {
            $t->foreignUuid('request_id')->constrained('clone_requests')->cascadeOnDelete();
            $t->unsignedInteger('attempt');
            $t->primary(['request_id', 'attempt']);
            $t->string('state');
            $t->timestamps();
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('clone_attempts');
        Schema::dropIfExists('clone_requests');
    }
};
