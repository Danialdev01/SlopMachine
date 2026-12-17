# Implementation conventions

These are future engineering choices. No package versions or build commands are installed by this blueprint.

## Ownership and interfaces

- Group Laravel actions, policies, validation, events, jobs and query services by [domain](../02-architecture/application-modules.md). Keep authorization and transactions server-side. Controllers translate requests and return typed responses.
- Use typed PHP, explicit time zones, currency-aware values, immutable identifiers and validated enums. Avoid float arithmetic for money. Pin model and schema revisions in each job.
- Group React pages by feature. Use strict TypeScript, shared form primitives, deliberate focus handling, keyboard review and clear text for paused, stale or partial states. UI affordances mirror server permissions.
- Keep Python media handling separate from publication authority. Pin its interpreter, dependencies and FFmpeg build. Use typed request validation, bounded resources, safe argument arrays and an isolated scratch area per job.
- Keep production credentials server-side. Store opaque provider references in events. Log trace, workspace, run, step and attempt IDs without tokens, signed URLs or unrestricted viewer text.

## Changes and compatibility

Name tables in plural snake_case, types in PascalCase, and facts in past tense such as PublicationConfirmed. Use explicit versioned integration contracts. Keep additions optional while deployed consumers are mixed. Introduce new required fields through expand, backfill, switch reads, verify and retire. Never discard historic price, prompt or approval evidence to simplify a migration.

Separate queues for interaction, generation, rendering, publication, analytics and maintenance. Bound concurrency by provider and account. Queue only identifiers and small signed manifests. Every external call needs a declared timeout, retry classification, cost behaviour, data-use scope and reconciliation strategy.

## Review checklist

Pull current requirements and related contracts before implementation. Add a small fixture for the normal path and a failure that would cost money or affect public state. Exercise a replay, cross-workspace denial and a paused operation. Update affected diagrams, field dictionary, acceptance gate and operator explanation in the same change. Record any new provider with the source date, unit, region, expiry and manual fallback. Defer dependencies without a measured purpose.
