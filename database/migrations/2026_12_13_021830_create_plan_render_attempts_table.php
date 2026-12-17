<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('plan_render_attempts', function (Blueprint $table) {
            $table->uuid('id')->primary();
            $table->uuid('workspace_id');
            $table->uuid('brand_id');
            $table->uuid('revision_id');
            $table->char('request_key', 64);
            $table->unique(['brand_id', 'request_key']);
            $table->string('scope', 12);
            $table->string('state', 16);
            $table->json('manifest');
            $table->uuid('fence');
            $table->timestamp('lease_until')->nullable();
            $table->uuid('asset_id')->nullable();
            $table->uuid('cover_id')->nullable();
            $table->string('error')->nullable();
            $table->json('report')->nullable();
            $table->timestamps();
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('plan_render_attempts');
    }
};
