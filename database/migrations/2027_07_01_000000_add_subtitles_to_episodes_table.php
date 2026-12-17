<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('episodes', function (Blueprint $table) {
            // Private WebVTT plan asset written from the narration cue track.
            $table->uuid('subtitle_id')->nullable();
            $table->char('subtitle_digest', 64)->nullable();
        });
    }

    public function down(): void
    {
        Schema::table('episodes', function (Blueprint $table) {
            $table->dropColumn(['subtitle_id', 'subtitle_digest']);
        });
    }
};
