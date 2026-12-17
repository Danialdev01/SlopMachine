<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('script_versions', function (Blueprint $t) {
            $t->uuid('id')->primary();
            $t->foreignUuid('project_id')->constrained('content_projects');
            $t->foreignUuid('brief_id')->constrained();
            $t->foreignUuid('storyboard_id')->constrained();
            $t->foreignId('user_id')->constrained();
            $t->unsignedInteger('version');
            $t->string('hook_id');
            $t->text('hook_text');
            $t->text('reason');
            $t->text('ending');
            $t->timestamp('created_at');
            $t->unique(['project_id', 'version']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('script_versions');
    }
};
