<?php

return [
    'modal' => [
        'gpu_enabled' => env('MODAL_GPU_ENABLED', false),
        'paid_limit' => env('MODAL_PAID_LIMIT_USD', '20'),
        'verified_credits' => env('MODAL_VERIFIED_CREDITS_USD', '0'),
        'credit_cycle' => env('MODAL_CREDIT_CYCLE'),
        'cycle_day' => env('MODAL_CYCLE_DAY', 1),
    ],
];
