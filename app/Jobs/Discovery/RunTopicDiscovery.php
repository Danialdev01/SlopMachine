<?php

namespace App\Jobs\Discovery;

use App\Services\Topics;
use App\Services\Topics\Discovery;
use Illuminate\Contracts\Queue\ShouldQueue;
use Illuminate\Foundation\Queue\Queueable;
use Illuminate\Support\Facades\DB;
use Symfony\Component\HttpKernel\Exception\HttpException;

final class RunTopicDiscovery implements ShouldQueue
{
    use Queueable;

    public function __construct(public string $id) {}

    public function handle(): void
    {
        $run = DB::table('topic_runs')->find($this->id);
        if (! $run || ! DB::table('topic_runs')->where('id', $run->id)->where('state', 'queued')->update(['state' => 'running', 'attempts' => DB::raw('attempts+1'), 'updated_at' => now()])) {
            return;
        }
        try {
            $brand = DB::table('brands')->where('workspace_id', $run->workspace_id)->find($run->brand_id) ?? abort(404);
            $summary = match ($run->kind) {
                'fetch' => Topics::fetch($brand, $run->source_id),
                'suggest' => Discovery::suggestions($brand, $run->language),
                'analytics' => Discovery::history($brand, $run->language),
            };
            $fields = ['state' => 'succeeded', 'result' => json_encode($summary, JSON_THROW_ON_ERROR)];
        } catch (HttpException $e) {
            $fields = ['state' => 'blocked', 'error' => Topics::text($e->getMessage() ?: 'Source unavailable.', 300)];
        } catch (\Throwable $error) {
            $fields = ['state' => 'failed', 'error' => 'Discovery failed. Check the source and try again.'];
            report($error);
        }
        DB::table('topic_runs')->where('id', $run->id)->where('state', 'running')->update($fields + ['updated_at' => now()]);
    }
}
