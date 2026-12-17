# Recovery runbook

First determine whether an external effect is possible. A timeout is uncertainty. Keep the job key, provider reference, redacted trace, current lease and money reservation until the outcome is known.

| Symptom | Immediate action | Resume evidence |
|---|---|---|
| Queue lost after transaction | Sweep committed dispatch records | Unique step claim |
| Invalid structured response | Validate and return bounded field errors | Correct version and complete payload |
| Rate limit | Honor provider wait and add jitter | Window, quota and approval still valid |
| Expired grant | Serialize refresh or request reconnection | Same external identity and sufficient scopes |
| Paid request timed out | Hold spend and query by task or operation key | Receipt, explicit non-acceptance or owner resolution |
| Worker died mid-render | Expire lease, inspect partial file, use new output key | Full decode, duration and checksum pass |
| Storage unavailable | Stop dependent publication and preserve selections | Read-back validates approved bytes |
| Upload response missing | Reconcile session or owned media | Confirmed ID or definitive rejection |
| Mixed destinations | Preserve successes, isolate failed branches | Each target has independent status |
| Analytics offline | Mark last result stale | Permitted fresh snapshot |
| Strategy regression | Pin last approved version and suspend promotion | Reproduced evaluation and owner decision |
| Budget anomaly | Freeze new spend, reconcile all open reservations | Provider ledger and local balance match |

Use three total attempts for safe transient reads, initially waiting 30 and 120 seconds with jitter unless a longer provider delay applies. Retry validation failures only after change. Each new paid attempt needs available funds and a fresh reservation. Do not blindly replay ambiguous writes. Exhausted retries enter owner review with the next safe action.

## Drill

Simulate a five-second scene charged RM1.20 whose response was lost. Keep RM1.20 reserved. On finding an accepted task, attach its output and settle once. A repeated callback must change neither the balance nor the approved asset. If rejected without billing, release the reservation. If billed without usable output, record the loss and request a separate replacement decision.

After an incident record affected IDs, first signal, customer-visible impact, confirmed costs, recovery time and prevention test. Keep raw credentials and signed asset URLs out of reports.
