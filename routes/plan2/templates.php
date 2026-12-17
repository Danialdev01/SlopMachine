<?php

use App\Http\Controllers\RefinementController;
use App\Http\Controllers\ResearchController;
use App\Http\Controllers\TemplateController;
use Illuminate\Support\Facades\Route;

// PLAN2-09/12 template families. Page routes (/templates, /templates/{id}, /templates/{id}/refine) live in routes/web.php.
Route::prefix('v1/templates')->controller(TemplateController::class)->middleware('throttle:60,1')->group(function () {
    Route::get('/', 'library');
    Route::get('{id}/history', 'history')->whereUuid('id');
    Route::get('{id}/diff', 'diff')->whereUuid('id');
    Route::post('{id}/restore', 'restore')->whereUuid('id');
    Route::post('{id}/duplicate', 'duplicate')->whereUuid('id');
    Route::post('{id}/archive', 'archiveFamily')->whereUuid('id');
});

Route::prefix('v1/templates/{id}')->whereUuid('id')->controller(RefinementController::class)->middleware('throttle:60,1')->group(function () {
    Route::get('samples', 'samples');
    Route::post('feedback', 'feedback');
    Route::post('cover', 'cover');
    Route::post('approve', [ResearchController::class, 'approveProduction']);
    Route::post('studio', 'open');
    Route::post('refinements', 'propose');
    Route::post('refinements/{turn}/accept', 'accept')->whereUuid('turn');
    Route::post('refinements/{turn}/discard', 'discard')->whereUuid('turn');
});
