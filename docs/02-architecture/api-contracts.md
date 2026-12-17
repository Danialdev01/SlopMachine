# Versioned application contracts

These are proposed endpoint contracts. UI commands use authenticated sessions and CSRF validation. Internal workers use a private network and service identity. In both cases the receiving side resolves the referenced objects within the authorized workspace.

| Verb and route | Input | Success | Conflict or failure |
|---|---|---|---|
| POST /v1/drafts/{id}/promote | `brand_id`, `revision`, `budget_limit_minor`, optional `audio` | 201 with project and idea IDs and project revision, 200 for replay | 404 for hidden or archived drafts, 409 for stale revision or changed settings |
| POST /v1/projects/{id}/runs | `revision`, `template_version`, `budget_limit_minor`, `request_key` | 202 with run and replay flag | 409 for stale project or template, exceeded limit, conflicting key or frozen budget |
| GET /v1/runs/{id} | Optional known revision | 200 with state, blockers, costs and progress | Inaccessible run hidden |
| POST /v1/approvals/{id}/decisions | Target digest, decision, reason | 200 with recorded decision | Approval expired or changed |
| POST /v1/publications/{id}/schedule | UTC instant, account, disclosure, digest | 202 with intent ID | Unsupported capability |
| POST /v1/runs/{id}/cancel | Revision, reason | 202 with cancellation state | Already settled external effects remain |
| POST /internal/v1/jobs | Scoped manifest | 202 with stable job ID | Reused key with mismatched bytes |
| GET /internal/v1/jobs/{id} | Attempt identity | 200 with heartbeat and state | Unknown job requires reconciliation |
| POST /internal/v1/results | Signed result | 200 for accepted or identical replay | Stale fence or unexpected artifact |

The two project routes are implemented. Promotion uses the draft format at version 1, 12 seconds, 9:16 and the active brand audience. Audio defaults to `no_dialogue` and also accepts `silent` or `voiceover`. Limits are integer MYR sen. Zero is valid. Promotion reserves no funds. Project runs use the free fake model with fixed Oyen output for workflow testing. The original standalone fixture endpoint remains available at `POST /v1/runs`.

## Example request to the media service

```json
{
  "schema": "render.v1",
  "workspace": "ws_my",
  "step": "st_124",
  "attempt": "a_2",
  "fence": 4,
  "trace": "trace_oyen_12",
  "inputs": [{"asset": "clip_1", "grant_ref": "read_17", "in_ms": 0, "out_ms": 12000}],
  "output": {"grant_ref": "write_12", "width": 1080, "height": 1920, "fps": 30},
  "limits": {"seconds": 180, "scratch_bytes": 500000000, "input_bytes": 40000000, "frames": 360, "pixels_per_frame": 2073600, "output_bytes": 30000000}
}
```

Example identifiers are symbolic. Grant references resolve only through the authenticated service. Include timestamp, nonce, request digest, key ID and signature over method, path, time, nonce and exact body. Reject invalid signatures, replayed nonces and skew beyond the configured window. A legitimate retry uses a new signature and nonce with the original idempotency key.

```json
{
  "schema": "render.result.v1",
  "attempt": "a_2",
  "fence": 4,
  "status": "succeeded",
  "duration_ms": 12000,
  "bytes": 8700000,
  "asset": "master_12",
  "sha256": "b1bf66bffd923dcbd10d8455f84bca123788305ac5b6f19c3f12855622db4cb0"
}
```

## Error semantics

```json
{"code":"stale_revision","retryable":false,"trace":"trace_oyen_12","current_revision":8,"action":"refresh_and_review"}
```

Use 401 for invalid identity, 403 for denied action, 404 for concealed or absent records, 409 for conflicts, 422 for invalid fields, 429 for throttling and 503 for temporary unavailability. Validate required fields and enum values before processing. Add optional response fields within a version. Breaking changes require a new version and a compatibility window until prior in-flight work drains.

**Test.** Submit the example twice with valid distinct nonces. One job executes. Alter the requested duration under the same key and expect 409. No signed URLs, credentials or raw provider errors appear in user-facing diagnostics.
