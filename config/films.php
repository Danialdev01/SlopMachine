<?php

return [
    'design_writer_seconds' => (int) env('FILM_DESIGN_WRITER_SECONDS', 840),
    'preview_writer_seconds' => (int) env('FILM_PREVIEW_WRITER_SECONDS', 120),
    // The licensed "3D Animated Template" skill. It is read where it lies and never copied into the app.
    'animated_3d' => env('FILM_3D_KIT', base_path('docs/external/master-animated-shorts')),
    // The renderer runs on this server with Chromium and FFmpeg.
    'renderer' => (bool) env('FILM_RENDERER', true),
    // The explainer-video engine (MIT) for the "Explainer styles" template: scripts/fetch-explainer-video.sh installs it.
    'explainer' => env('EXPLAINER_ROOT', storage_path('app/explainer-video')),
    // The licensed Orbital film for the Orbital skill: its assets folder is read at run time.
    'orbital' => env('ORBITAL_KIT', base_path('docs/external/orbital')),
    'worker' => env('FILM_WORKER', base_path('workers/film3d/src/limits.py')),
    // Seconds a writer job waits for a subscription account that another job is still using.
    'writer_wait' => (int) env('FILM_WRITER_WAIT', 5),
    // Browsers one local render draws with at once. 0 picks a third of the CPU cores, at most 4.
    'browsers' => (int) env('FILM_BROWSERS', 0),
];
