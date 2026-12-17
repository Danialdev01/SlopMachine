<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('drafts', function (Blueprint $table) {
            $table->uuid('workspace_id')->nullable();
            $table->uuid('brand_id')->nullable();
            $table->timestamp('updated_at')->nullable();
            $table->timestamp('archived_at')->nullable();
            $table->unsignedInteger('revision')->default(1);
            $table->foreign(['workspace_id', 'brand_id'])->references(['workspace_id', 'id'])->on('brands');
            $table->index(['workspace_id', 'brand_id', 'archived_at', 'id']);
        });
        Schema::create('draft_claims', function (Blueprint $table) {
            $table->uuid('id')->primary();
            $table->uuid('studio_id')->index();
            $table->timestamp('expires_at');
        });
        Schema::create('studio_events', function (Blueprint $table) {
            $table->id();
            $table->uuid('trace_id')->index();
            $table->unsignedBigInteger('user_id');
            $table->uuid('workspace_id')->nullable();
            $table->uuid('brand_id')->nullable();
            $table->string('action');
            $table->string('target')->nullable();
            $table->integer('revision')->nullable();
            $table->integer('affected')->default(1);
            $table->string('result')->default('success');
            $table->timestamp('created_at')->useCurrent();
        });
    }

    public function down(): void
    {
        throw new RuntimeException('Ownership is persistent. Restore a private snapshot in isolation and reconcile later writes before cutover.');
    }
};
