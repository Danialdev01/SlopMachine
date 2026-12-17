# Database boundaries and migration order

Use [PostgreSQL](https://www.postgresql.org/docs/current/) for transactional records. Add [pgvector](https://github.com/pgvector/pgvector) only when memory retrieval is evaluated against a simpler filtered lookup. Redis holds disposable queues and caches. Private object storage holds media. No schema exists yet.

## Migration order

1. Create users, workspaces, memberships, role assignments and workspace-scoped brands. Bootstrap one owner. Add audit, policy, workflow and command records before accepting commands.
2. Add provider connections, immutable price versions, budgets and reservations before model requests. Then prompts, templates, source assets and versioned creative identities.
3. Add production records and outputs. A project records one template version and one brand. Its scenes, attempts and approved assets form a directed history.
4. Add import provenance, references and research records. Extend the project with optional research linkage only once the research schema exists.
5. Add connected accounts, publishing and rights checks. Each account has independent publication intents. An intent can start without a platform ID.
6. Add snapshot definitions before observations. Add experiments and community features once platform permissions are verified. Then enable schedules, optimization, revenue, curated training and team administration by phase.

Phase numbers in the [catalogue](schema.md) describe the first consumer of a relation. Within a phase, create independent parents first and add dependent constraints after both ends exist. Optional later references enter via additive migrations. Seed definitions and backfill before tightening nullability. Keep old consumers compatible until active jobs drain.

## Isolation and consistency

Give each scoped table a unique pair of workspace and ID. Resolve related objects by composite foreign keys on that pair. Add brand-scoped keys for publications, projects and accounts so two brands in one workspace cannot be mixed. Validate any cross-table object references without concrete foreign keys through a closed entity registry. Database row policies provide an additional boundary. Reset transaction-local tenancy for every request, queued task and maintenance operation.

Use optimistic revisions for edits and row locks for competing claims. Take all applicable budget locks in stable order and reserve once per external operation. A unique key serves as the final guard against concurrency races. Do not rely on a pre-insert lookup alone.

## Growth and acceptance

Start with B-tree indexes for scope, status and time. Review query plans against realistic history before adding partitions. Preserve uniqueness and referential integrity when partitioning. Index JSON paths only for proven queries. Fix embedding dimensions per embedding model and isolate indexes when changing models.

Seed two workspaces with visually similar content and overlapping external identifiers. Cross-attach an asset and verify rejection. Rebuild a report from immutable versions after editing a template. Restore a backup into isolation, run integrity checks and confirm no old workflow automatically publishes.
