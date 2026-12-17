# From a published ID to usable evidence

```mermaid
flowchart TD
    A[Confirmed release] --> B[Check access and reporting delay]
    B --> C[Fetch eligible report]
    C --> D[Validate account and period]
    D --> E[Store permitted observation]
    E --> F{Use permitted?}
    F -->|Display| G[Native report]
    F -->|Analyze| H[Comparable cohorts]
    F -->|Expired| I[Refresh or delete]
```

Anchor age to actual publication. Schedule candidates at 15 minutes, 1, 3, 6, 12, 24, 48 and 72 hours, then days 7, 14, 30 and 90. Coalesce overdue fetches, prefer daily reports for delayed sources, and reserve quota for owner actions. A report fetched at day three cannot reconstruct hour one without explicit historical windows.

Store workspace, account, publication, source, API version, metric definition, unit, aggregation, period, observed time, fetched time, provenance, allowed uses, refresh deadline and revision. Key observations by source, publication, definition, period and effective time. Replays do not double-count. Preserve permissible corrections with supersession metadata. A reduced count can reflect moderation or revised measurement.

| Field | Example value | Interpretation |
|---|---|---|
| views | 1200 | Cumulative starts for one definition |
| shares | 24 | Same publication and window |
| saves | null | Field unsupported, not zero |
| attributed follows | null | Account delta alone is insufficient |
| elapsed hours | 24.2 | Compare with like-aged releases |

For permitted synthetic test data this gives a 2% share rate. At 48 hours 1,800 cumulative starts means 600 additional starts, never 3,000 total. For a zero denominator return unknown. Reject an incompatible numerator or reporting period. Store platform currency separately from converted MYR.

## Eligibility before learning

Check allowed use independently for display, calculations, cross-account analysis, AI processing, export and model training. Missing authorization denies that use. Propagate deletion to stored excerpts, vectors and derived evidence as required. Keep a rights-cleared synthetic fixture for testing. Apply the [learning definitions](../07-learning/metrics.md) only after these checks. Measure upload delivery, qualified views and revenue separately.

Acceptance requires a quota failure to leave the last successful value labelled stale, a duplicate fetch to leave totals unchanged, and a corrected report to trigger recomputation only for permitted dependent evaluations.
