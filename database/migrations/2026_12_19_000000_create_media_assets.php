<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('media_assets', function (Blueprint $t) {
            $t->uuid('id')->primary();
            $t->foreignUuid('project_id')->constrained('content_projects');
            $t->foreignId('user_id')->constrained();
            $t->string('kind');
            $t->string('state');
            $t->string('mime');
            $t->unsignedInteger('bytes');
            $t->unsignedInteger('width');
            $t->unsignedInteger('height');
            $t->char('digest', 64);
            $t->text('source_ref');
            $t->text('rights_ref');
            $t->string('permitted_use');
            $t->string('failure')->nullable();
            $t->timestamp('expires_at');
            $t->timestamps();
            $t->index(['project_id', 'state']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('media_assets');
    }
};
