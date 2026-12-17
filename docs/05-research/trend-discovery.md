# Trend discovery

The research run asks which creative patterns deserve a small test in a specific market. A claim about a single popular post starts as an observation. Several distinct creators, independent examples and repeated measurements increase confidence.

```mermaid
flowchart LR
  A[Permitted observations] --> B[Deduplicate references]
  B --> C[Group creative features]
  C --> D[Measure change over time]
  D --> E[Review evidence and rights]
  E --> F[Rank opportunities]
  F --> G[Propose test]
```

## Source register

| Candidate source | Access and cost gate | Freshness and fallback |
|---|---|---|
| YouTube public metadata | Authorized API project, approved purpose and quota. Check restrictions on derived metrics before use | Record discovery time and post age. Use owner-curated links where comparison is unavailable |
| TikTok discovery | Only approved discovery products or licensed feeds with the relevant rights | Capture dated manual observations if automated access is unavailable |
| Instagram | Scoped connected-account insights for eligible accounts | Label account-specific signals separately from broad market trends |
| Facebook | Permitted public links or supplied material | A link may provide only attribution |
| Google Trends | Permitted export or enabled data service | Record country, query, window and retrieval date. Search interest is a proxy |
| Trade reports and licensed feeds | Record publisher, licence, fee, scope and expiry | Distinguish publication date from sample dates |
| Creator submissions and competitor list | Explicit review and provenance | Recheck changed or deleted references |
| Own comments and performance | Permission and downstream-use checks | Remove private details and record which eligible account supplied the signal |

Consult the [platform rules](../14-references/platform-policies.md) before enabling a connector. A missing licence, auth, permitted purpose, quota or dated review disables the relevant automatic step. Never substitute fabricated engagement.

## Collection design

Each run has a market, language, time range, source list, request allowance and checkpoint. Collect only allowed fields. Store canonical source ID, post date when known, observation time, creator key, permitted engagement, source quality and use restrictions. Preserve originals separately from inferred labels. Repeat retrieval for the same source, ID and observation slot must be idempotent.

Group on reusable creative features such as a role reversal, a delayed reveal and a café setting. Inspect near duplicates to distinguish independent work from reposts. Keep one observation per underlying item per slot. Track first and last observation, number of distinct creators, growth, market fit, saturation, production effort, expiry risk and contrary evidence.

## Lifecycle

| State | Proposed evidence rule |
|---|---|
| Unverified | One example or an unsupported claim |
| Emerging | Multiple independent dated examples in a relevant audience |
| Accelerating | Comparable observation windows show increasing adoption velocity |
| Established | Repeated demand across several windows |
| Saturated | Many interchangeable executions with weakening median response |
| Declining | Demand falls across comparable windows |
| Archived | No current evidence or rights expire |

Missing observations freeze the classification with a stale flag. Reopening a trend creates a new evidence window. Test a feed outage, a mirrored repost, an undated screenshot and a seasonal resurgence. Only the last should create a fresh opportunity after review.

Next read [competitor monitoring](competitor-monitoring.md) and [opportunity scoring](opportunity-scoring.md).
