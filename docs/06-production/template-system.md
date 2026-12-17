# Versioned creative templates

A content family defines the audience promise. A format defines the dramatic device. A template defines which elements stay fixed, what can vary and how to tell if a variation worked.

```mermaid
flowchart LR
  A[Pet Comedy] --> B[Animals at work]
  B --> C[Oyen at the mamak]
  C --> D[Version 3]
  C --> E[Candidate version 4]
  D --> F[Opening experiment]
  F --> G[Episode 12]
  G --> H[Destination publications]
```

## Example after ViralCloner review

```json
{
  "id":"T3",
  "version":3,
  "parent_version":2,
  "title":"Oyen at the mamak",
  "family":"pet_comedy",
  "format":"animal_human_occupation",
  "market":"MY",
  "language":"ms-MY",
  "audience":"Everyday café humour",
  "hypothesis":"An immediate roti flip makes the premise legible sooner",
  "duration_ms":{"min":7000,"target":12000,"max":15000},
  "character":"oyen.v1",
  "location":"original daylight mamak counter",
  "visual":"photorealistic handheld, natural light, eye-level",
  "beats":[["hook",0,2000],["escalation",2000,8000],["payoff",8000,12000]],
  "hook_options":["flip first","order first"],
  "ending_options":["menu returned","queue ticket issued"],
  "variables":["opening_order","customer_request","payoff"],
  "audio":["licensed room tone","paper rustle"],
  "captions":"brief high-contrast Malay if spoken",
  "prompt_version":"pet.v7",
  "constraints":["no logos","no copied dialogue","single green apron"],
  "sources":["ref-12"],
  "experiment":"E4",
  "status":"experimental"
}
```

Join current cost estimates and historical performance by template revision and market. Keep live metrics outside the immutable definition. For E4 only opening order may vary. The approved customer request, closing beat and sound are locked within each matched pair. The next pair uses a different original episode.

## Promotion rules

| State | Exit requirement |
|---|---|
| Draft | Complete fields, owned assets and feasible timing |
| Validated | Successful dry assembly and approved rights review |
| Experimental | Eligible mature observations across several independent episodes |
| Promising | Directional improvement and affordable production justify replication |
| Proven | Prespecified improvement and quality gates met in a confirmatory test |
| Established | Independent later window supports the same decision |
| Declining | Two comparable mature windows breach a predeclared quality or cost floor |
| Retired | Owner ends use after review or rights become unavailable |

A new test may move a declining format back to experimental under a new revision. Missing data creates a hold. A confirmed rights conflict immediately suspends use regardless of performance. Record transition, evidence IDs, actor, review date and previous revision. Restore an eligible previous version by moving the active pointer while preserving historical links.

**Test** — Change the ending library. Existing episode 12 must still resolve version 3, and experiment E4 cannot silently ingest a different ending.
