<?php

namespace Tests\Feature;

use App\Jobs\RunProbe;
use App\Providers\FakeMedia\FakeProvider;
use App\Providers\FakeMedia\Provider;
use App\Services\OwnerProvisioner;
use App\Services\Probe;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Queue;
use Tests\TestCase;

final class ProbeTest extends TestCase
{
    use RefreshDatabase;

    private function start(): string
    {
        Queue::fake();
        OwnerProvisioner::create('Private', 'test@example.test', 'fixture-password');

        return Probe::start(DB::table('brands')->sole()->id);
    }

    public function test_lost_notification_and_stale_completion(): void
    {
        $this->assertInstanceOf(FakeProvider::class, app(Provider::class)->inner);
        $id = $this->start();
        $this->assertSame(1, Probe::sweep());
        Queue::assertPushed(RunProbe::class);
        $this->assertSame(1, Probe::claim($id));
        $this->assertNull(Probe::claim($id));
        $this->travel(31)->seconds();
        $digest = hash('sha256', 'probe.v1/'.$id);
        $this->assertFalse(Probe::complete($id, 1, $digest));
        $this->assertSame(2, Probe::claim($id));
        $this->assertFalse(Probe::complete($id, 1, $digest));
        $this->assertFalse(Probe::complete($id, 2, 'invalid'));
        $this->assertTrue(Probe::complete($id, 2, $digest));
        $this->assertFalse(Probe::complete($id, 2, $digest));
        $this->assertSame(0, Probe::sweep());
        $this->assertDatabaseCount('studio_events', 1);
    }

    public function test_revoked_access_blocks_result_and_retry(): void
    {
        $id = $this->start();
        Probe::claim($id);
        DB::table('workspace_members')->delete();
        $this->assertFalse(Probe::complete($id, 1, hash('sha256', 'probe.v1/'.$id)));
        $this->travel(31)->seconds();
        $this->assertNull(Probe::claim($id));
        $this->assertDatabaseHas('workflow_probes', ['state' => 'blocked', 'digest' => null]);
    }

    public function test_retry_limit(): void
    {
        $id = $this->start();
        foreach ([1, 2, 3] as $attempt) {
            $this->assertSame($attempt, Probe::claim($id));
            $this->travel(31)->seconds();
        }
        $this->assertNull(Probe::claim($id));
        $this->assertDatabaseHas('workflow_probes', ['state' => 'blocked', 'generation' => 3]);
    }
}
