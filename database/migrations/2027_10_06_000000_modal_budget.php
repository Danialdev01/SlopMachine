<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('modal_budget_lock', function (Blueprint $table) {
            $table->integer('id')->primary();
        });
        DB::table('modal_budget_lock')->insert(['id' => 1]);
        Schema::table('service_usage', function (Blueprint $table) {
            $table->string('hardware', 8)->nullable();
            $table->string('workload', 64)->nullable();
            $table->integer('rate_micro')->nullable();
            $table->bigInteger('reserved_micro')->nullable();
            $table->bigInteger('used_micro')->nullable();
            $table->integer('elapsed_ms')->nullable();
        });
        // Legacy Modal jobs were CPU only. Conservatively price at the film rate.
        DB::table('service_usage')->where('service', 'modal')->update([
            'hardware' => 'cpu', 'rate_micro' => 141, 'reserved_micro' => DB::raw('reserved * 141'), 'used_micro' => DB::raw('used * 141'),
        ]);
    }

    public function down(): void
    {
        Schema::table('service_usage', fn (Blueprint $table) => $table->dropColumn(['hardware', 'workload', 'rate_micro', 'reserved_micro', 'used_micro', 'elapsed_ms']));
        Schema::drop('modal_budget_lock');
    }
};
