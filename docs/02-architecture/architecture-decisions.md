# Architecture decision record

All decisions are proposed for the personal deployment. Reopen a decision with measured evidence and record the migration and rollback before switching.

| Decision | Why it fits the initial workload | Cost or risk | Reconsider when |
|---|---|---|---|
| Modular Laravel application | One transaction can protect budgets, permissions and workflow intent | Shared deploy cadence | A domain repeatedly exhausts independent capacity |
| Inertia and React | Server routing and policy enforcement with interactive media review | Browser tied to app release | Independent clients need a stable public API |
| Python via internal HTTP | Isolates media dependencies from PHP job serialization | Network failures and duplicate callbacks | Worker volume demands a dedicated broker |
| PostgreSQL and optional pgvector | Keep evidence, ownership and vector references near each other | Vector workloads compete for memory | Query latency affects core writes under measured load |
| Redis for wake-ups | Queue work can be prioritized independently | Loss requires durable reconciliation | Recovery lag exceeds operating target |
| External object storage | Keep render bytes off database and boot disk | Egress and grant lifecycle | Repeated transfers dominate render cost |
| External generation initially | Avoid paying for idle GPU time | Provider pricing and drift | A benchmark shows lower all-in cost per accepted local output |
| Immutable creative revisions | Reconstruct why a post was published | More records and retention reviews | Revisit retention periods only, preserve attribution |
| Workspace isolation from day one | Personal brands remain separable | Every query requires ownership checks | Before another customer joins, audit all paths |
| Explicit publication approval | Avoid accidental public posts | Manual review delays | Verified platform permission and trusted-template evidence allow automation |

## Change protocol

Record the bottleneck, baseline, owner, expected improvement, compatibility impact, trial duration and stop threshold. Run a canary with synthetic or owner-approved assets. Preserve the old adapter and billing ledger until all in-flight operations reconcile. Reject migrations that lose project-to-publication history or broaden permissions implicitly.
