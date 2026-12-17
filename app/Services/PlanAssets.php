<?php

namespace App\Services;

use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Str;

final class PlanAssets
{
    public static function store(object $brand, string $revision, string $path): string
    {
        abort_unless(is_file($path) && ! is_link($path), 422);
        $mime = mime_content_type($path);
        abort_unless(in_array($mime, ['video/mp4', 'image/png', 'image/jpeg'], true), 422, 'Unsupported render output.');

        return self::put($brand, $revision, $path, $mime);
    }

    /** A studio-written WebVTT track, kept private with the revision's other media and purged with it. */
    public static function storeCaptions(object $brand, string $revision, string $vtt): string
    {
        abort_unless(str_starts_with($vtt, "WEBVTT\n") && strlen($vtt) <= 1 << 20, 422);
        $path = tempnam(sys_get_temp_dir(), 'vtt');
        try {
            file_put_contents($path, $vtt);

            return self::put($brand, $revision, $path, 'text/vtt');
        } finally {
            @unlink($path);
        }
    }

    private static function put(object $brand, string $revision, string $path, string $mime): string
    {
        $id = (string) Str::uuid();
        $stream = fopen($path, 'rb');
        try {
            abort_unless(Storage::disk('local')->put('plan-assets/'.$id, $stream), 503);
            DB::transaction(function () use ($id, $brand, $revision, $mime, $path) {
                $r = PlanTemplates::read($brand, $revision);
                ReferenceAnalysis::source($brand, $r['source_id'], true);
                DB::table('plan_assets')->insert(['id' => $id, 'brand_id' => $brand->id, 'workspace_id' => $brand->workspace_id, 'revision_id' => $revision, 'mime' => $mime, 'digest' => hash_file('sha256', $path), 'created_at' => now()]);
            });
        } catch (\Throwable $e) {
            Storage::disk('local')->delete('plan-assets/'.$id);
            throw $e;
        } finally {
            if (is_resource($stream)) {
                fclose($stream);
            }
        }

        return $id;
    }

    public static function path(object $brand, string $asset): string
    {
        $row = DB::table('plan_assets')->where('workspace_id', $brand->workspace_id)->where('brand_id', $brand->id)->find($asset);
        abort_unless($row, 404);
        PlanTemplates::read($brand, $row->revision_id);
        $path = Storage::disk('local')->path('plan-assets/'.$row->id);
        abort_unless(is_file($path), 404);

        return $path;
    }

    public static function purge(array $revisions): void
    {
        $query = DB::table('plan_assets')->whereIn('revision_id', $revisions);
        $paths = $query->pluck('id')->map(fn ($id) => 'plan-assets/'.$id)->all();
        $query->delete();
        if ($paths) {
            DB::afterCommit(fn () => Storage::disk('local')->delete($paths));
        }
    }
}
