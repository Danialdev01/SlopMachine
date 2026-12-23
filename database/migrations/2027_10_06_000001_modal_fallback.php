<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('service_usage', fn (Blueprint $table) => $table->string('fallback_reason', 100)->nullable());
    }

    public function down(): void
    {
        Schema::table('service_usage', fn (Blueprint $table) => $table->dropColumn('fallback_reason'));
    }
};
