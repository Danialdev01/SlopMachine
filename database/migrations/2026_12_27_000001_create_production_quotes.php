<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('production_quotes', function (Blueprint $t) {
            $t->uuid('id')->primary();
            $t->uuid('workspace_id');
            $t->uuid('brand_id');
            $t->foreign(['workspace_id', 'brand_id'])->references(['workspace_id', 'id'])->on('brands');
            $t->foreignId('user_id')->constrained();
            $t->uuid('revision_id')->index();
            $t->char('revision_digest', 64);
            $t->char('request_key', 64);
            $t->string('operation');
            $t->string('provider');
            $t->integer('max_minor');
            $t->string('currency', 3);
            $t->timestamp('expires_at');
            $t->timestamp('confirmed_at')->nullable();
            $t->timestamp('cancelled_at')->nullable();
            $t->uuid('previous_cover')->nullable();
            $t->uuid('result_id')->nullable();
            $t->char('input_digest', 64)->nullable();
            $t->timestamps();
            $t->unique(['brand_id', 'user_id', 'request_key']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('production_quotes');
    }
};
