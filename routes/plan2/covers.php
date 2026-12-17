<?php

use App\Http\Controllers\CoverController;
use Illuminate\Support\Facades\Route;

Route::controller(CoverController::class)->middleware('throttle:30,1')->group(function () {
    Route::post('/v1/templates/{revision}/cover-quote', 'quote')->whereUuid('revision');
    Route::post('/v1/production-quotes/{quote}/confirm', 'confirm')->whereUuid('quote');
    Route::post('/v1/production-quotes/{quote}/cancel', 'cancel')->whereUuid('quote');
    Route::post('/v1/production-quotes/{quote}/image', 'image')->whereUuid('quote');
});
