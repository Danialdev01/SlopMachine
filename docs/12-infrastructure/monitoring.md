# Operator alert design

Start with a private dashboard for queues, application health and host resources. Keep an independent external probe so the owner can learn of a full VPS outage. Use the workspace, trace, project, attempt and provider operation IDs to investigate an individual job. Avoid high-cardinality raw IDs in metric labels.

| Signal | Initial threshold or trigger | Response |
|---|---|---|
| HTTPS health | Three consecutive failed one-minute probes | Check host, TLS and application readiness |
| Database | Control transaction unavailable | Suspend mutations and paid actions immediately |
| Worker health | Three missed 15-second heartbeats | Reconcile status and fence expired leases |
| Queue age | Control over 30 seconds or publication approaching deadline | Prioritize control and inspect blocked destination |
| Media scratch | Disk above 80% | Stop new large work and reclaim expired scratch |
| Provider | Three consecutive transient failures | Open circuit, defer requests and probe later |
| Cost | Actual exceeds reservation or invoice unresolved | Freeze new related work pending reconciliation |
| Publication | Acceptance unknown after timeout | Block duplicate submission and reconcile |
| Accounts | Grant expired or capability withdrawn | Pause account and request reauthorization |
| Learning | Mature cohort missing required measurements | Report missing coverage and defer promotion |
| Backup | Latest recoverable point older than target | Alert owner and investigate archival lag |

Review thresholds after the first pilot week. Deduplicate alerts by incident, record acknowledgment and recovery, and send a daily digest of routine retries. Reserve immediate alerts for public exposure, financial uncertainty, security or lost recovery coverage.

**Daily report.** Include successful renders per billed attempt, p95 end-to-end duration, failed quality reasons, remaining budget including holds, confirmed versus ambiguous posts, source freshness and last successful restore drill. Label empty samples as unavailable.

**Acceptance.** Stop the renderer during a sample job, simulate an expired grant and block an external callback. The owner should see three distinct causes, actionable links and no leaked credentials. Confirm a full host outage reaches the independent channel.
