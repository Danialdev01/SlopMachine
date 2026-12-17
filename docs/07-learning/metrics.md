# Measurement dictionary

A snapshot describes one publication at one actual collection time. Capture workspace, account, platform, remote ID, publication time, requested age, observed age, received time, measurement period, metric definition revision, permitted uses and collection state. Keep source-reported values separate from calculated fields. Use only allowed operations from [platform policy](../14-references/platform-policies.md).

## Observation windows

| Age | Question | Use |
|---|---|---|
| 15 min, 1 h, 3 h | Did delivery begin? | Diagnostics only when data exists |
| 6 h, 12 h | Is distribution accelerating? | Provisional operational alert |
| 24 h, 48 h, 72 h | Is attention persistent? | Matched early comparisons |
| 7 days | Did the primary pilot outcome mature? | Default experiment readout |
| 14 and 30 days | Did late distribution change the picture? | Durability and financial review |
| 90 days | Does the creative still earn or attract attention? | Longer-term evaluation where retained use is authorized |

These are requested checkpoints. Respect quotas, permissions, freshness and report granularity. Use actual publication time in UTC. A delayed seven-day checkpoint taken on day ten is recorded at day ten unless the source supports a genuine seven-day interval. Deduplicate repeated receipts. Preserve a corrected value as a revision subject to retention requirements.

## Derived fields

| Name | Calculation | Interpretation guard |
|---|---|---|
| Hook retention | Eligible starts reaching a declared timestamp / eligible starts | Require the same timestamp and view definition |
| Engagement | (likes + comments + shares) / eligible views | Counts events and can exceed one per viewer |
| Share or save rate | Respective event count / eligible views | Keep missing events unknown |
| Completion | Finished plays / eligible starts | Require a matched definition of finish |
| Follower conversion | Post-attributed new followers / eligible views | An account-wide increase cannot be assigned to one post |
| Average percentage viewed | Average watched seconds / duration seconds × 100 | Replays may lift this above 100% |
| Replay | Eligible repeat plays / eligible initial plays | Do not infer this solely from average duration |
| View velocity | Difference in comparable cumulative views / actual elapsed hours | Flag downward revisions before interpretation |
| Production cost per thousand | Allocated cost / views × 1,000 | Include rejected attempts and state allocation method |
| Revenue per thousand | Attributed revenue / eligible views × 1,000 | Preserve currency, period and pending status |
| Return on production spend | (attributed revenue − production cost) / production cost | Excludes fixed overhead unless explicitly allocated |

A missing denominator, zero denominator or incompatible period yields null with a reason. An observed count of zero remains zero. Treat paid and organic exposure separately. Do not mix unique viewers with impressions or platform-specific play counts. Only aggregate within compatible definitions. Recheck permissions for calculation, retention, display and training independently.

## Synthetic example

A 12-second sketch receives 10,000 eligible starts and views under a fictional single definition. There are 7,000 finishes, 180 shares, 35 attributed followers, nine seconds of average watch, RM8 production cost and RM12 attributed receipts. Completion is 70%, shares 1.8%, follower conversion 0.35%, average viewed 75%, cost per thousand RM0.80, revenue per thousand RM1.20 and production return 50%. The RM4 difference still has to cover fixed costs.

A second publication of the same master has its own denominator and performance. Count its shared master cost once at project level or allocate it across publications with fractions summing to one. Reconcile both views before reporting profit.

**Tests** — Exercise null counts, true zeros, late observations, revised historical reports, changes in metric semantics and one master with three destinations. See [scoring](scoring-algorithms.md).
