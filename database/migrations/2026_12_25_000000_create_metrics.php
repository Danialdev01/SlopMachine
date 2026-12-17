<?php

use App\Services\Metrics;
use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

/**
 * Phase 6 evidence. Metrics hang off a publication, never off the master. Definitions are a
 * versioned reference catalogue with separate permitted uses. Each received report keeps its
 * provenance, account, external post ID, actual publication, observed and fetch times. Values
 * are exact integers; null means unsupported or missing, never zero. Corrections append a
 * revision that supersedes the previous value.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::create('metric_definitions', function (Blueprint $t) {
            $t->uuid('id');
            $t->primary('id');
            $t->string('key');
            $t->unsignedInteger('version');
            $t->string('platform');
            $t->string('label');
            $t->text('meaning');
            // owner, api or both
            $t->string('sources');
            $t->string('unit');
            // count or ratio. A ratio names its numerator and denominator definitions.
            $t->string('kind');
            $t->string('numerator')->nullable();
            $t->string('denominator')->nullable();
            $t->string('aggregation');
            $t->string('window');
            $t->boolean('nonnegative');
            // {"display":bool,"calculate":bool,"pool":bool,"export":bool,"model":bool}
            $t->json('uses');
            $t->unsignedInteger('refresh_hours');
            $t->unsignedInteger('retention_days')->nullable();
            $t->string('deletion');
            $t->timestamp('created_at')->nullable();
            $t->unique(['platform', 'key', 'version']);
        });

        Schema::create('metric_reports', function (Blueprint $t) {
            $t->uuid('id');
            $t->primary('id');
            $t->uuid('workspace_id');
            $t->uuid('brand_id');
            $t->foreign(['workspace_id', 'brand_id'])->references(['workspace_id', 'id'])->on('brands');
            $t->foreignUuid('publication_id')->constrained();
            $t->uuid('account_id')->nullable();
            $t->foreign(['workspace_id', 'account_id'])->references(['workspace_id', 'id'])->on('social_accounts');
            $t->string('platform');
            $t->string('external_id');
            $t->string('external_channel');
            $t->string('source');
            $t->string('provenance', 300);
            $t->string('api_version')->nullable();
            $t->unsignedInteger('definition_version');
            $t->timestamp('published_at');
            $t->timestamp('period_start');
            $t->timestamp('period_end');
            $t->timestamp('observed_at');
            $t->timestamp('fetched_at');
            $t->unsignedInteger('requested_minutes')->nullable();
            $t->unsignedInteger('observed_minutes');
            $t->string('payload_digest', 64);
            $t->timestamp('expires_at')->nullable();
            $t->foreignId('user_id')->nullable()->constrained();
            $t->uuid('trace_id');
            $t->timestamp('created_at')->nullable();
            $t->unique(['publication_id', 'source', 'payload_digest']);
            $t->index(['workspace_id', 'brand_id', 'publication_id']);
        });

        Schema::create('metric_observations', function (Blueprint $t) {
            $t->uuid('id');
            $t->primary('id');
            $t->uuid('workspace_id');
            $t->uuid('brand_id');
            $t->foreign(['workspace_id', 'brand_id'])->references(['workspace_id', 'id'])->on('brands');
            $t->foreignUuid('publication_id')->constrained();
            $t->foreignUuid('report_id')->constrained('metric_reports');
            $t->foreignUuid('definition_id')->constrained('metric_definitions');
            $t->string('source');
            $t->timestamp('period_start');
            $t->timestamp('period_end');
            $t->timestamp('effective_at');
            // Exact count. Null: unsupported or not reported.
            $t->bigInteger('value')->nullable();
            $t->unsignedInteger('revision');
            $t->uuid('supersedes_id')->nullable();
            $t->timestamp('superseded_at')->nullable();
            $t->timestamp('created_at')->nullable();
            $t->unique(['publication_id', 'definition_id', 'source', 'period_start', 'period_end', 'effective_at', 'revision'], 'observation_key');
        });

        Schema::create('metric_checkpoints', function (Blueprint $t) {
            $t->uuid('id');
            $t->primary('id');
            $t->uuid('workspace_id');
            $t->uuid('brand_id');
            $t->foreign(['workspace_id', 'brand_id'])->references(['workspace_id', 'id'])->on('brands');
            $t->foreignUuid('publication_id')->constrained();
            $t->unsignedInteger('requested_minutes');
            $t->timestamp('due_at');
            // pending, collected, coalesced, blocked
            $t->string('state');
            $t->uuid('report_id')->nullable();
            $t->unsignedInteger('observed_minutes')->nullable();
            $t->string('reason')->nullable();
            $t->unsignedInteger('attempts')->default(0);
            $t->timestamps();
            $t->unique(['publication_id', 'requested_minutes']);
            $t->index(['state', 'due_at']);
        });

        // Organic and sponsored exposure are never mixed in learning.
        Schema::table('publications', function (Blueprint $t) {
            $t->string('distribution')->default('organic');
        });

        $now = now();
        DB::table('metric_definitions')->insert(array_map(fn ($d) => [...$d, 'uses' => json_encode($d['uses']), 'created_at' => $now], Metrics::catalogue()));
    }

    public function down(): void
    {
        Schema::table('publications', fn (Blueprint $t) => $t->dropColumn('distribution'));
        foreach (['metric_checkpoints', 'metric_observations', 'metric_reports', 'metric_definitions'] as $table) {
            Schema::dropIfExists($table);
        }
    }
};
