# Studio dashboard and screen contract

The first viewport should identify the active brand, its last refresh, approvals due now, remaining spend and the next release. Keep the spending freeze and workspace pause in Settings, and show a link to them on every screen while either is on. Put the release calendar and performance trends below immediate decisions. Preserve filters in navigation, excluding credentials or private media links.

## What the owner should see

| Question | Display | Drill down |
|---|---|---|
| Are accounts healthy? | Connection expiry, last successful sync, missing capabilities | Account permissions |
| Is the audience growing? | Comparable daily, weekly and monthly reach, follower changes, returning viewers where available | Account history |
| Which videos deserve attention? | Mature winners and underperformers, age, evidence quality, spend | Publication and template |
| What is running? | Pending, active, blocked, completed and failed counts with oldest wait | Workflow step logs |
| What has the studio learned? | Recent findings, contrary evidence, pending changes | Experiment and version diff |
| Can we afford another video? | Settled revenue, costs, holds, remaining capacity, estimated next cost | Ledger and limits |
| What needs me? | Approval deadlines, asset defects, expired access, unexpected spending | Single-resource decision |

Filters include platform, account, market, date window, publication age, family, template version and model. Use the account’s named time zone on calendar views. Indicate when a filter excludes part of a comparison. Keep unsupported measurements visibly distinct from empty lists.

## Navigation and actions

The group column names the module responsible for the screen. Each row gives the primary task, supporting action and a meaningful first step or exception. Service jobs may update status but cannot use owner controls.

| Module and screen | Inspect | Primary and supporting action | Empty or degraded state |
|---|---|---|---|
| Overview · Dashboard | KPIs and approvals | Open release, filter by brand | Create first brand |
| Overview · Activity | Timestamp and actor | Trace job, export selection | Show newest saved event during outage |
| Overview · Notifications | Severity and affected item | Resolve, mute reminders | Explain unresolved critical alerts |
| Research · Trend Radar | Evidence age, source and market | Save opportunity, dismiss | Invite manual observation |
| Research · ViralCloner | Source permission and analysis | Extract recipe, review frames | Request authorized upload |
| Research · Competitors | Account-specific public outliers | Follow source, compare periods | Mark stale observations |
| Research · Inspiration Library | Rights and tags | Attach reference, archive | Add permitted reference |
| Research · Opportunity Queue | Rank and expiry | Brief creator, snooze | Refresh evidence |
| Production · Content Studio | Project timeline and cost | Start project, preview master | Choose recipe |
| Production · Ideas | Brief and hypothesis | Select hook, fork idea | Write premise |
| Production · Scripts | Timed dialogue and version | Approve, compare revisions | Request shorter draft |
| Production · Storyboards | Shot list and duration | Lock sequence, replace shot | Show missing dependency |
| Production · Characters | Approved references | Save version, inspect continuity | Request provenance |
| Production · Templates | Recipe status and evidence | Create variation, restore | Start curated recipe |
| Production · Media Library | Asset source, rights and expiry | Attach, download | Reauthorize expired preview |
| Production · Render Queue | Worker state and provider ID | Inspect failure, cancel pending | Reconcile unknown provider state |
| Distribution · Accounts | Identity and granted access | Connect, revoke | Offer manual export |
| Distribution · Publishing Calendar | Local slots and collisions | Reserve slot, change view | Display time zone |
| Distribution · Scheduled Posts | Approval hash and due time | Review, withdraw | Reapprove changed content |
| Distribution · Published Content | External ID and live state | Inspect release, reconcile | Attach manual receipt |
| Distribution · Comment Inbox | Thread and classification | Draft response, save idea | Explain unavailable permissions |
| Intelligence · Analytics | Metric coverage and cohort | Compare, export permitted data | Show collection dates |
| Intelligence · Experiments | Allocation and maturity | Register test, inspect exclusions | Define first hypothesis |
| Intelligence · Learning Insights | Evidence and uncertainty | Review change, reject | List missing observations |
| Intelligence · Creative Memory | Scope and review date | Retrieve, expire | Broaden scope manually |
| Intelligence · Agent Performance | Cost per accepted result | Compare providers, inspect attempts | Show sample size |
| Automation · AI Agents | Tools and spending authority | Version policy, test draft | Start restricted |
| Automation · Workflows | Steps and dependencies | Dry-run, inspect graph | Select workflow |
| Automation · Schedules | Next run and owner time | Enable, pause | Resolve collision |
| Automation · Approvals | Proposed action and ceiling | Approve, return for changes | Explain expired quote |
| Automation · Execution History | Attempts and charge references | Trace, resume eligible step | Show status reconciliation |
| Business · Revenue | Statement and settlement | Reconcile, adjust | Separate forecasts |
| Business · Expenses | Charges and missing receipts | Match invoice, investigate | Show unresolved holds |
| Business · Profitability | Brand contribution | Inspect allocation, compare | Label partial attribution |
| Business · Sponsorships | Deliverables and usage window | Approve brief, track delivery | Add campaign |
| Business · Budgets | Caps and available balance | Set ceiling, freeze spend | Paid work disabled |
| Administration · AI Providers | Credential health, allowed models | Validate connection, disable | Offer offline brief |
| Administration · Integrations | Callback status and scopes | Reconnect, inspect events | Explain missing feature |
| Administration · Storage | Usage by retention class | Preview cleanup, restore | Suspend cleanup on inventory errors |
| Administration · Security | Sessions and policy changes | Revoke session, inspect log | Require reauthentication |
| Administration · System Settings | Time zone and defaults | Save revision, compare | Restore safe defaults |

## Common interaction rules

- **Loading.** Keep the last successful data with an observation time and stale indicator. On initial load reserve layout space and announce progress. Disable duplicate submits during confirmation.
- **Failure.** Show the failed resource, saved state, safe recovery and trace ID. An uncertain external submission offers reconciliation before any resend.
- **Access.** Owner approval is required for bills, external messages, account access, data removal and policy changes unless a narrower documented automation policy authorizes the action. Deny access to unrelated workspaces.
- **Mobile.** Turn tables into labelled rows with the primary action first, calendars into daily agendas and side-by-side comparisons into synchronized selectable panels. Review full captions, costs and destinations above the confirmation button. No hover-only controls.
- **Keyboard and accessibility.** Preserve focus when a queue item refreshes, announce status changes once, supply text equivalents for charts and keep previews muted until requested.

Test a brand with no data, an expired account, two delayed measurements and a blocked charge. A user should always be able to identify what happened and whether an action has already taken effect.
