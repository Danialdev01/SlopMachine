<?php

namespace App\Jobs;

/**
 * Kept so jobs serialized before PLAN2-14 still deserialize. New work is dispatched as
 * App\Jobs\Rendering\RenderTemplatePreview.
 */
final class RenderTemplatePreview extends Rendering\RenderTemplatePreview {}
