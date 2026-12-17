<?php

namespace App\Services;

use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Illuminate\Validation\ValidationException;

final class Cuts
{
    public const CHECKS = ['Identity and stripes stay consistent', 'Opening is readable', 'Sound and intentional silence fit the action', 'Levels are comfortable', 'No unintended frozen frames', 'First and last frames loop cleanly', 'Originality checked', 'Source rights verified'];

    public static function list(string $project): array
    {
        $script = DB::table('script_versions')->where('project_id', $project)->latest('version')->first();
        if (! $script) {
            return [];
        }

        return DB::table('fixture_cuts')->where('script_id', $script->id)->latest('attempt')->get()->map(function ($cut) {
            $manifest = json_decode($cut->manifest ?? 'null', true);

            return ['id' => $cut->id, 'attempt' => $cut->attempt, 'state' => $cut->state, 'defect' => $cut->defect, 'repair_index' => $cut->repair_index,
                'master' => $manifest['master'] ?? null, 'beats' => $manifest['beats'] ?? [], 'reviewed' => (bool) $cut->reviewed_at];
        })->all();
    }

    public static function authorize(object $brand, string $project, array $data, int $user, string $trace): string
    {
        return DB::transaction(function () use ($brand, $project, $data, $user, $trace) {
            $row = ProjectScripts::projects($brand)->where('p.id', $project)->lockForUpdate()->first(['p.*']);
            abort_unless($row, 404);
            $script = DB::table('script_versions')->where('project_id', $project)->latest('version')->first();
            $controls = Spend::controls($brand->workspace_id, true);
            if (! $script || $script->id !== $data['script_id'] || $controls->work_paused || $controls->spending_frozen) {
                throw ValidationException::withMessages(['script_id' => 'Reload the current script and check workspace controls.']);
            }
            $scenes = DB::table('scenes')->where('storyboard_id', $script->storyboard_id)->orderBy('position')->get();
            if ($scenes->pluck('end_ms')->all() !== [2000, 5000, 8000, 10000, 12000] || $row->audio !== 'no_dialogue') {
                throw ValidationException::withMessages(['script_id' => 'This free fixture requires the five Oyen beats and no dialogue.']);
            }
            $last = DB::table('fixture_cuts')->where('script_id', $script->id)->latest('attempt')->lockForUpdate()->first();
            $attempt = ($last->attempt ?? 0) + 1;
            if ($attempt > 2 || ($last && ! in_array($last->state, ['ready', 'failed'], true)) || ($data['previous_id'] ?? null) !== $last?->id) {
                throw ValidationException::withMessages(['previous_id' => 'This cut changed or the two-attempt limit was reached.']);
            }
            $repair = $last?->state === 'ready';
            if ($repair !== isset($data['repair_index']) || ($repair && ! trim($data['defect'] ?? ''))) {
                throw ValidationException::withMessages(['defect' => 'Identify one failed scene and describe its defect.']);
            }
            $id = (string) Str::uuid();
            DB::table('fixture_cuts')->insert(['id' => $id, 'script_id' => $script->id, 'user_id' => $user, 'trace_id' => $trace,
                'attempt' => $attempt, 'previous_id' => $last?->id, 'repair_index' => $data['repair_index'] ?? null, 'defect' => $data['defect'] ?? null,
                'state' => 'queued', 'created_at' => now(), 'updated_at' => now()]);

            return $id;
        });
    }

    public static function complete(string $id, string $folder): void
    {
        $manifest = file_get_contents("$folder/edit.json");
        $edit = json_decode($manifest, true, flags: JSON_THROW_ON_ERROR);
        if (! hash_equals($edit['master']['sha256'], hash_file('sha256', "$folder/master.mp4"))) {
            throw new \RuntimeException('Master mismatch.');
        }
        DB::transaction(function () use ($id, $folder, $manifest, $edit) {
            $cut = DB::table('fixture_cuts')->find($id);
            $script = DB::table('script_versions')->find($cut->script_id);
            $project = DB::table('content_projects')->lockForUpdate()->find($script->project_id);
            $cut = DB::table('fixture_cuts')->lockForUpdate()->find($id);
            abort_unless($cut->state === 'rendering' && $project->revision === $script->version + 1, 409);
            abort_if(Spend::controls($project->workspace_id)->work_paused, 409);
            $scenes = DB::table('scenes')->where('storyboard_id', $script->storyboard_id)->orderBy('position')->get();
            abort_unless(count($edit['beats']) === $scenes->count(), 409);
            foreach ($scenes as $i => $scene) {
                $beat = $edit['beats'][$i];
                abort_unless($scene->start_ms * 30 === $beat['start'] * 1000 && ($beat['start'] + $beat['frames']) * 1000 === $scene->end_ms * 30, 409);
                if ($cut->repair_index !== null && $i !== $cut->repair_index) {
                    abort_unless($scene->selected_take_id === $beat['take'], 409);

                    continue;
                }
                DB::table('scenes')->where('id', $scene->id)->update(['selected_take_id' => $beat['take']]);
            }
            if ($cut->previous_id) {
                DB::table('fixture_cuts')->where('id', $cut->previous_id)->where('state', 'ready')->update(['state' => 'superseded', 'release_approved_at' => null]);
                Publications::invalidateCut($cut->previous_id);
            }
            DB::table('fixture_cuts')->where('id', $id)->update(['state' => 'ready', 'manifest' => $manifest, 'folder' => basename($folder), 'updated_at' => now()]);
        }, 3);
    }
}
