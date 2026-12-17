<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;
use Illuminate\Support\Str;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('users', function (Blueprint $table) {
            $table->boolean('is_active')->default(true);
        });

        Schema::create('workspaces', function (Blueprint $table) {
            $table->uuid('id')->primary();
            $table->string('name', 120);
            $table->timestamps();
        });

        Schema::create('roles', function (Blueprint $table) {
            $table->uuid('id')->primary();
            $table->string('name', 40)->unique();
        });
        DB::table('roles')->insert(['id' => (string) Str::uuid(), 'name' => 'owner']);

        Schema::create('workspace_members', function (Blueprint $table) {
            $table->uuid('id')->primary();
            $table->foreignUuid('workspace_id')->constrained();
            $table->foreignId('user_id')->constrained();
            $table->foreignUuid('role_id')->constrained();
            $table->timestamps();
            $table->unique(['workspace_id', 'user_id']);
        });

        Schema::create('brands', function (Blueprint $table) {
            $table->uuid('id')->primary();
            $table->foreignUuid('workspace_id')->constrained();
            $table->string('name', 120);
            $table->string('market', 20);
            $table->string('locale', 16);
            $table->string('timezone', 64);
            $table->timestamps();
            $table->unique(['workspace_id', 'name']);
            $table->unique(['workspace_id', 'id']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('brands');
        Schema::dropIfExists('workspace_members');
        Schema::dropIfExists('roles');
        Schema::dropIfExists('workspaces');
        Schema::table('users', fn (Blueprint $table) => $table->dropColumn('is_active'));
    }
};
