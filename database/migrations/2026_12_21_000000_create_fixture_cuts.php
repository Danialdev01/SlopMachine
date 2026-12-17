<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('fixture_cuts', function (Blueprint $t) {
            $t->uuid('id');
            $t->primary('id');
            $t->foreignUuid('script_id')->constrained('script_versions');
            $t->foreignId('user_id')->constrained();
            $t->uuid('trace_id');
            $t->unsignedInteger('attempt');
            $t->foreignUuid('previous_id')->nullable()->constrained('fixture_cuts');
            $t->unsignedInteger('repair_index')->nullable();
            $t->text('defect')->nullable();
            $t->string('state');
            $t->uuid('folder')->nullable();
            $t->json('manifest')->nullable();
            $t->timestamp('reviewed_at')->nullable();
            $t->json('review')->nullable();
            $t->timestamp('release_approved_at')->nullable();
            $t->timestamps();
            $t->unique(['script_id', 'attempt']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('fixture_cuts');
    }
};
