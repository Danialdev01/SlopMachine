<?php

return [
    'node_binary' => env('STUDIO_NODE_BINARY', 'node'),
    'worker_key' => env('STUDIO_WORKER_KEY'),
    // PostgreSQL client tools for backup and restore. Empty uses the PATH.
    'pg_bindir' => env('PG_BINDIR'),
    // Reverse proxies (a preview tunnel or a load balancer) whose X-Forwarded-* headers are
    // trusted: empty for none, * for any, or a comma-separated list of addresses.
    'trusted_proxies' => env('TRUSTED_PROXIES', ''),
    // Global stop for every outbound or provider side effect. Reads and local
    // work continue. Production starts paused until each integration is approved.
    'outbound_paused' => (bool) env('OUTBOUND_PAUSED', false),

    'workflow' => [
        'queue' => env('WORKFLOW_QUEUE', 'workflows'),
        // Maximum notifications in flight. The relay leaves the rest pending.
        'queue_limit' => (int) env('WORKFLOW_QUEUE_LIMIT', 20),
        'relay_batch' => 50,
        'lease_seconds' => 60,
        // A sent notification not consumed by a worker in this time is treated as lost.
        'lost_after_seconds' => 120,
        // Delay before attempt n+1. The step's max_attempts bounds retries.
        'retry_seconds' => [5, 30, 120],
    ],

    'providers' => [
        // A price reviewed longer ago than this blocks paid work until re-reviewed.
        'price_review_days' => (int) env('PRICE_REVIEW_DAYS', 90),
        // An owner's spending decision covers one attempt and lapses after this.
        'authorization_hours' => 24,
        // Delay before reconciling a provider job that has not reported a result.
        'reconcile_seconds' => 30,
    ],

    'research' => [
        'clone_remote' => (bool) env('CLONE_REMOTE', false),
        // Automatic planner analysis (Codex subscription). Off: evidence stops at needs_input for a manual import.
        'clone_ai' => (bool) env('CLONE_AI', false),
        'approved_exports' => [], // Reviewed public post URL => authorized HTTPS MP4
        // Exact media hosts an enabled adapter may download from. Empty: no remote fetch is allowed.
        // Adding a host requires a reviewed adapter and platform terms; see docs/05-research/viral-cloner.md.
        'remote_hosts' => array_values(array_filter(explode(',', (string) env('RESEARCH_REMOTE_HOSTS', '')))),
        'max_bytes' => 20971520,
        'max_redirects' => 3,
        'timeout_seconds' => 15,
        // Untrusted caption, transcript or comment text kept per field.
        'text_chars' => 4000,
    ],

    // PLAN2-05. Local measurements only. No hosted OCR or speech service is ever called.
    'analysis' => [
        // none (default: on-screen text is marked unavailable) or tesseract (local English OCR). fixture is test-only.
        'ocr' => env('CLONE_OCR_ENGINE', 'none'),
        // No permitted local speech engine ships with the studio. none marks the transcript unavailable and
        // offers a timestamped text import. fixture is test-only.
        'transcriber' => env('CLONE_TRANSCRIBER', 'none'),
        'scene_threshold' => 10,
        'min_scene_ms' => 200,
        'silence_db' => -50,
        'voice_db' => -35,
        'silence_min_ms' => 300,
        'onset_floor_db' => -45,
        'ocr_frames' => 12,
        'fixture_transcripts' => [],
        'fixture_ocr' => [],
    ],

    // PLAN2-08. Planner adapters. Every external path is off by default; none switches billing accounts.
    'ai' => [
        // Seconds a sign-in and capability probe stays current before it is repeated.
        'probe_seconds' => 300,
        // Lowest Codex CLI version whose exec JSON events, --ephemeral and read-only sandbox the adapter relies on.
        'codex_min_version' => env('CODEX_MIN_VERSION', '0.40.0'),
        // OpenAI, Anthropic and OpenRouter API planners are paid and unverified. They stay disabled until a
        // reviewed integration exists, even when this is true.
        'api_planners' => (bool) env('CLONE_API_PLANNERS', false),
        // Test-only deterministic planner. Ignored outside the testing environment.
        'fixture_planner' => false,
    ],

    // Narration for templates set to a licensed voice. Uses the key saved in AI providers.
    'elevenlabs' => [
        'enabled' => (bool) env('ELEVENLABS_ENABLED', false),
        // Stops new narration at this many characters a month, below the plan's own limit.
        'monthly_characters' => (int) env('ELEVENLABS_MONTHLY_CHARACTERS', 100000),
        // Lines of one video recorded at the same time. Keep it within your plan's concurrency limit.
        'concurrency' => max(1, (int) env('ELEVENLABS_CONCURRENCY', 3)),
    ],

    // Cloud CPU rendering through workers/modal/app.py. Uses the address and token saved in AI providers.
    'modal' => [
        'enabled' => (bool) env('MODAL_ENABLED', false),
        // Container seconds a month. 36000 is ten hours.
        'monthly_seconds' => (int) env('MODAL_MONTHLY_SECONDS', 36000),
        'poll_seconds' => (int) env('MODAL_POLL_SECONDS', 5),
    ],

    // API keys saved in AI providers, used to write films. Each needs paid work on in Settings.
    // Limits count every token, research included, per workspace and month.
    'anthropic' => ['enabled' => true, 'monthly_tokens' => (int) env('ANTHROPIC_MONTHLY_TOKENS', 2000000)],
    'openai' => ['enabled' => true, 'monthly_tokens' => (int) env('OPENAI_MONTHLY_TOKENS', 2000000)],
    'openrouter' => ['enabled' => true, 'monthly_tokens' => (int) env('OPENROUTER_MONTHLY_TOKENS', 2000000)],

    'topics' => [
        'fetch' => env('TOPIC_FETCH', false),
        // Exact HTTPS hosts approved for RSS, news and website topic feeds. Empty: no feed fetch.
        'hosts' => array_values(array_filter(explode(',', (string) env('TOPIC_HOSTS', '')))),
    ],

    'scheduling' => [
        // Scheduled generation and unattended delivery have separate switches, both off by default.
        'enabled' => (bool) env('SCHEDULED_GENERATION', false),
        'automatic_delivery' => (bool) env('SCHEDULED_DELIVERY', false),
        // Failure emails to the address saved on a schedule. In-app notices do not depend on this.
        'failure_email' => (bool) env('SCHEDULE_FAILURE_EMAIL', false),
    ],

    'publishing' => [
        // An owner approval lapses after this or at the end of its schedule window, whichever is first.
        'approval_hours' => 24,
        // A submit with no recorded outcome after this is treated as unknown and must be reconciled.
        'stale_submit_seconds' => 120,
        'youtube' => [
            // fake: deterministic local server, no network. google: real endpoints, needs credentials and approval.
            'driver' => env('YOUTUBE_DRIVER', 'fake'),
            'client_id' => env('YOUTUBE_CLIENT_ID'),
            'client_secret' => env('YOUTUBE_CLIENT_SECRET'),
            // API uploads stay off until the owner enables a verified route. Manual hand-off always works.
            'api_enabled' => (bool) env('YOUTUBE_API_PUBLISHING', false),
            // Public or unlisted releases need a separate owner decision. Private tests only by default.
            'public_allowed' => (bool) env('YOUTUBE_PUBLIC_RELEASE', false),
            // yt-analytics.readonly lets the studio read per-video reports for the bound channel (phase 6).
            'scopes' => ['https://www.googleapis.com/auth/youtube.upload', 'https://www.googleapis.com/auth/youtube.readonly', 'https://www.googleapis.com/auth/yt-analytics.readonly'],
            'google' => [
                'authorize' => 'https://accounts.google.com/o/oauth2/v2/auth',
                'token' => 'https://oauth2.googleapis.com/token',
                'revoke' => 'https://oauth2.googleapis.com/revoke',
                'api' => 'https://www.googleapis.com/youtube/v3',
                'upload' => 'https://www.googleapis.com/upload/youtube/v3/videos',
                'analytics' => 'https://youtubeanalytics.googleapis.com/v2/reports',
            ],
        ],
    ],

    'metrics' => [
        // Scheduled collection makes at most this many report requests per run and keeps the
        // reserve for owner-initiated refreshes. One request per publication per run.
        'quota_per_run' => (int) env('METRICS_QUOTA_PER_RUN', 20),
        'owner_reserve' => (int) env('METRICS_OWNER_RESERVE', 2),
        // Minimum age of a checkpoint before the source is expected to report it.
        'report_delay_minutes' => (int) env('METRICS_REPORT_DELAY_MINUTES', 0),
        // Platform data from a revoked grant is deleted after this many days unless refreshed.
        'revoked_retention_days' => 30,
    ],

    'learning' => [
        // Fewer complete pairs than this is an exploratory pilot. Promotion also needs a replication.
        'min_pairs' => (int) env('LEARNING_MIN_PAIRS', 3),
        // Template recommendations need this many episodes with a mature real report.
        'min_episodes' => (int) env('LEARNING_MIN_EPISODES', 3),
    ],

    'backup' => [
        'path' => env('BACKUP_PATH', storage_path('app/private/backups')),
    ],
];
