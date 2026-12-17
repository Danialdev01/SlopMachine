<?php

use App\Http\Controllers\TopicController;
use Illuminate\Support\Facades\Route;

Route::prefix('v1/topics')->controller(TopicController::class)->middleware('throttle:60,1')->group(function () {
    Route::get('sources', 'sources');
    Route::post('sources', 'store');
    Route::post('discover', 'run');
    Route::post('rank', 'rank');
    Route::patch('{topic}/position', 'move')->whereUuid('topic');
});
