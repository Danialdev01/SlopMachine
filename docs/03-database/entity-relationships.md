# Entity relationships

## Creative provenance

```mermaid
erDiagram
  WORKSPACES ||--o{ BRANDS : own
  BRANDS ||--o{ TEMPLATES : define
  TEMPLATES ||--o{ TEMPLATE_VERSIONS : freeze
  TEMPLATE_VERSIONS ||--o{ CONTENT_PROJECTS : guide
  CONTENT_PROJECTS ||--o{ SCENES : contains
  SCENES ||--o{ SCENE_VARIANTS : explores
  SCENE_VARIANTS ||--o{ GENERATION_REQUESTS : requests
  GENERATION_REQUESTS ||--o{ GENERATION_ATTEMPTS : attempts
  CONTENT_PROJECTS ||--o{ MEDIA_ASSETS : produces
  MEDIA_ASSETS ||--o{ ASSET_PROVENANCE : documents
```

A scene can be rerendered independently. The selected variant references immutable input and output assets. A new version of Oyen may guide episode 13 while episode 12 remains linked to its original character version. Brand-level reference assets can exist before a project.

## Performance evidence

```mermaid
erDiagram
  BRANDS ||--o{ SOCIAL_ACCOUNTS : manages
  SOCIAL_ACCOUNTS ||--o{ PUBLICATIONS : delivers
  CONTENT_PROJECTS ||--o{ PUBLICATIONS : distributes
  PUBLICATIONS ||--o{ PUBLICATION_ATTEMPTS : retries
  PUBLICATIONS ||--o{ METRIC_SNAPSHOTS : measures
  METRIC_DEFINITIONS ||--o{ METRIC_SNAPSHOTS : interprets
  EXPERIMENTS ||--o{ EXPERIMENT_VARIANTS : compares
  EXPERIMENT_VARIANTS ||--o{ EXPERIMENT_ASSIGNMENTS : assigns
  CONTENT_PROJECTS ||--o{ EXPERIMENT_ASSIGNMENTS : participates
  EXPERIMENTS ||--o{ EXPERIMENT_RESULTS : evaluates
  EXPERIMENT_RESULTS ||--o{ LEARNING_INSIGHTS : supports
```

One treatment assignment belongs to a creative project. Three destinations give three correlated observations of that creative. When comparing templates, aggregate per project within a compatible platform cohort. Never count repeated snapshots as independent treatments.

## Fiscal lineage

```mermaid
erDiagram
  WORKFLOW_RUNS ||--o{ WORKFLOW_STEPS : executes
  WORKFLOW_STEPS ||--o{ WORKFLOW_STEP_ATTEMPTS : leases
  WORKFLOW_STEP_ATTEMPTS ||--o{ BUDGET_RESERVATIONS : holds
  BUDGETS ||--o{ BUDGET_RESERVATIONS : limits
  PROVIDER_PRICE_VERSIONS ||--o{ BUDGET_RESERVATIONS : prices
  CONTENT_PROJECTS ||--o{ COST_ENTRIES : incurs
  PUBLICATIONS ||--o{ REVENUE_ENTRIES : earns
  REVENUE_ENTRIES ||--o{ REVENUE_ADJUSTMENTS : corrects
```

Several caps can protect one operation. Settlement records the invoice line once, then consumes or releases all related holds. Join totals aggregated independently by project. Joining raw costs to raw publications first would multiply cost by the number of destinations.
