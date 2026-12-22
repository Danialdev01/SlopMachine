<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('films', function (Blueprint $t) {
            $t->json('scene')->nullable()->after('style'); // {code, version, style}: the AI's module for the explainer template
        });
    }

    public function down(): void
    {
        Schema::table('films', fn (Blueprint $t) => $t->dropColumn('scene'));
    }
};
