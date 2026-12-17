# Financial model in MYR

Use the same reporting window and ownership scope for every ratio. Store original currency, exact provider units, unit price version, charge timestamp, settlement amount and FX evidence. Use integer minor units or fixed decimals. Round at a documented settlement boundary and record conversion or processor differences separately.

## Ledger rules

| Item | Recognition and ownership |
|---|---|
| Estimate | Quote attached to a project, including allowed retries and tax or FX buffer. No actual expense yet. |
| Reservation | Hold against permitted capacity until cancelled, settled or reconciled with the provider. |
| Generation | One entry per chargeable attempt, including unusable clips. Link the provider transaction ID and scene. |
| Shared media | Record once, allocate to projects using documented percentages summing to 100%. |
| Fixed overhead | VPS, monitoring, fixed storage and subscriptions. Show incremental cash and fully loaded views separately. |
| Variable overhead | Usage-based storage, network and GPU time assigned to the originating job if measurable. |
| Labour | Review minutes × owner’s optional hourly rate. Keep economic effort separate from cash outlay. |
| Statement | Estimated creator earnings are provisional. Reconcile settlements against statement IDs and retain timing differences. |
| Refund or reversal | Append a compensating entry with a link to the original charge. Keep the original intact. |

Never double-count failed attempts as both a provider charge and a separate surcharge. If the provider bills a prepaid credit pack, record cash on purchase and consumption against inventory. Document remaining credits and expiry. A monthly report must reconcile the two views.

## Definitions

- Direct production cost = text + image + motion + speech + sound + render + attributable usage. Sum all chargeable attempts including abandoned projects.
- Cost per generated master = production spend / distinct rendered masters in the cohort. State how many passed review.
- Cost per published original = cohort production spend / distinct originals with at least one confirmed publication. Report distribution costs separately.
- Cost per thousand views = attributable spend × 1,000 / comparable views. Use one platform definition throughout.
- Cost per acquired follower = attributable spend / attributable new followers. Label net account growth as a proxy when direct attribution is absent.
- Net RPM = attributable settled receipts × 1,000 / eligible views for the same period.
- Gross contribution = realized receipts less direct production and delivery costs.
- Cash-basis operating result for the management report = settled receipts less operating cash outflows. Also show an allocated result deducting consumed production, delivery, fixed infrastructure, subscriptions and other expenses for the period.
- Return on production spending = (attributed revenue − production cost) / production cost. Express as a percentage.
- Break-even eligible views = round up (attributable cost × 1,000 / positive net RPM).

For absent or zero denominators, show unavailable with the reason. If a statement covers several videos without attribution, retain the unallocated pool. Any estimated split must be labelled and reconcile to the statement. Never allocate a campaign settlement to each cross-post in full.

## Worked example, hypothetical

Thirty originals cost RM150 including RM18 of rejected attempts. Twenty-five are published. Production cost is RM5 per original and RM6 per published original. Delivery costs RM10. Fixed infrastructure and allocated subscriptions total RM90. At RM300 settled income, gross contribution is RM140 and allocated operating profit is RM50. This assumes all costs and receipts belong to the same cohort and ignores tax and owner time.

If one comparable platform accounts for all RM300 on 600,000 eligible views, net RPM is RM0.50. With RM250 attributable total costs, break-even is 500,000 eligible views at that RPM. A different eligibility mix requires a new calculation. This example is arithmetic, not a payout prediction.

## Volume sensitivity

Illustrative MYR generation cost only. Replace assumptions using a dated [provider comparison](../14-references/provider-comparison.md) and actual usable yield.

| Per original | 30 originals | 90 originals | 300 originals |
|---|---:|---:|---:|
| RM1 | 30 | 90 | 300 |
| RM3 | 90 | 270 | 900 |
| RM5 | 150 | 450 | 1,500 |
| RM10 | 300 | 900 | 3,000 |
| RM20 | 600 | 1,800 | 6,000 |
| RM50 | 1,500 | 4,500 | 15,000 |

Model a lean pilot at RM3, a balanced pilot at RM10 and an expensive stress test at RM50 per accepted original. For 30 masters these consume RM90, RM300 and RM1,500 before fixed costs. Ninety cross-posts from the pilot still use 30 masters. Recalculate the expected cost after the first six videos using total spend divided by accepted originals. If none pass, stop paid production for review.
