<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('research_sources', function (Blueprint $t) {
            $t->uuid('id')->primary();
            $t->uuid('workspace_id');
            $t->uuid('brand_id');
            $t->foreign(['workspace_id', 'brand_id'])->references(['workspace_id', 'id'])->on('brands');
            $t->foreignId('user_id')->constrained();
            $t->string('title');
            $t->string('platform');
            $t->string('method');
            $t->text('url')->nullable();
            $t->text('notes')->nullable();
            $t->text('provenance');
            $t->string('purpose');
            $t->date('observed_on');
            $t->date('expires_on');
            $t->json('media')->nullable();
            $t->string('competitor')->nullable();
            $t->json('snapshot')->nullable();
            $t->timestamps();
            $t->index(['brand_id', 'expires_on']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('research_sources');
    }
};
