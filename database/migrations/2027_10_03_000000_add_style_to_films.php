<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('films', function (Blueprint $t) {
            $t->string('style', 32)->nullable()->after('template'); // explainer-video style id; null is Auto
        });
    }

    public function down(): void
    {
        Schema::table('films', fn (Blueprint $t) => $t->dropColumn('style'));
    }
};
