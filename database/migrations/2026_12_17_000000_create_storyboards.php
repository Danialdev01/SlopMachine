<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('storyboards', function (Blueprint $t) {
            $t->uuid('id')->primary();
            $t->foreignUuid('project_id')->constrained('content_projects');
            $t->unsignedInteger('revision');
            $t->unsignedInteger('project_revision');
            $t->unsignedInteger('duration_ms');
            $t->timestamp('created_at');
            $t->unique(['project_id', 'revision']);
        });
        Schema::create('scenes', function (Blueprint $t) {
            $t->uuid('id')->primary();
            $t->foreignUuid('storyboard_id')->constrained();
            $t->unsignedInteger('position');
            $t->unsignedInteger('start_ms');
            $t->unsignedInteger('end_ms');
            $t->string('transition');
            $t->unsignedInteger('overlap_ms');
            $t->text('action');
            $t->text('camera');
            $t->text('lighting');
            $t->text('sound');
            $t->string('character_version');
            $t->json('constraints');
            $t->uuid('selected_take_id')->nullable();
            $t->unique(['storyboard_id', 'position']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('scenes');
        Schema::dropIfExists('storyboards');
    }
};
