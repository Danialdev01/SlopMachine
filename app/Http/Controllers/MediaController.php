<?php

namespace App\Http\Controllers;

use App\Services\MediaLibrary;
use App\Services\ProjectScripts;
use App\Services\Studio;
use Illuminate\Http\Request;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Facades\URL;
use Symfony\Component\Process\Exception\ProcessTimedOutException;

final class MediaController extends StudioController
{
    private function asset(Request $request, object $brand, string $id, bool $lock = false): object
    {
        $query = DB::table('media_assets')->where('user_id', $request->user()->id)
            ->whereIn('project_id', ProjectScripts::projects($brand)->reorder()->select('p.id'));
        $asset = ($lock ? $query->lockForUpdate() : $query)->find($id);
        abort_unless($asset, 404);

        return $asset;
    }

    public function grant(Request $request, string $project)
    {
        return $this->audited($request, 'media.grant', $project, fn () => DB::transaction(function () use ($request, $project) {
            $brand = $this->destination($request);
            abort_unless(ProjectScripts::projects($brand)->where('p.id', $project)->exists(), 404);
            $id = MediaLibrary::issue($project, $request->user()->id, $request->all());
            Studio::audit($request, 'media.grant', $brand, $id);

            return response()->json(['id' => $id, 'upload_url' => URL::temporarySignedRoute('media.upload', now()->addMinutes(5), ['asset' => $id])], 201);
        }));
    }

    public function upload(Request $request, string $asset)
    {
        $brand = Studio::current($request);
        $item = $this->asset($request, $brand, $asset);
        abort_unless($item->state === 'pending', 409);
        $file = $request->file('file');
        try {
            $failure = $file instanceof UploadedFile && $file->isValid() ? MediaLibrary::failure($item, $file->getRealPath()) : 'file';
        } catch (ProcessTimedOutException) {
            $failure = 'timeout';
        }

        return DB::transaction(function () use ($request, $asset, $failure, $file) {
            $brand = $this->destination($request);
            $item = $this->asset($request, $brand, $asset, true);
            abort_unless($item->state === 'pending', 409);
            abort_if(now()->gte($item->expires_at), 403);
            if (! $failure && ! Storage::disk('local')->put(MediaLibrary::key($item), fopen($file->getRealPath(), 'rb'), 'private')) {
                $failure = 'storage';
            }
            $state = $failure ? 'rejected' : 'ready';
            DB::table('media_assets')->where('id', $asset)->update(['state' => $state, 'failure' => $failure, 'updated_at' => now()]);
            Studio::audit($request, 'media.upload', $brand, $asset, result: $failure ? 'invalid' : 'success');

            return response()->json(['state' => $state, 'failure' => $failure], $failure ? 422 : 201);
        });
    }

    public function link(Request $request, string $asset)
    {
        $item = $this->asset($request, Studio::current($request), $asset);
        abort_unless($item->state === 'ready', 404);

        return response()->json(['download_url' => URL::temporarySignedRoute('media.download', now()->addMinutes(2), ['asset' => $asset])]);
    }

    public function download(Request $request, string $asset)
    {
        $item = $this->asset($request, Studio::current($request), $asset);
        abort_unless($item->state === 'ready', 404);
        $disk = Storage::disk('local');
        $key = MediaLibrary::key($item);
        abort_unless($disk->exists($key) && hash_equals($item->digest, hash_file('sha256', $disk->path($key))), 404);
        $extension = match ($item->mime) {
            'image/png' => 'png','image/jpeg' => 'jpg','video/mp4' => 'mp4'
        };

        return $disk->download($key, "$asset.$extension", ['Content-Type' => $item->mime, 'Cache-Control' => 'private, no-store', 'X-Content-Type-Options' => 'nosniff']);
    }

    public function revoke(Request $request, string $asset)
    {
        return DB::transaction(function () use ($request, $asset) {
            $brand = $this->destination($request);
            $this->asset($request, $brand, $asset, true);
            DB::table('media_assets')->where('id', $asset)->update(['state' => 'revoked', 'updated_at' => now()]);
            Studio::audit($request, 'media.revoke', $brand, $asset);

            return response()->noContent();
        });
    }
}
