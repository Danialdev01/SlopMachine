<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('workflows', function (Blueprint $t) {
            $t->uuid('id')->primary();
            $t->string('name', 80)->unique();
            $t->boolean('enabled')->default(true);
            $t->timestamps();
        });
        Schema::create('workflow_versions', function (Blueprint $t) {
            $t->uuid('id')->primary();
            $t->foreignUuid('workflow_id')->constrained();
            $t->unsignedInteger('version');
            $t->json('graph');
            $t->string('digest', 64);
            $t->timestamp('created_at')->useCurrent();
            $t->unique(['workflow_id', 'version']);
        });
        Schema::create('workflow_runs', function (Blueprint $t) {
            $t->uuid('id')->primary();
            $t->foreignUuid('workflow_version_id')->constrained();
            $t->foreignId('user_id')->constrained();
            $t->uuid('workspace_id');
            $t->uuid('brand_id');
            $t->foreign(['workspace_id', 'brand_id'])->references(['workspace_id', 'id'])->on('brands');
            $t->string('request_key', 80);
            $t->string('digest', 64);
            $t->json('input');
            $t->string('state', 20)->default('queued');
            $t->uuid('trace_id')->index();
            $t->timestamps();
            $t->unique(['workspace_id', 'request_key']);
            $t->index(['brand_id', 'created_at']);
        });
        Schema::create('workflow_steps', function (Blueprint $t) {
            $t->uuid('id')->primary();
            $t->foreignUuid('run_id')->constrained('workflow_runs');
            $t->string('node', 80);
            $t->unsignedSmallInteger('position');
            $t->boolean('outbound')->default(false);
            $t->string('state', 20)->default('pending');
            $t->string('wait_reason', 40)->nullable();
            $t->timestamp('ready_at')->nullable();
            $t->unsignedInteger('fence')->default(0);
            $t->timestamp('lease_until')->nullable();
            $t->unsignedSmallInteger('max_attempts')->default(3);
            $t->string('operation_key', 120)->unique();
            $t->string('output_digest', 64)->nullable();
            $t->timestamps();
            $t->unique(['run_id', 'node']);
            $t->unique(['run_id', 'position']);
            $t->index(['state', 'ready_at']);
        });
        Schema::create('workflow_step_attempts', function (Blueprint $t) {
            $t->uuid('id')->primary();
            $t->foreignUuid('step_id')->constrained('workflow_steps');
            $t->unsignedInteger('ordinal');
            $t->string('state', 20);
            $t->timestamp('heartbeat_at')->nullable();
            $t->string('error_code', 80)->nullable();
            $t->timestamps();
            $t->unique(['step_id', 'ordinal']);
        });
        // Transactional outbox: a row commits with the state change that needs
        // a worker. A relay turns pending rows into queue notifications.
        Schema::create('workflow_dispatches', function (Blueprint $t) {
            $t->id();
            $t->foreignUuid('step_id')->constrained('workflow_steps');
            $t->string('queue', 40);
            $t->string('state', 20)->default('pending');
            $t->timestamp('available_at');
            $t->timestamp('sent_at')->nullable();
            $t->timestamp('created_at')->useCurrent();
            $t->index(['state', 'available_at']);
            $t->index(['step_id', 'state']);
        });
    }

    public function down(): void
    {
        foreach (['workflow_dispatches', 'workflow_step_attempts', 'workflow_steps', 'workflow_runs', 'workflow_versions', 'workflows'] as $table) {
            Schema::dropIfExists($table);
        }
    }
};
