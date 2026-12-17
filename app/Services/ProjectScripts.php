<?php

namespace App\Services;

use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Illuminate\Validation\ValidationException;

final class ProjectScripts
{
    public static function projects(object $brand)
    {
        return DB::table('content_projects as p')->join('content_ideas as i', 'i.id', '=', 'p.idea_id')
            ->where('p.workspace_id', $brand->workspace_id)->where('p.brand_id', $brand->id)
            ->orderByDesc('p.created_at')->orderByDesc('p.id');
    }

    private static function brief(string $id): ?array
    {
        $row = DB::table('briefs as b')->join('workflow_runs as r', 'r.id', '=', 'b.run_id')
            ->where('r.project_id', $id)->where('b.state', 'accepted')->orderByDesc('r.created_at')->orderByDesc('r.id')
            ->first(['b.id', 'b.envelope']);

        return $row ? ['id' => $row->id, ...json_decode($row->envelope, true, flags: JSON_THROW_ON_ERROR)['payload']] : null;
    }

    public static function detail(object $brand, string $id): array
    {
        $project = self::projects($brand)->where('p.id', $id)->first(['p.*', 'i.premise', 'i.source_revision']);
        abort_unless($project, 404);

        return [...(array) $project, 'brief' => self::brief($id),
            'cuts' => Cuts::list($id), 'checks' => Cuts::CHECKS, 'scripts' => DB::table('script_versions')->where('project_id', $id)->latest('version')->get(),
            'board' => Storyboards::read($brand, $id),
            'run' => DB::table('workflow_runs')->where('project_id', $id)->latest('created_at')->orderByDesc('id')->first(['state', 'reason'])];
    }

    public static function save(object $brand, string $id, array $data, int $user): int
    {
        return DB::transaction(function () use ($brand, $id, $data, $user) {
            $project = self::projects($brand)->where('p.id', $id)->lockForUpdate()->first(['p.*']);
            abort_unless($project, 404);
            $brief = self::brief($id);
            if (! $brief || $data['brief_id'] !== $brief['id'] || (int) $data['revision'] !== $project->revision) {
                throw ValidationException::withMessages(['revision' => 'The project or brief changed. Reload before saving.']);
            }
            $hook = collect($brief['hooks'])->firstWhere('id', $data['hook_id']);
            if (! $hook) {
                throw ValidationException::withMessages(['hook_id' => 'Select one of the three proposed hooks.']);
            }
            $ready = DB::table('fixture_cuts')->whereIn('script_id', DB::table('script_versions')->where('project_id', $id)->select('id'))
                ->where('state', 'ready');
            Publications::invalidateCut((clone $ready)->pluck('id')->all());
            $ready->update(['state' => 'superseded', 'release_approved_at' => null]);
            $version = $project->revision;
            DB::table('content_projects')->where('id', $id)->update(['revision' => $version + 1, 'updated_at' => now()]);
            $previous = (int) DB::table('storyboards')->where('project_id', $id)->max('revision');
            // The fixture supplies timing and action only. Keep the local direction explicit.
            $scenes = array_map(fn ($shot) => [
                'start_ms' => $shot['start_ms'], 'end_ms' => $shot['end_ms'], 'action' => $shot['action'],
                'transition' => 'cut', 'overlap_ms' => 0, 'camera' => 'Fixed medium shot', 'lighting' => 'Warm stall light',
                'sound' => $project->audio === 'silent' ? 'Silence' : 'Griddle sizzle', 'character_version' => 'oyen.v1',
                'constraints' => ['Green apron', 'Consistent orange stripes'],
            ], $brief['shots']);
            $board = Storyboards::save($brand, $id, $version + 1, $previous, $scenes);
            DB::table('script_versions')->insert(['id' => (string) Str::uuid(), 'project_id' => $id, 'brief_id' => $brief['id'],
                'storyboard_id' => $board, 'version' => $version, 'hook_id' => $hook['id'], 'hook_text' => $data['hook_text'],
                'reason' => $data['reason'], 'ending' => $brief['ending'], 'user_id' => $user, 'created_at' => now()]);

            return $version;
        });
    }
}
