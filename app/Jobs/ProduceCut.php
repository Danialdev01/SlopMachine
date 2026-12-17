<?php

namespace App\Jobs;

use App\Services\Cuts;
use App\Services\FixtureRenderer;
use App\Services\Spend;
use Illuminate\Contracts\Queue\ShouldQueue;
use Illuminate\Foundation\Queue\Queueable;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\File;

class ProduceCut implements ShouldQueue
{
    use Queueable;

    public int $tries = 1;

    public const TIMEOUT_SECONDS = 300;

    public int $timeout = self::TIMEOUT_SECONDS;

    /** A killed process cannot call failed(). Fence it before offering an owner retry. */
    public static function expireAbandoned(): int
    {
        return DB::table('fixture_cuts')->where('state', 'rendering')
            ->where('updated_at', '<=', now()->subSeconds(self::TIMEOUT_SECONDS + 30))
            ->update(['state' => 'failed', 'updated_at' => now()]);
    }

    public function __construct(public string $id) {}

    public function handle(): void
    {
        if (! DB::table('fixture_cuts')->where('id', $this->id)->where('state', 'queued')->update(['state' => 'rendering', 'updated_at' => now()])) {
            return;
        }
        $folder = null;
        try {
            $cut = DB::table('fixture_cuts')->find($this->id);
            $script = DB::table('script_versions')->find($cut->script_id);
            $project = DB::table('content_projects')->find($script->project_id);
            abort_if(Spend::controls($project->workspace_id)->work_paused || $project->revision !== $script->version + 1, 409);
            $previous = null;
            if ($cut->repair_index !== null) {
                $prior = DB::table('fixture_cuts')->find($cut->previous_id);
                $previous = storage_path('app/private/fixtures/'.$prior->folder);
                abort_unless(hash_equals($prior->manifest, file_get_contents("$previous/edit.json")), 409);
            }
            $folder = FixtureRenderer::render(true, previous: $previous, repair: $cut->repair_index, opening: $script->hook_text);
            Cuts::complete($this->id, $folder);
        } catch (\Throwable $e) {
            if ($folder) {
                File::deleteDirectory($folder);
            }
            $this->failed($e);
            throw $e;
        }
    }

    public function failed(?\Throwable $error): void
    {
        DB::table('fixture_cuts')->where('id', $this->id)->whereIn('state', ['queued', 'rendering'])->update(['state' => 'failed', 'updated_at' => now()]);
    }
}
