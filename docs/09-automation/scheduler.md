# Schedule policy

Use [Laravel Scheduler](https://laravel.com/docs/scheduling) to find due work. Store due instants in UTC and keep the IANA time zone and intended local wall time for display. A minute-level scan enqueues eligible jobs. No media is rendered in the scheduling process.

## Illustrative day in Asia/Kuala_Lumpur

| Local time | Activity | Dependency or fallback |
|---|---|---|
| 00:00 | Close prior expense summary | Keep unsettled external costs reserved |
| 01:00 | Refresh mature observations | Respect source reporting delay |
| 02:00 | Re-evaluate experiments | Keep immature cohorts open |
| 03:00 | Prepare learning review | Pending decisions retain previous strategy |
| 05:00 | Discover candidates | Use approved manual sources if API unavailable |
| 06:00 | Rank opportunities | Require provenance and compatibility |
| 07:00 | Prepare briefs | Skip a day if none meets quality criteria |
| 08:00 | Write storyboard | Check the assigned variable |
| 09:00 | Produce scenes | Stop on missing approval or insufficient funds |
| 11:00 | Review render | Repair only defective assets |
| 12:00 | Send items to owner queue | No approval by timeout |
| Afternoon | Release at account-specific slot | Manual reminder where necessary |
| Evening | Collect replies and observations | Hold sensitive items |
| 22:00 | Daily report | Separate estimated and settled cost |

Times are candidates, not evidence of a best posting hour. Global brands receive an explicit audience zone. Never infer country of residence from a posting schedule. A missed creative deadline skips that slot instead of compressing all remaining posts into one hour.

## Trigger semantics

Use a unique key per workspace, schedule version and intended occurrence. Lock a single scheduler leader but keep the unique key as the final duplicate guard. On restart coalesce redundant research and polling tasks. Recover outstanding receipts before new paid work. Recheck live concurrency, quiet periods, account spacing and budget right before execution. Cancel obsolete occurrences after schedule edits.

For a daylight-saving gap skip the missing wall time and notify the owner. During a repeated hour select the first occurrence once. A future schedule edit recomputes unsent occurrences, never historic timestamps. Compare an 08:00 Kuala Lumpur test with 00:00 UTC on the same day. Verify two scheduler processes create one occurrence, and a restart beyond the release window produces no late public post.

Use the [post-age schedule](../08-social/analytics.md) independently from the daily summary. Weekly review covers cohort quality and capacity. Monthly review closes realized income and sets the next approved ceiling.
