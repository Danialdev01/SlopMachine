# Delivery sequence and dependencies

Build the smallest observable production loop first. The full architecture describes future capacity. A phase number is a delivery boundary, not a request to deploy everything at once. Treat the [MVP walkthrough](first-mvp.md) as the integration test for the first slice across phases 1–7.

```mermaid
flowchart LR
    A[0 Blueprint] --> B[1 Core]
    B --> C[2 Provider gateway]
    C --> D[3 Render]
    D --> E[4 ViralCloner]
    D --> F[5 First delivery]
    F --> G[6 Observations]
    G --> H[7 Recommendations]
    F --> I[8 More platforms]
    I --> J[9 Scheduling]
    H --> J
    J --> K[10 Adaptive tests]
    G --> L[11 Business reporting]
    K --> M[12 Custom models]
    K --> N[13 SaaS review]
    L --> N
```

The independent reference-analysis branch can wait while the owner validates a hand-written idea. Record costs from phase 2 even though business reporting arrives later. No custom model is required to evaluate the SaaS option.

## Delivery ledger

| Phase and prerequisite | Build in order | Principal risk and boundary | Required demonstration |
|---|---|---|---|
| 0 Foundation | Verify evidence, define entities, rights and interfaces, prepare fixtures | Mistaking design for capability | Navigate from an idea through a costed, measured example |
| 1 Core after 0 | Private sign-in, workspace and brand, PostgreSQL migrations, Redis, Horizon, dashboard, encrypted settings and audit | Account crossover | Owner reaches dashboard, other workspace denied, test job survives restart |
| 2 Gateway after 1 | Model registry, versioned prompts, credentials, price versions, reservations, validation, journal | Surprise bill | Produce a valid brief, reject invalid output and overspend |
| 3 Video after 2 | Project, script, keyframes, scenes, motion, audio, FFmpeg, QA, preview and export | Unusable footage | Independently decode a 12-second master and repair one scene |
| 4 ViralCloner after 3 | Validate reference, inspect allowed media, extract timing, create draft template and originality review | Unlicensed reuse | Produce an original brief from authorized material and handle inaccessible links |
| 5 First delivery after 3 | Bind channel, validate metadata, approve, deliver privately or export, reconcile | Duplicate or unexpected public post | One owner-confirmed delivery with actual visibility and stable ID |
| 6 Observations after 5 | Version definitions, ingest snapshots, reconcile identity and report costs | Missing or incompatible metrics | Display age-matched observations with source and missing values |
| 7 Learning after 6 | Register hypotheses, freeze variants, compare cohorts, produce recommendation and rollback | Overconfidence | Explain one result and one inconclusive outcome from traceable evidence |
| 8 Channels after 5 | Instagram professional flow, TikTok hand-off, split statuses, draft inbox | Restricted operations | Each account reaches a permitted path and preserves successful siblings |
| 9 Scheduling after 7 and 8 | Occurrence claims, rights checks, windows, approvals, pause and incident drill | Unsafe unattended action | Run a simulated day with late approval, expired token and exhausted budget |
| 10 Adaptation after 9 | Baselines, uncertainty, drift and exploration floors | Loss of diversity | Replay allocation with a viral outlier and recover the former strategy |
| 11 Business after 6 | Revenue imports, settlement, spending and brand contribution, campaigns | Double counting | Reconcile one month with a reversal and shared master |
| 12 Advanced AI after 10 | Curate authorized data, version splits, evaluate offline and shadow test | Leakage and regression | Candidate beats baseline on held-out criteria or stays disabled |
| 13 SaaS review after 10 and 11 | Tenant tests, licence review, quotas, billing, deletion, pilot onboarding | Unauthorized redistribution | Independent workspaces pass isolation and licensing review before onboarding |

## Release method

For each phase identify a reversible feature flag, run the [test matrix](testing-strategy.md), capture evidence against the [release gates](acceptance-criteria.md) and review the operating cost. For a blocked external dependency, deliver the manual or fixture path and keep a separate open gate for the live path. Record scope reductions and the next safe action in the release notes.
