<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        // Failed sign-ins have no authenticated actor.
        Schema::table('studio_events', function (Blueprint $table) {
            $table->unsignedBigInteger('user_id')->nullable()->change();
            $table->index(['workspace_id', 'created_at']);
        });
        Schema::table('workflow_probes', function (Blueprint $table) {
            $table->uuid('trace_id')->nullable();
        });
    }

    public function down(): void
    {
        Schema::table('workflow_probes', fn (Blueprint $table) => $table->dropColumn('trace_id'));
        Schema::table('studio_events', fn (Blueprint $table) => $table->dropIndex(['workspace_id', 'created_at']));
    }
};
