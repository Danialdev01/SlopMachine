<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        // Non-secret options of a service connection: a voice and model, or a deployed worker address.
        Schema::table('studio_connections', fn (Blueprint $t) => $t->json('settings')->nullable());
        // Details the owner declares as made up for the story.
        Schema::table('topic_candidates', fn (Blueprint $t) => $t->json('invented')->nullable());
        Schema::table('plan_render_attempts', fn (Blueprint $t) => $t->string('runner', 16)->default('local'));

        // Metered units of outside services. Units only: each service bills the owner's own plan.
        Schema::create('service_usage', function (Blueprint $t) {
            $t->uuid('id')->primary();
            $t->uuid('workspace_id');
            $t->uuid('brand_id');
            $t->foreign(['workspace_id', 'brand_id'])->references(['workspace_id', 'id'])->on('brands');
            $t->string('service', 16); // elevenlabs or modal
            $t->string('unit', 16); // characters or seconds
            $t->string('operation_key', 160)->unique();
            $t->unsignedInteger('reserved');
            $t->unsignedInteger('used')->nullable();
            $t->string('state', 16)->default('held'); // held, settled, released or unknown
            $t->string('reference', 160)->nullable();
            $t->timestamps();
            $t->index(['workspace_id', 'service', 'created_at']);
        });

        // Voice takes as returned by the provider, so a re-render never pays for the same line again.
        Schema::create('voice_takes', function (Blueprint $t) {
            $t->uuid('id')->primary();
            $t->uuid('workspace_id');
            $t->uuid('brand_id');
            $t->foreign(['workspace_id', 'brand_id'])->references(['workspace_id', 'id'])->on('brands');
            $t->char('take_key', 64);
            $t->char('sha256', 64);
            $t->string('voice_id', 64);
            $t->string('model_id', 64);
            $t->unsignedInteger('characters');
            $t->timestamp('created_at');
            $t->unique(['brand_id', 'take_key']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('voice_takes');
        Schema::dropIfExists('service_usage');
        Schema::table('plan_render_attempts', fn (Blueprint $t) => $t->dropColumn('runner'));
        Schema::table('topic_candidates', fn (Blueprint $t) => $t->dropColumn('invented'));
        Schema::table('studio_connections', fn (Blueprint $t) => $t->dropColumn('settings'));
    }
};
