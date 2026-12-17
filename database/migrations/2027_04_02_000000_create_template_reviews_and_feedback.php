<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('template_reviews', function (Blueprint $table) {
            $table->uuid('id')->primary();
            $table->uuid('workspace_id');
            $table->uuid('brand_id');
            $table->foreignId('user_id')->constrained();
            $table->uuid('revision_id')->unique();
            $table->uuid('job_id');
            $table->char('revision_digest', 64);
            $table->char('sample_digest', 64);
            $table->json('rights');
            $table->json('qa');
            $table->uuid('previous_cover')->nullable();
            $table->timestamp('created_at');
        });
        Schema::create('template_sample_feedback', function (Blueprint $table) {
            $table->uuid('id')->primary();
            $table->uuid('brand_id');
            $table->foreignId('user_id')->constrained();
            $table->uuid('job_id')->index();
            $table->string('message', 500);
            $table->timestamp('created_at');
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('template_sample_feedback');
        Schema::dropIfExists('template_reviews');
    }
};
