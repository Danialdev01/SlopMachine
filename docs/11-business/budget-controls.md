# Spending authority

Only the owner can set or raise ceilings. Paid work starts disabled. The owner records currency, budget month and zone, an approved pilot ceiling, permitted providers and maximum exposure per job. Existing subscriptions remain visible in the full operating result even if excluded from this generation envelope.

## Monthly envelope

During the pilot use the approved fixed ceiling. After the owner enables reinvestment, compute once per closed month using adjusted settled revenue from the previous month.

```text
eligible_receipts = max(0, previous_settled_receipts_after_adjustments)
new_capacity = approved_base + floor(eligible_receipts × reinvestment_rate)
monthly_limit = min(owner_hard_maximum, new_capacity)
remaining = limit − posted_usage − outstanding_holds
```

Compute in minor currency units. Start with 30% as an adjustable suggestion. A zero rate disables reinvestment. Missing authorization or an unclosed prior month blocks the automatic uplift. Never assume outstanding invoices will be paid. A RM100 base, RM600 receipts and RM250 maximum yields RM250. With RM130 posted and RM45 reserved, RM75 remains before narrower limits.

## Reservation lifecycle

```mermaid
flowchart LR
    Q[Bounded quote] --> A{All caps fit?}
    A -->|No| H[Wait for budget]
    A -->|Yes| R[Reserve atomically]
    R --> S[Submit once]
    S --> K{Charge known?}
    K -->|No| U[Retain hold and reconcile]
    U --> K
    K -->|Yes| C[Post actual charge]
    C --> F[Release remainder]
```

Check all relevant limits in one transaction with consistent lock ordering. Evaluate workspace, brand, provider, agent, day, month, video, scene, attempt and retry pool. Recheck the freeze switch and correlation ID before submitting. A quote must cover the worst authorized charge, including billable minimums. If the price is open-ended, require a bounded provider mode or block the operation.

A timeout after submission retains the hold pending provider evidence. A confirmed zero charge releases the full hold. Retry only with a fresh bounded reservation after resolving duplicate risk. If the actual charge exceeds the hold, record the entire expense, freeze affected work and alert the owner. Carry unresolved liabilities across month boundaries without resetting them away.

| Utilization including holds | Response |
|---|---|
| 50% | Notify owner of actual and reserved amounts once |
| 75% | Forecast remaining originals at recent accepted cost |
| 90% | Pause discretionary experiments and request review of expensive retries |
| 100% | Block further paid submissions, including scheduled work |

## Acceptance checks

- Two simultaneous RM50 requests against RM75 admit one. The other waits with RM25 available.
- An RM18 reservation settled at RM13 restores RM5. Replayed callbacks leave the ledger unchanged.
- A manual pause during generation stops subsequent submissions and still reconciles the current request.
- A provider without reliable charge confirmation remains blocked for further automated exposure until reconciled.
