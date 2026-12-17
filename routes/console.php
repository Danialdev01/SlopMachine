<?php

use App\Jobs\ProduceCut;
use App\Jobs\References\AnalyzeClone;
use App\Services\Metrics;
use App\Services\Probe;
use App\Services\Research;
use App\Services\Workflow;
use Illuminate\Foundation\Inspiring;
use Illuminate\Support\Facades\Artisan;
use Illuminate\Support\Facades\Schedule;
use Illuminate\Support\Str;

Artisan::command('inspire', function () {
    $this->comment(Inspiring::quote());
})->purpose('Display an inspiring quote');

Artisan::command('studio:reconcile', function () {
    $rows = DB::table('drafts');
    $legacy = (clone $rows)->whereNull('workspace_id')->whereNull('brand_id');
    $this->table(['Total', 'Unclaimed', 'Legacy groups', 'Owned'], [[
        $rows->count(), $legacy->count(), $legacy->distinct()->count('studio_id'),
        $rows->whereNotNull('workspace_id')->whereNotNull('brand_id')->count(),
    ]]);
})->purpose('Count draft ownership without revealing private identifiers');

Schedule::call(function () {
    DB::table('draft_claims')->where('expires_at', '<=', now())->delete();
})->hourly();

Artisan::command('studio:probe {brand}', function () {
    $this->line(Probe::start($this->argument('brand')));
})->purpose('Queue a local checksum exercise for a single-owner brand');

Artisan::command('studio:sweep', function () {
    $this->info('Notifications dispatched '.Probe::sweep());
    $this->info('Workflow steps recovered '.Workflow::sweep());
    $this->info('Interrupted renders fenced '.ProduceCut::expireAbandoned());
    $this->info('Interrupted clone attempts recovered '.AnalyzeClone::recover());
})->purpose('Requeue pending or expired probes, workflow steps and clone attempts whose notification or lease was lost')->everyMinute();

Artisan::command('studio:expire-research', function () {
    DB::table('research_sources')->where('expires_on', '<=', today()->toDateString())->eachById(function ($source) {
        Research::remove($source);
    });
})->purpose('Purge expired private research files and observations')->hourly();

Artisan::command('studio:collect-metrics', function () {
    $summary = Metrics::collect(null, false, (string) Str::uuid());
    $deleted = Metrics::enforce();
    $this->info('Report requests '.$summary['requests'].', collected '.$summary['collected'].', coalesced '.$summary['coalesced']
        .', deferred '.$summary['deferred'].', waiting '.$summary['waiting'].', blocked '.$summary['blocked'].'. Expired reports deleted '.$deleted['reports'].'.');
})->purpose('Collect due publication metrics within quota and delete platform data past retention')->everyFifteenMinutes();

// App\Console\Commands\DispatchSchedules and ProduceOccurrences (PLAN2-25..28).
Schedule::command('studio:dispatch-schedules')->everyMinute()->withoutOverlapping();
Schedule::command('studio:produce-occurrences')->everyMinute()->withoutOverlapping();
