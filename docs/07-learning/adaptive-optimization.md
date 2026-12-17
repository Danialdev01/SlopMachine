# Allocating future production

During discovery, divide approved creative slots approximately evenly among Pet Comedy, Talking Objects and Impossible ASMR in each market. The [pilot](../10-content/content-strategy.md) targets five originals per market and family where budget allows. Defer unfilled slots rather than exceeding a cap.

## Allocation after repeated evidence

| Group | Starting share | Example with 20 eligible slots |
|---|---:|---:|
| Proven formats | 70% | 14 |
| Variations of promising formats | 20% | 4 |
| New ideas and emerging trends | 10% | 2 |

Use largest-remainder rounding with a carried allocation balance for small batches. Preserve a novelty slot over each ten-slot cycle. Reserve confirmatory experiment slots before adaptive selection. With no proven format, return to discovery. Recheck rights, novelty, account fatigue, quality and limit reservations before dispatch.

## Progression of methods

1. Start with medians and matched examples. A small catalogue needs interpretable comparisons.
2. Add uncertainty intervals after enough independent results exist. Keep sparse formats visible.
3. Estimate posterior outcomes by format. For a simple example define success as exceeding a fixed predeclared seven-day share-rate threshold with acceptable cost and quality. Count one eligible mature episode per trial.
4. Use a Beta(1,1) starting distribution for this binary illustration. Six successes and four failures yield Beta(7,5), mean 7/12. A new format with one success and no failure yields Beta(2,1), mean 2/3 with substantial uncertainty. Neither mean guarantees future results.
5. Thompson sampling draws one success probability per eligible format and proposes the highest draw within the permitted allocation. Record candidates, posterior parameters, random seed, chosen action and estimated assignment probability. Leave immature outcomes pending.
6. With sufficient data, fit partially pooled estimates across compatible formats. Validate each audience separately before allowing any shared prior. Contextual selection can include market, duration and slot known at decision time.
7. For cost-aware allocation compare expected incremental value against expected complete cost, including failed generations. A probability of success is not monetary revenue. Restrict spending when monetary conversion cannot be calibrated.

## Drift and rollback

```mermaid
flowchart LR
  A[Candidate strategy] --> B[Offline replay]
  B --> C[Limited trial]
  C --> D{Quality and cost pass?}
  D -->|Yes| E[Promote active pointer]
  D -->|No| F[Restore eligible previous revision]
  E --> G[Monitor mature windows]
  G -->|Regression| F
```

Before promotion, replay decisions against historical data available at that time. A replay checks constraints and plausibility. It cannot observe outcomes of unchosen actions. Use a randomized holdout for comparison. Pause after a critical rights or cost breach. Two comparable mature windows below a predeclared performance floor trigger review. Check source definition changes, audience drift and material novelty before reverting.

**Acceptance** — Simulate 20 slots, a depleted budget, delayed observations and a model change. Confirm correct quotas, no new spending beyond the limit and reproducible choices. Reserve experiments independently so the most recent winner cannot consume every slot.
