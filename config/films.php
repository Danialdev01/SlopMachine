<?php

return [
    // The licensed "3D Animated Template" skill. It is read where it lies and never copied into the app.
    'animated_3d' => env('FILM_3D_KIT', base_path('docs/external/master-animated-shorts')),
    // The renderer runs on this server with Chromium and FFmpeg.
    'renderer' => (bool) env('FILM_RENDERER', true),
    // The explainer-video engine (MIT) for the "Explainer styles" template: scripts/fetch-explainer-video.sh installs it.
    'explainer' => env('EXPLAINER_ROOT', storage_path('app/explainer-video')),
    'worker' => env('FILM_WORKER', base_path('workers/film3d/src/limits.py')),
];
