<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('workflow_probes', function (Blueprint $t) {
            $t->uuid('id')->primary();
            $t->foreignId('user_id')->constrained();
            $t->uuid('workspace_id');
            $t->uuid('brand_id');
            $t->foreign(['workspace_id', 'brand_id'])->references(['workspace_id', 'id'])->on('brands');
            $t->string('version')->default('probe.v1');
            $t->string('state')->default('pending');
            $t->unsignedInteger('generation')->default(0);
            $t->timestamp('available_at')->index();
            $t->string('digest', 64)->nullable();
            $t->timestamp('created_at')->useCurrent();
        });
        Schema::create('probe_attempts', function (Blueprint $t) {
            $t->foreignUuid('probe_id')->constrained('workflow_probes');
            $t->unsignedInteger('generation');
            $t->primary(['probe_id', 'generation']);
            $t->string('state');
            $t->timestamp('created_at')->useCurrent();
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('probe_attempts');
        Schema::dropIfExists('workflow_probes');
    }
};
