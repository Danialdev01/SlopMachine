# Recovery plan

Proposed recovery targets are 15 minutes of database loss at most, 24 hours for reproducible intermediates and four hours to restore core review and control. Treat a confirmed master as durable only after a verified independent copy. These are targets to test, not measured guarantees.

```mermaid
flowchart LR
  DB[(PostgreSQL)] --> Base[Encrypted base backup]
  DB --> Logs[Continuous WAL archive]
  Objects --> Copies[Independent asset copy]
  Base --> Restore[Isolated restore]
  Logs --> Restore
  Copies --> Restore
  Restore --> Deletions[Reapply erasures]
  Deletions --> Reconcile[Reconcile charges and posts]
  Reconcile --> Owner[Owner review]
```

Use scheduled physical base backups and continuous WAL archival to a separate security boundary. Monitor archival lag even during quiet periods. Test [PostgreSQL point-in-time recovery](https://www.postgresql.org/docs/current/continuous-archiving.html) with matching server and extension versions. Keep encrypted configuration manifests, image digests, versioned infrastructure settings and recoverable key references under separate custody. Host snapshots alone cannot recover externally stored objects.

## Restoration runbook

1. Stop dispatch and revoke old worker leases. Establish the last known good time and record suspected corruption.
2. Recover an isolated host with outbound publishing and spending blocked. Restore compatible images, keys, database base and WAL through the selected recovery point.
3. Reapply deletion records and revocations. Verify tenant boundaries, migrations, media hashes and available grants. Quarantine missing objects.
4. Rebuild ephemeral queues from durable state. Compare outstanding invoice lines, reservations and accepted publications against external receipts. Hold ambiguous outcomes for review.
5. Exercise login, cost reporting and a synthetic render. Measure actual elapsed time and data loss. Obtain owner approval before selectively resuming external activity.

Run monthly sample restores and quarterly full drills. Start with a rolling 14-day recovery chain subject to source-specific restrictions. Preserve all logs needed by the oldest retained base. Enforce expiration and required erasure across copies. A failed drill opens an incident with named owner, due date and mandatory retest.
