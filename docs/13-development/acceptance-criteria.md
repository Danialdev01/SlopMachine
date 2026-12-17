# Release gates

Every gate records owner, date, revision, environment, fixture or live evidence, expected and observed result, redacted trace and next action. Current application gates are **unexecuted**. Use pass, fail, blocked or untested. A fixture pass never implies platform authorization.

| Gate | Required evidence for passage | Block or revert when |
|---|---|---|
| Foundation | Readable README, all linked records reachable, calculations and examples checked | Missing decision or unsupported claim |
| Private core | Successful owner action and rejected second-workspace request | Data crosses a workspace or brand |
| Paid work | Atomic cap test, traceable price and receipt, freeze drill | Cost unknown or duplicated |
| Creative | Human approval, provenance, complete decode and matching digest | Repetition, unlicensed media or unresolved defect |
| Delivery | Correct account, current authorization, approved privacy and exactly one reconciled ID | Unknown delivery state or obsolete approval |
| Manual export | Matching file and metadata, visible outstanding action | Download misreported as publication |
| Measurement | Definition, period, source, permissions and stale handling | Mismatched account, prohibited purpose or misleading aggregation |
| Learning | Traceable hypothesis, maturity, uncertainty and rollback | No replication or incompatible cohort |
| Autonomy | Explicit ceiling, budget checks, pause and recovery evidence | Provider requires further interaction or emergency stop set |
| Finance | Settled revenue, unrecovered failures and shared-cost allocation reconcile | Estimates treated as cash |
| Training | Authorized lineage, disjoint evaluation, reproducible baseline and revert path | Leakage, missing permissions or degradation |
| SaaS | Tenant export and deletion, licensing, quotas and cross-tenant tests | Missing rights to offer a provider or unsafe customer isolation |

Review [phase dependencies](roadmap.md) before opening the next gate. On a failed release freeze affected actions, preserve permitted evidence, choose the last known good configuration, reconcile outstanding effects and add the reproduction to the [failure suite](testing-strategy.md). No growth target overrides a safety, financial or identity failure.
