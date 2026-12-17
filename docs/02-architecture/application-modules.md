# Module ownership

```mermaid
flowchart LR
  Research --> Templates --> Production --> Publishing --> Analytics
  Analytics --> Learning --> Templates
  Publishing --> Community --> Research
  Automation --> Production
  Automation --> Publishing
  Production --> Finance
  Analytics --> Finance
  Identity --> Automation
```

An arrow means the receiving module consumes a contract or event. Modules may share one transaction for critical invariants. They do not modify another module’s tables directly.

| Module | Owns and decides | Output or handoff | Check at the boundary |
|---|---|---|---|
| Identity | Users, workspaces, roles, brands | Authorized actor and audience | Workspace membership still active |
| Accounts | Connections, scopes, capability probes | Eligible destination | Grant valid at dispatch |
| Research | Trends, sources, competitor evidence | Opportunity | Permitted reference use |
| Templates | Creative defaults, characters, version history | Frozen brief | Variables match version |
| Production | Scripts, scene lineage, review, media | Approved master candidate | Rights and quality passed |
| AI | Prompt versions, profiles, tool permissions | Typed candidate and usage | No escalation via model output |
| Publishing | Destination, schedule, captions, disclosures | Confirmed external ID | Approval covers complete revision |
| Analytics | Definitions, measurements, provenance | Dated comparable cohort | Access and retention still valid |
| Community | Comment classifications and reply drafts | Approved engagement or research suggestion | Account and thread still eligible |
| Learning | Hypotheses, assignments and results | Recommendation | Evidence meets policy |
| Finance | Price versions, reservations and ledger | Spend permit or block | All caps checked atomically |
| Automation | Workflow state, leases, approvals | Next authorized step | Recheck pause state |
| Operations | Incidents, notifications, audit | Actionable alert | No secrets in output |

## Event convention

Use past-tense facts such as `production.render_verified.v1`. Include event ID, workspace, aggregate ID, aggregate revision, occurred time in UTC, causation ID and a minimal typed payload. Emit from a committed durable event row. Consumers record a unique processing key per event and handler. A replay rebuilds read models without calling a paid provider or posting again.

**Test.** Replay a publication confirmation ten times. Analytics should register one schedule and Finance should never issue a new reservation. Send the same event with a mismatched workspace and expect quarantine.
