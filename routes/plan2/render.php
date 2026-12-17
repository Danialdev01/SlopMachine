<?php

use App\Http\Controllers\PlanRenderController;
use Illuminate\Support\Facades\Route;

Route::prefix('v1')->controller(PlanRenderController::class)->group(function () {
    Route::post('templates/{id}/preview', 'preview')->whereUuid('id')->middleware('throttle:10,1');
    Route::get('template-jobs/{job}', 'show')->whereUuid('job');
    Route::post('template-jobs/{job}/cancel', 'cancel')->whereUuid('job');
});
