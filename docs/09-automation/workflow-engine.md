# Durable execution

Laravel records the approved workflow version, owner, workspace, inputs, policy revision, deadline and unique occurrence key before dispatch. Redis carries a notification pointing to durable records. A missing notification must be recoverable by a database sweep. A queue acknowledgment never establishes that an external effect succeeded.

| Stage | Required input | Durable checkpoint | Stop condition |
|---|---|---|---|
| Research | Brand and licensed sources | Ranked opportunity with evidence | No sufficiently documented idea |
| Write | Opportunity and frozen template | Script, alternatives and shot plan | Factual uncertainty or poor novelty |
| Generate | Plan, rights and reserved spend | Scene attempts, selected assets, master digest | Failed validation or cap |
| Review | Actual master and release metadata | Technical report and scoped approval | Changed digest or missing label |
| Post | Current grant, window and account | Separate confirmed IDs or outstanding hand-offs | Uncertain provider outcome |
| Monitor | Confirmed ID, permitted purpose | Dated observations with coverage | Revoked grant or stale source |
| Identify | Mature comparable cohort | Evidence report including uncertainty | Insufficient or prohibited evidence |
| Learn | Validated report and scope | Proposed strategy version and rollback reference | Owner review or missing replication |

```mermaid
stateDiagram-v2
    [*] --> Draft
    Draft --> Pending: validate
    Pending --> Queued: dispatch
    Queued --> Running: acquire lease
    Running --> Waiting: provider, approval, budget or schedule
    Waiting --> Queued: resume signal
    Running --> Retrying: safe failure
    Retrying --> Queued: delay elapsed
    Running --> Partial: mixed outcomes
    Partial --> Queued: unresolved branches only
    Running --> Completed: all required outputs
    Running --> Failed: permanent rejection
    Waiting --> Expired: window closed
    Pending --> Cancelled: owner stops
    Running --> Cancelled: reconcile then stop
    Completed --> [*]
```

Waiting stores a reason and next eligible time. Partial means partially completed, with independent child results. Cancellation and expiry apply to all active states after reconciling effects. Terminal records cannot be reopened. A repair run links to the old run and reuses only valid checkpoints. Track publication, collection and evaluation as linked runs so a 90-day observation does not occupy a worker or delay tomorrow’s plan.

## Implemented in phase 1

`App\Services\Workflow` stores versions, runs, steps, attempts and an outbox (`workflow_dispatches`) in the database. Starting a run and advancing a step each write the next pending dispatch in the same transaction. A relay publishes pending dispatches as queue notifications and never lets more than `WORKFLOW_QUEUE_LIMIT` stay in flight. On PostgreSQL, an advisory lock serializes relays. A worker claims a step with a lease and an increasing fence. A completion carrying an older fence, or arriving after the lease has expired, is rejected. A failure is retried after a delay until `max_attempts`, which defaults to three. `php artisan studio:sweep` marks unconsumed notifications as lost after two minutes and requeues due steps that have no pending notification. While `OUTBOUND_PAUSED` is set, outbound steps wait without using an attempt. The built-in definitions are the harmless `studio.check` and a simulated `studio.outbound-check`. Redis and Horizon are not installed yet, so the database queue carries the notifications. Evidence: `WorkflowTest` and `tests/Integration/workflow.php`.

## Claim and commit

1. Lock the eligible step, verify workspace, dependencies, pause flags, deadline and approval binding. Claim with a monotonically increasing lease generation.
2. Reserve money where needed and persist a stable operation key plus immutable request digest. Commit before contacting the provider.
3. Submit outside the transaction. Save the provider ID. Yield the worker during long tasks. A replacement worker reconciles an earlier submission before sending anything.
4. Validate [signed results](../02-architecture/api-contracts.md), current lease generation, artifact checksum and output schema. Store the receipt and cost even if the creative output is rejected.
5. Advance the step and record the next dispatch atomically. A duplicate result returns the original receipt. Stale generations cannot replace a selected master.

Acceptance exercise: stop after scene two of three, expire the lease, then replay both the original result and the recovery worker. The two accepted assets stay selected, only scene three needs production, and the total matches all billed attempts.
