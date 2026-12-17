# SlopMachine documentation

[Product overview](../README.md) · [First MVP](13-development/first-mvp.md) · [Pilot](10-content/content-strategy.md) · [Source checks](14-references/official-sources.md)

**Read by task.** To plan the first shoot, start with the pet comedy playbook, production pipeline and quality review. To build it, follow the roadmap, migration order and job contracts. Before connecting an account or spending money, review the platform matrix, provider comparison and budget controls. These documents describe the target system. See the [local prototype](../README.md) for implemented features.

[Implementation checklist · Plan 1](plan/plan1.md) tracks the current prototype, the first measured video and the expansion backlog.

[Clone, refinement and scheduled production · Plan 2](plan/plan2.md) specifies the proposed HyperFrames workflow, engineering tasks and release checks.

## 01 Product

Owner decisions, screen states and terminology.

- [Studio dashboard and screen contract](01-product/dashboard.md)
- [Product requirements and release gates](01-product/product-requirements.md)
- [Shared vocabulary](01-product/terminology.md)
- [Owner journeys](01-product/user-flows.md)
- [A creator’s operating model](01-product/vision.md)

## 02 Architecture

Service boundaries and versioned interfaces.

- [Versioned application contracts](02-architecture/api-contracts.md)
- [Module ownership](02-architecture/application-modules.md)
- [Architecture decision record](02-architecture/architecture-decisions.md)
- [Laravel application boundaries](02-architecture/backend.md)
- [React and Inertia interface contracts](02-architecture/frontend.md)
- [Architecture and trust boundaries](02-architecture/overview.md)
- [Python media service](02-architecture/python-workers.md)

## 03 Database

Data ownership, retention and migration order.

- [Collection, retention and removal](03-database/data-lifecycle.md)
- [Entity relationships](03-database/entity-relationships.md)
- [Database boundaries and migration order](03-database/overview.md)
- [Proposed PostgreSQL catalogue](03-database/schema.md)

## 04 AI

Who may call each model and how results are validated.

- [Who controls a production run?](04-ai/agent-architecture.md)
- [Creative memory with evidence](04-ai/agent-memory.md)
- [Role contracts](04-ai/agent-specifications.md)
- [Model selection and failover](04-ai/model-providers.md)
- [Validating a role result](04-ai/output-contracts.md)
- [Prompt assembly and version control](04-ai/prompt-management.md)

## 05 Research

From a reference to an original opportunity.

- [Competitor observation journal](05-research/competitor-monitoring.md)
- [Choosing a production opportunity](05-research/opportunity-scoring.md)
- [Trend discovery](05-research/trend-discovery.md)
- [ViralCloner](05-research/viral-cloner.md)

## 06 Production

From an approved script to a checked master.

- [Keeping a recurring character recognizable](06-production/character-consistency.md)
- [Editing the vertical master](06-production/editing-and-audio.md)
- [Producing one original master](06-production/production-pipeline.md)
- [Quality gates and repair decisions](06-production/quality-assurance.md)
- [Versioned creative templates](06-production/template-system.md)
- [Selecting and generating a scene](06-production/video-generation.md)

## 07 Learning

From observations to reversible changes.

- [Allocating future production](07-learning/adaptive-optimization.md)
- [Testing one creative idea](07-learning/experiment-design.md)
- [When a custom model is worth testing](07-learning/fine-tuning.md)
- [How a publication changes the next brief](07-learning/learning-engine.md)
- [Measurement dictionary](07-learning/metrics.md)
- [Interpreting performance](07-learning/scoring-algorithms.md)

## 08 Social

Destination-specific rights and recovery.

- [From a published ID to usable evidence](08-social/analytics.md)
- [Community inbox](08-social/community-management.md)
- [Instagram Reels adapter](08-social/instagram.md)
- [Account capabilities and launch decisions](08-social/platform-overview.md)
- [One master, independent releases](08-social/publishing.md)
- [TikTok delivery and monitoring](08-social/tiktok.md)
- [YouTube Shorts adapter](08-social/youtube.md)

## 09 Automation

Permission ceilings and scheduled execution.

- [Progressive authorization](09-automation/autonomy-levels.md)
- [Recovery runbook](09-automation/failure-recovery.md)
- [Schedule policy](09-automation/scheduler.md)
- [Durable execution](09-automation/workflow-engine.md)

## 10 Content

Production briefs for two audiences.

- [First 30 days of original shorts](10-content/content-strategy.md)
- [Emotional Animal Stories · expansion](10-content/emotional-animal-stories.md)
- [Drama Kampung Buah · expansion](10-content/fruit-drama.md)
- [International brand brief](10-content/global-market.md)
- [AI Impossible ASMR · launch](10-content/impossible-asmr.md)
- [Malaysian brand brief](10-content/malaysian-market.md)
- [AI Pet Comedy · launch](10-content/pet-comedy.md)
- [AI Talking Objects · launch](10-content/talking-objects.md)

## 11 Business

Settlement, partnerships and growth.

- [Spending authority](11-business/budget-controls.md)
- [Financial model in MYR](11-business/financial-model.md)
- [From an experiment to a recurring series](11-business/growth-strategy.md)
- [Build a business around repeat viewers](11-business/monetization.md)
- [Selling a promotional episode](11-business/sponsorships.md)

## 12 Infrastructure

VPS costs, security and restoration.

- [Recovery plan](12-infrastructure/backups.md)
- [Hosting cost comparison](12-infrastructure/cloud-services.md)
- [Single VPS deployment](12-infrastructure/deployment.md)
- [Operator alert design](12-infrastructure/monitoring.md)
- [Scaling by measured bottleneck](12-infrastructure/scaling.md)
- [Security boundaries and response](12-infrastructure/security.md)

## 13 Development

Build sequence and evidence of completion.

- [Release gates](13-development/acceptance-criteria.md)
- [Implementation conventions](13-development/development-conventions.md)
- [First working loop · Oyen at the mamak](13-development/first-mvp.md)
- [Delivery sequence and dependencies](13-development/roadmap.md)
- [Engineering test plan](13-development/testing-strategy.md)

## 14 References

Provider evidence, assumptions and review dates.

- [Source map and recheck procedure](14-references/official-sources.md)
- [Release and data-use checklist](14-references/platform-policies.md)
- [Buying usable footage](14-references/provider-comparison.md)
- [Evidence register](14-references/research-assumptions.md)
