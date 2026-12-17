# One master, independent releases

A project is the original idea and production history. A variant is an immutable render plus destination metadata. A publication is one intended release for one account. A retry belongs to the same release. Require an explicit second editorial decision to publish again.

```mermaid
flowchart LR
    A[Approved variant] --> B{Live checks pass?}
    B -->|No| C[Hold or export]
    B -->|Yes| D[Reserve release]
    D --> E[Submit once]
    E --> F{Confirmed?}
    F -->|Unknown| G[Reconcile]
    G --> F
    F -->|Yes| H[Record actual visibility]
    F -->|Rejected| I[Repair or review]
    C --> J[Owner provides post ID]
    J --> H
```

## Release record

```json
{
  "release": "rel-my-012-yt",
  "project": "oyen-012",
  "account": "my-youtube-01",
  "asset_digest": "illustrative-digest",
  "metadata_version": 3,
  "visibility": "private",
  "scheduled_utc": "2026-12-20T12:00:00Z",
  "display_zone": "Asia/Kuala_Lumpur",
  "approval": "approval-41",
  "synthetic_review": "disclose",
  "attempt": 1
}
```

Bind the approval to account, bytes, caption, cover, audience, visibility, disclosure, schedule window and rights. A meaningful edit invalidates it. Recheck rights, grants, platform rules, emergency pause and account limits immediately before submission. Apply the strictest applicable autonomy limit. A missed slot goes back for scheduling if the approved window has closed.

## Recovery table

| Evidence | Next action |
|---|---|
| Local validation failed | Show the exact field. Never enqueue a transfer |
| Rate limited before acceptance | Respect provider delay and approved window |
| Expired token | Refresh once under a connection lock or reconnect |
| Timeout after bytes sent | Look up session, container or recent owned posts. Hold when inconclusive |
| Post processed but private | Record actual visibility, require a new decision before changing it |
| Owner exported file | Keep pending until a confirmed ID or cancellation |
| Post later deleted | Stop collection and apply retention and deletion policy |

Example test fixture: YouTube confirmed, Instagram processing, TikTok exported. Display one confirmed release, one processing, one awaiting owner. Replaying the workflow must leave the YouTube ID and TikTok package unchanged. No automatic deletion of successful siblings.
