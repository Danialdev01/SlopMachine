<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        // One video from idea to download. The plan is film.v1 data (contracts/film).
        Schema::create('films', function (Blueprint $t) {
            $t->uuid('id')->primary();
            $t->uuid('workspace_id');
            $t->uuid('brand_id');
            $t->foreign(['workspace_id', 'brand_id'])->references(['workspace_id', 'id'])->on('brands');
            $t->string('title', 100);
            $t->text('description');
            $t->string('language', 8);
            $t->unsignedSmallInteger('seconds');
            $t->string('writer', 64)->nullable();
            $t->string('model', 100)->nullable();
            $t->json('images'); // [{id, name, file}]
            $t->json('links');
            $t->string('template', 32)->nullable();
            $t->json('plan')->nullable();
            $t->unsignedInteger('version')->default(0);
            $t->unsignedInteger('approved')->nullable(); // plan version whose preview the owner approved
            $t->json('previews'); // shot => {file, digest}
            $t->json('video')->nullable();
            $t->timestamps();
            $t->index(['brand_id', 'updated_at']);
        });

        Schema::create('film_jobs', function (Blueprint $t) {
            $t->uuid('id')->primary();
            $t->foreignUuid('film_id')->constrained('films')->cascadeOnDelete();
            $t->string('kind', 16); // draft, preview or video
            $t->string('state', 16)->default('queued'); // queued, running, succeeded, failed or cancelled
            $t->unsignedInteger('version'); // plan version it works on
            $t->json('input');
            $t->json('progress')->nullable();
            $t->string('error', 500)->nullable();
            $t->timestamp('lease_until')->nullable();
            $t->timestamp('started_at')->nullable();
            $t->timestamps();
            $t->index(['film_id', 'created_at']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('film_jobs');
        Schema::dropIfExists('films');
    }
};
