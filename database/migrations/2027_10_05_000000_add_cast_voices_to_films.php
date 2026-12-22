<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('films', function (Blueprint $t) {
            $t->json('designs')->nullable();           // {images: [{kind, id, file, digest}], scene?: {code, version, style}}
            $t->json('voices')->nullable();            // {speaker: {voice_id, name, model_id, source}}
            $t->json('voice_suggestions')->nullable(); // {speaker: [{voice_id, name, preview, reason, labels, source, owner_id}]}
        });
        // How long each AI step took, so progress can estimate the next one.
        Schema::create('film_timings', function (Blueprint $t) {
            $t->id();
            $t->string('timing_key', 160)->index();
            $t->unsignedInteger('seconds');
            $t->timestamp('created_at')->nullable();
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('film_timings');
        Schema::table('films', fn (Blueprint $t) => $t->dropColumn(['designs', 'voices', 'voice_suggestions']));
    }
};
