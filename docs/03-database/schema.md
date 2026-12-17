# Proposed PostgreSQL catalogue

Read with [migration order](overview.md), [relationship diagrams](entity-relationships.md) and [retention classes](data-lifecycle.md). This logical data dictionary describes the target system.

## Common conventions

- Every row has an application-generated UUID primary key `id`, `created_at` and `updated_at` as timestamptz defaulting to transaction time. Mutable records also use an integer revision starting at 1 unless explicitly supplied below. Users are global. Workspaces are the tenant root. Every other table has required `workspace_id uuid` referencing workspaces.
- Every displayed column is required unless suffixed with `?`, which defaults to null. Other fields require explicit values. Store hash digests as lowercase hex. Every FK to a scoped table uses the same workspace, with deletion restricted until dependent records are handled.
- The access column is the primary query and B-tree key after workspace. **U** enforces uniqueness, **I** supports nonunique filtering. Add an index for every uncovered FK. Table names identify the stored unit. Version rows describe an immutable revision, attempts record single executions, and snapshots represent one measurement at an instant.
- Restrict S records to the integration service, F to authorized finance roles, O to auditors and owners and P to connected, permitted accounts. Treat free text, object keys, grants and all JSON as potentially sensitive. Encrypt personal text and keep raw credentials out of the schema.
- All retention-bound records also carry `expires_at timestamptz?` and `policy_id uuid?` referencing data_retention_policies. P and L ingestion requires an explicit policy and expiry. Apply additional deadlines to every source-derived artifact regardless of its default class.

## Implemented identifiers (Plan 1, phases 1–7)

The checkout deliberately departs from the all-UUID convention above for compatibility with Laravel and the session draft prototype. A PostgreSQL transfer must copy these keys unchanged and reset each integer sequence above its maximum ID. `php artisan studio:transfer` does this for every table, and [the transfer drill](../../tests/Integration/postgres.php) checks it. Workflow names differ from the catalogue below: steps use `fence` and `lease_until`, attempts use `ordinal`, and the outbox is `workflow_dispatches`.

| Table | Primary key | Foreign keys and their parent types |
|---|---|---|
| users | integer `id` (Laravel default, kept) | none |
| drafts | integer `id` (prototype, kept). Legacy `studio_id uuid` and `created_at` preserved | nullable `workspace_id uuid` and `brand_id uuid` together reference `brands (workspace_id, id)`, so a draft's brand always belongs to the same workspace. Null pair means unclaimed |
| workspaces, roles, brands | `uuid id` | `brands.workspace_id uuid` → workspaces |
| workspace_members | `uuid id` | `workspace_id uuid` → workspaces, `user_id integer` → users, `role_id uuid` → roles. Unique per workspace and user |
| draft_claims | `uuid id` (single-use claim) | `studio_id uuid` legacy session reference, not a foreign key |
| studio_events (audit) | integer `id` | `trace_id uuid`, nullable `user_id integer` (null for failed sign-ins, whose `target` is a keyed email digest), nullable `workspace_id` and `brand_id` uuid. `result` is success, failed, denied, throttled, conflict, invalid or duplicate |
| workflow_probes | `uuid id` | `user_id integer` → users, `(workspace_id, brand_id)` → `brands (workspace_id, id)`. Nullable `trace_id uuid`. Predecessor of the workflow tables, kept for the P1.24 drill |
| probe_attempts | composite `(probe_id uuid, generation integer)` | `probe_id` → workflow_probes |
| workflows | `uuid id`, unique `name` | none |
| workflow_versions | `uuid id`, unique `(workflow_id, version)`. Immutable `graph` json and its digest | `workflow_id uuid` → workflows |
| workflow_runs | `uuid id`, unique `(workspace_id, request_key)` | `workflow_version_id uuid` → workflow_versions, `user_id integer` → users, `(workspace_id, brand_id)` → `brands (workspace_id, id)`. `trace_id uuid` carries the starting request's trace |
| workflow_steps | `uuid id`, unique `(run_id, node)`, `(run_id, position)` and `operation_key` | `run_id uuid` → workflow_runs. `fence` is the lease generation |
| workflow_step_attempts | `uuid id`, unique `(step_id, ordinal)` | `step_id uuid` → workflow_steps |
| workflow_dispatches (outbox) | integer `id` (publication order) | `step_id uuid` → workflow_steps |

The [gateway migration](../../database/migrations/2026_12_14_000000_create_provider_gateway.php) adds 17 tables. The provider catalogue (`ai_providers`, `ai_models`, `provider_price_versions`, `provider_connections`), prompt and role registry (`prompt_templates`, `prompt_versions`, `agents`, `agent_versions`), spending records (`budgets`, `spend_authorizations`, `budget_reservations`, `cost_entries`) and execution records (`provider_calls`, `agent_runs`, `briefs`) use UUID primary keys. Role outputs live in `agent_runs`. The two exceptions are `workspace_controls`, keyed by the workspace UUID, and `budget_revisions`, whose integer sequence is reset after transfer. User references remain integers. Simulated MYR ledger amounts use integer sen.

Phase 3 uses UUIDs for `content_ideas` and `content_projects`. The idea retains the integer draft ID and revision plus a copy of the title. A source foreign key would prevent draft deletion. A unique constraint limits each brand to one idea per draft revision. Each project references exactly one idea through a workspace and brand scoped foreign key. The template is currently identified by format and integer version. The project stores the audience, locale, time zone, brand revision, duration in milliseconds, aspect ratio, audio preference and MYR ceiling in sen. Publishing destinations stay outside this snapshot. Workflow runs and receipt entries carry the project UUID.

The `storyboards` table references its project and records both the project revision and the storyboard revision. Each `scenes` row references a storyboard and has a unique position within it. Both tables use UUID primary keys and inherit workspace and brand scope through the project. The first scene starts at zero. Incoming cuts have zero overlap, and incoming dissolves specify the exact overlap in integer milliseconds. Three overlapping shots are invalid. The final end time must equal the frozen project duration. Character version is a reference string. The selected take UUID stays null until a validated selection is available.

Phase 4 (implemented) uses UUID keys and brand scope. `research_sources` holds owner bookmarks, notes and authorized clips (private file `research/{id}`). `reference_analyses` references `research_sources` with cascade delete, unique `(source_id, version)`, and holds observed json, inferred json, quoted untrusted texts and narrative. `reference_templates` keeps `source_id` without a foreign key for audit after revocation. Its nullable `analysis_id` is set to null on delete, and it is unique on `(family_id, version)`. It stores premises, the originality result, status (`pending_review`, `too_similar`, `approved`, `rejected`, `revoked`), review and launches (premise → draft and project). These replace the catalogue's planned `reference_videos`, `reference_analyses` and `content_templates` research rows for now.

Phase 5 (implemented, [migration](../../database/migrations/2026_12_24_000000_create_publications.php)) uses UUID keys and brand scope through `(workspace_id, brand_id)` → `brands (workspace_id, id)`. `oauth_states` keeps only the SHA-256 of the state value (unique), the user, a hash of a session-held nonce, the redirect, the PKCE verifier encrypted with Laravel `Crypt`, an optional intended channel, expiry, consumption time and outcome. `social_accounts` is unique on `(workspace_id, platform, external_id)` and on `(workspace_id, id)` so dependants carry a same-workspace composite foreign key. `account_connections` stores the identity Google returned, granted scopes, encrypted access and refresh tokens with `key_version`, expiry, refresh count, revocation and a nullable `(workspace_id, account_id)` set on owner confirmation. `publications` is the release intent: project, cut (`fixture_cuts`), route (`manual` or `youtube`), optional account, unique `(workspace_id, intent_key)`, request digest, master and cover digests, `metadata_revision` with the current title, description, audience, privacy, disclosure and notes, schedule window, state, approval digest, approver and expiry, hand-off time and checklist, and the outcome columns `external_id` (unique with `platform`), `external_channel`, `external_url`, `processing`, `actual_visibility`, `published_at`, `verification` and `confirmed_at`. `publication_attempts` is unique on `(publication_id, ordinal)` and stores the encrypted upload session URI, external ID, error code and evidence. Deviations from the catalogue below: metadata revisions live on the publication with history in the audit log instead of `publication_drafts`, disclosures are columns instead of `disclosure_records`, capabilities are the granted scopes on the connection instead of `account_permissions` and `platform_capabilities`, and `publication_variants`, `publishing_slots` and `account_health_checks` are not built yet. User references stay integers.

Phase 6 (implemented, [migration](../../database/migrations/2026_12_25_000000_create_metrics.php)) uses UUID keys. `metric_definitions` is a versioned reference catalogue unique on `(platform, key, version)` with deterministic IDs; each row records sources, unit, kind (`count` or `ratio` with numerator and denominator keys), aggregation, window, `nonnegative`, a `uses` JSON of separate display, calculate, pool, export and model flags, refresh hours, retention days and deletion policy. It is seeded by the migration and replaced from the source during transfer. `metric_reports` is one receipt per source, brand scoped, with publication, optional `(workspace_id, account_id)`, platform, external post and channel IDs, source (`owner_reported` or `youtube_api`), provenance, API and definition versions, actual publication time, period, observed and fetch times, requested and observed age in minutes, payload digest (unique with publication and source), retention deadline, user and trace. `metric_observations` holds exact `bigint` values (null means unsupported or not reported) unique on publication, definition, source, period, effective time and `revision`; a correction appends a revision with `supersedes_id` and stamps `superseded_at` on the old row. `metric_checkpoints` is unique on `(publication_id, requested_minutes)` with due time, state (`pending`, `collected`, `coalesced`, `blocked`), report, observed age, reason and attempts. `publications.distribution` (`organic` or `sponsored`) keeps paid exposure apart. Deviation: `metric_reports` plus `metric_observations` replace the catalogue's single `metric_snapshots`.

Phase 7 (implemented, [migration](../../database/migrations/2026_12_26_000000_create_learning.php)) uses UUID keys and brand scope. `experiments` is unique on `(workspace_id, brand_id, key, revision)` and stores the frozen fields (question, variants, primary metric and version, `(workspace_id, account_id)`, market, duration band, matching, observation minutes, `min_effect_bp`, `cost_ceiling_minor` with currency, stop rules, decision date, optional `replicates_id`), the seed, frozen baseline JSON, `frozen_digest`, state (`registered`, `superseded`, `stopped`) and `supersedes_id`. `experiment_assignments` keeps every row (state `active` or `withdrawn`) with pair, variant, project, reason and times. `strategy_versions` is append-only, unique on `(workspace_id, brand_id, version)`, with instructions JSON and `recommendation_id` or `restored_from_id`. `recommendations` stores evidence IDs and effect JSON, proposed change, audience, alternative explanation, confidence, review date, `rollback_version_id` → `strategy_versions`, state (`proposed`, `accepted`, `rejected`, `needs_evidence`, `invalidated`), decision and the resulting `strategy_version_id`. Deleting a cited report removes it from frozen baselines and invalidates open recommendations.

Plan 2 Clone (PLAN2-03/04, migrations [2026_12_29_093015](../../database/migrations/2026_12_29_093015_create_clone_requests_table.php) and [2026_12_31_000000](../../database/migrations/2026_12_31_000000_extend_clone_tracking.php)) uses UUID keys and workspace plus brand scope; user references stay integers. `research_sources.digest` (SHA-256 of an uploaded or retrieved clip) is indexed on `(brand_id, digest)` for duplicate suggestions only; rights are never inferred from a matching digest. `source_permissions` is one rights record per clone request: basis (`owner`, `licensed`), mode, `uses` JSON (`footage`, `likeness`, `voice`, `music`, `publication`, required for reconstruction), `evidence_ref`, `allow_external_analysis` (transfer permission), provenance, `expires_on`, `revoked_at`, and `source_id` → `research_sources` set null on delete. `clone_requests` holds the owner, `request_key` and payload `digest` (unique `clone_intent` on `(brand_id, user_id, request_key)`), `source_id` → `research_sources` set null on delete so the request survives revocation for audit, `permission_id` → `source_permissions`, typed `mode`, `style`, `language`, `planner_kind`, `planner_profile_id`, `platform`, the validated `intent` JSON, private `evidence` JSON while `needs_input`, `state` (`queued`, `running`, `needs_input`, `succeeded`, `failed`, `cancelled`; reads report `expired` when rights lapse), `stage`, current `attempt`, safe `error_code` and `error`, `cancelled_at`, `next_attempt_at` (lease or queue deadline, indexed with `state` for recovery) and the result `revision_id`. `clone_attempts` is keyed on `(request_id, attempt)` with state (`queued`, `running`, `needs_input`, `failed`, `cancelled`, `abandoned`, `retried`), `lease_token`, `lease_expires_at`, `started_at`, `finished_at` and `error_code`. Writes from a worker require the request's current attempt and that attempt's lease token.

Plan 2 template families (PLAN2-11/12, [migration 2027\_01\_02\_000000](../../database/migrations/2027_01_02_000000_extend_template_families.php)) extend `template_families` (UUID, workspace plus brand scope, from [2026\_12\_27](../../database/migrations/2026_12_27_000000_create_plan_template_storage.php)) with nullable `source_id` (indexed with `brand_id`; no foreign key so the family survives source deletion for audit), `lock_version` (incremented by every pointer change and checked on append), `archived_at`, `revoked_at` (set by revocation or expiry; overrides every library view) and `duplicated_from_id` (revision UUID, no foreign key). Stage stays `not_refined`, `refining`, `ready` or `archived`; `working_id` and `approved_id` point at exact `reference_templates` revisions. `reference_templates` gains `origin` (`analysis`, `restore`, `duplicate`, `refinement`) and `based_on_id` (the revision it was copied from) and a unique `template_version_scope` on `(brand_id, family_id, version)`; versions are never updated after creation except for review status and revocation. `template_specs` gains `schema` (`template.v1` for specs validated against [contracts/clone/template.v1.json](../../contracts/clone/template.v1.json); null for older backfilled specs). `template_operations` (UUID) records restore and duplicate Idempotency-Keys: workspace, brand, integer `user_id`, `operation`, SHA-256 `request_key` (unique `template_operation_key` on `(brand_id, request_key)`), payload `digest`, `family_id` and `result_id`. The migration backfills `source_id`, `revoked_at` and `archived_at` from each family's working revision. `studio:transfer` now also copies `analysis_evidence`, `planner_probes` (PLAN2-05/08) and `template_operations`.

Plan 2 refinement and approval (PLAN2-13–16, migrations [2027\_04\_01](../../database/migrations/2027_04_01_000000_create_refinement_sessions.php), [2027\_04\_02](../../database/migrations/2027_04_02_000000_create_template_reviews_and_feedback.php) and [2027\_06\_01\_100000](../../database/migrations/2027_06_01_100000_create_template_narration_assets.php)) use UUID keys and workspace plus brand scope; `user_id` stays an integer → users. `refinement_sessions` records the family, `opened_on_id` and current `base_id` revisions and `state` (`open`, …), indexed on `(brand_id, family_id, state)`. `refinement_turns` belongs to a session, is unique on `(session_id, client_turn_id)`, and stores `kind` (chat or direct edit), optional `planner` and `message`, `base_id` with `base_digest`, `request_digest`, the validated `patch` with `patch_digest`, the resulting `spec_digest`, `changes`, affected `scenes`, `notes`, `state` (`proposed`, accepted, discarded…), `accepted_revision_id?` and `settled_at?`. `template_reviews` is one approval per revision (unique `revision_id`) with the sample `job_id`, `revision_digest`, `sample_digest`, `rights` and `qa` snapshots and `previous_cover?`. `template_sample_feedback` keeps owner notes (≤ 500 characters) per sample job. `template_narration_assets` caches synthesized narration per `(brand_id, narration_key)` (unique) with `sha256`, `bytes` and the producing `job_id`, so unchanged scenes reuse identical audio.

Plan 2 topics and episodes (PLAN2-22–24, migrations [2026\_12\_30](../../database/migrations/2026_12_30_000000_create_topics_and_schedules.php), [2027\_03\_01](../../database/migrations/2027_03_01_000000_extend_topic_discovery.php) and [2027\_05\_01](../../database/migrations/2027_05_01_000000_create_episodes_table.php)) use UUID keys and workspace plus brand scope. `topic_sources` (kind, title, url, host, `freshness_hours`; 2027\_03\_01 adds `language`, `state`, `last_fetched_at`, `last_status`, `last_error`) are owner-approved feeds. `topic_candidates` is unique on `(brand_id, hash)` and holds kind, title, language, dated `citations` and `claims` JSON, `flagged`/`unresolved`, `retrieved_at`, `published_at`, `expires_at`, manual `queue_position`, per-criterion `score` and `total`, `state`, `reserved_for` (an occurrence; unique `topic_reservation_slot`, so one candidate per slot and one slot per candidate), `reserved_at`, `consumed_at`; 2027\_03\_01 adds `family_id`, `summary`, `hold_reason`, `simulated`, `merged_count`, `scored_revision_id`, `scored_at`, the persisted `selection` rationale, `release_count` and `release_reason`, indexed by `topic_queue_order (brand_id, state, queue_position)`. `topic_runs` records discovery runs (integer `user_id`, kind, language, SHA-256 `request_key` unique per brand as `topic_run_key`, payload `digest`, state, result, error, attempts). `episodes` links one occurrence to its topic, project and master (each unique), with `family_id`, `revision_id`, `master_id?` (unique), `cover_id?`, `master_digest?`, `language`, `style`, `state` and `script`, `review`, `metadata` and `qa` JSON (the asset provenance manifest is stored in `review.provenance` by Production\Episodes; subtitles timing in `script.subtitles`). [2027\_07\_01\_000000](../../database/migrations/2027_07_01_000000_add_subtitles_to_episodes_table.php) adds `subtitle_id?` (private WebVTT asset) and `subtitle_digest?` (SHA-256, also recorded in the provenance manifest).

Plan 2 delivery and attribution (PLAN2-29/30, [migration 2027\_09\_01\_000000](../../database/migrations/2027_09_01_000000_extend_delivery_evidence.php)) use UUID keys and workspace plus brand scope. `occurrence_deliveries` (one delivery intent per occurrence and destination, from 2026\_12\_30) gains `external_id?`, `provider_state?`, `provider_at?` and `visibility` (private by default). `delivery_callbacks` stores each signed provider callback once, unique on `(delivery_id, event_id)`, with payload `digest`, `status`, `outcome` (applied, duplicate, stale…) and `occurred_at`. `delivery_readiness` records simulated and real readiness separately, unique on `(brand_id, platform, mode)` with `mode` `simulated` or `real`, `state`, `reason`, `evidence` and `checked_at`. `delivery_reports` holds metric reports per delivery intent with attribution columns `episode_id`, `occurrence_id`, `family_id`, `revision_id`, `topic_id`, `platform`, `account_id?`, `profile_id?`, plus `source`, `simulated`, `provenance`, `published_at`, `observed_at`, `age_minutes`, `metrics` JSON (missing keys stay unknown), `currency` with `cost_minor?` and `revenue_minor?` in minor units, `payload_digest` (unique `(delivery_id, source, payload_digest)` for replay), integer `user_id` and `trace_id`; indexed by `(brand_id, revision_id)` and `(brand_id, topic_id)`.

Plan 2 learning (PLAN2-31, migrations 2027\_09\_01\_000000 and [2027\_09\_02\_000000](../../database/migrations/2027_09_02_000000_add_template_test_approvals.php)) uses UUID keys and brand scope. `template_recommendations` records an evidence-backed change for a family: `base_revision_id` → reference_templates, `dimension` (hook, pacing, language, topic; posting\_time and cost are advisory), `metric`, the proposed `change` JSON, `rationale`, `evidence` JSON with `sample_size`, `state` (`proposed`, `accepted`, `rejected`, `rolled_back`), `candidate_revision_id?`, `rollback_revision_id?`, the frozen assignment `seed`, `experiment_id?` (the Learning experiment that tests it), `decision_reason?`, integer `decided_by?`/`decided_at?`, integer `user_id` and `trace_id`, indexed on `(brand_id, family_id, state)`. `template_experiment_assignments` assigns future occurrences to arm A or B, unique on `(recommendation_id, occurrence_id)`, with `pair`, `arm`, `revision_id`, `state`, `reason?`, `assigned_at` and `withdrawn_at?`. `template_reviews.purpose` (`release` or `test`) marks a candidate approved for testing only, which never moves the family's approved pointer.

Plan 2 scheduling (PLAN2-25–28, migrations [2027\_06\_01\_000000](../../database/migrations/2027_06_01_000000_bind_spend_to_job_and_delivery_to_destination.php), [2027\_08\_01\_000000](../../database/migrations/2027_08_01_000000_extend_template_schedules_with_planner_and_limits.php) and [2027\_08\_01\_000100](../../database/migrations/2027_08_01_000100_add_schedule_notifications_and_activity_detail.php)) adds no tables. `template_schedules` (from 2026\_12\_30, with `schedule_targets`, `schedule_occurrences` unique on `(schedule_id, publish_at, slot)` and `occurrence_deliveries`) gains `planner_kind` (default `local_script`), `planner_profile_id?`, `weekly_count?` and `notifications` JSON (`in_app`, `email`; email sending stays off unless `SCHEDULE_FAILURE_EMAIL`). `studio_events` gains `detail?` (≤ 500 characters) and a unique `dedupe_key?` (SHA-256) so each occurrence failure or pause reason enters the studio activity feed once. 2027\_06\_01\_000000 binds `spend_authorizations.job_digest` to the exact job and adds per-destination approval and receipt columns to `occurrence_deliveries`.

Outside production services ([migration 2027\_10\_01\_000000](../../database/migrations/2027_10_01_000000_add_external_production_services.php)) use UUID keys and workspace plus brand scope. `service_usage` meters ElevenLabs characters and Modal seconds, not money: `service`, `unit`, `operation_key` (unique, so one operation is never held twice), `reserved`, `used?`, `state` (`held`, `settled`, `released`, `unknown`) and the provider's `reference?`. Held and unknown rows count in full towards the monthly cap. `voice_takes` records each purchased narration line once, unique on `(brand_id, take_key)`, with `sha256`, `voice_id`, `model_id` and `characters`; the key hashes the voice, model, audio format, language and text, and the audio stays in private storage. The migration also adds `studio_connections.settings?` (non-secret JSON such as a voice ID or app address), `topic_candidates.invented?` (JSON list of details the owner declares as made up) and `plan_render_attempts.runner` (`local` or `modal`, default `local`).

Records added in later phases use UUID keys as catalogued below. Any column referencing users stays an integer until a separate, rehearsed key migration is approved.

## Identity

| Relation | Phase | Class | Access | Domain columns |
|---|---:|---|---|---|
| users | 1 | A | U email_hash | email_hash text · display_name text · active boolean |
| workspaces | 1 | A | I owner_id | owner_id uuid → users · name text · timezone text |
| workspace_members | 1 | A | U user_id | user_id uuid → users · role_id uuid → roles · state text |
| roles | 1 | A | U name | name text · grants jsonb |
| permissions | 1 | A | U code | code text · description text |
| brands | 1 | A | U name | name text · market text · language text · timezone text |
| brand_guidelines | 1 | C | U brand_id, version | brand_id uuid → brands · version integer · rules jsonb |
| audience_profiles | 1 | C | U brand_id, label | brand_id uuid → brands · label text · locale text · traits jsonb |

## Operations

| Relation | Phase | Class | Access | Domain columns |
|---|---:|---|---|---|
| notifications | 1 | O | I user_id, state | user_id uuid → users · state text · topic text · read_at timestamptz? |
| audit_logs | 1 | O | I actor_id, target | actor_id uuid → users? · target text · action text · digest text · trace text |
| system_events | 1 | X | U event_key | event_key text · topic text · payload jsonb · published_at timestamptz? |
| incident_records | 1 | O | I state, severity | state text · severity text · summary text · resolved_at timestamptz? |
| data_retention_policies | 1 | O | U source, class | source text · class text · max_days integer? · basis text |

## Execution

| Relation | Phase | Class | Access | Domain columns |
|---|---:|---|---|---|
| workflows | 1 | A | U name | name text · enabled boolean |
| workflow_versions | 1 | C | U workflow_id, version | workflow_id uuid → workflows · version integer · graph jsonb |
| workflow_runs | 1 | X | U request_key | request_key text · workflow_version_id uuid → workflow_versions · project_id uuid → content_projects? · state text · digest text · trace text |
| workflow_steps | 1 | X | U run_id, node | run_id uuid → workflow_runs · node text · state text · ready_at timestamptz · fence integer · lease_until timestamptz? · operation_key text |
| workflow_step_attempts | 1 | X | U step_id, ordinal | step_id uuid → workflow_steps · ordinal integer · state text · external_id text? · heartbeat_at timestamptz? · error_code text? |
| approvals | 3 | O | U target, digest, revision | target text · digest text · revision integer · state text · reviewer_id uuid → users? · expires_at timestamptz |
| schedules | 9 | A | I workflow_id, next_at | workflow_id uuid → workflows · next_at timestamptz · timezone text · recurrence text · enabled boolean |
| automation_policies | 9 | O | U brand_id, revision | brand_id uuid → brands · revision integer · max_level integer · limits jsonb · paused boolean |

## Providers and costs

| Relation | Phase | Class | Access | Domain columns |
|---|---:|---|---|---|
| ai_providers | 2 | A | U name | name text · enabled boolean |
| ai_models | 2 | A | U provider_id, model_key | provider_id uuid → ai_providers · model_key text · capabilities jsonb |
| provider_connections | 2 | S | U provider_id, label | provider_id uuid → ai_providers · label text · secret_ref text · state text · expires_at timestamptz? |
| provider_price_versions | 2 | F | U model_id, effective_at | model_id uuid → ai_models · effective_at timestamptz · currency text · price numeric(24,9) · unit text |
| budgets | 2 | F | U scope, period_start, currency | scope text · period_start timestamptz · currency text · period_end timestamptz · cap numeric(24,9) · frozen boolean |
| budget_reservations | 2 | F | U budget_id, operation_key | budget_id uuid → budgets · operation_key text · attempt_id uuid → workflow_step_attempts · price_version_id uuid → provider_price_versions · amount numeric(24,9) · state text |
| cost_entries | 2 | F | U provider_id, invoice_line | provider_id uuid → ai_providers · invoice_line text · operation_key text · project_id uuid → content_projects? · currency text · amount numeric(24,9) · myr numeric(24,9) · fx numeric(24,9) · charged_at timestamptz |

## Intelligence

| Relation | Phase | Class | Access | Domain columns |
|---|---:|---|---|---|
| agents | 2 | C | U name | name text · enabled boolean |
| prompt_templates | 2 | C | U name | name text · purpose text |
| prompt_versions | 2 | C | U template_id, version | template_id uuid → prompt_templates · version integer · body text · schema_key text |
| agent_versions | 2 | C | U agent_id, version | agent_id uuid → agents · version integer · prompt_id uuid → prompt_versions · tools jsonb · model_id uuid → ai_models |
| agent_runs | 2 | X | I attempt_id, agent_version_id | attempt_id uuid → workflow_step_attempts · agent_version_id uuid → agent_versions · state text · usage jsonb · output_ref text? |
| agent_tool_calls | 2 | X | U run_id, request_key | run_id uuid → agent_runs · request_key text · tool text · digest text · state text |
| agent_memories | 7 | L | I agent_id, scope | agent_id uuid → agents · scope text · observation text · evidence jsonb · confidence numeric(24,9) · review_at timestamptz |
| embedding_records | 7 | L | U memory_id, model_id | memory_id uuid → agent_memories · model_id uuid → ai_models · embedding vector(d) · source_digest text |

## Creative

| Relation | Phase | Class | Access | Domain columns |
|---|---:|---|---|---|
| content_categories | 3 | C | U name | name text · duration_ms integer |
| templates | 3 | C | U brand_id, name | brand_id uuid → brands · name text · category_id uuid → content_categories · state text |
| template_versions | 3 | C | U template_id, version | template_id uuid → templates · version integer · structure jsonb · hypothesis text |
| template_parameters | 3 | C | U version_id, name | version_id uuid → template_versions · name text · kind text · constraints jsonb |
| characters | 3 | C | U brand_id, name | brand_id uuid → brands · name text · personality text |
| character_versions | 3 | C | U character_id, version | character_id uuid → characters · version integer · reference_keys jsonb · features jsonb |
| locations | 3 | C | U brand_id, name | brand_id uuid → brands · name text · environment jsonb |
| style_profiles | 3 | C | U brand_id, name | brand_id uuid → brands · name text · camera jsonb · palette jsonb |
| voice_profiles | 3 | C | U brand_id, name | brand_id uuid → brands · name text · consent_ref text · language text |
| content_ideas | 3 | C | I brand_id, state | brand_id uuid → brands · state text · premise text · source_ref text? |
| content_projects | 3 | C | I brand_id, state | brand_id uuid → brands · state text · idea_id uuid → content_ideas · template_version_id uuid → template_versions · revision integer |
| scripts | 3 | C | U project_id, label | project_id uuid → content_projects · label text · language text |
| script_versions | 3 | C | U script_id, version | script_id uuid → scripts · version integer · body text · hooks jsonb |
| storyboards | 3 | C | U script_version_id, revision | script_version_id uuid → script_versions · revision integer · timeline jsonb |
| scenes | 3 | C | U storyboard_id, position | storyboard_id uuid → storyboards · position integer · project_id uuid → content_projects · duration_ms integer · purpose text |
| scene_variants | 3 | C | U scene_id, version | scene_id uuid → scenes · version integer · inputs jsonb · character_version_id uuid → character_versions? · selected boolean |
| generation_requests | 3 | C | U operation_key | operation_key text · variant_id uuid → scene_variants · model_id uuid → ai_models · parameters jsonb |
| generation_attempts | 3 | X | U request_id, ordinal | request_id uuid → generation_requests · ordinal integer · step_attempt_id uuid → workflow_step_attempts · state text · external_id text? |
| media_assets | 3 | M | U object_key | object_key text · project_id uuid → content_projects? · digest text · bytes bigint · kind text · state text |
| asset_provenance | 3 | O | I asset_id, source | asset_id uuid → media_assets · source text · source_ref text · rights_ref text · permitted_uses jsonb |
| audio_tracks | 3 | M | I project_id, position | project_id uuid → content_projects · position integer · asset_id uuid → media_assets · offset_ms integer |
| subtitle_tracks | 3 | M | U project_id, language, revision | project_id uuid → content_projects · language text · revision integer · asset_id uuid → media_assets |
| render_jobs | 3 | X | I project_id, state | project_id uuid → content_projects · state text · manifest jsonb · result_id uuid → media_assets? |
| quality_reviews | 3 | O | U asset_id, revision | asset_id uuid → media_assets · revision integer · checks jsonb · decision text |
| creative_features | 7 | L | U project_id, feature | project_id uuid → content_projects · feature text · value jsonb · origin text |

## Discovery

| Relation | Phase | Class | Access | Domain columns |
|---|---:|---|---|---|
| research_sources | 4 | P | U name | name text · terms_ref text · allowed_uses jsonb |
| research_runs | 4 | P | I source_id, state | source_id uuid → research_sources · state text · query_hash text |
| trend_clusters | 4 | P | I market, label | market text · label text · features jsonb |
| trends | 4 | P | I cluster_id, state | cluster_id uuid → trend_clusters · state text · name text · first_seen timestamptz |
| trend_snapshots | 4 | P | U trend_id, observed_at | trend_id uuid → trends · observed_at timestamptz · run_id uuid → research_runs · signals jsonb |
| competitors | 4 | P | I label, market | label text · market text · niche text |
| competitor_accounts | 4 | P | U platform, external_id | platform text · external_id text · competitor_id uuid → competitors |
| reference_videos | 4 | P | U source_id, reference_key | source_id uuid → research_sources · reference_key text · competitor_account_id uuid → competitor_accounts? · rights_ref text |
| reference_analyses | 4 | P | U reference_id, revision | reference_id uuid → reference_videos · revision integer · features jsonb · confidence numeric(24,9) |
| content_opportunities | 4 | L | I brand_id, state | brand_id uuid → brands · state text · trend_id uuid → trends? · analysis_id uuid → reference_analyses? · score numeric(24,9) |

## Distribution

| Relation | Phase | Class | Access | Domain columns |
|---|---:|---|---|---|
| social_accounts | 5 | A | U platform, external_id | platform text · external_id text · brand_id uuid → brands · state text · timezone text |
| account_connections | 5 | S | I account_id, state | account_id uuid → social_accounts · state text · secret_ref text · expires_at timestamptz? |
| account_permissions | 5 | S | U connection_id, scope | connection_id uuid → account_connections · scope text · granted boolean |
| account_health_checks | 5 | P | I account_id, observed_at | account_id uuid → social_accounts · observed_at timestamptz · status text |
| platform_capabilities | 5 | P | U account_id, capability | account_id uuid → social_accounts · capability text · available boolean · verified_at timestamptz |
| publication_drafts | 5 | C | U project_id, account_id, revision | project_id uuid → content_projects · account_id uuid → social_accounts · revision integer · caption text · digest text · asset_id uuid → media_assets |
| publications | 5 | C | U intent_key | intent_key text · draft_id uuid → publication_drafts · account_id uuid → social_accounts · project_id uuid → content_projects · external_id text? · state text · published_at timestamptz? |
| publication_attempts | 5 | X | U publication_id, ordinal | publication_id uuid → publications · ordinal integer · external_job text? · state text · error_code text? |
| publication_variants | 5 | C | U draft_id, label | draft_id uuid → publication_drafts · label text · asset_id uuid → media_assets |
| publishing_slots | 5 | A | U account_id, scheduled_at | account_id uuid → social_accounts · scheduled_at timestamptz · publication_id uuid → publications · state text |
| disclosure_records | 5 | O | U draft_id, kind | draft_id uuid → publication_drafts · kind text · value jsonb · basis text |

## Observations

| Relation | Phase | Class | Access | Domain columns |
|---|---:|---|---|---|
| metric_definitions | 6 | P | U platform, name, version | platform text · name text · version integer · unit text · denominator text? · basis text |
| metric_snapshots | 6 | P | U publication_id, definition_id, observed_at, revision | publication_id uuid → publications · definition_id uuid → metric_definitions · observed_at timestamptz · revision integer · value numeric(24,9)? · unavailable_reason text? · source text |
| account_metric_snapshots | 6 | P | U account_id, definition_id, observed_at, revision | account_id uuid → social_accounts · definition_id uuid → metric_definitions · observed_at timestamptz · revision integer · value numeric(24,9)? · unavailable_reason text? |
| audience_insights | 6 | P | I account_id, period_start | account_id uuid → social_accounts · period_start timestamptz · segment text · metrics jsonb |
| comments | 8 | P | U publication_id, external_id | publication_id uuid → publications · external_id text · parent_ref text? · body text · posted_at timestamptz |
| comment_classifications | 8 | P | U comment_id, revision | comment_id uuid → comments · revision integer · category text · confidence numeric(24,9) |
| reply_drafts | 8 | P | U comment_id, revision | comment_id uuid → comments · revision integer · body text · state text |
| engagement_actions | 8 | P | U operation_key | operation_key text · draft_id uuid → reply_drafts · state text · external_id text? |

## Evidence

| Relation | Phase | Class | Access | Domain columns |
|---|---:|---|---|---|
| hypotheses | 7 | L | I brand_id, state | brand_id uuid → brands · state text · question text · primary_metric_id uuid → metric_definitions |
| experiments | 7 | L | I hypothesis_id, state | hypothesis_id uuid → hypotheses · state text · decision_rule jsonb · window_hours integer |
| experiment_variants | 7 | L | U experiment_id, label | experiment_id uuid → experiments · label text · changes jsonb |
| experiment_assignments | 7 | L | U experiment_id, project_id | experiment_id uuid → experiments · project_id uuid → content_projects · variant_id uuid → experiment_variants · block_key text |
| experiment_results | 7 | L | U experiment_id, revision | experiment_id uuid → experiments · revision integer · cohort jsonb · estimate numeric(24,9)? · uncertainty jsonb · decision text |
| performance_baselines | 7 | L | U account_id, definition_id, cohort_hash, as_of | account_id uuid → social_accounts · definition_id uuid → metric_definitions · cohort_hash text · as_of timestamptz · median numeric(24,9) · count integer |
| learning_insights | 7 | L | I result_id, scope | result_id uuid → experiment_results · scope text · observation text · confidence numeric(24,9) |
| learning_recommendations | 7 | L | I insight_id, state | insight_id uuid → learning_insights · state text · proposed_change jsonb |
| strategy_versions | 7 | L | U brand_id, version | brand_id uuid → brands · version integer · recommendation_id uuid → learning_recommendations? · policy jsonb |
| feature_statistics | 10 | L | U account_id, feature, as_of | account_id uuid → social_accounts · feature text · as_of timestamptz · sample_size integer · estimate numeric(24,9) |
| training_datasets | 12 | L | U digest | digest text · manifest_ref text · rights_review text · state text |
| model_evaluations | 12 | L | U model_id, dataset_id, revision | model_id uuid → ai_models · dataset_id uuid → training_datasets · revision integer · metrics jsonb · decision text |

## Commercial

| Relation | Phase | Class | Access | Domain columns |
|---|---:|---|---|---|
| sponsorships | 11 | F | I brand_id, state | brand_id uuid → brands · state text · client_ref text · currency text · amount numeric(24,9) |
| campaigns | 11 | F | U sponsor_id, label | sponsor_id uuid → sponsorships · label text · deliverables jsonb |
| revenue_entries | 11 | F | U source, statement_line | source text · statement_line text · publication_id uuid → publications? · campaign_id uuid → campaigns? · amount numeric(24,9) · currency text · fx numeric(24,9) · myr numeric(24,9) · realized_at timestamptz? |
| revenue_adjustments | 11 | F | U revenue_id, reference_key | revenue_id uuid → revenue_entries · reference_key text · delta numeric(24,9) · reason text |

## Additional integrity rules

- Add project_id in costs and runs as a nullable FK from phase 3. Keep operation keys for expenses incurred before a project exists. Verify generic scope and target references using a closed registry.
- Enforce at most one selected variant per scene with a partial unique index. A project and storyboard must resolve to the same script lineage. Constrain experiment assignment to a variant belonging to the named experiment.
- Add a unique key on account and external publication ID where present. Ensure draft, project and account agree. Store access-dependent external identifiers under source retention rules even in creative records.
- Enforce one of numeric value or unavailability reason for every observation. An amended measurement writes a new revision. An identical replay returns the existing measurement. Store cumulative values separately from interval deltas via the definition.
- Require positive durations and sizes, nonnegative reservations, inclusive confidence bounds of zero to one, three-letter currency codes and strictly increasing period boundaries. Use decimal arithmetic, round at settlement and retain billed precision. Record corrections through compensating entries.
- Index runnable steps on state and ready_at, unresolved attempts by external ID, unprocessed events by creation time, and expiry scans by expires_at. Store vectors in a fixed dimension d selected for each model. Apply workspace and access checks before returning any nearest neighbors.

## Trace example

Using compact aliases for UUIDs, project P12 uses version T3. Its first scene has variants V1 and V2. Attempt G1 costs RM2 and fails quality checks. G2 costs RM3 and produces the selected scene. Master M12 feeds two draft revisions for different accounts. Each gets one intent and snapshots at age 24 hours. The project cost remains RM5 before editing charges, with two successful destinations and one creative trial. Check this fixture after each migration.
