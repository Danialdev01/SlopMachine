<?php

use App\Http\Controllers\LearningController;
use App\Http\Controllers\TemplateRecommendationController;
use Illuminate\Support\Facades\Route;

Route::get('v1/families/{family}/learning', [LearningController::class, 'history'])->whereUuid('family');

// PLAN2-31: template recommendations.
Route::controller(TemplateRecommendationController::class)->group(function () {
    Route::get('v1/families/{family}/recommendations', 'overview')->whereUuid('family');
    Route::post('v1/families/{family}/recommendations', 'propose')->whereUuid('family');
    Route::post('v1/template-recommendations/{recommendation}/candidate', 'candidate')->whereUuid('recommendation');
    Route::post('v1/template-recommendations/{recommendation}/test-approval', 'testApproval')->whereUuid('recommendation');
    Route::post('v1/template-recommendations/{recommendation}/experiment', 'assign')->whereUuid('recommendation');
    Route::post('v1/template-recommendations/{recommendation}/decision', 'decide')->whereUuid('recommendation');
});
