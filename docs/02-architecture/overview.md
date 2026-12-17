# Architecture and trust boundaries

SlopMachine starts as a single-owner modular Laravel application. The following components are a target design. No running cluster or database exists in this phase.

```mermaid
flowchart LR
  Browser -->|HTTPS| Laravel
  Laravel -->|transactions| PG[(PostgreSQL)]
  Laravel --> Redis
  Redis --> Horizon
  Horizon -->|signed job| Python
  Python --> FFmpeg
  Python -->|short lived object grants| Storage
  Horizon -->|adapters| Providers
  Horizon -->|account grants| Platforms
  Platforms -->|verified events| Laravel
  Horizon --> PG
```

The browser requests an operation and receives a durable run ID. Laravel records intent in PostgreSQL before waking a queue worker. The worker can ask Python to render a clip, an AI vendor to generate a scene or a platform to accept a publication. Only Laravel decides which operation is authorized. Object storage holds the bytes. PostgreSQL records provenance, hashes, rights and ownership.

## Example path through the system

1. An owner opens Oyen episode 12. Inertia provides the selected workspace, template version and latest quote. React keeps the unsaved draft local.
2. A command freezes the approved input revision and price version. One transaction writes the project, run and first ready step. A dispatcher sends the committed step ID through Redis.
3. A worker claims that step and reserves spend before any billed call. Provider acceptance and result are separate observations. A timeout with unknown acceptance suspends resubmission.
4. Python receives only references to selected assets. It uploads a new immutable render and reports its checksum. Laravel verifies the object before attaching it.
5. Approval binds render, caption, destination and disclosure. Each destination gets an independent attempt history. Verified publication starts monitoring.
6. The learning engine reads eligible observations, writes a recommendation and proposes a new template version. Earlier episodes keep their original references.

## Operational invariants

- The owner may have access to several brands. A user ID alone never establishes the destination account.
- Database state must suffice to reconstruct outstanding work after loss of Redis. A missing queue message delays work until reconciliation.
- A decision can be traced from a publication back to an approved project revision and all charged attempts.
- If a model or platform cannot be reached, review, export of existing assets and cost inspection still work. If PostgreSQL cannot be reached, new side effects stop.

**Acceptance exercise.** Restart workers after step 3, drop a queued wake-up and submit a stale approval. Recover one accepted generation, finish the original project and reject the outdated approval. Check the [workflow engine](../09-automation/workflow-engine.md) and [storage rules](../03-database/data-lifecycle.md) together.
