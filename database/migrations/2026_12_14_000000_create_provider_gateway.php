<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

/**
 * Phase 2: provider registry, prompt and agent versions, workspace controls,
 * budgets, reservations, the append-only cost ledger, provider calls, role
 * outputs and briefs. Money is stored as integer minor units. Unit prices are
 * exact decimal strings and are rounded up to the billing increment when quoted.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::table('brands', function (Blueprint $t) {
            $t->unsignedInteger('revision')->default(1);
        });
        Schema::table('workflow_runs', function (Blueprint $t) {
            $t->unsignedInteger('revision')->default(1);
            // Phase 3 adds content_projects. Until then runs carry no project.
            $t->uuid('project_id')->nullable();
            $t->string('reason', 200)->nullable();
        });
        Schema::table('workflow_step_attempts', function (Blueprint $t) {
            $t->string('wait_reason', 40)->nullable();
        });

        // Global catalogue. Contains no tenant data and no secrets. Workspaces
        // enable a provider through provider_connections.
        Schema::create('ai_providers', function (Blueprint $t) {
            $t->uuid('id')->primary();
            $t->string('name', 60)->unique();
            $t->string('driver', 40);
            $t->boolean('live');
            $t->boolean('enabled')->default(false);
            // Reference to the documented, supported route for unattended calls.
            $t->string('route_ref', 200)->nullable();
            $t->timestamps();
        });
        Schema::create('ai_models', function (Blueprint $t) {
            $t->uuid('id')->primary();
            $t->foreignUuid('provider_id')->constrained('ai_providers');
            $t->string('model_key', 80);
            $t->json('capabilities');
            $t->timestamps();
            $t->unique(['provider_id', 'model_key']);
        });
        Schema::create('provider_price_versions', function (Blueprint $t) {
            $t->uuid('id')->primary();
            $t->foreignUuid('model_id')->constrained('ai_models');
            $t->char('currency', 3);
            $t->string('billing_unit', 20);
            // Exact decimal string in minor units per billing unit.
            $t->string('unit_price_minor', 40);
            $t->unsignedInteger('rounding_increment_minor')->default(1);
            $t->unsignedInteger('max_output_units');
            $t->unsignedInteger('minimum_charge_minor')->default(0);
            $t->timestamp('effective_at');
            $t->timestamp('expires_at')->nullable();
            $t->timestamp('reviewed_at');
            $t->string('source', 200);
            $t->timestamp('created_at')->useCurrent();
            $t->unique(['model_id', 'effective_at']);
        });
        Schema::create('provider_connections', function (Blueprint $t) {
            $t->uuid('id')->primary();
            $t->foreignUuid('workspace_id')->constrained();
            $t->foreignUuid('provider_id')->constrained('ai_providers');
            $t->string('label', 60);
            // Encrypted reference to a secret held elsewhere, never the secret.
            $t->text('secret_ref')->nullable();
            $t->string('state', 20)->default('active');
            $t->timestamp('expires_at')->nullable();
            $t->timestamps();
            $t->unique(['workspace_id', 'provider_id', 'label']);
        });
        Schema::create('prompt_templates', function (Blueprint $t) {
            $t->uuid('id')->primary();
            $t->string('name', 80)->unique();
            $t->string('purpose', 200);
            $t->timestamp('created_at')->useCurrent();
        });
        Schema::create('prompt_versions', function (Blueprint $t) {
            $t->uuid('id')->primary();
            $t->foreignUuid('template_id')->constrained('prompt_templates');
            $t->unsignedInteger('version');
            $t->text('body');
            $t->string('schema_key', 40);
            $t->string('digest', 64);
            $t->timestamp('created_at')->useCurrent();
            $t->unique(['template_id', 'version']);
        });
        Schema::create('agents', function (Blueprint $t) {
            $t->uuid('id')->primary();
            $t->string('name', 60)->unique();
            $t->char('profile', 1);
            $t->boolean('enabled')->default(true);
            $t->timestamp('created_at')->useCurrent();
        });
        Schema::create('agent_versions', function (Blueprint $t) {
            $t->uuid('id')->primary();
            $t->foreignUuid('agent_id')->constrained();
            $t->unsignedInteger('version');
            $t->foreignUuid('prompt_version_id')->constrained('prompt_versions');
            // Tools this version may use. Output naming any other tool is rejected.
            $t->json('tools');
            $t->unsignedSmallInteger('max_repairs')->default(1);
            $t->timestamp('created_at')->useCurrent();
            $t->unique(['agent_id', 'version']);
        });

        // Owner switches. A missing row means the defaults: paid off, not frozen, not paused.
        Schema::create('workspace_controls', function (Blueprint $t) {
            $t->uuid('workspace_id')->primary();
            $t->foreign('workspace_id')->references('id')->on('workspaces');
            $t->boolean('paid_enabled')->default(false);
            $t->boolean('spending_frozen')->default(false);
            $t->boolean('work_paused')->default(false);
            $t->unsignedInteger('revision')->default(1);
            $t->timestamps();
        });
        Schema::create('budgets', function (Blueprint $t) {
            $t->uuid('id')->primary();
            $t->foreignUuid('workspace_id')->constrained();
            $t->string('scope', 20);
            // Brand or provider ID for narrower scopes, empty for the workspace.
            $t->string('scope_ref', 36)->default('');
            $t->char('currency', 3);
            $t->timestamp('period_start');
            $t->timestamp('period_end');
            $t->unsignedBigInteger('cap_minor');
            $t->unsignedInteger('revision')->default(1);
            $t->boolean('frozen')->default(false);
            $t->timestamps();
            $t->unique(['workspace_id', 'scope', 'scope_ref', 'currency', 'period_start']);
        });
        Schema::create('budget_revisions', function (Blueprint $t) {
            $t->id();
            $t->foreignUuid('budget_id')->constrained();
            $t->unsignedInteger('revision');
            $t->unsignedBigInteger('cap_minor');
            $t->foreignId('user_id')->constrained();
            $t->uuid('trace_id');
            $t->timestamp('created_at')->useCurrent();
            $t->unique(['budget_id', 'revision']);
        });
        Schema::create('spend_authorizations', function (Blueprint $t) {
            $t->uuid('id')->primary();
            $t->uuid('workspace_id');
            $t->uuid('brand_id');
            $t->foreign(['workspace_id', 'brand_id'])->references(['workspace_id', 'id'])->on('brands');
            $t->foreignUuid('run_id')->constrained('workflow_runs');
            $t->string('node', 80);
            // The authorized route. A different route, even a cheaper one, needs a new decision.
            $t->string('route_digest', 64);
            $t->unsignedBigInteger('max_minor');
            $t->string('state', 20)->default('granted');
            $t->string('operation_key', 160)->nullable()->unique();
            $t->foreignId('user_id')->constrained();
            $t->uuid('trace_id');
            $t->timestamp('expires_at');
            $t->timestamps();
            $t->index(['run_id', 'node', 'state']);
        });
        Schema::create('provider_calls', function (Blueprint $t) {
            $t->uuid('id')->primary();
            $t->uuid('workspace_id');
            $t->uuid('brand_id');
            $t->foreign(['workspace_id', 'brand_id'])->references(['workspace_id', 'id'])->on('brands');
            $t->foreignUuid('step_id')->constrained('workflow_steps');
            $t->unsignedInteger('attempt');
            $t->unsignedSmallInteger('pass');
            $t->string('operation_key', 160)->unique();
            $t->string('request_digest', 64);
            $t->foreignUuid('provider_id')->constrained('ai_providers');
            $t->foreignUuid('model_id')->constrained('ai_models');
            $t->foreignUuid('price_version_id')->constrained('provider_price_versions');
            $t->unsignedBigInteger('quote_minor');
            $t->string('state', 20)->default('prepared');
            $t->string('external_id', 120)->nullable();
            $t->text('output')->nullable();
            $t->string('output_digest', 64)->nullable();
            $t->timestamps();
            $t->index(['step_id', 'pass']);
            $t->index(['state', 'updated_at']);
        });
        Schema::create('budget_reservations', function (Blueprint $t) {
            $t->uuid('id')->primary();
            $t->foreignUuid('workspace_id')->constrained();
            $t->foreignUuid('budget_id')->constrained();
            $t->string('operation_key', 160);
            $t->foreignUuid('authorization_id')->nullable()->constrained('spend_authorizations');
            $t->foreignUuid('price_version_id')->constrained('provider_price_versions');
            $t->unsignedBigInteger('amount_minor');
            $t->unsignedBigInteger('settled_minor')->nullable();
            $t->string('state', 20)->default('held');
            $t->timestamps();
            $t->unique(['budget_id', 'operation_key']);
            $t->index(['budget_id', 'state']);
        });
        // Append-only. Corrections are compensating rows. Triggers refuse UPDATE and DELETE.
        Schema::create('cost_entries', function (Blueprint $t) {
            $t->uuid('id')->primary();
            $t->uuid('workspace_id');
            $t->uuid('brand_id');
            $t->foreign(['workspace_id', 'brand_id'])->references(['workspace_id', 'id'])->on('brands');
            $t->foreignUuid('provider_id')->constrained('ai_providers');
            $t->string('receipt_ref', 160);
            $t->string('operation_key', 160);
            $t->uuid('run_id')->nullable();
            $t->uuid('project_id')->nullable();
            $t->char('currency', 3);
            $t->bigInteger('amount_minor');
            $t->boolean('simulated');
            $t->timestamp('charged_at');
            $t->timestamp('created_at')->useCurrent();
            $t->unique(['provider_id', 'receipt_ref']);
            $t->index(['workspace_id', 'charged_at']);
            $t->index('operation_key');
        });
        // Each role output, accepted or rejected, with its frozen versions.
        Schema::create('agent_runs', function (Blueprint $t) {
            $t->uuid('id')->primary();
            $t->uuid('workspace_id');
            $t->uuid('brand_id');
            $t->foreign(['workspace_id', 'brand_id'])->references(['workspace_id', 'id'])->on('brands');
            $t->foreignUuid('step_id')->constrained('workflow_steps');
            $t->unsignedInteger('attempt');
            $t->unsignedSmallInteger('pass');
            $t->string('role', 40);
            // Null for deterministic steps such as brief assembly.
            $t->foreignUuid('agent_version_id')->nullable()->constrained('agent_versions');
            $t->foreignUuid('call_id')->nullable()->constrained('provider_calls');
            $t->string('input_digest', 64);
            $t->string('output_digest', 64)->nullable();
            $t->string('state', 20);
            $t->json('envelope')->nullable();
            $t->json('error')->nullable();
            $t->boolean('selected')->default(false);
            $t->timestamp('created_at')->useCurrent();
            $t->unique(['step_id', 'attempt', 'pass']);
        });
        Schema::create('briefs', function (Blueprint $t) {
            $t->uuid('id')->primary();
            $t->uuid('workspace_id');
            $t->uuid('brand_id');
            $t->foreign(['workspace_id', 'brand_id'])->references(['workspace_id', 'id'])->on('brands');
            $t->foreignUuid('run_id')->nullable()->unique()->constrained('workflow_runs');
            $t->string('origin', 20);
            $t->string('state', 20);
            $t->string('digest', 64);
            $t->json('envelope');
            $t->json('provenance');
            $t->json('error')->nullable();
            $t->foreignId('user_id')->constrained();
            $t->uuid('trace_id');
            $t->timestamp('created_at')->useCurrent();
            $t->index(['brand_id', 'created_at']);
        });

        foreach (['UPDATE', 'DELETE'] as $operation) {
            $name = 'cost_entries_no_'.strtolower($operation);
            if (DB::getDriverName() === 'pgsql') {
                DB::unprepared("CREATE OR REPLACE FUNCTION cost_entries_append_only() RETURNS trigger AS \$\$ BEGIN RAISE EXCEPTION 'cost_entries is append-only'; END; \$\$ LANGUAGE plpgsql");
                DB::unprepared("CREATE TRIGGER $name BEFORE $operation ON cost_entries FOR EACH ROW EXECUTE FUNCTION cost_entries_append_only()");
            } elseif (DB::getDriverName() === 'sqlite') {
                DB::unprepared("CREATE TRIGGER $name BEFORE $operation ON cost_entries BEGIN SELECT RAISE(ABORT, 'cost_entries is append-only'); END");
            }
        }
    }

    public function down(): void
    {
        foreach (['briefs', 'agent_runs', 'cost_entries', 'budget_reservations', 'provider_calls', 'spend_authorizations',
            'budget_revisions', 'budgets', 'workspace_controls', 'agent_versions', 'agents', 'prompt_versions',
            'prompt_templates', 'provider_connections', 'provider_price_versions', 'ai_models', 'ai_providers'] as $table) {
            Schema::dropIfExists($table);
        }
        if (DB::getDriverName() === 'pgsql') {
            DB::unprepared('DROP FUNCTION IF EXISTS cost_entries_append_only()');
        }
        Schema::table('workflow_step_attempts', fn (Blueprint $t) => $t->dropColumn('wait_reason'));
        Schema::table('workflow_runs', fn (Blueprint $t) => $t->dropColumn(['revision', 'project_id', 'reason']));
        Schema::table('brands', fn (Blueprint $t) => $t->dropColumn('revision'));
    }
};
