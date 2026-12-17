<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    /** Failure notification settings per schedule and the reason text behind activity feed entries. */
    public function up(): void
    {
        Schema::table('template_schedules', function (Blueprint $table) {
            $table->json('notifications')->nullable();
        });
        Schema::table('studio_events', function (Blueprint $table) {
            $table->string('detail', 500)->nullable();
            $table->char('dedupe_key', 64)->nullable()->unique();
        });
    }

    public function down(): void
    {
        Schema::table('studio_events', function (Blueprint $table) {
            $table->dropUnique(['dedupe_key']);
            $table->dropColumn(['detail', 'dedupe_key']);
        });
        Schema::table('template_schedules', function (Blueprint $table) {
            $table->dropColumn('notifications');
        });
    }
};
