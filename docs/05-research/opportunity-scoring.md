# Choosing a production opportunity

Filter candidates before comparing them. A high score cannot clear a rights hold, a blocked destination, a missing budget or an unapproved sponsor claim. A candidate may stay in research while ineligible for generation.

## Initial scoring worksheet

| Dimension | Weight | Scale from 0 to 100 | Oyen fixture |
|---|---:|---|---:|
| Growth velocity | 20% | Percentile of recent change within a permitted comparable cohort | 80 |
| Audience compatibility | 20% | Fraction of language, cultural context, interest and access checks passed | 75 |
| Historical performance | 15% | Percentile of mature matched creative results | 60 |
| Originality | 15% | Independent premise, cast, progression and ending, 25 points each | 100 |
| Feasibility | 10% | Fraction of tested cost, time, skill and model requirements met | 75 |
| Commercial potential | 10% | Review of brand fit, rights, eligibility and repeat value | 75 |
| Low saturation | 5% | 100 minus observed saturation percentile | 40 |
| Reusability | 5% | Distinct viable directions, capped at four for scoring | 100 |

Multiply each observed score by its fractional weight, sum, then divide by the sum of observed weights. The worked example yields 77.0 / 100 from 16 + 15 + 9 + 15 + 7.5 + 7.5 + 2 + 5. With no historical performance, 68 / 0.85 = 80 at 85% coverage. Both the missingness and the higher estimate must remain visible.

## Confidence and allocation

- High coverage means at least 80% of weighted inputs are present. Medium means 60–79%. Lower coverage stays in discovery.
- Label single-source, stale or highly correlated evidence low confidence regardless of coverage. Assign cold-start ideas to exploration rather than comparing their scores directly with mature candidates.
- Compare eligible ideas within audience and planned experiment allocation. Break ties using lower expected cost per accepted result, then earlier review date.
- Keep user overrides with rationale and expiry. Store the scoring revision, component values, source IDs, evidence window, eligibility decisions and rejected alternatives.

## Calibration

Compare rank bands against later seven-day results and production costs. Log which ideas were actually selected. Because unproduced concepts have no outcome, sample eligible lower ranks deliberately before judging whether the score is predictive. Adjust weights through a versioned experiment. If every dimension is missing, return an unknown score. Validate weights sum to one and reject out-of-range values.
