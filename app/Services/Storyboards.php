<?php

namespace App\Services;

use App\Services\Creative\Craft;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Validator;
use Illuminate\Support\Str;
use Illuminate\Validation\ValidationException;

final class Storyboards
{
    /** Resolve ownership through the project. Never trust client-supplied scene IDs or take selections. */
    private static function project(object $brand, string $id, bool $lock = false): object
    {
        $query = DB::table('content_projects')->where('workspace_id', $brand->workspace_id)->where('brand_id', $brand->id);
        $project = ($lock ? $query->lockForUpdate() : $query)->find($id);
        abort_unless($project, 404);

        return $project;
    }

    public static function read(object $brand, string $projectId, ?int $revision = null): ?object
    {
        self::project($brand, $projectId);
        $board = DB::table('storyboards')->where('project_id', $projectId)
            ->when($revision !== null, fn ($q) => $q->where('revision', $revision))->latest('revision')->first();
        if ($board) {
            $board->scenes = DB::table('scenes')->where('storyboard_id', $board->id)->orderBy('position')->get()
                ->map(function ($scene) {
                    $scene->constraints = json_decode($scene->constraints, true, flags: JSON_THROW_ON_ERROR);

                    return $scene;
                })->all();
        }

        return $board;
    }

    public static function save(object $brand, string $projectId, int $projectRevision, int $previous, array $scenes): string
    {
        return DB::transaction(function () use ($brand, $projectId, $projectRevision, $previous, $scenes) {
            $project = self::project($brand, $projectId, true);
            $current = (int) DB::table('storyboards')->where('project_id', $projectId)->max('revision');
            abort_if($projectRevision !== $project->revision || $previous !== $current, 409, 'Reload the project and storyboard.');
            self::validate($scenes, $project->duration_ms);
            $id = (string) Str::uuid();
            DB::table('storyboards')->insert(['id' => $id, 'project_id' => $projectId, 'revision' => $current + 1,
                'project_revision' => $projectRevision, 'duration_ms' => $project->duration_ms, 'created_at' => now()]);
            foreach ($scenes as $index => $scene) {
                DB::table('scenes')->insert([...$scene, 'id' => (string) Str::uuid(), 'storyboard_id' => $id, 'position' => $index + 1,
                    'constraints' => json_encode($scene['constraints'], JSON_THROW_ON_ERROR)]);
            }

            return $id;
        }, 3);
    }

    /** Incoming dissolves consume exactly their declared overlap. Never allow three concurrent shots. */
    /** Accept either explicit script boundaries or consecutive production clips. */
    public static function renderClips(array $scenes): array
    {
        abort_unless(array_is_list($scenes) && count($scenes) >= 1 && count($scenes) <= 90, 422);
        $time = 0;
        $clips = [];
        foreach ($scenes as $scene) {
            abort_unless(is_array($scene), 422);
            $text = $scene['narration'] ?? $scene['text'] ?? null;
            abort_unless(is_string($text) && trim($text) !== '' && mb_strlen($text) <= 350
                && ! preg_match('~[<>\x00-\x1f]|://~u', $text), 422, 'Use plain narration.');
            if (isset($scene['start_ms']) || isset($scene['end_ms'])) {
                abort_unless(($scene['start_ms'] ?? null) === $time && is_int($scene['end_ms'] ?? null), 422, 'Storyboard gap or overlap.');
                $duration = $scene['end_ms'] - $time;
                abort_if(isset($scene['duration_ms']) && $scene['duration_ms'] !== $duration, 422);
            } else {
                $duration = $scene['duration_ms'] ?? null;
            }
            abort_unless(is_int($duration) && $duration >= 500 && $time + $duration <= 180000, 422, 'Each clip must last at least half a second.');
            $clips[] = ['text' => $text, 'duration_ms' => $duration];
            $time += $duration;
        }

        return $clips;
    }

    /** A new picture is due at least this often, and is held at least this long. */
    public const VISUAL_MS = [2000, 4000];

    /**
     * When the picture changes inside one scene, from 0. Long scenes split evenly so each picture
     * lasts two to four seconds, with one picture per spoken sentence when there is room.
     *
     * @return list<int>
     */
    public static function visuals(int $ms, string $text = ''): array
    {
        [$short, $long] = self::VISUAL_MS;
        $count = max(1, (int) ceil($ms / $long), min(count(Craft::sentences($text)), intdiv($ms, $short)));

        return array_map(fn ($i) => intdiv($ms * $i, $count), range(0, $count - 1));
    }

    /**
     * Advice on pace and claims. Each scene has narration, a duration and the times its picture
     * changes ([0] for a board where one scene is one picture).
     *
     * @param  list<array{text: string, duration_ms: int, visuals: list<int>}>  $scenes
     * @return list<array{code: string, scene: int, message: string}>
     */
    public static function review(array $scenes): array
    {
        $findings = [];
        foreach ($scenes as $i => $scene) {
            $edges = [...$scene['visuals'], $scene['duration_ms']];
            $held = array_map(fn ($a, $b) => $b - $a, array_slice($edges, 0, -1), array_slice($edges, 1));
            if (max($held) > self::VISUAL_MS[1]) {
                $findings[] = ['code' => 'visual_slow', 'scene' => $i + 1, 'message' => 'Change the picture within four seconds. One is held for '.round(max($held) / 1000, 1).' s.'];
            }
            // A short opening is intended. Elsewhere a picture needs time to read.
            if ($i > 0 && min($held) < self::VISUAL_MS[0]) {
                $findings[] = ['code' => 'visual_fast', 'scene' => $i + 1, 'message' => 'Hold each picture for two seconds or more. One lasts '.round(min($held) / 1000, 1).' s.'];
            }
            $ideas = count(Craft::sentences($scene['text']));
            if ($ideas > count($held)) {
                $findings[] = ['code' => 'claim_unseen', 'scene' => $i + 1, 'message' => "$ideas spoken ideas share ".count($held).(count($held) === 1 ? ' picture.' : ' pictures.').' Show each one or split the scene.'];
            }
        }

        return $findings;
    }

    private static function validate(array $scenes, int $duration): void
    {
        $time = ['required', 'integer', 'min:0', "max:$duration", function ($key, $value, $fail) {
            if (! is_int($value)) {
                $fail('Use integer milliseconds.');
            }
        }];
        $text = ['required', 'string', 'max:2000'];
        Validator::make(compact('scenes'), [
            'scenes' => 'required|array|list|min:1|max:120',
            'scenes.*' => 'required|array:start_ms,end_ms,transition,overlap_ms,action,camera,lighting,sound,character_version,constraints',
            'scenes.*.start_ms' => $time, 'scenes.*.end_ms' => $time, 'scenes.*.overlap_ms' => $time,
            'scenes.*.transition' => 'required|in:cut,dissolve',
            'scenes.*.action' => $text, 'scenes.*.camera' => $text, 'scenes.*.lighting' => $text, 'scenes.*.sound' => $text,
            'scenes.*.character_version' => 'required|string|max:120',
            'scenes.*.constraints' => 'required|array|list|min:1|max:32', 'scenes.*.constraints.*' => 'required|string|max:500',
        ])->validate();
        $end = 0;
        foreach ($scenes as $i => $scene) {
            $overlap = $scene['overlap_ms'];
            $start = $scene['start_ms'];
            if (($scene['transition'] === 'cut') !== ($overlap === 0) || ($i === 0 && $overlap !== 0)
                || $start !== $end - $overlap || $scene['end_ms'] <= $end
                || ($i > 0 && $start <= $scenes[$i - 1]['start_ms'])
                || ($i > 1 && $start < $scenes[$i - 2]['end_ms'])) {
                throw ValidationException::withMessages(["scenes.$i.start_ms" => 'Use contiguous cuts or an explicit two-scene dissolve with matching overlap.']);
            }
            $end = $scene['end_ms'];
        }
        if ($end !== $duration) {
            throw ValidationException::withMessages(['scenes' => "The storyboard must finish at $duration ms."]);
        }
    }
}
