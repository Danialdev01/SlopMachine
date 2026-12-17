<?php

use App\Http\Controllers\CloneController;
use Illuminate\Support\Facades\Route;

Route::prefix('v1/clone')->controller(CloneController::class)->group(function () {
    Route::get('/', 'index');
    Route::post('/', 'store')->middleware('throttle:15,1');
    Route::get('{id}', 'show')->whereUuid('id');
    Route::get('{id}/media', 'media')->whereUuid('id');
    Route::get('{id}/prompt', 'prompt')->whereUuid('id');
    Route::post('{id}/{action}', 'change')->whereUuid('id')->whereIn('action', ['retry', 'cancel', 'import', 'transcript', 'language']);
});
