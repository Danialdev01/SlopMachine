# Product requirements and release gates

All requirements below describe future behaviour. The owner is the only initial human role. A service identity can perform a named action against a specific workspace and resource under a recorded policy. A creative agent may recommend an action without having permission to perform it.

| ID | Requirement | Acceptance example |
|---|---|---|
| P01 | Establish identity, workspace and brand | Opening another workspace’s project identifier exposes no asset metadata. Changing brand clears incompatible defaults. |
| P02 | Connect and disconnect accounts | Verify external ID and granted scopes. A revoked connection blocks queued releases for that destination only. |
| P03 | Manage references and opportunities | With metadata-only access, show evidence gaps and request authorized media before scene analysis. |
| P04 | Preserve template history | A newly promoted recipe affects future projects. Reopening an old project shows its original version. |
| P05 | Estimate and authorize spend | Two simultaneous requests cannot exceed a shared cap. Expired quotes require revalidation. |
| P06 | Produce a master | A rejected middle scene can be replaced while retaining compatible surrounding assets and every attempt cost. |
| P07 | Review delivery | Bind approval to destination, content hash, caption, disclosure, audience settings and release time. Changes invalidate affected approvals. |
| P08 | Track individual releases | A failed second destination leaves the first confirmation intact. Ambiguous sends enter reconciliation. |
| P09 | Interpret performance | Delayed data is labelled with its age. Unavailable watch time never displays as zero. |
| P10 | Learn conservatively | An experiment records its primary outcome before assignment and exposes both favourable and contradictory observations. |
| P11 | Review comments | A suggestion can become an anonymized idea. Draft creation has no external effect. |
| P12 | Control autonomy | A workspace pause is rechecked before each provider charge and external action. Already submitted work is reconciled. |
| P13 | Report economics | Three publications share one original production cost. Refunded amounts appear as corrections. |
| P14 | Recover from failure | Restart the worker after a provider accepted a job. Resume using the recorded provider ID without a second submission. |
| P15 | Explain decisions | Every promoted strategy links to evidence, previous version, author, approval time and rollback target. |

## Release slices

- **First production test.** P01, P04–P07, P12–P14 for one master and manual export. Use a curated recipe, owner-entered cost and explicit review if integrations are still pending.
- **First measured cycle.** Add P02, P08–P10 and P15. Imported observations require a source, external ID, definition and observation time.
- **Repeatable production.** Add P03, P11, scheduled jobs, additional destinations and automated collection where allowed.
- **Delegated execution.** Require demonstrated pause, duplicate prevention, access refresh, spend limits, audit exports and recovery before enabling unattended releases.

## Quality contract

Keep navigation available while rendering runs asynchronously. Show the last successful refresh, trace identifier and safe next action on recoverable errors. Support keyboard review, caption inspection, readable contrast, reduced motion and explicit labels for status. Mobile confirmation must show the full destination and maximum charge before acceptance. Never display credentials in a preview or error.

Record owner review minutes, blocked releases by reason, spend per approved master, elapsed time from brief to delivery, missing observation rate and percentage requiring rework. Establish pilot baselines before setting service targets. Any unauthorized external action, duplicate charge caused by retry, or cross-workspace exposure blocks autonomy until investigated and re-tested.
