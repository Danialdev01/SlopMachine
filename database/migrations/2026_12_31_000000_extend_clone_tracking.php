<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

/**
 * PLAN2-03/04. Rights records, source digests, typed clone intent columns and attempt leases.
 * Additive: existing rows are backfilled from their stored JSON. A clone request survives source
 * deletion (revocation or expiry) so its audit history remains; the source reference becomes null.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::table('research_sources', function (Blueprint $t) {
            $t->string('digest', 64)->nullable();
            $t->index(['brand_id', 'digest']);
        });
        DB::table('research_sources')->whereNotNull('media')->orderBy('id')->each(function ($row) {
            $digest = json_decode($row->media, true)['digest'] ?? null;
            if (is_string($digest) && preg_match('/^[a-f0-9]{64}$/D', $digest)) {
                DB::table('research_sources')->where('id', $row->id)->update(['digest' => $digest]);
            }
        });

        // One rights record per clone request. Never inferred from a matching digest.
        Schema::create('source_permissions', function (Blueprint $t) {
            $t->uuid('id')->primary();
            $t->uuid('workspace_id');
            $t->uuid('brand_id');
            $t->foreign(['workspace_id', 'brand_id'])->references(['workspace_id', 'id'])->on('brands');
            $t->foreignId('user_id')->constrained();
            $t->foreignUuid('source_id')->nullable()->constrained('research_sources')->nullOnDelete();
            $t->string('basis', 20);
            $t->string('mode', 20);
            $t->json('uses');
            $t->string('evidence_ref', 400)->nullable();
            $t->boolean('allow_external_analysis')->default(false);
            $t->string('provenance', 500);
            $t->date('expires_on');
            $t->timestamp('revoked_at')->nullable();
            $t->timestamps();
            $t->index(['brand_id', 'expires_on']);
        });

        Schema::table('clone_requests', function (Blueprint $t) {
            $t->dropForeign(['source_id']);
        });
        Schema::table('clone_requests', function (Blueprint $t) {
            $t->foreign('source_id')->references('id')->on('research_sources')->nullOnDelete();
            $t->foreignUuid('permission_id')->nullable()->constrained('source_permissions')->nullOnDelete();
            $t->string('mode', 20)->default('formula');
            $t->string('style', 20)->default('auto');
            $t->string('language', 10)->default('auto');
            $t->string('planner_kind', 20)->default('manual');
            $t->uuid('planner_profile_id')->nullable();
            $t->string('platform', 20)->default('Other');
            $t->string('error_code', 40)->nullable();
            $t->index(['workspace_id', 'brand_id', 'created_at']);
        });
        DB::table('clone_requests')->orderBy('id')->each(function ($row) {
            $intent = json_decode($row->intent, true) ?: [];
            DB::table('clone_requests')->where('id', $row->id)->update([
                'mode' => $intent['mode'] ?? 'formula', 'style' => $intent['style'] ?? 'auto', 'language' => $intent['language'] ?? 'auto',
                'planner_kind' => $intent['planner']['kind'] ?? 'manual', 'planner_profile_id' => $intent['planner']['profile_id'] ?? null,
                'platform' => $intent['platform'] ?? 'Other',
            ]);
        });

        // A worker owns an attempt only while its lease is current. Only the current attempt and lease may write.
        Schema::table('clone_attempts', function (Blueprint $t) {
            $t->string('lease_token', 64)->nullable();
            $t->timestamp('lease_expires_at')->nullable();
            $t->timestamp('started_at')->nullable();
            $t->timestamp('finished_at')->nullable();
            $t->string('error_code', 40)->nullable();
        });
    }

    public function down(): void
    {
        Schema::table('clone_attempts', function (Blueprint $t) {
            $t->dropColumn(['lease_token', 'lease_expires_at', 'started_at', 'finished_at', 'error_code']);
        });
        Schema::table('clone_requests', function (Blueprint $t) {
            $t->dropForeign(['permission_id']);
            $t->dropForeign(['source_id']);
            $t->dropIndex(['workspace_id', 'brand_id', 'created_at']);
            $t->dropColumn(['permission_id', 'mode', 'style', 'language', 'planner_kind', 'planner_profile_id', 'platform', 'error_code']);
        });
        Schema::table('clone_requests', function (Blueprint $t) {
            $t->foreign('source_id')->references('id')->on('research_sources')->cascadeOnDelete();
        });
        Schema::dropIfExists('source_permissions');
        Schema::table('research_sources', function (Blueprint $t) {
            $t->dropIndex(['brand_id', 'digest']);
            $t->dropColumn('digest');
        });
    }
};
