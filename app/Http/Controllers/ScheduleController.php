<?php

namespace App\Http\Controllers;

use App\Services\Scheduling;
use App\Services\Scheduling\Notices;
use App\Services\Studio;
use App\Services\Topics;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;

class ScheduleController extends Controller
{
    private function brand(Request $request): object
    {
        $brand = Studio::current($request);
        abort_unless($brand->id === $request->input('brand_id'), 404);

        return $brand;
    }

    public function store(Request $request, string $id)
    {
        $brand = $this->brand($request);
        $schedule = Scheduling::create($brand, $request->user()->id, $id, $request->except('brand_id'));
        Studio::audit($request, 'schedule.create', $brand, $schedule);

        return response()->json($this->schedule($brand, $schedule), 201);
    }

    public function update(Request $request, string $schedule)
    {
        $brand = $this->brand($request);
        $row = Scheduling::update($brand, $schedule, $request->except('brand_id'));
        Studio::audit($request, 'schedule.'.$request->input('action'), $brand, $schedule, $row->version);

        return $this->schedule($brand, $schedule);
    }

    public function preview(Request $request, string $schedule)
    {
        $brand = $this->brand($request);
        $row = DB::table('template_schedules')->where('brand_id', $brand->id)->where('workspace_id', $brand->workspace_id)->find($schedule);
        abort_unless($row, 404);
        $days = min(14, max(1, (int) $request->input('days', 7)));
        $from = (string) $request->input('from', now()->setTimezone($row->timezone)->toDateString());

        $slots = Scheduling::expand($row, $from, $days);
        if (! $request->filled('from')) {
            // "Upcoming" means upcoming: drop today's release times that have already passed.
            $slots = array_values(array_filter($slots, fn ($s) => $s['skipped'] || $s['publish_at']->isFuture()));
        }

        return ['slots' => array_map(fn ($s) => [
            'local_date' => $s['local_date'], 'local' => $s['local'], 'slot' => $s['slot'], 'skipped' => $s['skipped'], 'notice' => $s['notice'],
            'publish_at' => isset($s['publish_at']) ? $s['publish_at']->toIso8601ZuluString() : null, 'due_at' => isset($s['due_at']) ? $s['due_at']->toIso8601ZuluString() : null,
        ], $slots)];
    }

    public function occurrence(Request $request, string $occurrence)
    {
        $brand = $this->brand($request);
        $row = Scheduling::occurrence($brand, $occurrence, $request->except('brand_id'));
        Studio::audit($request, 'occurrence.'.$request->input('action'), $brand, $occurrence);

        return (array) $row;
    }

    public function topics(Request $request)
    {
        $brand = $this->brand($request);

        return DB::table('topic_candidates')->where('brand_id', $brand->id)->where('workspace_id', $brand->workspace_id)
            ->orderByRaw('queue_position is null')->orderBy('queue_position')->orderByDesc('total')->orderBy('created_at')->limit(200)
            ->get(['id', 'kind', 'title', 'language', 'citations', 'claims', 'invented', 'flagged', 'unresolved', 'score', 'total', 'state', 'hold_reason', 'simulated', 'queue_position', 'published_at', 'expires_at', 'selection'])
            ->map(fn ($t) => ['citations' => json_decode($t->citations), 'claims' => json_decode($t->claims), 'invented' => json_decode((string) $t->invented) ?? [], 'score' => json_decode((string) $t->score), 'selection' => json_decode((string) $t->selection)] + (array) $t);
    }

    public function addTopic(Request $request)
    {
        $brand = $this->brand($request);
        $data = $request->validate(['title' => 'required|string|max:200', 'language' => 'required|in:en,ms', 'claims' => 'array|max:5', 'claims.*' => 'string|max:200',
            'invented' => 'array|list|max:5', 'invented.*' => 'string|max:200']);
        $ids = Topics::ingest($brand, null, [$data], 'owner');
        abort_if($ids === [], 409, 'This topic is already in the queue or was used before.');
        Studio::audit($request, 'topic.add', $brand, $ids[0]);

        return response()->json(['id' => $ids[0]], 201);
    }

    public function reviewTopic(Request $request, string $topic)
    {
        $brand = $this->brand($request);
        $accept = $request->validate(['accept' => 'required|boolean'])['accept'];
        DB::transaction(fn () => Topics::review($brand, $topic, $accept));
        Studio::audit($request, $accept ? 'topic.accept' : 'topic.reject', $brand, $topic);

        return response()->noContent();
    }

    private function schedule(object $brand, string $id): array
    {
        $s = DB::table('template_schedules')->where('brand_id', $brand->id)->find($id);

        return ['id' => $s->id, 'revision_id' => $s->revision_id, 'name' => $s->name, 'state' => $s->state, 'pause_reason' => $s->pause_reason, 'mode' => $s->mode, 'version' => $s->version,
            'timezone' => $s->timezone, 'generate_at' => $s->generate_at, 'publish_slots' => json_decode($s->publish_slots), 'weekdays' => json_decode($s->weekdays), 'daily_count' => $s->daily_count,
            'weekly_count' => $s->weekly_count, 'notifications' => Notices::settings($s->notifications), 'planner' => ['kind' => $s->planner_kind, 'profile_id' => $s->planner_profile_id],
            'targets' => DB::table('schedule_targets')->where('schedule_id', $id)->get(['id', 'platform', 'account_id', 'profile_id'])];
    }
}
