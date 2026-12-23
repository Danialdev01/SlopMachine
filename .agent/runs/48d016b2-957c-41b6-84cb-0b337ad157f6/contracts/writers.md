# Writers

## Unit and feature: `php artisan test --filter=WritersTest --fail-on-skipped`
All offline: simulated Codex and Claude Code CLIs (FILM_WORKER or stub binaries) and fake OpenAI, Anthropic and OpenRouter HTTP (Http::fake or a local server). Must pass with no skips and include these cases:
- **Routing.** Each of the 5 providers is called with the saved `films.writer` and model. The fake records the endpoint or binary and the model id, and the test asserts both.
- **Missing credentials.** Each provider fails with a readable error and the job is marked failed. A sentinel key such as `sk-test-SENTINEL` must not appear in the job error, the API JSON, the Inertia props or `storage/logs`.
- **Malformed reply.** Non-JSON or a reply missing required plan fields is rejected. The repair round trip sends the error back and saves the second, valid reply. If both replies are bad, the job fails and the earlier plan is kept.
- **429 rate limit.** The job fails with a retryable, safe message and no partial plan is saved.
- **Cancellation.** Cancelling a running job stops it and leaves the plan unchanged.
- **Spending guards.** Paid work off, or the monthly token cap reached, means no HTTP call is made (the fake asserts zero requests) and the reason is shown.

## Browser: `node tests/Browser/production.mjs writers`
Isolated SQLite, its own LARAVEL_STORAGE_PATH and Chromium. No real credentials.
1. Create a film, choose copy and paste, open the prompt and check it is not empty.
2. Paste malformed text and check the error is shown and the draft is unchanged.
3. Paste the valid fixture and check the draft appears.
4. On Idea, Draft, Preview, Generate and Publish (seed later stages with disposable fixtures), pick a different provider and model from the shared picker. After a reload, the picker and the persisted film (DB or `/v1/films/{id}`) must match. Cover all 5 providers plus copy and paste across the steps.
5. Check that no sentinel secret appears in the page HTML.

Write screenshots per step and `results.json` (one entry per assertion, with pass or fail) to `.agent/session/production/writers`. Exit non-zero if any assertion fails.

## Live
No live provider calls or billing. Any live claim needs authorized evidence; without it, report the claim as not verified, never as passing.
