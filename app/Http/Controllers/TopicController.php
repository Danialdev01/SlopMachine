<?php

namespace App\Http\Controllers;

use App\Jobs\Discovery\RunTopicDiscovery;
use App\Services\PlanTemplates;
use App\Services\Studio;
use App\Services\Topics;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;

class TopicController extends Controller
{
    private function brand(Request $request): object
    {
        $brand = Studio::current($request);
        abort_unless($brand->id === $request->input('brand_id'), 404);

        return $brand;
    }

    public function sources(Request $request)
    {
        $brand = $this->brand($request);

        return DB::table('topic_sources')->where('brand_id', $brand->id)->where('workspace_id', $brand->workspace_id)->orderBy('title')->get();
    }

    public function store(Request $request)
    {
        $brand = $this->brand($request);
        $data = $request->validate(['title' => 'required|string|max:120', 'url' => 'required|url:https|max:2048', 'language' => 'required|in:en,ms', 'kind' => 'required|in:rss,website,news', 'hours' => 'integer|min:1|max:720']);
        $id = Topics::source($brand, $data['kind'], $data['title'], $data['url'], $data['hours'] ?? 72, $data['language']);
        Studio::audit($request, 'topic.source', $brand, $id);

        return response()->json(compact('id'), 201);
    }

    public function run(Request $request)
    {
        $brand = $this->brand($request);
        $data = $request->validate(['kind' => 'required|in:fetch,suggest,analytics', 'source_id' => 'required_if:kind,fetch|nullable|uuid', 'language' => 'required|in:en,ms']);
        $key = hash('sha256', (string) $request->header('Idempotency-Key'));
        abort_unless(trim((string) $request->header('Idempotency-Key')) !== '', 422, 'Idempotency-Key required.');
        $source = $data['kind'] === 'fetch' ? $data['source_id'] : null;
        if ($source) {
            DB::table('topic_sources')->where('brand_id', $brand->id)->where('workspace_id', $brand->workspace_id)->find($source) ?? abort(404);
        }
        $digest = hash('sha256', json_encode($data));
        $id = DB::transaction(function () use ($brand, $request, $key, $digest, $source, $data) {
            DB::table('brands')->lockForUpdate()->find($brand->id);
            $prior = DB::table('topic_runs')->where('brand_id', $brand->id)->where('request_key', $key)->first();
            if ($prior) {
                abort_unless(hash_equals($prior->digest, $digest), 409);

                return $prior->id;
            }
            $id = (string) Str::uuid();
            DB::table('topic_runs')->insert(['id' => $id, 'workspace_id' => $brand->workspace_id, 'brand_id' => $brand->id, 'user_id' => $request->user()->id, 'kind' => $data['kind'], 'language' => $data['language'], 'source_id' => $source, 'state' => 'queued', 'request_key' => $key, 'digest' => $digest, 'created_at' => now(), 'updated_at' => now()]);
            Studio::audit($request, 'topic.discover', $brand, $id);

            return $id;
        });
        RunTopicDiscovery::dispatchSync($id);
        $run = DB::table('topic_runs')->find($id);

        return response()->json(['id' => $id, 'state' => $run->state, 'result' => json_decode((string) $run->result), 'message' => $run->error], in_array($run->state, ['failed', 'blocked']) ? 409 : 200);
    }

    public function move(Request $request, string $topic)
    {
        $brand = $this->brand($request);
        $position = $request->validate(['position' => 'required|integer|min:1'])['position'];
        $queue = DB::transaction(fn () => Topics::move($brand, $topic, $position));
        Studio::audit($request, 'topic.move', $brand, $topic);

        return response()->json(compact('queue'));
    }

    public function rank(Request $request)
    {
        $brand = $this->brand($request);
        $id = $request->validate(['revision_id' => 'nullable|uuid'])['revision_id'] ?? null;
        $spec = $id ? PlanTemplates::read($brand, $id)['spec'] : [];
        Topics::expire($brand);
        DB::table('topic_candidates')->where('brand_id', $brand->id)->where('state', 'available')->orderBy('id')->limit(200)->get()
            ->each(fn ($candidate) => Topics\Scorer::persist($candidate, Topics\Scorer::score($brand, $candidate, $spec, $id)));
        Studio::audit($request, 'topic.rank', $brand, $id);

        return response()->noContent();
    }
}
