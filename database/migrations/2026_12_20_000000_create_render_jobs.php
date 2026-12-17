<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('render_jobs', function (Blueprint $t) {
            $t->uuid('id')->primary();
            $t->foreignUuid('project_id')->constrained('content_projects');
            $t->foreignUuid('scene_id')->constrained();
            $t->uuid('attempt')->unique();
            $t->unsignedInteger('fence');
            $t->json('manifest');
            $t->char('digest', 64);
            $t->string('state');
            $t->timestamp('deadline');
            $t->timestamp('lease_until');
            $t->foreignUuid('result_id')->nullable()->unique()->constrained('media_assets');
            $t->char('result_digest', 64)->nullable();
            $t->timestamps();
            $t->unique(['scene_id', 'fence']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('render_jobs');
    }
};
