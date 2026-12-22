# SlopMachine

SlopMachine is a web studio in development for creating original short videos, publishing them across YouTube, Instagram and TikTok, and learning which creative choices turn viewers into a returning audience.

**Status · Plan 1, Phases 3 and 4 local fixture verified, Phase 5 delivery simulated, Phases 6 and 7 metrics and learning verified on synthetic data. Milestones A and B pass locally. [Plan 2](docs/plan/plan2.md) (Clone, refine, HyperFrames production, topics, scheduling, delivery and learning, PLAN2-01 to 31) passes offline with simulated transports and synthetic data.** Analytics lists confirmed releases with recorded counts: owner-reported snapshots with provenance, or reports from the simulated YouTube Analytics server, each with its age, refresh time and missing fields. Unknown is never shown as zero. Owners can register a frozen hypothesis, assign fresh episodes in pairs, review paired evidence with an interval and cost per accepted master, and accept a recommendation only after a replication; each acceptance or restore writes a new strategy version. No real audience data has been used. Each project has a Delivery stage. A reviewed master can be packaged for a manual YouTube Studio hand-off and the owner records the returned video, or sent as a private upload to a simulated YouTube server through Accounts (fake OAuth with PKCE, owner channel confirmation, encrypted tokens). API uploads and public releases are off by default and no real channel has been used. Research stores references, measures authorized clips in a sandbox and turns an analysis into a reviewed, versioned template that can start a new project. No remote fetch adapter is enabled. The [project API](docs/02-architecture/api-contracts.md) promotes draft revisions and starts free simulated runs. Open a draft in Videos and choose Open free project to try the five-stage Oyen walkthrough. The private HTML canvas render uses Chromium and FFmpeg. Planned production media sources are external APIs and HTML-to-video. The studio supports manual brief imports and simulated three-role generation with per-attempt approvals, budget holds, settlement, spending freezes and work pauses. One owner signs in and works in a private workspace with a Malaysian brand by default. Drafts belong to a brand, carry revisions and can be edited, archived, restored or deleted. Drafts from the earlier session-only prototype are imported only when the owner confirms. A fake provider and a database-backed workflow engine (outbox, lease and fencing token, lost-notification sweep) exercise the worker path without credentials. Settings → Run worker check starts a harmless run whose result shares the request's audit trace. Dashboard figures show their source and last refresh, and metrics without a connected account read Unknown. Charts, sample thumbnails, scheduled posts and the example analytics shown with demo data on are labelled examples; recorded evidence is never mixed with them. No AI calls, real social connections or real publishing jobs run. See [Plan 1](docs/plan/plan1.md) for open items. The blueprint below describes the target product.

## Run locally

Use PHP 8.2 with SQLite support, Composer 2, Node 22.12+ and npm. From a fresh checkout run the following commands.

```sh
composer setup
php artisan owner:create you@example.com --name="Studio Owner"
php artisan serve
```

Enter a password of 12 or more characters when prompted, then sign in at [the local studio](http://127.0.0.1:8000). There is no public registration. See [owner setup](docs/plan/owner.md) for password reset. Setup installs dependencies, initializes a local environment and application key, migrates SQLite and builds frontend assets. For hot reload, also run `npm run dev` in a second terminal. Run `php artisan test` for backend checks and `npm run build` for TypeScript and production bundling. [Plan 1](docs/plan/plan1.md#verification-log) lists the PostgreSQL drills (`tests/Integration/postgres.php`, `ownership.php`, `workflow.php`, `backup.php`), the worker recovery drill and the browser drill.

Choose **New video** to make a video in five steps at `/create`:

1. **Idea.** Enter a title and description, choose one of 132 video styles (or leave it on Auto so the AI picks one when it improves the idea or writes the draft), add pictures or reference links, and pick the AI that writes it: a saved Codex or Claude subscription, an API key, or copy and paste with any chat app.
2. **Research and draft**, in three parts. *Script and research:* the AI writes the idea, three hooks, the script and a storyboard, guided by the style's palette and pacing, and you edit any of it. *Cast and sets:* edit each character, set and object, change one with AI, and draw a design sheet that every shot is drawn from. *Voices:* each shot has a speaker; the AI suggests three ElevenLabs voices per speaker from your voices and the public library in the film's language, you play the samples and confirm. Explainer styles is used when a style and an AI are chosen (install the engine with `bash scripts/fetch-explainer-video.sh`), otherwise the 3D Animated Template from the licensed folder in `docs/external/`.
3. **Preview.** The studio draws one frame per shot. Redraw any of them.
4. **Generate.** Approve the preview to render the full video on this server.
5. **Publish.** Download the video and copy its title, caption and hashtags to post it yourself. Direct publishing is not built yet.

Drafting, previews and videos start their own background work, so no queue worker is needed. The plan format is in [contracts/film](contracts/film/README.md) and the renderer in [workers/film3d](workers/film3d/README.md).

Older drafts are in Videos. Select a draft to edit, archive or delete it. If another tab changed it first, the studio reports a conflict instead of overwriting. Settings edit the active brand and can show or hide example data without deleting drafts. In Overview, select a metric card and use the period and platform filters to explore sample performance.

Drafts belong to the signed-in owner's workspace and brand, so they survive logout and are visible from another browser. To bring in drafts from the old session-only prototype, sign in from the browser that created them and confirm the import. Unclaimed rows stay isolated. `php artisan studio:reconcile` reports counts only. `php artisan studio:backup` and `studio:restore` take and verify private snapshots. A restore refuses to run unless `OUTBOUND_PAUSED=true`. `studio:transfer` moves every table to PostgreSQL (see [cutover](docs/plan/postgres-cutover.md)). Keep the server private: there is no production deployment or Redis queue yet. [`.env.production.example`](.env.production.example) lists the intended production settings.

[Documentation index](docs/README.md) · [First working video](docs/13-development/first-mvp.md) · [30-day pilot](docs/10-content/content-strategy.md) · [Build roadmap](docs/13-development/roadmap.md) · [Evidence and limitations](docs/14-references/research-assumptions.md)

## Start with one question

Can a 12-second video of Oyen, an impatient orange cat working at a Malaysian mamak, earn enough attention to justify another episode?

That question gives the first build a practical test. SlopMachine should help the owner write the joke, see the cost before ordering footage, fix a bad shot without buying the entire video again, deliver the approved cut once and understand what viewers did next. Afterward the owner should be able to trace every recommendation back to the episode, audience, costs and evidence behind it.

The long-term goal is a profitable collection of original media brands. A million views can be a useful milestone. Returning viewers, attributable followers, eligible earnings and the cost of producing a repeatable series tell the owner whether to keep investing.

## How an episode moves through the studio

```mermaid
flowchart LR
    A[Research] --> B[Write]
    B --> C[Generate and edit]
    C --> D{Quality and rights}
    D -->|Repair one shot| C
    D -->|Pass| E[Owner approval]
    E --> F[Post or hand off]
    F --> G[Monitor]
    G --> H[Identify patterns]
    H --> I[Learn and review]
    I --> A
```

| Stage | Oyen example | What survives the run |
|---|---|---|
| Research | Find recurring interest in animals doing familiar jobs | Source, date, access rights and creative hypothesis |
| Write | Open with Oyen flipping roti before revealing the customer | Selected hook, rejected alternatives and timed storyboard |
| Generate | Create character keyframes, animate, add kitchen sound and trim | Attempts, selected clips, costs, model and prompt versions |
| Review | Check paws, apron continuity, audio, rights and AI disclosure | Approved digest, caption, audience and destination |
| Post | Validate a private YouTube delivery or hand the file to the owner | Actual post ID and visibility or a visible pending task |
| Monitor | Compare eligible starts, completion, shares and attributed follows | Timestamped source observations with missing fields marked |
| Identify | Check whether viewers leave before the customer's request | Evidence, alternative explanations and uncertainty |
| Learn | Test a shorter setup in several new episodes | A reversible strategy proposal and a preregistered experiment |

The [MVP walkthrough](docs/13-development/first-mvp.md) describes all 18 steps. A private upload proves delivery only. A separate owner decision is required to release the episode publicly and learn about demand.

### Example 12-second edit

| Time | Picture | Sound and purpose |
|---|---|---|
| 0–2s | Dough rises above a pair of orange paws | A slap on the counter makes the action immediately clear |
| 2–5s | A customer unrolls an impossibly long order | Paper keeps unrolling after the customer stops moving |
| 5–8s | Oyen stops and stares at the customer | Drop the kitchen noise for the reaction |
| 8–10s | Oyen slides the menu back | One decisive tap delivers the refusal |
| 10–12s | A fresh roti rises into frame | Match the opening motion for a clean loop |

This is an original production brief. The first experiment can compare an action-first opening with a character introduction while keeping duration, market and type of joke similar. Change one important feature at a time.

## The creator's workspace

The [dashboard specification](docs/01-product/dashboard.md) starts with five decisions. What needs approval? Which episode deserves a follow-up? What is the system doing? Where is it blocked? How much money remains?

| Area | Day-to-day work | Detailed specification |
|---|---|---|
| Research | Discover, bookmark and rank opportunities | [Trend Radar](docs/05-research/trend-discovery.md) · [Competitors](docs/05-research/competitor-monitoring.md) |
| Production | Choose a template, plan scenes, compare takes and preview the master | [Production](docs/06-production/production-pipeline.md) · [Quality](docs/06-production/quality-assurance.md) |
| Distribution | Bind accounts, schedule releases, confirm status and review replies | [Capabilities](docs/08-social/platform-overview.md) · [Inbox](docs/08-social/community-management.md) |
| Intelligence | Compare mature episodes and review proposed improvements | [Experiments](docs/07-learning/experiment-design.md) · [Learning](docs/07-learning/learning-engine.md) |
| Automation | Set permissions, hold expensive jobs and recover failures | [Policy](docs/09-automation/autonomy-levels.md) · [Recovery](docs/09-automation/failure-recovery.md) |
| Business | Review settled income, cost per usable master and sponsorships | [Financial model](docs/11-business/financial-model.md) · [Partnerships](docs/11-business/sponsorships.md) |

The first user is the owner. Every brand, account, production and charge belongs to a workspace so future collaborators can be isolated. Public registration, client billing and commercial redistribution are deferred until the underlying studio works and licensing has been reviewed.

## ViralCloner and trend research

A reference can come from YouTube, Instagram, Facebook, TikTok or another supported source. A URL is a starting point. When direct analysis is unavailable, keep a bookmark and creator notes or accept a rights-cleared upload. Never infer permission to download, redistribute or train from a public post.

[ViralCloner](docs/05-research/viral-cloner.md) separates observable features from hypotheses. It can record the first meaningful action, shot lengths, movement, colour, audio cues, narrative beats and payoff. “The animal is visible at 0.3 seconds” can be observed. “People shared it because it reminded them of work” needs testing.

For example, a reference featuring an animal in a shop might yield the principle **a surprisingly competent animal handles a familiar human frustration**. A new script relocates the premise, invents a character and changes the physical action, conflict and ending. Preserve the reference and rights record. Review the new work against both the source and the channel’s recent catalogue.

[Opportunity scoring](docs/05-research/opportunity-scoring.md) ranks growth, audience fit, originality, cost and saturation alongside confidence. A viral anecdote without a verifiable date, definition or source is inspiration. It contributes no measured demand to the financial forecast.

## What to produce first

| Series | Target duration | Malaysian idea | Global idea | First question |
|---|---:|---|---|---|
| [Pet Comedy](docs/10-content/pet-comedy.md) | 7–15s | Oyen handles a mamak order | A hotel dog requests payment in treats | Does immediate action improve the opening? |
| [Talking Objects](docs/10-content/talking-objects.md) | 15–45s | A laptop complains in Manglish about 47 tabs | A battery negotiates a day off | Do viewers save a useful tip after the joke? |
| [Impossible ASMR](docs/10-content/impossible-asmr.md) | 8–30s | A crystal durian opens | A bedroom unfolds inside a coconut | Does a matched loop encourage replay? |
| [Fruit Drama](docs/10-content/fruit-drama.md) | 30–90s | Drama Kampung Buah | A fruit market rivalry | Do people return for another episode? |
| [Emotional Animal Stories](docs/10-content/emotional-animal-stories.md) | 20–60s | A kitten saves a seat for a friend | An unlikely pair rebuild a shelter | Is the emotional payoff clear without dialogue? |

Start with the first three families. Save serialized drama and longer narrative work until recurring characters are visually reliable and per-scene costs are known. The five playbooks contain original premises, hooks, timed production examples, quality checks and possible follow-up experiments.

### Run two distinct audience tests

Use [Malaysian accounts](docs/10-content/malaysian-market.md) for local situations, Bahasa Melayu and Manglish. Use [global accounts](docs/10-content/global-market.md) for English or dialogue-free concepts. Each has its own creative identity, posting schedule, baseline and profit statement. Market targeting does not change the owner’s legal residence or payout eligibility.

The [first month](docs/10-content/content-strategy.md) targets five original videos per launch family per market. That gives **30 masters**, distributed 6, 8, 8 and 8 across the four production weeks. Cross-posting to three eligible destinations yields at most 90 publications. Those are still only 30 creative units, and five episodes per cell are exploratory.

Review production quality and cost after the first three masters. Reduce volume if the next batch would exceed the cap. At day 30, keep recent posts pending until their measurement windows mature. Expand a promising series only after seeing repeatable quality and affordable audience growth.

## How the system learns

The first useful learning feature is a record of what changed and what happened afterward. Record the hypothesis, audience, template version, hook, length, ending, character, editing pace, generation route, publication slot and complete cost before examining results.

1. **Observe.** Collect permitted snapshots from 15 minutes through 90 days where useful. Distinguish public starts, engaged views, watch time, completion and attributed follows. Missing observations stay unknown.
2. **Compare.** Match account, platform, audience, format, video age, duration and measurement definition. A day-old Reel and a month-old Short answer different questions.
3. **Evaluate.** Preselect a primary outcome. Where permitted, display a secondary [creative index](docs/07-learning/scoring-algorithms.md) with its available inputs and uncertainty. Keep commercial performance separate.
4. **Explain.** Retrieve relevant wins and failures, show contrary evidence and identify other plausible causes. A one-off breakout does not prove the opening caused it.
5. **Test.** Produce fresh original episodes. Keep a control, record assignment in advance and replicate before promoting a template.
6. **Adapt.** After cold start, begin with 70% proven formats, 20% promising variations and 10% new ideas. Revisit the allocation when novelty, audience response or cost changes.
7. **Reverse.** Restore the prior approved strategy on regression. Keep the evidence and version history subject to source retention rules.

For example, 24 shares on 1,200 eligible views is 2%. At 48 hours 27 shares on 1,800 views is 1.5%. The extra 600 views yielded three shares. That is a reason to investigate the audience reached later, not proof that the ending failed. These are synthetic numbers for a permitted calculation.

Data permissions apply before scoring, exporting, combining sources or training. For YouTube, confirm the [analytics amendment and applicable conditions](https://developers.google.com/youtube/terms/derived-metrics-policy) before enabling affected derived metrics. Keep native data and SlopMachine estimates distinct.

[Agent memory](docs/04-ai/agent-memory.md) links insights to evidence and review dates. [Fine-tuning](docs/07-learning/fine-tuning.md) comes later, only with appropriate rights, held-out tests and a measurable gain over simpler prompting and retrieval. The system cannot rewrite its own spending or publishing authority.

## Architecture

```mermaid
flowchart TD
    Owner[Owner] --> UI[React and Inertia]
    UI --> App[Laravel application]
    App --> DB[(PostgreSQL)]
    App --> Q[Redis and Horizon]
    Clock[Laravel Scheduler] --> App
    Q --> Jobs[Workflow workers]
    Jobs --> AI[Provider gateway]
    Jobs --> Media[Python and FFmpeg]
    Media --> Store[(Private object storage)]
    Jobs --> Social[Platform adapters]
    Social --> Reports[Permitted observations]
    Reports --> DB
    DB --> Review[Experiment review]
    Review --> App
```

Laravel owns authorization, accounting and durable workflow state. Redis delivers work. Python handles bounded media jobs. PostgreSQL holds versioned records and can add pgvector when semantic retrieval proves useful. Media lives in private object storage. A lost queue or restarted worker must never create a second charge or post.

The proposed interface uses React, TypeScript, Inertia.js, Tailwind CSS and accessible controls. Start with a modular Laravel application and separate rendering workers on one cloud VPS. Split workers when observed queue delays justify it. The [schema](docs/03-database/schema.md) is a catalogue for staged migrations, not a requirement to create every table on day one.

### AI roles and provider choice

The [21 agent roles](docs/04-ai/agent-specifications.md) divide creative direction, research, writing, production, review, distribution, analysis and finance. They share models where practical. Ordinary software performs arithmetic, permissions, queue transitions and deterministic editing. Expensive inference is reserved for decisions where it improves the result.

Use existing Codex and Claude subscriptions for supported owner-driven work. The VPS can accept a structured brief from the owner. For scheduled execution, [OpenAI’s authentication guidance](https://developers.openai.com/codex/auth) recommends API keys for programmatic workflows and [Anthropic’s terms](https://code.claude.com/docs/en/legal-and-compliance) distinguish native access from product integrations. Do not assume either subscription funds unattended media generation. Block a paid fallback until approved.

The [provider worksheet](docs/14-references/provider-comparison.md) compares stills, image-to-video, sound, voice and local editing. It includes a worked retry cost, provider restrictions and a test for usable footage per ringgit.

## Publishing and engagement

| Destination | First supported path to pursue | What can block it |
|---|---|---|
| [YouTube Shorts](docs/08-social/youtube.md) | Private upload test or Studio export, then separately approved public release | Project restrictions, channel grants, disclosure or audience decisions |
| [Instagram Reels](docs/08-social/instagram.md) | Professional account, authorized media container and confirmed media ID | Access level, unsupported labels, media ingestion or expired grant |
| [TikTok](docs/08-social/tiktok.md) | Export with editable metadata and owner completion | [Direct Post guidelines](https://developers.tiktok.com/doc/content-sharing-guidelines/) exclude private account-upload utilities from the intended use case |

Every destination gets its own status, approval and analytics. A successful YouTube post, a processing Reel and an exported TikTok file mean **one confirmed publication**. A missing response triggers reconciliation before any retry.

Comments can become ideas. A request for Oyen to work at a petrol station can enter the opportunity queue without copying the viewer’s identity. Begin with reviewed drafts. Route complaints, corrections, sensitive details and commercial offers to the owner. Reading a comment count gives no permission to automate replies.

### A day with automation enabled

In the [illustrative schedule](docs/09-automation/scheduler.md), overnight jobs reconcile expenses and mature experiments. Morning research proposes briefs. A funded worker produces selected scenes. At noon the owner reviews the actual cut, caption, account and privacy. Later jobs release only eligible approved work. The evening report distinguishes confirmed posts, unresolved hand-offs, useful viewer requests and outstanding charges.

Begin with research, then drafts, funded internal media, approved scheduling, eligible trusted releases and finally bounded allocation. Each [autonomy level](docs/09-automation/autonomy-levels.md) requires evidence. A global pause freezes new actions. It cannot undo a post already accepted by a platform.

## Revenue and spending

The first objective is an affordable series with a repeat audience. Check actual monetization eligibility before forecasting platform income. Malaysia appears on the [YouTube Partner Programme list](https://support.google.com/youtube/answer/7101720?hl=en). One [ad-revenue qualification route](https://support.google.com/youtube/answer/72851?hl=en) requires 1,000 subscribers and 10 million qualifying public Shorts views in 90 days. Review and [originality requirements](https://support.google.com/youtube/answer/1311392?hl=en) still apply. Assume no TikTok or Instagram payout until the owner verifies the account’s offer.

A successful series can also support paid restaurant features, an appliance campaign using a talking object, or licensed original character work. Keep organic and sponsored outcomes separate. Agree on usage rights, client approval, disclosure, duration and revisions before quoting. See the [monetization strategy](docs/11-business/monetization.md).

### What a pilot might cost

Worked example only, using RM4.50 per USD and no assumed payout. Public prices can change.

| Item | Assumption | Illustrative amount |
|---|---|---:|
| [Cloud hosting](docs/12-infrastructure/cloud-services.md) | 4 vCPU, 8 GiB host, object storage and daily host backup | RM303.30/month |
| [Media attempts](docs/14-references/provider-comparison.md) | 30 projects at USD1.19 including one replacement per project | RM160.65 |
| Combined example | One month plus those attempts | **RM463.95** |

This subtotal excludes text APIs, subscriptions, taxes, additional retries, independent recovery copies, overages, review labour and other production costs. It is neither a complete budget nor a spending authorization. If only 24 projects pass, the example’s media cost per usable master rises to RM6.69. Reconcile the cost of failed attempts before deciding to scale.

Paid work starts disabled. The owner sets the pilot ceiling. After a closed month, optional reinvestment adds 30% of adjusted, settled receipts to an approved base, capped by the owner’s hard maximum. With RM100 base, RM1,000 settled and a RM350 cap, capacity is RM350. Deduct both posted spend and outstanding holds. See [budget controls](docs/11-business/budget-controls.md).

## Operating safely on a VPS

Start with [Docker Compose and private workers](docs/12-infrastructure/deployment.md). Keep provider credentials encrypted and out of prompts and logs. Restrict media parsing and outbound requests. Use short-lived asset access and verify incoming results. Backup the database separately from host snapshots. [Test restores](docs/12-infrastructure/backups.md) with external delivery paused before trusting the restored queue.

| Risk | Operating decision |
|---|---|
| An expensive generation times out | Hold its reservation and reconcile the task before buying another take |
| A platform revokes an account | Stop dependent jobs, request reconnection and apply retention requirements |
| A single breakout distorts the strategy | Keep exploration, compare matched cohorts and request replication |
| The series becomes repetitive | Change the narrative and payoff or retire the format |
| A source or sponsor licence is uncertain | Hold publication and replace or clear the asset |
| A new strategy performs worse | Restore the previous approved version and inspect drift |

## Build order

1. **Foundation and core, phases 0–2.** Establish private ownership, a fake provider, a cost ledger and validated briefs.
2. **First useful video, phases 3–5.** Render one master and prove an approved delivery route. Add reference analysis independently.
3. **Evidence, phases 6–7.** Collect permitted observations, compare outcomes and suggest the next experiment.
4. **Expansion, phases 8–11.** Add destinations, scheduling, adaptive allocation and financial reporting once earlier gates pass.
5. **Optional investment, phases 12–13.** Evaluate trained models and SaaS readiness separately. Require evidence that each is worth its operational and licensing costs.

The [roadmap](docs/13-development/roadmap.md), [failure tests](docs/13-development/testing-strategy.md) and [acceptance criteria](docs/13-development/acceptance-criteria.md) define completion. The proposed application has not passed those gates.

For the full specification see the [documentation directory](docs/README.md). Start a provider or policy review with the [official source map](docs/14-references/official-sources.md) and [research limitations](docs/14-references/research-assumptions.md).
