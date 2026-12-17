# Validating a role result

All role results carry a versioned envelope. Laravel supplies identity and authorization fields from the dispatched job. The model supplies only the validated payload. IDs below are short fixture aliases.

```json
{
  "schema":"storyboard.v1",
  "workspace":"W1",
  "project":"P12",
  "run":"R31",
  "step":"S4",
  "attempt":1,
  "role":"storyboard_artist",
  "versions":{"agent":2,"prompt":7,"template":3,"character":1,"strategy":1,"model":"fixture-1"},
  "status":"succeeded",
  "source_ids":["brief-12","script-3"],
  "payload":{
    "duration_ms":12000,
    "shots":[
      {"id":"s1","start_ms":0,"end_ms":2000,"action":"Oyen flips roti"},
      {"id":"s2","start_ms":2000,"end_ms":8000,"action":"A long order arrives and Oyen freezes"},
      {"id":"s3","start_ms":8000,"end_ms":12000,"action":"Oyen pushes back the menu and resumes"}
    ]
  },
  "usage":{"currency":"MYR","reserved_minor":20,"settled_minor":12},
  "error":null
}
```

## Validation order

1. Verify job binding, workspace, execution lease, current cancellation flag and expected schema. Ignore repeated completed callbacks with the same digest. Quarantine conflicting callbacks.
2. Parse a bounded JSON object, reject undocumented fields, unknown enum values, wrong units, non-finite numbers and references outside the authorized input set.
3. For a storyboard require unique shot IDs, integer half-open intervals, first start zero, positive duration, touching boundaries and final end equal to the project duration. The editor may split a beat into multiple clips while preserving timing.
4. For generated assets verify worker ownership, allowed object prefix, checksum, media inspection and rights ledger. For insights require eligible evidence IDs and scope. A publication requires its own separately approved destination intent.
5. Persist the validated result and next-step eligibility atomically. Settle charges independently, including rejected artifacts. Avoid duplicate settlement by unique provider receipt.

## Error shape

```json
{
  "status":"failed",
  "payload":null,
  "error":{"code":"TIMELINE_GAP","field":"shots[1].start_ms","expected":2000,"actual":2200,"retry":"repair_once"}
}
```

This fragment replaces the corresponding envelope fields. Accepted status values are succeeded, failed, blocked and pending. A pending external request must carry a reconciliation handle. A blocked authorization failure requires owner action. A failed validation can use the role's bounded repair policy.

**Fixtures** — A missing final 1 ms fails coverage. An extra tool instruction fails schema validation. An exact duplicate callback returns the previous acceptance. A cross-brand source ID blocks the run before any asset is fetched.
