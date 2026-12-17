# Spec
Replace the New video modal with a page at /create: Idea -> Research and draft -> Preview -> Generate -> Publish.
- The AI writes a film.v1 plan (contracts/film/README.md), data only. workers/film3d draws it with the licensed kit in docs/external (read at run time, never copied into the repo).
- Prompts read the skill's own SKILL.md at run time (App\Services\Films\SkillKit). Never copy skill text or code into tracked files. Folder missing = template shown as not installed.
- AI choices: saved Codex or Claude subscription, OpenAI/Anthropic/OpenRouter key, or copy and paste with any chat app. API keys need paid work on in Settings. No live call in development.
- Publish is a download link plus post text. Direct publishing is marked as coming.
- Never commit, never reset the dev DB, no user details outside.

Interfaces
- App\Services\Films\Writers::options(object $brand): array of {id, name, kind: subscription|api|manual, models: [{id,name}], ready: bool, reason: ?string, vision: bool}
- App\Services\Films\Writers::write(object $brand, string $option, string $model, string $prompt, array $images /* [{path,mime}] */, string $operation): string (raw reply text). Throws App\Support\ServiceFailed(reason, safe message).
- App\Services\Films\FilmContract::parse(string $reply): array (validated film) throws InvalidFilm with ->problems: string[]
- App\Services\Films\SkillKit::installed(): bool, ::source(): string (kit path), ::rules(): string (skill text for prompts)
- tables films, film_jobs; App\Http\Controllers\FilmController; page resources/js/pages/Create.tsx

# Todo
- [x] Worker staging and Chromium launch fixed. Worker tests passed (16 passed with FILM3D_VIDEO=1, optional 25-still coverage skipped). A two-shot supervisor run produced 33 H.264 frames at 180×320 and 5 fps with AAC. FFprobe measured both streams at 6.6 seconds. FFmpeg decoded the complete file.
- [x] Writers + Claude subscription + settings UI (agent): WritersTest passes, no live call made
- [x] films backend (main): tests/Feature/FilmTest.php passes (5 tests); renderer path is config films.worker
- [x] Create page UI (agent)
- [x] The creation browser test passed with the local FFmpeg fixture, including conflict recovery, stale preview and single-shot redraw, and download. The real renderer was tested separately. SQLite migration 7 preserved existing brand and template rows. MySQL was unavailable. No live writers or paid services used.

Final regression checks passed with 263 PHP tests and 8 skips. Pint and npm run build passed with a Vite chunk size warning.

# Web contract (backend: main agent; UI: UI agent)
Page `/create` and `/create/{film}`; `currentPage` is `Create`. Inertia prop `create`:
```ts
type Film = { id; title; description; language:'en'|'ms'; seconds:number; writer:string|null; model:string|null;
  images:{id;name;url}[]; links:string[]; step:'idea'|'draft'|'preview'|'generate'|'publish' /* furthest open step */;
  template:string|null; plan:FilmPlan|null /* film.v1 */; version:number; approved:number|null;
  previews:{shot:number;url:string}[]; preview_stale:boolean; stale_shots:number[];
  job:{id;kind:'draft'|'preview'|'video';state:'queued'|'running'|'succeeded'|'failed'|'cancelled';progress:{done:number;total:number;step:string}|null;error:string|null;started_at:string|null}|null;
  video:{url;download;cover;duration_ms:number;lufs:number|null;voice:string;stale:boolean}|null }
create = { film:Film|null; films:{id;title;step;updated_at;busy:boolean}[];
  writers:{id;name;kind:'subscription'|'api'|'manual';models:{id;name}[];ready:boolean;reason:string|null;vision:boolean}[];
  templates:{id;name;about;ready:boolean;reason:string|null}[]; voice:{name:string;reason:string|null};
  vocabulary:Record<string,string[]>; stories:{id;label;about}[]; limits:{images:6;image_mb:8;links:5} }
```
Routes, all under `/v1/films`, CSRF session, Inertia redirects back unless marked JSON:
- POST `/` multipart {title, description, language, seconds(30-180), links[], images[], writer, model} -> redirect to /create/{id}
- POST `/{film}/idea` same fields plus keep[] (image ids to keep)
- POST `/{film}/draft` start the AI draft job; GET `/{film}/prompt` JSON {prompt}; POST `/{film}/import` {reply} (manual writer)
- PUT `/{film}/plan` {version, plan} full edited plan; POST `/{film}/template` {template}
- POST `/{film}/preview` {shots?: int[]}; POST `/{film}/approve` {version} approves the preview and starts the video; POST `/{film}/video` retry
- POST `/{film}/cancel`; DELETE `/{film}`; GET `/{film}/status` JSON {film}; files come as ready-made URLs
Every write also sends brand_id. Errors: validation errors bag keys `film`, `plan`, `reply` (import) or field names.
