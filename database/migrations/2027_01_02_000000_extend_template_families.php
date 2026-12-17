<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

/**
 * PLAN2-11/12: template families gain lock version, archive and revocation timestamps, the source
 * they derive from and duplication lineage; reference template versions record how they were made
 * (analysis, restore, duplicate, refinement) and from which revision; template specs record their
 * schema. template_operations keeps Idempotency-Key results for restore and duplicate.
 * Additive only. Families are backfilled before anything reads the new columns.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::table('template_families', function (Blueprint $t) {
            $t->uuid('source_id')->nullable();
            $t->unsignedInteger('lock_version')->default(1);
            $t->timestamp('archived_at')->nullable();
            $t->timestamp('revoked_at')->nullable();
            $t->uuid('duplicated_from_id')->nullable();
            $t->index(['brand_id', 'source_id']);
        });
        Schema::table('reference_templates', function (Blueprint $t) {
            $t->string('origin', 16)->default('analysis');
            $t->uuid('based_on_id')->nullable();
            $t->unique(['brand_id', 'family_id', 'version'], 'template_version_scope');
        });
        Schema::table('template_specs', function (Blueprint $t) {
            $t->string('schema', 16)->nullable();
        });
        Schema::create('template_operations', function (Blueprint $t) {
            $t->uuid('id')->primary();
            $t->uuid('workspace_id');
            $t->uuid('brand_id');
            $t->foreign(['workspace_id', 'brand_id'])->references(['workspace_id', 'id'])->on('brands');
            $t->foreignId('user_id')->constrained();
            $t->string('operation', 16);
            $t->char('request_key', 64);
            $t->char('digest', 64);
            $t->uuid('family_id');
            $t->uuid('result_id');
            $t->timestamp('created_at');
            $t->unique(['brand_id', 'request_key'], 'template_operation_key');
        });

        // Backfill: each family takes the source of its working revision; a revoked working revision revokes the family.
        DB::table('template_families')->orderBy('id')->chunk(100, function ($families) {
            foreach ($families as $family) {
                $working = DB::table('reference_templates')->find($family->working_id);
                DB::table('template_families')->where('id', $family->id)->update([
                    'source_id' => $working?->source_id,
                    'revoked_at' => $working?->revoked_at,
                    'archived_at' => $family->stage === 'archived' && ! $working?->revoked_at ? $family->updated_at : null,
                ]);
            }
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('template_operations');
        Schema::table('template_specs', fn (Blueprint $t) => $t->dropColumn('schema'));
        Schema::table('reference_templates', function (Blueprint $t) {
            $t->dropUnique('template_version_scope');
            $t->dropColumn(['origin', 'based_on_id']);
        });
        Schema::table('template_families', function (Blueprint $t) {
            $t->dropIndex(['brand_id', 'source_id']);
            $t->dropColumn(['source_id', 'lock_version', 'archived_at', 'revoked_at', 'duplicated_from_id']);
        });
    }
};
