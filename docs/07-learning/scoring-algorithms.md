# Interpreting performance

Scores are optional summaries for sources that allow the calculation. Show raw authorized observations, measurement age, comparison cohort, coverage and uncertainty alongside each score. Hold a missing score rather than substituting an unrelated metric.

## Build the baseline

Select earlier eligible publications for the same account, platform, market, format, duration band, distribution type and measurement age. Exclude the candidate, incompatible definition revisions and future observations. Freeze the baseline at experiment registration. Use the latest 30 eligible observations as an initial window, and show exploratory evidence only below ten comparators. These defaults need calibration.

Convert a higher-is-better value to a midrank percentile using 100 × (number lower + half the number equal) / cohort size. A value exceeding six of ten observations and tied with two scores 70. Reverse the ranking for costs when reporting efficiency.

## Creative index

| Feature | Weight | Fictional percentile |
|---|---:|---:|
| Hook retention | 15% | 80 |
| Average percentage viewed | 20% | 70 |
| Completion | 15% | 60 |
| Shares | 15% | 90 |
| Follower conversion | 15% | 50 |
| Replays | 10% | unavailable |
| Saves | 5% | unavailable |
| Meaningful engagement | 5% | 80 |

Meaningful engagement counts eligible substantive questions, requests or feedback per eligible view using a reviewed classification rule. Exclude suspected spam, duplicates and the creator's own replies. When comment processing is unavailable, omit this component.

The observed weighted sum is 12 + 14 + 9 + 13.5 + 7.5 + 4 = 60. Coverage is 85%. The normalized index is 60 / 0.85 = 70.59. Display the observed component set. Recompute comparisons on a common eligible feature set. Below a proposed 70% coverage, show components only. With no components return null. Several retention features overlap, so use one preregistered primary metric for experimental decisions.

## Six views of a decision

| View | Display |
|---|---|
| Creative | Index plus human quality review |
| Distribution | Same-age views relative to account median and recent velocity |
| Audience growth | Attributed follows per thousand eligible views and returning audience where available |
| Commercial | Realized receipts less allocated costs, including pending adjustment flag |
| Efficiency | Cost per accepted second, first-pass yield and manual minutes |
| Confidence | Number of independent projects, coverage, interval and freshness |

## Relative breakout labels

For a positive mature median and sufficient comparators, use same-age views divided by median. Below 0.5 is underperforming. From 0.5 to below 1.5 is typical. From 1.5 to below 3 is promising. From 3 to below 10 is breakout. At least 10 is exceptional. Show absolute reach separately. A 1,200-view result against 100 can be exceptional on a small account.

**Tests** — Check the exact 0.5, 1.5, 3 and 10 boundaries, all-equal midranks, zero median, an unavailable replay measure and a promoted outlier. A breakout alerts the owner but never promotes a strategy automatically.
