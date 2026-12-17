# Role contracts

Each row is an executable design brief. All examples are fictional. The first column is the stable role identifier. The configured agent version supplies its prompt, provider allowlist and evaluation fixtures. Inputs are read-only references scoped to the current workspace.

## Execution profiles

| Profile | Preferred executor → fallback | Allowed tools and memory | Initial timeout and retry | Approval |
|---|---|---|---|---|
| R | Rules and approved data connector → manual evidence | Read scoped source records and public metadata via adapter, write cited observations | 60 s, two delayed read retries | Owner enables source and use |
| C | Creative language model → approved equivalent or manual draft | Read approved creative memories, write draft artifacts | 90 s, one schema repair | Draft only |
| V | Multimodal evaluator → manual inspection | Read licensed frames or internal renders, write annotations | 120 s, one retry for transient read failure | Uncertain evidence blocks the affected gate |
| G | Approved generation service → manual asset | Read named references, submit one generation, return asset ID | 900 s review deadline, reconcile before any new attempt | Reserve spend and check asset permissions first |
| D | Deterministic code → owner review | Read validated inputs and write derived artifacts | 300 s, one idempotent retry | Cannot release a post or alter budgets |
| P | Platform connector → export package | Execute only a signed destination intent, write receipt | 120 s, reconcile before retry | Requires current authorization and platform consent |
| L | Statistical calculation and optional reasoning → owner analysis | Read eligible aggregates and write candidate insights | 120 s, one local retry | Version changes require the active approval policy |

Deadlines are starting values. A provider job may continue after a local timeout. Each role's maximum incremental spend equals the smallest remaining approved role, step, video, brand, provider, daily and monthly allowance. An unset paid allowance means zero. Include retries and fallback costs in the limit. A different route requires a new eligibility check. No role may modify approval policy, credentials, financial ceilings or its own evaluation criteria.

## Inputs, outputs and evaluation

Each output below goes into the [common envelope](output-contracts.md). The last column describes an example that should fail review and the specific response. A stage may consume only accepted predecessors.

| Role | Profile | Required inputs | Output fields and successful example | Reject or escalate |
|---|---|---|---|---|
| production_director | D | Eligible ideas, slots, funds, experiment quotas | ordered project IDs, reason, reserved slots — P12 fits the lunch slot | Duplicate slot → replan |
| trend_scout | R | Source policy, market, lookback | source IDs, observation times, theme — four dated café clips | Missing source → quarantine |
| competitor_analyst | R | Allowed observations and matched baseline | cohort, median, outlier IDs — two posts above 3× | Unequal post ages → split cohorts |
| opportunity_evaluator | D | Scored inputs, evidence coverage | component scores, ranking, confidence — 77/100 | Missing rights gate → hold |
| creative_director | C | Opportunity, character and brand rules | premise, conflict, payoff — Oyen declines an impossible order | Same scene sequence as reference → rewrite |
| cultural_advisor | C | Script, audience, glossary | locale, alternatives, concerns — short Malaysian café dialogue | Unclear dialect or stereotype → native review |
| scriptwriter | C | Approved premise, duration, assigned variable | timed beats, hook options, ending — three alternatives under two seconds | Overlong dialogue → shorten |
| storyboard_artist | C | Locked script, aspect, cast | shot IDs, intervals, actions — three contiguous shots | Gap at 5000 ms → correct timeline |
| character_designer | C | Original character brief, licensed references | identity traits, wardrobe, reference IDs — consistent green apron | Missing ownership → owner check |
| prompt_engineer | C | Scene, identity, provider capability | positive instructions, constraints, reference map — fixed front angle | Unsupported control → recompile |
| video_producer | G | Scene specification, approved quote | asset ID, duration, receipt — four second reaction | Corrupt output → costed replacement request |
| audio_director | G | Licensed voice, lines, timing | stem IDs, cue times, provenance — synchronized bell | Unverified voice consent → replace |
| video_editor | D | Accepted scene and audio maps | master ID, checksum, timeline — twelve second assembly | Missing stem → return to audio |
| quality_reviewer | V | Master, expected beats, technical report | severity, time range, defect — all beats visible | Apron changes at cut → repair scene |
| policy_reviewer | V | Export, rights ledger, destination rules | concerns, disclosure checklist, evidence IDs — all reviewed | Missing music licence → block |
| publisher | P | Approved digest and account intent | remote ID or manual handoff — confirmed publication | Lost response → reconcile |
| community_manager | C | Permitted comment, brand tone | category, suggested reply, risk — petrol station sequel request | Personal information → suppress and review |
| data_analyst | D | Eligible snapshots, age, cohort | coverage, rates, uncertainty — 18 shares per 1000 views | Zero denominator → unknown |
| experiment_manager | L | Hypothesis, eligible supply, budget | assignments, primary outcome, stopping rule — balanced opening test | Concurrent hook and length change → redesign |
| learning_agent | L | Mature comparison and counterevidence | proposal, scope, expiry, rollback trigger — repeat opening test | Single viral post → retain as observation |
| financial_analyst | D | Settled costs, receipts, currency | margin, pending costs, forecast — RM3 cost per usable clip | Missing receipt → flag provisional |

## Contract tests

For every row, exercise the successful example, its rejection case and an intentionally missing input. Fail closed on absent permissions. A repaired response keeps the original input hash and a new attempt ID. Measure accepted outputs per attempted run, cost per accepted artifact, p95 elapsed time and human correction rate separately by role and version. A low average price with many rejected outputs may justify switching routes.
