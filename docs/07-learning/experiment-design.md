# Testing one creative idea

Before production, register the question, unit, audience, variants, outcome definition, meaningful effect, observation window, precision target, budget, stop rules and decision date. Changes after observing results need a new experiment revision.

```mermaid
flowchart LR
  A[Register hypothesis] --> B[Block comparable slots]
  B --> C[Randomize assignment]
  C --> D[Publish fresh episodes]
  D --> E[Wait for maturity]
  E --> F[Estimate effect and uncertainty]
  F --> G{Decision}
  G --> H[Replicate]
  G --> I[Revise]
  G --> J[Stop]
```

## Example E4

| Decision | Specification |
|---|---|
| Question | Does immediate action improve early attention in MY café comedy? |
| Unit | Independent original episode on one eligible account |
| A | Show the customer cue before the flip |
| B | Show the roti flip within the first second |
| Controls | Oyen v1, 12 seconds, same visual style, no dialogue, matched payoff type |
| Assignment | Plan pairs by posting slot and story difficulty, randomly assign A/B once per pair and record the seed |
| Primary | Proportion reaching second three, if authorized and consistently measured, at seven days |
| Minimum useful gain | Illustrative +5 percentage points, agreed before assignment |
| Secondary | Shares and attributed follows, with cost and quality as guardrails |
| Resource limit | Only approved slots and reserved production funds |
| Stop | Rights issue, cost breach, unavailable primary measurement or critical quality defect |
| Follow-up | Confirm on new episodes before changing the default |

If second-three data is unavailable at planning time, register a different measurable primary outcome before launching. Never swap outcomes after viewing results. Use distinct stories. A cross-post of an episode is a linked observation and cannot supply independent replication.

## Planning evidence

Estimate variability from comparable prior episode pairs or an exploratory pilot. For approximately independent, normally distributed paired differences, a rough two-sided 5% significance and 80% power starting estimate is pairs = ceiling(((1.96 + 0.84) × paired standard deviation / useful effect)²). With an 8 point standard deviation and 5 point target, this gives 21 pairs. Refine for small samples, serial dependence, missing data and the actual allocation method before a confirmatory run. Thirty pilot videos across six groups cannot establish this effect.

## Analysis and actions

Compute paired B minus A differences across mature pairs, report mean, median, uncertainty interval and excluded observations with reasons. Bootstrap independent pair units when enough are available. Inspect sensitivity to outliers, holidays, campaigns and slot imbalance. Report assignment failures and production rejects by arm to reveal survivorship bias.

If the estimate is +6 points with interval −2 to +14, the outcome is uncertain. If the lower bound clears +5 and guardrails pass, seek independent confirmation. If the upper bound falls below the useful effect, reconsider further spending. Otherwise collect only the preregistered remaining evidence or design a new replication. Avoid repeated early success checks. Mark secondary findings exploratory and address multiple comparisons in any confirmatory family.

**Acceptance** — Assignment remains stable on restart. Losing one post does not produce a fake zero. A million views on one episode still count as one creative unit. A revised primary outcome leaves the previous experiment's record intact.
