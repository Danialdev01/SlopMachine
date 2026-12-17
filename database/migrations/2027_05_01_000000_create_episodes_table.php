<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    /**
     * Run the migrations.
     */
    public function up(): void
    {
        Schema::create('episodes', function (Blueprint $table) {
            $table->uuid('id')->primary();
            $table->uuid('workspace_id');
            $table->uuid('brand_id');
            $table->foreign(['workspace_id', 'brand_id'])->references(['workspace_id', 'id'])->on('brands');
            $table->foreignUuid('occurrence_id')->unique()->constrained('schedule_occurrences');
            $table->foreignUuid('topic_id')->unique()->constrained('topic_candidates');
            $table->foreignUuid('project_id')->unique()->constrained('content_projects');
            $table->uuid('family_id')->index();
            $table->uuid('revision_id')->index();
            $table->uuid('master_id')->nullable()->unique();
            $table->uuid('cover_id')->nullable();
            $table->char('master_digest', 64)->nullable();
            $table->string('language', 8);
            $table->string('style', 32);
            $table->string('state', 16);
            foreach (['script', 'review', 'metadata', 'qa'] as $key) {
                $table->json($key);
            }
            $table->timestamps();
        });
    }

    /**
     * Reverse the migrations.
     */
    public function down(): void
    {
        Schema::dropIfExists('episodes');
    }
};
