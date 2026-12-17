<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('drafts', function (Blueprint $table) {
            $table->id();
            $table->uuid('studio_id');
            $table->string('title', 100);
            $table->string('format', 50);
            $table->string('platform', 50);
            $table->timestamp('created_at')->useCurrent();
            $table->index(['studio_id', 'id']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('drafts');
    }
};
