<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('spend_authorizations', fn (Blueprint $t) => $t->char('job_digest', 64)->nullable());
        Schema::table('occurrence_deliveries', function (Blueprint $t) {
            $t->char('approval_digest', 64)->nullable();
            $t->timestamp('approved_at')->nullable();
            $t->string('receipt')->nullable()->unique();
            $t->boolean('simulated')->default(false);
        });
    }

    public function down(): void
    {
        Schema::table('occurrence_deliveries', function (Blueprint $t) {
            $t->dropUnique(['receipt']);
            $t->dropColumn(['approval_digest', 'approved_at', 'receipt', 'simulated']);
        });
        Schema::table('spend_authorizations', fn (Blueprint $t) => $t->dropColumn('job_digest'));
    }
};
