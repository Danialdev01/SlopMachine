# How a publication changes the next brief

SlopMachine learns first by changing which ideas get tested and which instructions enter future briefs. Updating model weights is a separate, later decision. Every production change should have a recorded reason, owner and reversal path.

```mermaid
flowchart TD
  A[Creative hypothesis] --> B[Assigned variants]
  B --> C[Independent productions]
  C --> D[Eligible snapshots]
  D --> E[Age matched comparison]
  E --> F{Evidence sufficient?}
  F -->|No| G[Keep as observation]
  G --> B
  F -->|Yes| H[Candidate recommendation]
  H --> I[Review and bounded trial]
  I --> J[New strategy revision]
  J --> A
```

## Capability ladder

| Level | Required input | Acceptance gate |
|---|---|---|
| 1. Record | Stable creative, destination and timing IDs | Recover one video's evidence and costs |
| 2. Compare | Mature matched observations | Reproduce the same baseline from a dated snapshot |
| 3. Discover | Versioned creative tags | Inspect counterexamples for every proposed feature |
| 4. Recommend | Eligible evidence and scope | Owner can identify the proposed change and uncertainty |
| 5. Experiment | Locked hypotheses and assignments | No future observations enter assignment decisions |
| 6. Allocate | Repeated outcomes and exploration budget | Preserve a bounded test allocation |
| 7. Optimize costs | Settled cost and quality results | Lower cost per accepted output without quality loss |
| 8. Personalize | Independent audience histories | No automatic transfer between MY and global accounts |
| 9. Evaluate models | Permitted, curated, held-out data | Candidate passes the [model gate](fine-tuning.md) |
| 10. Coordinate brands | Separately authorized accounts and budgets | No cross-brand data leakage or double-counted earnings |

## Feature dictionary

Freeze observable choices before publication. Store planned and realized values separately. Record provenance, unit, confidence, extraction method and feature schema revision. A human correction appends a new observation. Leave hidden or unsupported properties unknown.

| Group | Examples to encode |
|---|---|
| Hook | Opening motion, question, surprise, visual contradiction, subject area fraction, first visible premise in ms |
| Narrative | Premise, conflict, emotion, transformation, payoff class, cliffhanger, loop, number of beats |
| Visual | Character revision, cast size, set, realism, shot lengths, camera motion, light, cut count, saturation |
| Audio | Language, delivery, words per second, silence duration, music role, effect density, subtitle style |
| Distribution | Account, market, local weekday, slot, caption type, posting interval, campaign status |
| Production | Model revision, attempt count, repair type, time, settled cost, quality flags |

## Example decision trail

P12 opened with a roti flip. At seven days the owner sees stronger completion than the latest eligible baseline. The analyst checks missing data, comparable duration, posting slot, promotion and whether the source permits derived comparisons. A single result creates a hypothesis. The experiment manager assigns fresh matched episodes. An independent repeat with a meaningful effect and adequate precision can support a scoped recommendation.

The strategy revision specifies the preferred opening for MY café comedy, the eligible account, evidence IDs, contrary examples, expiry date, monitoring metric and rollback floor. The owner sees the instruction diff. After approval, new briefs use the revision. Existing publications retain their exact lineage. A regression can restore the former eligible version.

## Integrity checks

Maintain separate observations, hypotheses and validated instructions. Never allow a generated explanation to substitute for a measured outcome. When a source changes or rights are withdrawn, recompute eligible comparisons and invalidate affected learning records. Keep a minimum novelty allocation, track near duplicates and schedule rechecks for stale recommendations.

**Acceptance** — Follow any changed prompt back to an approved strategy, eligible experiment and permitted source. An observation without enough independent evidence must remain outside default prompt assembly. See [memory policy](../04-ai/agent-memory.md).
