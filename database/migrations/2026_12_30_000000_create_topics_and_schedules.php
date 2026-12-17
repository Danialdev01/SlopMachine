<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('topic_sources', function (Blueprint $t) {
            $t->uuid('id')->primary();
            $t->uuid('workspace_id');
            $t->uuid('brand_id');
            $t->foreign(['workspace_id', 'brand_id'])->references(['workspace_id', 'id'])->on('brands');
            $t->string('kind', 16); // owner, ai, news, rss, website, analytics
            $t->string('title');
            $t->string('url', 2048)->nullable();
            $t->string('host')->nullable();
            $t->unsignedInteger('freshness_hours')->default(72);
            $t->timestamps();
            $t->index(['brand_id', 'kind']);
        });

        Schema::create('topic_candidates', function (Blueprint $t) {
            $t->uuid('id')->primary();
            $t->uuid('workspace_id');
            $t->uuid('brand_id');
            $t->foreign(['workspace_id', 'brand_id'])->references(['workspace_id', 'id'])->on('brands');
            $t->foreignUuid('source_id')->nullable()->constrained('topic_sources')->nullOnDelete();
            $t->string('kind', 16);
            $t->string('title', 200);
            $t->char('hash', 64);
            $t->string('language', 8);
            $t->json('citations');
            $t->json('claims');
            $t->boolean('flagged')->default(false);
            $t->boolean('unresolved')->default(false);
            $t->timestamp('retrieved_at');
            $t->timestamp('published_at')->nullable();
            $t->timestamp('expires_at')->nullable();
            $t->unsignedInteger('queue_position')->nullable();
            $t->json('score')->nullable();
            $t->unsignedInteger('total')->default(0);
            $t->string('state', 16)->default('available');
            $t->uuid('reserved_for')->nullable();
            $t->timestamp('reserved_at')->nullable();
            $t->timestamp('consumed_at')->nullable();
            $t->timestamps();
            $t->unique(['brand_id', 'hash']);
            $t->index(['brand_id', 'state', 'total']);
        });

        Schema::create('template_schedules', function (Blueprint $t) {
            $t->uuid('id')->primary();
            $t->uuid('workspace_id');
            $t->uuid('brand_id');
            $t->foreign(['workspace_id', 'brand_id'])->references(['workspace_id', 'id'])->on('brands');
            $t->foreignUuid('revision_id')->constrained('reference_templates');
            $t->foreignId('user_id')->constrained();
            $t->string('name', 120);
            $t->string('timezone', 64);
            $t->string('generate_at', 5);
            $t->json('publish_slots');
            $t->json('weekdays');
            $t->unsignedTinyInteger('daily_count');
            $t->json('topic_policy');
            $t->string('mode', 16); // draft, review, automatic
            $t->unsignedBigInteger('budget_minor')->default(0);
            $t->char('currency', 3)->default('MYR');
            $t->string('state', 16)->default('active');
            $t->string('pause_reason')->nullable();
            $t->unsignedInteger('version')->default(1);
            $t->timestamps();
            $t->index(['brand_id', 'state']);
        });

        Schema::create('schedule_targets', function (Blueprint $t) {
            $t->uuid('id')->primary();
            $t->foreignUuid('schedule_id')->constrained('template_schedules')->cascadeOnDelete();
            $t->uuid('account_id')->nullable();
            $t->foreign('account_id')->references('id')->on('social_accounts');
            $t->uuid('profile_id')->nullable();
            $t->foreign('profile_id')->references('id')->on('studio_connections');
            $t->string('platform', 32);
            $t->timestamps();
            $t->unique(['schedule_id', 'account_id']);
            $t->unique(['schedule_id', 'profile_id']);
        });

        Schema::create('schedule_occurrences', function (Blueprint $t) {
            $t->uuid('id')->primary();
            $t->uuid('workspace_id');
            $t->uuid('brand_id');
            $t->foreignUuid('schedule_id')->constrained('template_schedules');
            $t->unsignedTinyInteger('slot');
            $t->date('local_date');
            $t->timestamp('due_at');
            $t->timestamp('publish_at');
            $t->json('snapshot');
            $t->uuid('topic_id')->nullable();
            $t->foreign('topic_id')->references('id')->on('topic_candidates')->nullOnDelete();
            $t->uuid('project_id')->nullable();
            $t->string('state', 16)->default('pending');
            $t->string('reason')->nullable();
            $t->string('notice')->nullable();
            $t->uuid('claim')->nullable();
            $t->unsignedInteger('version')->default(1);
            $t->timestamps();
            $t->unique(['schedule_id', 'publish_at', 'slot']);
            $t->index(['state', 'due_at']);
        });

        Schema::create('occurrence_deliveries', function (Blueprint $t) {
            $t->uuid('id')->primary();
            $t->foreignUuid('occurrence_id')->constrained('schedule_occurrences')->cascadeOnDelete();
            $t->foreignUuid('target_id')->constrained('schedule_targets');
            $t->string('channel', 16); // api or export
            $t->string('state', 24);
            $t->string('reason')->nullable();
            $t->uuid('publication_id')->nullable();
            $t->timestamps();
            $t->unique(['occurrence_id', 'target_id']);
        });
    }

    public function down(): void
    {
        foreach (['occurrence_deliveries', 'schedule_occurrences', 'schedule_targets', 'template_schedules', 'topic_candidates', 'topic_sources'] as $table) {
            Schema::dropIfExists($table);
        }
    }
};
