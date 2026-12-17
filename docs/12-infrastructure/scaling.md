# Scaling by measured bottleneck

```mermaid
flowchart LR
  Single[Single VPS] --> Media[Separate media host]
  Media --> Data[Managed database if needed]
  Data --> Pool[Parallel render slots]
  Pool --> GPU[Optional GPU jobs]
  GPU --> Analysis[Independent analytics]
  Analysis --> Tenants[Audited tenant separation]
```

The sequence illustrates available expansion points. Skip any change that fails to improve the measured bottleneck.

| Signal | First experiment | Rollback condition |
|---|---|---|
| Rendering delays owner actions | Compare a dedicated CPU worker on identical fixtures | Transfer overhead or cost outweighs latency reduction |
| Database competes with rendering | Review indexes and isolate IO before managed migration | Restore or extension compatibility fails |
| Render backlog misses planned windows | Add one slot with per-workspace concurrency caps | Memory pressure, scratch growth or provider throttling |
| Repeated paid video workload | Compare cloud GPU with API on the same briefs | Lower usable quality, unacceptable setup cost or unsupported rights |
| Large cohort reads slow writes | Use prepared aggregates, then a read replica if justified | Lag leads to stale approval or allocation decisions |
| Multiple customer workloads | Quota enforcement and noisy-neighbour testing | Any cross-workspace visibility or budget leakage |

## Example capacity estimate

For 30 projects per month, four scenes each and two attempts per scene, plan for 240 scene attempts. At a hypothetical five minutes per attempt this occupies 20 slot-hours. A burst of 24 attempts with a two-hour deadline consumes two slots at perfect utilization. Reserve a third for variability only if memory, quotas and cost allow. Separate provider wait time from CPU work before buying capacity.

Benchmark cost per accepted output including idle provisioning, model startup, storage, egress, retries and operator time. Expand only after a representative trial meets quality, latency and spending limits. Drain old leases, retain rollback capacity and stop new allocation on any duplicate side effect.
