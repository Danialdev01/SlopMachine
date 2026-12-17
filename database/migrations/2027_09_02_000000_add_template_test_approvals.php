<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * PLAN2-31. A review is either a release (the revision became the active one) or a test approval:
 * the same full-sample, originality and rights checks for an experiment arm, without moving the
 * family pointer. A template recommendation links to the Learning experiment that tests it.
 * Additive only.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::table('template_reviews', function (Blueprint $t) {
            $t->string('purpose', 8)->default('release');
        });
        Schema::table('template_recommendations', function (Blueprint $t) {
            $t->uuid('experiment_id')->nullable()->index();
        });
    }

    public function down(): void
    {
        Schema::table('template_recommendations', function (Blueprint $t) {
            $t->dropIndex(['experiment_id']);
            $t->dropColumn('experiment_id');
        });
        Schema::table('template_reviews', fn (Blueprint $t) => $t->dropColumn('purpose'));
    }
};
