<?php

namespace App\Jobs;

use App\Services\Workflow;
use App\Support\ProviderFailed;
use App\Support\StepRejected;
use App\Support\StepWait;
use Illuminate\Contracts\Queue\ShouldQueue;
use Illuminate\Foundation\Queue\Queueable;
use Throwable;

/** A notification only. The step row decides whether any work is due. Carries no inputs or credentials. */
final class RunWorkflowStep implements ShouldQueue
{
    use Queueable;

    // Retries are counted by the step's attempts, not by the queue.
    public int $tries = 1;

    public int $timeout = 45;

    public function __construct(public readonly string $step) {}

    public function handle(): void
    {
        $fence = Workflow::claim($this->step);
        if ($fence === null) {
            return;
        }
        event('workflow.claimed', [$this->step, $fence]);
        try {
            $digest = Workflow::perform($this->step, $fence);
        } catch (StepWait $wait) {
            Workflow::wait($this->step, $fence, $wait->reason, $wait->until);

            return;
        } catch (StepRejected $rejected) {
            Workflow::reject($this->step, $fence, $rejected->reason, $rejected->error);

            return;
        } catch (Throwable $error) {
            Workflow::fail($this->step, $fence, $error instanceof ProviderFailed ? $error->getMessage() : class_basename($error));

            return;
        }
        Workflow::complete($this->step, $fence, $digest);
    }
}
