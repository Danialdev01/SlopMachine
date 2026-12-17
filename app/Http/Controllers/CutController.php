<?php

namespace App\Http\Controllers;

use App\Jobs\ProduceCut;
use App\Services\Cuts;
use App\Services\Studio;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\Rule;

final class CutController extends StudioController
{
    public function produce(Request $request, string $project)
    {
        return $this->audited($request, 'cut.authorize', $project, function () use ($request, $project) {
            $data = $request->validate(['brand_id' => 'required|uuid', 'script_id' => 'required|uuid', 'previous_id' => 'nullable|uuid',
                'repair_index' => 'nullable|integer|between:0,4', 'defect' => 'nullable|string|max:500', 'authorize' => 'accepted',
                'budget_limit_minor' => 'required|integer|in:0']);
            $id = DB::transaction(function () use ($request, $project, $data) {
                $brand = $this->destination($request);
                $id = Cuts::authorize($brand, $project, $data, $request->user()->id, Studio::trace($request));
                Studio::audit($request, 'cut.authorize', $brand, $id);

                return $id;
            });
            ProduceCut::dispatch($id)->onQueue('renders');

            return back();
        });
    }

    private function scoped(Request $request, string $id, bool $lock = false): object
    {
        $brand = Studio::current($request, $lock);
        $query = DB::table('fixture_cuts as c')->join('script_versions as s', 's.id', '=', 'c.script_id')
            ->join('content_projects as p', 's.project_id', '=', 'p.id')->where('p.brand_id', $brand->id)->where('p.workspace_id', $brand->workspace_id)
            ->where('c.id', $id)->whereIn('c.state', ['ready', 'superseded'])->select('c.*', 's.version', 'p.revision');
        $cut = ($lock ? $query->lockForUpdate() : $query)->first();
        abort_unless($cut, 404);

        return $cut;
    }

    public function review(Request $request, string $cut)
    {
        return $this->audited($request, 'cut.review', $cut, function () use ($request, $cut) {
            $data = $request->validate(['digest' => 'required|string|size:64', 'checks' => 'required|array|size:'.count(Cuts::CHECKS),
                'checks.*' => ['required', 'string', 'distinct', Rule::in(Cuts::CHECKS)]]);

            return DB::transaction(function () use ($request, $cut, $data) {
                $item = $this->scoped($request, $cut, true);
                abort_unless($item->state === 'ready' && $item->revision === $item->version + 1 && hash_equals(json_decode($item->manifest, true)['master']['sha256'], $data['digest']), 409);
                DB::table('fixture_cuts')->where('id', $cut)->update(['review' => json_encode($data), 'reviewed_at' => now()]);
                Studio::audit($request, 'cut.review', Studio::current($request), $cut);

                return back();
            });
        });
    }

    public function file(Request $request, string $cut, string $file)
    {
        $item = $this->scoped($request, $cut);
        $manifest = json_decode($item->manifest, true);
        $download = $file === 'export';
        if ($download) {
            abort_unless($item->reviewed_at && $item->state === 'ready' && $item->revision === $item->version + 1, 403);
            $file = 'master.mp4';
        }
        $digest = match ($file) {
            'master.mp4' => $manifest['master']['sha256'],
            'cover.png' => $manifest['cover_sha256'],
            'first.png','last.png' => $manifest[$file] ?? null,
            default => collect($manifest['beats'])->firstWhere('clip', $file)['sha256'] ?? null
        };
        abort_unless($digest, 404);
        $path = storage_path("app/private/fixtures/$item->folder/$file");
        abort_unless(is_file($path) && hash_equals($digest, hash_file('sha256', $path)), 404);
        $headers = ['Cache-Control' => 'private, no-store', 'X-Content-Type-Options' => 'nosniff'];

        return $download ? response()->download($path, 'oyen-'.$cut.'.mp4', $headers) : response()->file($path, $headers);
    }
}
