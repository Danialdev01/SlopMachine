# Architecture

Decided on 2026-12-23. The exact interfaces between the parts are in [contract.md](contract.md).

## Decision

| Part | Choice |
|---|---|
| Web app | React Router 8 in framework mode, with TypeScript |
| Runtime | Node.js 24 |
| Database | PostgreSQL, using Drizzle |
| Background jobs | pg-boss, which keeps its queue in PostgreSQL |
| Sign-in | Better Auth |
| Hosting | Dokploy |
| Rendering | Modal |

There is no Redis, because PostgreSQL holds the job queue. React Server Components stay off.

## Why this one

The app mostly runs long jobs and talks to Codex, ElevenLabs and Modal. All three have official JavaScript SDKs, so one language covers the pages, the jobs and the integrations. Modal's JavaScript SDK is still beta.

| Option | For | Against |
|---|---|---|
| **React Router 8** (chosen) | One language, and works without React Server Components | Young: [8.0.0](https://github.com/remix-run/react-router/releases) came out on 2026-06-17 |
| Next.js | One language, same SDKs | Two critical remote code execution [advisories](https://github.com/vercel/next.js/security/advisories) in October 2026 |
| TanStack Start | One language, same SDKs | An npm [supply chain incident](https://tanstack.com/blog/npm-supply-chain-compromise-postmortem) in May 2026 |
| Laravel + Inertia | Mature, with a clear [support schedule](https://laravel.com/docs/13.x/releases) | We found no official PHP SDK for Codex, ElevenLabs or Modal |
| Django or FastAPI + React | Python suits media work, and Django has a clear [support schedule](https://www.djangoproject.com/download/) | Two languages and two codebases to maintain |

**The runner-up is Django + React.** Switch to it if most of the work moves to Python.

## Parts

| Part | Runs on | What it does |
|---|---|---|
| Web | Dokploy | Pages, sign-in, approvals, and adding jobs to the queue |
| Worker | Dokploy | Moves each video from step to step, calls the services, installs the renderer on Modal |
| Codex service | Dokploy, own container | Runs the unmodified Codex program with each admin's own sign-in |
| PostgreSQL | Dokploy | Users, videos, steps, spending, sealed keys and the job queue |
| Renderer | Modal | Draws, checks, mixes and encodes |

```mermaid
flowchart LR
    Browser --> Web
    Web --> DB[(PostgreSQL)]
    Worker --> DB
    Web --> Codex[Codex service]
    Worker --> Codex
    Codex <--> OpenAI
    Worker <--> ElevenLabs
    Worker -->|proxy token| Modal[Renderer on Modal]
    Worker --> Volume[(Private volume)]
    Volume -->|signed-in users only| Web
```

**Our server never draws or encodes.** The [test render](segment-zero-style/test-render.md) showed it is far too slow.

## From topic to video

1. **Script.** Codex researches the topic and writes the script. An admin edits or approves it.
2. **Voice.** ElevenLabs reads it. Modal sets the pace and works out the time of every word.
3. **Scenes.** Codex builds them from the skill's ready worlds. Between its turns, Modal draws the pictures it asks for and runs the skill's checks.
4. **Stills.** An admin approves the pictures or says what to change. This stop can be turned off.
5. **Animation, sound and render.** The film is finished, mixed and drawn on many Modal containers at once.
6. **Final video.** An admin approves it, then it can be downloaded. Nothing is published.

## Rules

| Role | Can do |
|---|---|
| Admin | Connect services, manage people and settings, make and approve videos |
| Member | Watch and download |

- **Licence:** the skill pack is for one person. Every admin who makes videos needs their own purchase, and this app must stay private: the licence forbids building a competing product from the pack. It does not mention cloud services, so ask the seller about Modal and a rented server.
- **Codex:** each admin signs in to their own ChatGPT account through OpenAI's own page. Accounts are never shared, and one job runs at a time per account. [OpenAI recommends API keys for automation](https://developers.openai.com/codex/auth), so an API key can be stored as a backup.
- **Keys** for Modal, ElevenLabs and OpenAI are sealed in the database with `ENCRYPTION_KEY` and never shown again. The Codex container gets none of them, apart from the OpenAI key for a single job when the backup is switched on.
- **Spending** is reserved before every paid call and checked against the monthly limit. A call that would go over it does not start.
- **Restarts:** the id of every outside job is saved before the job starts, so finished work is not paid for twice.
- **AI-written scene code** runs only in Modal containers without internet access.
- **The pack** stays out of git, out of the container images and out of anything members can reach.

## Later

- Uploading to YouTube
- A render worker on a computer with its own graphics card
