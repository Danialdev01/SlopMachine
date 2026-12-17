<?php

use App\Http\Controllers\ScheduledDeliveryController;
use Illuminate\Support\Facades\Route;

Route::post('v1/deliveries/{delivery}', [ScheduledDeliveryController::class, 'update'])->whereUuid('delivery');
Route::post('v1/deliveries/{delivery}/callback', [ScheduledDeliveryController::class, 'callback'])->whereUuid('delivery');
Route::get('v1/deliveries/{delivery}/package', [ScheduledDeliveryController::class, 'download'])->whereUuid('delivery');
Route::post('v1/deliveries/{delivery}/metrics', [ScheduledDeliveryController::class, 'report'])->whereUuid('delivery');
Route::get('v1/analytics/attribution', [ScheduledDeliveryController::class, 'attribution']);
Route::get('v1/destinations/readiness', [ScheduledDeliveryController::class, 'readiness']);
