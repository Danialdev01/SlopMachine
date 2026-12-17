# Producing one original master

The unit of production is a content project. A project can produce several platform edits, each with its own approval and publication record. A retry produces another attempt under the same project.

```mermaid
flowchart TD
  A[Eligible brief] --> B[Script and storyboard]
  B --> C[Lock reference versions]
  C --> D[Authorize shot costs]
  D --> E[Generate shots]
  E --> F{Shot review}
  F -->|Approved| G[Assemble with licensed audio]
  F -->|Bounded repair| D
  F -->|Out of budget| H[Hold]
  G --> I[Master review]
  I --> J[Destination edits]
  J --> K[Approval queue]
```

## Worked production manifest

| Stage | Input → deliverable | Exit check |
|---|---|---|
| Brief | Opportunity plus approved template → Oyen declines a complicated order | One audience, one premise and a distinct ending |
| Script | Proposed openings → owner-selected action | Comprehensible with sound muted |
| Storyboard | 12-second script → three beat intervals | Covers 0–12000 ms continuously |
| Assets | Character sheet and permitted kitchen references → approved keys | Rights and identity checks complete |
| Generation | Accepted scenes and reserved quote → individual clip candidates | All attempts costed and one candidate accepted per slot |
| Sound | Cue list → room tone, receipt rustle and bell | Cleared stems and synchronized action |
| Assembly | Asset map and timing → vertical master | Duration, framing and loudness reviewed |
| Distribution | Master plus account requirements → derivatives | Recheck final digest, disclosures and caption |

Store a versioned dependency graph. A corrected subtitle invalidates affected exports and approvals while preserving accepted shots. A new character appearance invalidates dependent frames, shots and edits. A caption change reopens destination review. A rights revocation freezes distribution of affected derivatives and alerts the owner about live uses.

## Costed recovery example

A fictional RM10 ceiling covers three RM2 shots, RM1 audio and RM1 assembly. One extra RM2 shot consumes the full allowance. A second replacement requires a new authorization or a lower-cost replan. Record rejected attempts even if the project is abandoned. Before a retry, reconcile any remote request with an unknown outcome.

**Acceptance** — Interrupt the job after the second accepted shot. Resuming must reuse both checksummed clips, submit only the outstanding slot, preserve cumulative cost and create a single valid master. See [editing](editing-and-audio.md) and [review](quality-assurance.md).
