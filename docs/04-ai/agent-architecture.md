# Who controls a production run?

A role represents one decision with a measurable result. Laravel can call several roles in one process. Most projects need only a subset. A scheduled Oyen episode with a locked character, no dialogue and no sponsor skips character design, voice generation and campaign work. A person can supply a brief at any point.

```mermaid
flowchart TD
  A[Owner policy and schedule] --> B[Laravel workflow]
  B --> C[Research and selection]
  C --> D[Brief and storyboard]
  D --> E[Scene and audio workers]
  E --> F[Editor and reviewers]
  F --> G{Approved for this account?}
  G -->|Yes| H[Publisher adapter or manual delivery]
  G -->|No| I[Hold for owner]
  H --> J[Analyst and experiment manager]
  J --> K[Proposed strategy revision]
  K --> A
```

The workflow owns transitions. The Production Director recommends an ordered slate, and the scheduler checks account access, allowed hours, asset rights and spend before acting. No agent can grant permission to another agent.

## Boundaries

| Authority | Permitted operation | Failure behaviour |
|---|---|---|
| Laravel | Resolve the authenticated workspace, load immutable versions, enforce capabilities, reserve cost, dispatch and record | Reject a stale approval, revoked account or missing budget before any external call |
| Model gateway | Submit an approved task to one eligible model with a deadline | Store request ID and charge state even if the output fails validation |
| Media worker | Read expiring inputs and write to a unique output prefix | Return checksums and inspection results, discard incomplete artifacts |
| Reviewer | Inspect a specific edit and propose fixes | Hold ambiguous rights, disclosure or sponsor decisions for the owner |
| Platform adapter | Execute one authorized destination operation | Reconcile an unknown outcome before attempting another post |
| Analyst | Compute eligible aggregates and propose a follow-up | Hide restricted metrics and record the missing-data reason |

## Walkthrough

1. Reserve project P12 under brand Oyen MY. Resolve the brand, character, template, strategy, model and prompt revisions. Pin the experiment assignment before the script is written.
2. The writer delivers three hooks, the owner picks one and the storyboard artist defines a 12,000 ms timeline. Validate temporal coverage before purchasing a clip.
3. Dispatch independent shots. Each has a distinct reservation and attempt ID. The editor needs one accepted asset per slot. An unusable reaction shot goes back to that slot only.
4. Approve the final asset digest, caption, disclosure choices, destination, visibility and scheduled time together. Editing any field invalidates that approval.
5. Record a publication only after confirmation. Tie all subsequent measurements to the destination's own publication time.
6. Seven days later, compare mature results where use is permitted. A strategy proposal has no effect until accepted and versioned.

## Operational tests

Replay a completed job and require the stored result with no extra charge. Revoke a connection after approval and require delivery to stop. Present another brand's valid asset ID and require rejection before signing its URL. A pause during an external call allows reconciliation, while further paid or public actions remain frozen.

See [role contracts](agent-specifications.md), [output validation](output-contracts.md) and [workflow recovery](../09-automation/failure-recovery.md).
