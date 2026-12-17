# Creative memory with evidence

A memory is a scoped claim with an expiry and a way to inspect the evidence. An embedding helps find similar examples. PostgreSQL records determine which observations can be trusted and used.

```mermaid
flowchart TD
  A[Project and role] --> B[Filter workspace and permitted purpose]
  B --> C[Filter market and version]
  C --> D[Rank similar eligible examples]
  D --> E[Join observations and counterexamples]
  E --> F[Trim to context budget]
  F --> G[Log selected record IDs]
  G --> H[Generate draft]
```

## Memory classes

| Class | Example claim to investigate | Evidence needed |
|---|---|---|
| Creative | Opening on an action helps | Matched hook tests |
| Audience | Café jokes resonate with MY viewers | Separate local cohorts |
| Character | Oyen supports workplace stories | Several occupations and episodes |
| Performance | Short versions complete more often | Duration-controlled comparison |
| Failure | A long introduction loses viewers | Eligible early retention measurements |
| Operational | A model loses apron continuity | Time-coded rejects by model version |
| Financial | Route B costs less per accepted shot | Reconciled attempts including failures |
| Strategic | A series brings audiences back | Permitted repeat-audience measurements |

## Fictional candidate

```json
{
  "id": "I17",
  "scope": {"workspace":"W1","brand":"Oyen","account":"A1","market":"MY","platform":"example","template":"T3"},
  "kind":"creative",
  "claim":"Immediate action may improve early retention",
  "evidence":["P12","P14"],
  "contradictions":["P16"],
  "experiments":["E4"],
  "effect":{"metric":"early_retention","percentage_points":3.1,"interval":null},
  "confidence":"low",
  "created":"2026-11-15",
  "checked":"2026-11-20",
  "review_due":"2026-12-20",
  "author":"learning_agent",
  "status":"candidate",
  "permitted_use":"experiment_proposal"
}
```

This candidate cannot change the default opening. A missing interval signals uncertainty. The reviewer can request replication, reject it or authorize a bounded experiment.

## Retrieval and deletion

Resolve current permissions before similarity search. Return brand rules and template first, then up to two successes, two failures and three validated insights relevant to the assigned variable. Prefer direct account evidence over broader matches. Exclude expired claims, unresolved source rights and future observations in historical replay. If nothing qualifies, use the original brief alone.

Record why each memory was included. An expired source, revoked grant or corrected observation invalidates dependent claims and cached context. Delete or refresh affected embeddings and derived data under the applicable policy. A new embedding model needs a versioned index and retrieval evaluation.

**Test** — Seed two workspaces with identical text, one expired claim and one contrary result. Only the authorized current evidence may return, and the contrary result must remain visible. See [learning lifecycle](../07-learning/learning-engine.md).
