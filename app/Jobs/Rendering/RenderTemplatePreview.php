<?php

namespace App\Jobs\Rendering;

use App\Services\PlanRenderer;
use Illuminate\Contracts\Queue\ShouldQueue;
use Illuminate\Foundation\Queue\Queueable;

/**
 * PLAN2-14: renders one scoped template test (scene or full sample) through the HyperFrames worker.
 * Cancellation is a state change on plan_render_attempts; the running worker sees its fence rotate and
 * stops without attaching a result. Closing the refinement chat never cancels a submitted render.
 */
class RenderTemplatePreview implements ShouldQueue
{
    use Queueable;

    public int $timeout = 1840;

    public int $tries = 1;

    public function __construct(public readonly string $id) {}

    public function handle(): void
    {
        PlanRenderer::run($this->id);
    }
}
