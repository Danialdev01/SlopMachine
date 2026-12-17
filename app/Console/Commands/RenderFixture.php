<?php

namespace App\Console\Commands;

use App\Services\FixtureRenderer;
use Illuminate\Console\Command;

class RenderFixture extends Command
{
    protected $signature = 'studio:render-fixture {--captions}';

    protected $description = 'Render and fully decode a private Oyen HTML canvas fixture';

    public function handle(): int
    {
        $this->info(FixtureRenderer::render((bool) $this->option('captions')));

        return self::SUCCESS;
    }
}
