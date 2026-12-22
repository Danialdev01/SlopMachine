<?php

use App\Http\Controllers\AuthController;
use App\Http\Controllers\CutController;
use App\Http\Controllers\DeliveryController;
use App\Http\Controllers\FilmController;
use App\Http\Controllers\GenerationController;
use App\Http\Controllers\LearningController;
use App\Http\Controllers\MediaController;
use App\Http\Controllers\PlanController;
use App\Http\Controllers\ResearchController;
use App\Http\Controllers\StudioController;
use App\Http\Controllers\WorkerController;
use App\Http\Middleware\EnsureActiveOwner;
use Illuminate\Foundation\Http\Middleware\ValidateCsrfToken;
use Illuminate\Support\Facades\Route;

Route::middleware('guest')->group(function () {
    Route::get('/login', [AuthController::class, 'show'])->name('login');
    Route::post('/login', [AuthController::class, 'login']);
});
Route::middleware(['auth', 'auth.session', EnsureActiveOwner::class])->group(function () {
    foreach (glob(__DIR__.'/plan2/*.php') as $module) {
        require $module;
    }
    Route::get('/v1/plan-assets/{asset}', [PlanController::class, 'asset'])->whereUuid('asset');
    Route::get('/templates/{revision}/{editor?}', [StudioController::class, 'index'])
        ->whereUuid('revision')->where('editor', 'refine')->defaults('studioPage', 'Templates');
    Route::post('/v1/research', [ResearchController::class, 'storeSource']);
    Route::delete('/v1/research/{source}', [ResearchController::class, 'revoke'])->whereUuid('source');
    Route::controller(ResearchController::class)->prefix('v1')->group(function () {
        Route::post('/research/{source}/analyses', 'analyze')->whereUuid('source');
        Route::post('/analyses/{analysis}/templates', 'template')->whereUuid('analysis');
        Route::post('/templates/{template}/review', 'review')->whereUuid('template');
        Route::post('/templates/{template}/projects', 'launch')->whereUuid('template');
    });
    Route::get('/create/{film}', [StudioController::class, 'index'])->whereUuid('film')->defaults('studioPage', 'Create');
    Route::controller(FilmController::class)->prefix('v1/films')->group(function () {
        Route::post('/', 'storeIdea');
        Route::whereUuid('film')->group(function () {
            Route::post('/{film}/idea', 'storeIdea');
            Route::post('/{film}/draft', 'draft')->middleware('throttle:10,1');
            Route::post('/{film}/ask', 'ask')->middleware('throttle:20,1');
            Route::post('/{film}/undo', 'undo');
            Route::post('/{film}/writer', 'writer');
            Route::get('/{film}/prompt', 'prompt');
            Route::post('/{film}/import', 'import');
            Route::put('/{film}/plan', 'plan');
            Route::post('/{film}/template', 'template');
            Route::post('/{film}/preview', 'preview');
            Route::post('/{film}/approve', 'approve');
            Route::post('/{film}/video', 'video');
            Route::post('/{film}/designs', 'designs');
            Route::post('/{film}/voices', 'voices')->middleware('throttle:20,1');
            Route::get('/{film}/voice-sample/{speaker}/{n}', 'sample')->where(['speaker' => '[a-z0-9_]{1,20}', 'n' => '[0-2]'])->middleware('throttle:60,1');
            Route::post('/{film}/cancel', 'cancel');
            Route::delete('/{film}', 'remove');
            Route::get('/{film}/status', 'status');
            Route::get('/{film}/files/{name}', 'file')->where('name', '[a-z0-9-]+\.(?:jpg|mp4)');
        });
    });
    Route::post('/logout', [AuthController::class, 'logout'])->name('logout');
    Route::controller(StudioController::class)->group(function () {
        foreach (StudioController::PAGE_PATHS as $page => $path) {
            Route::get($path, 'index')->defaults('studioPage', $page)
                ->name($path === '/' ? 'studio' : ltrim($path, '/'));
        }
        Route::get('/projects/{project}', 'index')->whereUuid('project');
        Route::post('/v1/projects/{project}/scripts', 'saveScript')->whereUuid('project');
        Route::post('/studio-connections', 'storeConnection');
        Route::post('/studio-connections/{id}/brief', 'codexBrief')->whereUuid('id')->middleware('throttle:5,1');
        Route::whereUuid(['id', 'attempt'])->prefix('/studio-connections/{id}')->group(function () {
            Route::post('/login', 'startLogin')->middleware('throttle:10,1');
            Route::get('/login/{attempt}', 'readLogin');
            Route::post('/login/{attempt}', 'submitLogin')->middleware('throttle:10,1');
            Route::delete('/login/{attempt}', 'cancelLogin');
            Route::post('/logout', 'signOut');
        });
        Route::post('/studio-connections/{id}/check', 'checkConnection')->whereUuid('id')->middleware('throttle:10,1');
        Route::delete('/studio-connections/{id}', 'destroyConnection')->whereUuid('id');
        Route::post('/switch', 'switchBrand');
        Route::patch('/brand', 'settings');
        Route::match(['post', 'delete'], '/claim', 'claim');
        Route::post('/checks', 'check')->name('checks.store');
        Route::post('/drafts', 'store')->name('drafts.store');
        Route::patch('/drafts/{draft}', 'update')->whereNumber('draft');
        Route::post('/drafts/{draft}/archive', 'archive')->whereNumber('draft');
        Route::delete('/drafts/{draft}', 'destroy')->whereNumber('draft')->name('drafts.destroy');
    });
    Route::controller(CutController::class)->prefix('v1')->group(function () {
        Route::post('/projects/{project}/cuts', 'produce')->whereUuid('project');
        Route::post('/cuts/{cut}/review', 'review')->whereUuid('cut');
        Route::get('/cuts/{cut}/{file}', 'file')->whereUuid('cut')->where('file', 'master\.mp4|export|shot-[0-4]\.mp4|cover\.png|first\.png|last\.png');
    });
    Route::controller(DeliveryController::class)->prefix('v1')->group(function () {
        Route::post('/accounts/youtube/connect', 'connect');
        Route::get('/accounts/youtube/callback', 'callback')->name('youtube.callback');
        Route::get('/accounts/youtube/fake-authorize', 'fakeAuthorize')->name('youtube.fake-authorize');
        Route::post('/accounts/connections/{connection}/confirm', 'bind')->whereUuid('connection');
        Route::delete('/accounts/{account}', 'disconnect')->whereUuid('account');
        Route::post('/projects/{project}/publications', 'plan')->whereUuid('project');
        Route::patch('/publications/{publication}', 'revise')->whereUuid('publication');
        Route::post('/publications/{publication}/approve', 'approve')->whereUuid('publication');
        Route::post('/publications/{publication}/cancel', 'cancel')->whereUuid('publication');
        Route::get('/publications/{publication}/package', 'package')->whereUuid('publication');
        Route::post('/publications/{publication}/confirm', 'record')->whereUuid('publication');
        Route::post('/publications/{publication}/submit', 'submit')->whereUuid('publication');
        Route::post('/publications/{publication}/reconcile', 'reconcile')->whereUuid('publication');
    });
    Route::controller(LearningController::class)->prefix('v1')->group(function () {
        Route::post('/publications/{publication}/reports', 'report')->whereUuid('publication');
        Route::delete('/publications/{publication}/metrics', 'purge')->whereUuid('publication');
        Route::post('/metrics/collect', 'collect');
        Route::post('/experiments', 'register');
        Route::post('/experiments/{experiment}/revisions', 'register')->whereUuid('experiment');
        Route::post('/experiments/{experiment}/stop', 'stop')->whereUuid('experiment');
        Route::post('/experiments/{experiment}/assignments', 'assign')->whereUuid('experiment');
        Route::post('/assignments/{assignment}/withdraw', 'withdraw')->whereUuid('assignment');
        Route::post('/experiments/{experiment}/recommendations', 'recommend')->whereUuid('experiment');
        Route::post('/recommendations/{recommendation}/decision', 'decide')->whereUuid('recommendation');
        Route::post('/strategies/{version}/restore', 'restore')->whereUuid('version');
    });
    Route::controller(MediaController::class)->prefix('v1')->group(function () {
        Route::post('/projects/{project}/media', 'grant')->whereUuid('project');
        Route::post('/media/{asset}/upload', 'upload')->name('media.upload')->middleware('signed')->whereUuid('asset');
        Route::post('/media/{asset}/link', 'link')->whereUuid('asset');
        Route::get('/media/{asset}', 'download')->name('media.download')->middleware('signed')->whereUuid('asset');
        Route::delete('/media/{asset}', 'revoke')->whereUuid('asset');
    });
    // Phase 2 contracts. Session and CSRF authenticated, scoped to the active brand.
    Route::controller(GenerationController::class)->prefix('v1')->group(function () {
        Route::post('/drafts/{draft}/promote', 'promote')->whereNumber('draft');
        Route::post('/projects/{project}/runs', 'projectRun')->whereUuid('project');
        Route::post('/runs', 'start')->name('runs.start');
        Route::get('/runs/{run}', 'status')->whereUuid('run')->name('runs.show');
        Route::post('/runs/{run}/cancel', 'stop')->whereUuid('run');
        Route::post('/runs/{run}/decisions', 'decide')->whereUuid('run');
        Route::post('/briefs', 'import')->name('briefs.import');
        Route::patch('/controls', 'controls')->name('controls.update');
        Route::put('/budget', 'budget')->name('budget.update');
    });
});

// Worker requests use a dedicated body signature. Read grants bind the job and exact input.
Route::prefix('internal/v1')->withoutMiddleware([ValidateCsrfToken::class])
    ->controller(WorkerController::class)->group(function () {
        Route::post('/jobs', 'submit');
        Route::get('/jobs/{job}', 'status')->whereUuid('job');
        Route::post('/jobs/{job}/heartbeat', 'heartbeat')->whereUuid('job');
        Route::post('/jobs/{job}/cancel', 'cancel')->whereUuid('job');
        Route::post('/results', 'result');
        Route::get('/jobs/{job}/inputs/{asset}', 'input')->whereUuid(['job', 'asset'])->middleware('signed')->name('worker.input');
    });
