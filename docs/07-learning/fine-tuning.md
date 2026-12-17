# When a custom model is worth testing

Start with the narrowest recurring failure. If Oyen scripts repeat the same customer complaint, first try a prompt revision, structured feedback, retrieval of prior endings and a new template library. A small ranking model may solve selection more cheaply than generating from a custom model.

## Escalation path

| Technique | Trigger | Comparison |
|---|---|---|
| Prompt revision | Instructions omit an important constraint | Same fixtures under both prompt versions |
| Structured feedback | Reviewers repeatedly identify the same failure | Correction count and first-pass acceptance |
| Retrieval | A useful example or constraint is often forgotten | Relevant example recall and privacy isolation |
| Template revision | A recurring story structure appears promising | Matched new episodes |
| Custom ranker | Many viable outputs need consistent ordering | Agreement with blind reviewers on unseen work |
| Supervised tuning | Enough permitted input and high-quality output pairs exist | Held-out quality versus the best prior route |
| Preference optimization | Consistent, licensed comparison labels exist | Blind pairwise preference and safety regressions |
| Specialized model | Recurring volume justifies deployment and retraining | Total ownership cost and measured quality |

## Data admission

Keep a dataset manifest with source IDs, licence and purpose, consent where required, deletion status, creation time, prompt revision, original inputs, target output, reviewer labels and transformation history. Training permission must be explicit. Exclude unauthorized competitor assets, private comments, credentials, expired records and platform data without suitable rights. Provide an exclusion log.

Separate rejected outputs from approved targets. An unsuccessful example can be a negative label in a suitable evaluation or preference pair. Do not treat raw popularity as a script-quality label. Balance audience, language, template and difficulty. Record disagreements between reviewers and audit examples for duplication.

## Evaluation design

1. Deduplicate by asset, semantic similarity and story lineage. Keep all revisions and cross-posts of an episode in one split.
2. Build older training, later validation and newest locked test windows. Reserve unseen concepts to check generalization. Verify no retrieval index exposes held-out targets.
3. Pin the base model, dataset digest, eligibility decision, settings, budget and evaluation tasks. Use the best current prompt and retrieval combination as the incumbent.
4. Compare blind creative scores, localization, first-pass acceptance, prompt adherence, similarity to known works, latency, repair rate and cost per accepted result. Report uncertainty by independent brief and subgroup.
5. Require a prespecified meaningful improvement with no critical rights, privacy or safety regression. Confirm commercial viability including training expense. If additional training costs RM300 and each accepted output saves RM0.50, break-even requires 600 accepted outputs before further maintenance.
6. Start a bounded trial on new projects. Monitor true audience outcomes using the [experiment protocol](experiment-design.md). Roll back routing on a quality, cost or safety breach.

## Lifecycle

Version the model card with supported markets, excluded uses, known limitations, evaluation results, owner and review date. If a training grant changes, quarantine impacted datasets and models for review and follow applicable deletion and retraining obligations. A previous revision can resume only while still eligible.

**Acceptance** — A dataset containing two edits of the same episode across train and test must fail admission. A candidate with higher average quality but a critical Malay-language regression cannot replace the incumbent globally.
