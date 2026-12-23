<?php

namespace App\Http\Controllers;

use App\Http\Requests\SaveDraft;
use App\Services\Accounts;
use App\Services\AI\ApiKeyPlanner;
use App\Services\AI\Planners;
use App\Services\Briefs;
use App\Services\ClaudeSubscription;
use App\Services\CodexSubscription;
use App\Services\Contracts;
use App\Services\External\ElevenLabs;
use App\Services\External\Modal;
use App\Services\External\Services;
use App\Services\Films\Films;
use App\Services\Films\RenderSelector;
use App\Services\Films\Writers;
use App\Services\Learning;
use App\Services\Metrics;
use App\Services\PlanTemplates;
use App\Services\ProjectScripts;
use App\Services\Publications;
use App\Services\ReferenceTemplates;
use App\Services\Research;
use App\Services\Runs;
use App\Services\Scheduling\Calendar;
use App\Services\Spend;
use App\Services\Studio;
use App\Services\SubscriptionLogin;
use App\Services\Templates\Library;
use App\Services\Workflow;
use App\Services\YouTube;
use App\Support\Outbound;
use App\Support\ServiceFailed;
use Closure;
use DomainException;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\Crypt;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Illuminate\Validation\Rule;
use Illuminate\Validation\ValidationException;
use Inertia\Inertia;
use Inertia\Response;
use Symfony\Component\HttpKernel\Exception\HttpExceptionInterface;

class StudioController extends Controller
{
    public const PAGE_PATHS = [
        'Overview' => '/',
        'Analytics' => '/analytics',
        'Videos' => '/videos',
        'Create' => '/create',
        'Calendar' => '/calendar',
        'Templates' => '/templates',
        'Research' => '/research',
        'Accounts' => '/accounts',
        'AI providers' => '/ai-provider',
        'Settings' => '/settings',
    ];

    private const PROVIDERS = ['openai', 'anthropic', 'openrouter'];

    /** Metered production services. Their keys are used only while the server switch and paid work are on. */
    private const SERVICES = ['elevenlabs', 'modal'];

    private const SOCIAL = ['youtube', 'instagram', 'tiktok', 'facebook'];

    public function index(Request $request): Response|RedirectResponse
    {
        if ($request->routeIs('studio') && $request->has('view')) {
            $view = $request->query('view');
            $path = is_string($view) ? (self::PAGE_PATHS[$view] ?? '/') : '/';

            return redirect()->to(url()->query($path, $request->except('view')));
        }

        $currentPage = $request->route('project') ? 'Videos' : $request->route('studioPage');
        Inertia::encryptHistory();
        $brand = Studio::current($request);
        $brands = Studio::brands($request)->get();
        if (! $request->route('project') && $request->has('brand')) {
            $brand = $brands->firstWhere('id', $request->query('brand'));
            abort_unless($brand, 404);
        }
        if ($currentPage === 'Templates' && $request->route('revision')) {
            PlanTemplates::read($brand, $request->route('revision'));
        }
        $drafts = Studio::drafts($brand);
        $status = $request->query('status', 'all');
        if ($status === 'draft') {
            $drafts->whereNull('archived_at');
        } elseif ($status === 'archived') {
            $drafts->whereNotNull('archived_at');
        }
        $term = trim($request->string('q')->limit(100, '')->toString());
        if ($term !== '') {
            $drafts->whereLike('title', "%$term%");
        }
        $page = $drafts->orderByDesc('id')->paginate(20, ['id', 'title', 'format', 'platform', 'created_at', 'revision', 'archived_at']);

        $accounts = $currentPage === 'Accounts';

        return Inertia::render('Studio', [
            'currentPage' => $currentPage, 'pagePaths' => self::PAGE_PATHS,
            'modalBudget' => fn () => in_array($currentPage, ['Create', 'AI providers'], true)
                ? RenderSelector::summary() : null,
            'create' => $currentPage === 'Create' ? Films::page($brand, $request->route('film')) : null,
            'calendar' => $currentPage === 'Calendar' ? Calendar::read($brand) : null,
            'user' => $request->user()->only('name', 'email'),
            'brands' => $brands, 'brand' => $brand,
            'claimCount' => Studio::legacy($request)->count(),
            'research' => $currentPage === 'Research' ? [...Research::library($brand), ...ReferenceTemplates::library($brand)] : null,
            // PLAN2-09: the template library with view, search, style and language filters from the query string.
            'templates' => $currentPage === 'Templates' ? [
                ...Library::page($brand, Library::filters($request->query())),
                'detail' => $request->route('revision') ? Library::detail($brand, $request->route('revision'), is_string($request->query('compare')) ? $request->query('compare') : null) : null,
                'editor' => $request->route('editor') === 'refine',
            ] : null,
            'project' => $request->route('project') ? ProjectScripts::detail($brand, $request->route('project')) : null,
            'serviceOptions' => $currentPage === 'AI providers' ? ['voice_models' => ElevenLabs::MODELS] : null,
            'subscriptionPrompt' => $currentPage === 'AI providers' ? Briefs::subscriptionPrompt() : null,
            'connectionsList' => $accounts || $request->routeIs('ai-provider')
                ? DB::table('studio_connections')->where('brand_id', $brand->id)->where('platform', '!=', 'gemini')->latest()->orderBy('id')->get(['id', 'platform', 'label', 'settings', 'secret'])
                    ->each(function ($row) use ($currentPage, $brand) {
                        if ($currentPage === 'AI providers' && in_array($row->platform, self::SERVICES, true)) {
                            $row->service = Services::status($brand, $row);
                        }
                        if ($currentPage === 'AI providers' && ($row->platform === 'claude-code' || isset(Writers::API[$row->platform]))) {
                            $row->writer = ['reason' => Writers::blocked($brand, $row), 'saved' => $row->secret !== null,
                                ...(isset(Writers::API[$row->platform]) ? ['used' => Services::used($brand->workspace_id, $row->platform), 'cap' => Services::cap($row->platform)] : [])];
                        }
                        unset($row->settings, $row->secret);
                        if ($currentPage === 'AI providers' && isset(SubscriptionLogin::TOOLS[$row->platform])) {
                            $row->connected = SubscriptionLogin::TOOLS[$row->platform]::ready($row->id);
                        }
                        // PLAN2-08: clone analysis readiness per planner profile, never pooled across profiles.
                        if ($currentPage === 'AI providers' && in_array($row->platform, ['codex', 'claude-code', ...ApiKeyPlanner::PROVIDERS], true)) {
                            $row->planner = Planners::for($row->platform)
                                ->status($brand, (object) ['id' => $row->id, 'brand_id' => $brand->id, 'platform' => $row->platform], Planners::TASK)->toArray();
                        }
                    })
                : [],
            'delivery' => $request->route('project') || $accounts ? [
                'publications' => $request->route('project') ? Publications::list($brand, $request->route('project')) : [],
                'connections' => Accounts::list($brand),
                'accounts' => Accounts::accounts($brand)->orderBy('created_at')->get(['id', 'title', 'handle', 'external_id', 'state']),
                'available' => YouTube::available(), 'simulated' => YouTube::fake(),
                'api_enabled' => (bool) config('studio.publishing.youtube.api_enabled'), 'public_allowed' => (bool) config('studio.publishing.youtube.public_allowed'),
                'checklist' => Publications::HANDOFF,
            ] : null,
            'analytics' => $currentPage === 'Analytics' ? [
                ...Metrics::dashboard($brand, Metrics::filters($request->only('account', 'platform', 'from', 'to', 'family', 'age', 'revision', 'topic', 'destination'))),
                'learning' => Learning::overview($brand),
            ] : null,
            'projects' => $request->is('videos') ? ProjectScripts::projects($brand)->get(['p.id', 'i.premise', 'p.revision']) : [],
            'drafts' => $page->items(),
            // New video work, shown before the first page of older drafts. Films cannot be archived.
            'films' => in_array($currentPage, ['Overview', 'Videos'], true) && ! $request->route('project') && $status !== 'archived' && $page->currentPage() === 1
                ? Films::cards($brand, $term, $status === 'draft', $currentPage === 'Overview' ? 4 : null) : [],
            'pagination' => ['page' => $page->currentPage(), 'last' => $page->lastPage(), 'total' => $page->total()],
            'formats' => SaveDraft::FORMATS, 'platforms' => SaveDraft::PLATFORMS,
            'figures' => Studio::figures($brand),
            'checks' => Studio::checks($brand),
            'outboundPaused' => Outbound::paused(),
            'runs' => Runs::recent($brand),
            'briefs' => Briefs::recent($brand),
            'controls' => array_map('boolval', array_intersect_key((array) Spend::controls($brand->workspace_id),
                array_flip(['paid_enabled', 'spending_frozen', 'work_paused']))),
            'budget' => Spend::summary($brand),
        ]);
    }

    public function storeConnection(Request $request): RedirectResponse
    {
        // Laravel flashes request input on validation failure. Keep credentials out of that input.
        $input = $request->only('brand_id', 'platform', 'label', 'secret', 'settings', 'replace');
        $request->replace($request->only('brand_id'));
        $request->query->replace([]);

        return $this->audited($request, 'connection.create', null, function () use ($request, $input) {
            $service = in_array($input['platform'] ?? null, self::SERVICES, true);
            $provider = $service || in_array($input['platform'] ?? null, self::PROVIDERS, true);
            $data = validator($input, [
                'brand_id' => 'required|uuid',
                'platform' => ['required', 'string', Rule::in([...self::SOCIAL, ...self::PROVIDERS, ...self::SERVICES, 'codex', 'claude-code'])],
                'label' => ['required', 'string', 'max:100', 'different:secret'],
                // A new key or token for a saved row. Its ID stays, so films keep their AI choice.
                'replace' => in_array($input['platform'] ?? null, [...self::PROVIDERS, 'claude-code'], true) ? 'nullable|uuid' : 'prohibited',
                'secret' => match (true) {
                    ($input['platform'] ?? null) === 'claude-code' && filled($input['replace'] ?? null) => ['required', 'string', 'regex:'.ClaudeSubscription::TOKEN],
                    $provider => 'required|string|max:4096',
                    ($input['platform'] ?? null) === 'claude-code' => ['nullable', 'string', 'regex:'.ClaudeSubscription::TOKEN],
                    default => 'prohibited',
                },
                ...match ($input['platform'] ?? null) {
                    'elevenlabs' => ['settings' => 'required|array:voice_id,model_id', 'settings.voice_id' => ['required', 'string', 'regex:/^[A-Za-z0-9]{10,64}$/D'],
                        'settings.model_id' => ['required', 'string', Rule::in(array_keys(ElevenLabs::MODELS))]],
                    'modal' => ['settings' => 'required|array:endpoint,token_id', 'settings.endpoint' => ['required', 'string', 'max:200', 'regex:'.Modal::ENDPOINT],
                        'settings.token_id' => ['required', 'string', 'regex:/^wk-[A-Za-z0-9_-]{4,100}$/D']],
                    default => ['settings' => 'prohibited'],
                },
            ], [
                'secret.regex' => 'Paste the token printed by claude setup-token. It starts with sk-ant-oat.',
                'settings.voice_id.regex' => 'Paste the voice ID from ElevenLabs, not the voice name.',
                'settings.endpoint.regex' => 'Use the https://….modal.run address printed by modal deploy, with no path.',
                'settings.token_id.regex' => str_starts_with((string) ($input['settings']['token_id'] ?? ''), 'ak-')
                    ? 'This is a Modal API token (ak-), which controls your whole Modal account. Create a proxy auth token instead: Modal → Settings → Proxy Auth Tokens. Its ID starts with wk-.'
                    : 'Use a Modal proxy auth token ID (Modal → Settings → Proxy Auth Tokens). It starts with wk-.',
            ])->validate();

            DB::transaction(function () use ($request, $data, $service) {
                $brand = $this->destination($request);
                if (filled($data['replace'] ?? null)) {
                    abort_unless(DB::table('studio_connections')->where('brand_id', $brand->id)->where('platform', $data['platform'])->where('id', $data['replace'])
                        ->update(['label' => $data['label'], 'secret' => Crypt::encryptString($data['secret']), 'updated_at' => now()]), 404);
                    if ($data['platform'] === 'claude-code') {
                        // The token replaces this profile's sign-in, so it never has two identities.
                        SubscriptionLogin::cancel($data['replace']);
                        ClaudeSubscription::forget($data['replace']);
                    }
                    Studio::audit($request, 'connection.replace', $brand, $data['replace']);

                    return;
                }
                $id = (string) Str::uuid();
                if ($service) {
                    // One connection per service and brand. Saving again replaces it.
                    DB::table('studio_connections')->where('brand_id', $brand->id)->where('platform', $data['platform'])->delete();
                }
                DB::table('studio_connections')->insert([
                    'id' => $id, 'brand_id' => $brand->id,
                    'platform' => $data['platform'], 'label' => $data['label'],
                    'secret' => filled($data['secret'] ?? null) ? Crypt::encryptString($data['secret']) : null,
                    'settings' => $service ? json_encode($data['settings'], JSON_THROW_ON_ERROR) : null,
                    'created_at' => now(), 'updated_at' => now(),
                ]);
                Studio::audit($request, 'connection.create', $brand, $id);
            }, 3);

            return back();
        });
    }

    public function destroyConnection(Request $request, string $id): RedirectResponse
    {
        return $this->audited($request, 'connection.delete', $id, function () use ($request, $id) {
            $brand = $this->destination($request);
            $query = DB::table('studio_connections')->where('brand_id', $brand->id)->where('id', $id);
            $row = $query->first();
            abort_unless($row, 404);
            if (! Cache::lock(SubscriptionLogin::lock($row), 300)->get(function () use ($request, $id, $brand, $query, $row) {
                if (isset(SubscriptionLogin::TOOLS[$row->platform])) {
                    SubscriptionLogin::cancel($id);
                    SubscriptionLogin::TOOLS[$row->platform]::forget($id);
                }
                DB::transaction(function () use ($query, $request, $brand, $id) {
                    abort_unless($query->delete(), 404);
                    Studio::audit($request, 'connection.delete', $brand, $id);
                }, 3);

                return true;
            })) {
                throw ValidationException::withMessages(['connection' => 'This account is busy. Try again shortly.']);
            }

            return back();
        });
    }

    /** Start a browser sign-in with the vendor's own CLI. Replaces any attempt still open for this profile. */
    public function startLogin(Request $request, string $id): JsonResponse
    {
        return $this->audited($request, 'connection.login', $id, function () use ($request, $id) {
            $brand = $this->destination($request);
            $login = SubscriptionLogin::start($this->subscription($brand, $id), $request->user()->id);
            Studio::audit($request, 'connection.login', $brand, $id);

            return $this->secretJson($login);
        });
    }

    public function readLogin(Request $request, string $id, string $attempt): JsonResponse
    {
        return $this->secretJson(SubscriptionLogin::read($this->subscription(Studio::current($request), $id), $attempt, $request->user()->id));
    }

    public function submitLogin(Request $request, string $id, string $attempt): JsonResponse
    {
        $code = (string) $request->validate(['code' => 'required|string|max:4096'])['code'];

        return $this->secretJson(SubscriptionLogin::submit($this->subscription($this->destination($request), $id), $attempt, $request->user()->id, $code));
    }

    public function cancelLogin(Request $request, string $id, string $attempt): JsonResponse
    {
        $row = $this->subscription($this->destination($request), $id);
        SubscriptionLogin::read($row, $attempt, $request->user()->id);
        SubscriptionLogin::cancel($row->id);

        return $this->secretJson(null, 204);
    }

    /** Forget the sign-in and any saved token. The profile stays, so films keep their AI choice. */
    public function signOut(Request $request, string $id): RedirectResponse
    {
        return $this->audited($request, 'connection.logout', $id, function () use ($request, $id) {
            $brand = $this->destination($request);
            $row = $this->subscription($brand, $id);
            if (! Cache::lock(SubscriptionLogin::lock($row), 60)->get(function () use ($request, $brand, $row) {
                SubscriptionLogin::cancel($row->id);
                SubscriptionLogin::TOOLS[$row->platform]::forget($row->id);
                DB::table('studio_connections')->where('id', $row->id)->update(['secret' => null, 'updated_at' => now()]);
                Studio::audit($request, 'connection.logout', $brand, $row->id);

                return true;
            })) {
                throw ValidationException::withMessages(['connection' => 'This account is busy. Try again shortly.']);
            }

            return back();
        });
    }

    private function subscription(object $brand, string $id): object
    {
        $row = DB::table('studio_connections')->where('brand_id', $brand->id)->whereIn('platform', array_keys(SubscriptionLogin::TOOLS))->find($id);
        abort_unless($row, 404);

        return $row;
    }

    private function secretJson(?array $login, int $status = 200): JsonResponse
    {
        return response()->json($login === null ? null : ['login' => $login], $status)->header('Cache-Control', 'no-store');
    }

    /** Read-only connection test. ElevenLabs reports remaining credits; Modal reports its renderer version. */
    public function checkConnection(Request $request, string $id): RedirectResponse
    {
        return $this->audited($request, 'connection.check', $id, function () use ($request, $id) {
            $brand = $this->destination($request);
            $row = DB::table('studio_connections')->where('brand_id', $brand->id)->whereIn('platform', self::SERVICES)->find($id);
            abort_unless($row, 404);
            if (! config("studio.$row->platform.enabled") || Outbound::paused()) {
                throw ValidationException::withMessages(['connection' => Services::blocked($brand, $row->platform)]);
            }
            $connection = Services::connection($brand, $row->platform);
            try {
                $result = $row->platform === 'elevenlabs' ? ElevenLabs::check($connection) : Modal::check($connection);
            } catch (ServiceFailed $e) {
                throw ValidationException::withMessages(['connection' => $e->getMessage()]);
            }
            DB::table('studio_connections')->where('id', $id)->update(['settings' => json_encode(['checked' => $result] + $connection->settings, JSON_THROW_ON_ERROR), 'updated_at' => now()]);
            Studio::audit($request, 'connection.check', $brand, $id);

            return back();
        });
    }

    public function codexBrief(Request $request, string $id): JsonResponse
    {
        return $this->audited($request, 'codex.brief', $id, function () use ($request, $id) {
            $data = $request->validate(['brand_id' => 'required|uuid', 'direction' => 'nullable|string|max:600', 'confirm' => 'accepted']);
            $response = Cache::lock('codex-profile:'.$id, 300)->get(function () use ($request, $id, $data) {
                $brand = $this->destination($request);
                abort_unless(DB::table('studio_connections')->where('brand_id', $brand->id)->where('platform', 'codex')->where('id', $id)->exists(), 404);
                $controls = Spend::controls($brand->workspace_id);
                if (Outbound::paused() || $controls->work_paused || $controls->spending_frozen) {
                    throw ValidationException::withMessages(['connection' => 'Outbound work or spending is paused.']);
                }
                if (! CodexSubscription::connected($id)) {
                    throw ValidationException::withMessages(['connection' => 'Sign in to Codex with ChatGPT first.']);
                }
                try {
                    $document = CodexSubscription::generate($id, Briefs::subscriptionPrompt()."\n".($data['direction'] ?? ''));
                } catch (DomainException $e) {
                    throw ValidationException::withMessages(['connection' => $e->getMessage()]);
                }
                if (strlen($document) > Contracts::MAX_BYTES) {
                    throw ValidationException::withMessages(['connection' => 'The response exceeded the brief size limit.']);
                }
                Studio::audit($request, 'codex.brief', $brand, $id);

                return response()->json(['document' => $document])->header('Cache-Control', 'no-store');
            });
            abort_if($response === false, 409, 'This account is busy.');

            return $response;
        });
    }

    public function saveScript(Request $request, string $project): RedirectResponse
    {
        return $this->audited($request, 'script.save', $project, function () use ($request, $project) {
            $data = $request->validate(['brand_id' => 'required|uuid', 'brief_id' => 'required|uuid', 'revision' => 'required|integer|min:1',
                'hook_id' => 'required|string|max:100', 'hook_text' => 'required|string|max:200', 'reason' => 'required|string|max:500']);
            DB::transaction(function () use ($request, $data, $project) {
                $brand = $this->destination($request);
                $version = ProjectScripts::save($brand, $project, $data, $request->user()->id);
                Studio::audit($request, 'script.save', $brand, $project, $version);
            }, 3);

            return redirect('/projects/'.$project);
        });
    }

    public function switchBrand(Request $request): RedirectResponse
    {
        $id = $request->validate(['brand_id' => 'required|uuid'])['brand_id'];
        $brand = Studio::brands($request)->where('b.id', $id)->first();
        if (! $brand) {
            Studio::audit($request, 'brand.switch', target: $id, affected: 0, result: 'denied');
            abort(404);
        }
        $request->session()->put('active_brand', $id);
        Inertia::clearHistory();
        Studio::audit($request, 'brand.switch', $brand);

        return to_route('studio');
    }

    protected function destination(Request $request): object
    {
        $brand = Studio::current($request, true);
        if ($request->has('brand_id') && $brand->id !== $request->input('brand_id')) {
            throw ValidationException::withMessages(['brand_id' => 'Active brand changed. Reload before continuing.']);
        }

        return $brand;
    }

    public function settings(Request $request): RedirectResponse
    {
        return $this->audited($request, 'brand.update', null, fn () => $this->saveSettings($request));
    }

    private function saveSettings(Request $request): RedirectResponse
    {
        DB::transaction(function () use ($request) {
            $brand = $this->destination($request);
            $data = $request->validate([
                'name' => ['required', 'string', 'max:120', Rule::unique('brands')->where('workspace_id', $brand->workspace_id)->ignore($brand->id)],
                'locale' => 'required|in:en,ms',
                'timezone' => 'required|in:Asia/Kuala_Lumpur,UTC',
            ]);
            DB::table('brands')->where('id', $brand->id)->update([...$data, 'revision' => DB::raw('revision + 1'), 'updated_at' => now()]);
            Studio::audit($request, 'brand.update', $brand);
        });

        return back();
    }

    public function claim(Request $request): RedirectResponse
    {
        $cancel = $request->isMethod('delete');

        return $this->audited($request, $cancel ? 'claim.cancel' : 'claim.import', null, function () use ($request, $cancel) {
            $request->validate(['brand_id' => 'required|uuid']);
            DB::transaction(function () use ($request, $cancel) {
                $brand = $this->destination($request);
                $count = Studio::import($brand, $request->session()->get('claim_token'), $cancel);
                if ($count !== null) {
                    Studio::audit($request, $cancel ? 'claim.cancel' : 'claim.import', $brand, affected: $count);
                }
            }, 3);
            $request->session()->forget('claim_token');

            return to_route('studio');
        });
    }

    /** Start the harmless worker check. The run carries this request's trace to the worker. */
    public function check(Request $request): RedirectResponse
    {
        return $this->audited($request, 'workflow.start', null, function () use ($request) {
            $key = $request->validate(['brand_id' => 'required|uuid', 'key' => 'required|uuid'])['key'];
            DB::transaction(function () use ($request, $key) {
                $brand = $this->destination($request);
                try {
                    $run = Workflow::start($brand->id, 'studio.check', $key, [], Studio::trace($request));
                } catch (DomainException) {
                    throw ValidationException::withMessages(['key' => 'That check was already started differently. Reload and try again.']);
                }
                $replay = $run->trace_id !== Studio::trace($request);
                Studio::audit($request, 'workflow.start', $brand, $run->id, affected: $replay ? 0 : 1, result: $replay ? 'duplicate' : 'success');
            }, 3);

            return back();
        });
    }

    public function store(SaveDraft $request): RedirectResponse
    {
        return $this->audited($request, 'draft.create', null, fn () => $this->create($request));
    }

    private function create(SaveDraft $request): RedirectResponse
    {
        DB::transaction(function () use ($request) {
            $brand = $this->destination($request);
            $id = DB::table('drafts')->insertGetId([
                ...$request->validated(), 'studio_id' => (string) Str::uuid(),
                'workspace_id' => $brand->workspace_id, 'brand_id' => $brand->id, 'updated_at' => now(),
            ]);
            Studio::audit($request, 'draft.create', $brand, $id, 1);
        });

        return to_route('studio');
    }

    public function update(SaveDraft $request, string $draft): RedirectResponse
    {
        return $this->mutate($request, $draft, 'update');
    }

    public function archive(Request $request, string $draft): RedirectResponse
    {
        $request->validate(['revision' => 'required|integer|min:1']);

        return $this->mutate($request, $draft, 'archive');
    }

    public function destroy(Request $request, string $draft): RedirectResponse
    {
        return $this->mutate($request, $draft, 'delete');
    }

    private function mutate(Request $request, string $draft, string $action): RedirectResponse
    {
        return $this->audited($request, 'draft.'.$action, $draft, fn () => $this->change($request, $draft, $action));
    }

    private function change(Request $request, string $draft, string $action): RedirectResponse
    {
        DB::transaction(function () use ($request, $draft, $action) {
            $brand = Studio::current($request, true);
            $query = Studio::drafts($brand)->where('id', $draft);
            $row = (clone $query)->lockForUpdate()->first();
            abort_unless($row, 404);
            $revision = $row->revision;
            if ($request->integer('revision', $revision) !== $revision) {
                throw ValidationException::withMessages(['revision' => 'Draft changed. Reload to see the latest revision.']);
            }
            $query->where('revision', $revision);
            if ($action === 'delete') {
                $changed = $query->delete();
            } else {
                $fields = $action === 'archive'
                    ? ['archived_at' => $row->archived_at ? null : now()]
                    : $request->only('title', 'format', 'platform');
                $changed = $query->update([...$fields, 'revision' => ++$revision, 'updated_at' => now()]);
            }
            abort_unless($changed, 409);
            Studio::audit($request, 'draft.'.$action, $brand, $draft, $revision);
        }, 3);

        return back();
    }

    /**
     * Run a mutation and, when it is refused, record the refusal after the
     * transaction has rolled back so the audit row survives.
     */
    protected function audited(Request $request, string $action, ?string $target, Closure $work): mixed
    {
        try {
            return $work();
        } catch (HttpExceptionInterface|ValidationException $e) {
            $result = match (true) {
                $e instanceof ValidationException => array_intersect_key($e->errors(), ['revision' => 1, 'brand_id' => 1, 'request_key' => 1, 'decision' => 1]) ? 'conflict' : 'invalid',
                $e->getStatusCode() === 409 => 'conflict',
                default => 'denied',
            };
            $brand = Studio::brands($request)->where('b.id', $request->session()->get('active_brand'))->first();
            Studio::audit($request, $action, $brand, $target, affected: 0, result: $result);
            throw $e;
        }
    }
}
