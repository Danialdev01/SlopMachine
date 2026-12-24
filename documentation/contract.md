# Contract between the parts

This page fixes the names and interfaces that the parts share. Change it first, then the code.

## Parts

| Part | Folder | Holds | Never holds |
|---|---|---|---|
| Web | `app/`, `server/` | Database, `ENCRYPTION_KEY`, Codex service token | |
| Worker | `worker/`, `server/` | The same, and it deploys to Modal | |
| Codex service | `codex/` | Codex sign-ins, the skill pack, one work folder per video | Database address, `ENCRYPTION_KEY`, Modal and ElevenLabs keys |
| Renderer | `modal/` on Modal | Engine, one bundle per job | Any of our keys. Render containers have no internet |

Our server never starts Chrome or ffmpeg. Everything that draws, encodes or mixes is a Modal job.

## Codex service (HTTP, `CODEX_SERVICE_URL`, `Authorization: Bearer CODEX_SERVICE_TOKEN`)

`account` is the user id. `project` is the video id. Errors are `{ "error": "text for people" }`.

| Request | Answer |
|---|---|
| `GET /health` | `{ version, pack: { version, sha256 } \| null }` |
| `PUT /pack` (zip body) | `{ version, sha256 }`; installs with `server/pack.ts` |
| `DELETE /pack` | 204 |
| `GET /accounts/:account` | `{ state: "signed_out" \| "signed_in", limits: [{ name, usedPercent, resetsAt }] }` |
| `DELETE /accounts/:account` | Sign out: stops jobs, empties the folder |
| `POST /accounts/:account/login` | Starts device sign-in, answers like the next row |
| `GET /accounts/:account/login` | `{ state: "none" \| "waiting" \| "done" \| "expired" \| "failed", url, code, expiresAt, error }` |
| `DELETE /accounts/:account/login` | Stops it |
| `PUT /projects/:project` `{ example?, with? }` | Makes the work folder from the pack; repeating it changes nothing |
| `DELETE /projects/:project` | Removes it |
| `PUT /projects/:project/files/*path` | Writes one file into the work folder |
| `GET /projects/:project/files/*path` | Reads one file |
| `GET /projects/:project/bundle` | `tar.gz` of `episodes/<project>/`, header `x-sha256` |
| `PUT /jobs/:job` | Starts one Codex turn. The same id never starts twice |
| `GET /jobs/:job` | Its status |
| `DELETE /jobs/:job` | Stops the whole process group |

Job body: `{ account, project, threadId?, prompt, schema, images?: string[], search?: boolean, write?: boolean, model?, effort?, timeoutSeconds, apiKey? }`. `images` are paths in the work folder. `schema` is a JSON schema for the last answer.

Job status: `{ id, state, threadId, output, error, limitedUntil, activity }`, where `state` is `queued`, `running`, `done`, `failed`, `limited`, `signed_out` or `cancelled`. `output` is the parsed last answer. `activity` is one short line about what Codex is doing.

One job runs at a time per account. Without `apiKey`, no API key may reach the Codex process.

## Renderer (HTTP on Modal, proxy token)

The routes for `/renders` stay. `POST /renders` also accepts `{ id, scene: "episode", bundle, frames, quality, parts }`, where `bundle` is the SHA-256 of an uploaded bundle.

| Request | Answer |
|---|---|
| `PUT /bundles/:sha256` | Stores a `tar.gz` that holds one episode folder at its root. 200 when already there |
| `POST /jobs` `{ id, kind, bundle?, input }` | 202. The same id never starts twice |
| `GET /jobs/:id` | `{ id, kind, state: "queued" \| "running" \| "done" \| "failed" \| "cancelled", seconds, hardware, error, result, files: [{ name, sizeBytes, sha256 }] }` |
| `DELETE /jobs/:id` | Stops it |
| `GET /jobs/:id/files/:name` | One result file |

| `kind` | `input` | Result |
|---|---|---|
| `stills` | `{ times: number[], quality, checks: boolean }` | `still-NN.jpg`, `sheet.jpg`; with checks also `result.checks: [{ name, ok, text }]` from the pack's frame, camera and look checks |
| `voice` | `{ lines: [{id,text}], pauses: [{word, seconds}], wordsPerMinute }` plus file bundle with `take.mp3` and `alignment.json` | `vo.wav`, `vo.mp3`, `timeline.json`, `result.duration` |
| `mix` | bundle with `vo.wav`, `music.mp3`, `sfx/*.mp3`, `sound.json`, `timeline.json`; `{ duration }` | `mix.wav`, `result.loudness`, `result.peak`, `result.checks` |
| `finish` | `{ render, mix, thumbnailTime }` (ids of a finished render and mix) | `final.mp4`, `thumbnail.jpg`, `result.checks` |

`quality` is `preview`, `balanced` or `final`. `balanced` is the tuned setting for ordinary processors. `/health` says `{ gpu: boolean, build, containers, qualities }`. The app offers `final` only when `gpu` is true, because it would take days on ordinary processors.

`sound.json`: `{ music: { startAt, dips: [{word, seconds}] }, cues: [{ file, word, kind: "hit"|"whoosh"|"bed", db, seconds? }] }`.

## Video steps

| Step | Who | Stops for approval |
|---|---|---|
| `script` | Codex with web search | `script` |
| `voice` | ElevenLabs, then a `voice` job | |
| `scenes` | Codex rounds; between rounds the worker runs `stills` jobs with checks | `stills` (can be off) |
| `animate` | Codex rounds over the whole film, with checks | |
| `sound` | Codex plans; ElevenLabs makes music and effects; a `mix` job | |
| `render` | `/renders` with the episode bundle | |
| `finish` | A `finish` job | `final` |

Codex never calls Modal. Its answer names the times it wants to see; the worker draws them, puts the pictures in the work folder and continues the same thread. Every outside call uses an id saved **before** the call, so a restart never pays twice.

## Files on our server

`STORAGE_DIR/videos/<video>/` holds `vo.mp3`, `stills/`, `thumbnail.jpg` and `final.mp4`. `STORAGE_DIR/pack/` holds the uploaded ZIP and its unpacked workspace. Pack files are never served to anyone. The ZIP lacks the caption font every film needs, so the installation adds Montserrat (SIL Open Font License) from `server/fonts/`.

## TypeScript clients

| File | Exports |
|---|---|
| `server/modal.ts` | `modal.health()`, `.start/.status/.cancel/.video` (renders), `.putBundle(sha256, data)`, `.startJob({ id, kind, bundle?, input })`, `.job(id)`, `.cancelJob(id)`, `.jobFile(id, name): Response`; `ModalError` with `refused`; `jobReserve(kind, input)` and `jobCost(status)` in millionths of a dollar |
| `server/renders.ts` | `createRender(person, quality)` for the demo and `createEpisodeRender({ id, videoId, bundle, frames, quality, by })`, which may throw `OverLimit` or `ModalError`. A film stays on Modal, where `finish` adds its sound; only the demo is copied to our server. Progress stays in the `render` table; `worker/steps.ts` moves it on |
| `server/codex.ts` | `codex.health/account/signOut/startLogin/login/cancelLogin/installPack/removePack/createProject/removeProject/putFile/getFile/bundle/startJob/job/cancelJob`; `CodexError` with `refused` |
| `server/elevenlabs.ts` | `elevenlabs.account(key?)`, `.voices()`, `.speak({ voiceId, text }): { audio, alignment, credits }`, `.music({ prompt, seconds }): { audio, credits }`, `.effect({ prompt, seconds }): { audio, credits }`; `ElevenLabsError` with `refused`; `reserveFor(...)` in millionths of a dollar |
| `worker/modal-setup.ts` | `deployModal(version)`, `probeModal(version)` for the `setup` queue, and `renewRenderer()`, which installs the renderer again after an update of the app |
| `server/pack.ts` | `installPack(zipPath, targetDir): { version, sha256 }`, used by the Codex service and by the worker's Modal deployment |
| `server/queue.ts` | Queues `render-step`, `video-step` and `setup` (`{ kind: "modal-deploy" \| "modal-probe" }`) |

`refused` means the service answered and did nothing, so repeating the call cannot help and nothing was paid.
