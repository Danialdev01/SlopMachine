<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * Phase 5 delivery. A publication is one intended release of one verified cut to one destination.
 * It references the master and never changes it. Tokens and upload sessions are stored encrypted.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::create('oauth_states', function (Blueprint $t) {
            $t->uuid('id');
            $t->primary('id');
            // Only the SHA-256 of the state value is stored. The value travels in the redirect.
            $t->string('state_hash', 64)->unique();
            $t->foreignId('user_id')->constrained();
            $t->uuid('workspace_id');
            $t->uuid('brand_id');
            $t->foreign(['workspace_id', 'brand_id'])->references(['workspace_id', 'id'])->on('brands')->cascadeOnDelete();
            $t->string('session_hash', 64);
            $t->string('platform');
            $t->text('redirect_uri');
            $t->text('verifier');
            $t->string('expected_channel')->nullable();
            $t->timestamp('expires_at');
            $t->timestamp('consumed_at')->nullable();
            $t->string('outcome')->nullable();
            $t->timestamp('created_at')->nullable();
        });

        Schema::create('social_accounts', function (Blueprint $t) {
            $t->uuid('id');
            $t->primary('id');
            $t->uuid('workspace_id');
            $t->uuid('brand_id');
            $t->foreign(['workspace_id', 'brand_id'])->references(['workspace_id', 'id'])->on('brands');
            $t->string('platform');
            $t->string('external_id');
            $t->string('title');
            $t->string('handle')->nullable();
            $t->string('state');
            $t->foreignId('user_id')->constrained();
            $t->timestamps();
            $t->unique(['workspace_id', 'platform', 'external_id']);
            $t->unique(['workspace_id', 'id']);
        });

        Schema::create('account_connections', function (Blueprint $t) {
            $t->uuid('id');
            $t->primary('id');
            $t->uuid('workspace_id');
            $t->uuid('brand_id');
            $t->foreign(['workspace_id', 'brand_id'])->references(['workspace_id', 'id'])->on('brands');
            $t->uuid('account_id')->nullable();
            $t->foreign(['workspace_id', 'account_id'])->references(['workspace_id', 'id'])->on('social_accounts');
            $t->string('platform');
            $t->string('state');
            $t->string('channel_id');
            $t->string('channel_title');
            $t->string('channel_handle')->nullable();
            $t->json('scopes');
            $t->text('access_token')->nullable();
            $t->text('refresh_token')->nullable();
            $t->unsignedInteger('key_version');
            $t->timestamp('expires_at')->nullable();
            $t->unsignedInteger('refresh_count')->default(0);
            $t->timestamp('refreshed_at')->nullable();
            $t->string('revocation')->nullable();
            $t->timestamp('revoked_at')->nullable();
            $t->foreignId('user_id')->constrained();
            $t->timestamps();
            $t->index(['account_id', 'state']);
        });

        Schema::create('publications', function (Blueprint $t) {
            $t->uuid('id');
            $t->primary('id');
            $t->uuid('workspace_id');
            $t->uuid('brand_id');
            $t->foreign(['workspace_id', 'brand_id'])->references(['workspace_id', 'id'])->on('brands');
            $t->foreignUuid('project_id')->constrained('content_projects');
            $t->foreignUuid('cut_id')->constrained('fixture_cuts');
            $t->string('platform');
            $t->string('route');
            $t->uuid('account_id')->nullable();
            $t->foreign(['workspace_id', 'account_id'])->references(['workspace_id', 'id'])->on('social_accounts');
            $t->string('intent_key');
            $t->string('request_digest', 64);
            $t->string('master_digest', 64);
            $t->string('cover_digest', 64);
            $t->unsignedInteger('metadata_revision');
            $t->string('title');
            $t->text('description');
            $t->string('audience');
            $t->string('privacy');
            $t->string('disclosure');
            $t->text('disclosure_notes');
            $t->timestamp('window_start')->nullable();
            $t->timestamp('window_end')->nullable();
            $t->string('state');
            $t->string('hold_reason')->nullable();
            $t->string('approval_digest', 64)->nullable();
            $t->foreignId('approved_by')->nullable()->constrained('users');
            $t->timestamp('approved_at')->nullable();
            $t->timestamp('approval_expires_at')->nullable();
            $t->timestamp('handed_off_at')->nullable();
            $t->json('checklist')->nullable();
            $t->string('external_id')->nullable();
            $t->string('external_channel')->nullable();
            $t->text('external_url')->nullable();
            $t->string('processing')->nullable();
            $t->string('actual_visibility')->nullable();
            $t->timestamp('published_at')->nullable();
            $t->string('verification')->nullable();
            $t->timestamp('confirmed_at')->nullable();
            $t->foreignId('user_id')->constrained();
            $t->uuid('trace_id');
            $t->timestamps();
            $t->unique(['workspace_id', 'intent_key']);
            $t->unique(['platform', 'external_id']);
            $t->index(['project_id', 'state']);
        });

        Schema::create('publication_attempts', function (Blueprint $t) {
            $t->uuid('id');
            $t->primary('id');
            $t->foreignUuid('publication_id')->constrained();
            $t->unsignedInteger('ordinal');
            $t->string('state');
            $t->string('approval_digest', 64);
            $t->text('upload_session')->nullable();
            $t->string('external_id')->nullable();
            $t->string('error_code')->nullable();
            $t->string('evidence')->nullable();
            $t->uuid('trace_id');
            $t->timestamps();
            $t->unique(['publication_id', 'ordinal']);
        });
    }

    public function down(): void
    {
        foreach (['publication_attempts', 'publications', 'account_connections', 'social_accounts', 'oauth_states'] as $table) {
            Schema::dropIfExists($table);
        }
    }
};
