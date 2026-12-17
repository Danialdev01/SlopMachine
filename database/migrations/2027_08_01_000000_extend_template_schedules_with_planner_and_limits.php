<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    /** Planner choice and a weekly release ceiling for template schedules (PLAN2-25). */
    public function up(): void
    {
        Schema::table('template_schedules', function (Blueprint $table) {
            $table->string('planner_kind', 32)->default('local_script');
            $table->uuid('planner_profile_id')->nullable();
            $table->unsignedTinyInteger('weekly_count')->nullable();
        });
    }

    public function down(): void
    {
        Schema::table('template_schedules', function (Blueprint $table) {
            $table->dropColumn(['planner_kind', 'planner_profile_id', 'weekly_count']);
        });
    }
};
