<?php

use App\Http\Controllers\ScheduleController;
use Illuminate\Support\Facades\Route;

Route::prefix('v1')->controller(ScheduleController::class)->middleware('throttle:60,1')->group(function () {
    Route::post('templates/{id}/schedules', 'store')->whereUuid('id');
    Route::patch('schedules/{schedule}', 'update')->whereUuid('schedule');
    Route::get('schedules/{schedule}/preview', 'preview')->whereUuid('schedule');
    Route::patch('occurrences/{occurrence}', 'occurrence')->whereUuid('occurrence');
    Route::get('topics', 'topics');
    Route::post('topics', 'addTopic');
    Route::post('topics/{topic}/review', 'reviewTopic')->whereUuid('topic');
});
