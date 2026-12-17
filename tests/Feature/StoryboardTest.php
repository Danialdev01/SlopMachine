<?php

namespace Tests\Feature;

use App\Services\OwnerProvisioner;
use App\Services\Projects;
use App\Services\Storyboards;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Illuminate\Validation\ValidationException;
use Symfony\Component\HttpKernel\Exception\HttpException;
use Tests\TestCase;

final class StoryboardTest extends TestCase
{
    use RefreshDatabase;

    private object $brand;

    private string $project;

    protected function setUp(): void
    {
        parent::setUp();
        $this->actingAs(OwnerProvisioner::create('Owner', 'owner@example.test', 'fixture-password'));
        $this->post('/drafts', ['title' => 'Oyen', 'format' => 'AI Pet Comedy', 'platform' => 'TikTok'])->assertRedirect();
        $this->brand = DB::table('brands')->sole();
        $this->project = Projects::promote($this->brand, DB::table('drafts')->sole()->id, 1, 0, 'no_dialogue')['project_id'];
    }

    private function scenes(): array
    {
        $scenes = [];
        $start = 0;
        foreach ([2000 => 'Flip', 5000 => 'Order', 8000 => 'Stare', 10000 => 'Return menu', 12000 => 'Loop'] as $end => $action) {
            $scenes[] = ['start_ms' => $start, 'end_ms' => $end, 'action' => $action, 'camera' => 'Wide', 'lighting' => 'Warm', 'sound' => 'Sizzle',
                'character_version' => 'oyen.v1', 'constraints' => ['Green apron'], 'transition' => 'cut', 'overlap_ms' => 0];
            $start = $end;
        }

        return $scenes;
    }

    public function test_cuts_and_dissolves_preserve_order_and_revisions(): void
    {
        $scenes = $this->scenes();
        $id = Storyboards::save($this->brand, $this->project, 1, 0, $scenes);
        $scenes[1] = [...$scenes[1], 'start_ms' => 1800, 'transition' => 'dissolve', 'overlap_ms' => 200];
        Storyboards::save($this->brand, $this->project, 1, 1, $scenes);
        $board = Storyboards::read($this->brand, $this->project);
        $this->assertSame(2, $board->revision);
        $this->assertSame([1, 2, 3, 4, 5], array_column($board->scenes, 'position'));
        foreach ($scenes as $i => $scene) {
            foreach ($scene as $key => $value) {
                $this->assertSame($value, $board->scenes[$i]->$key);
            }
            $this->assertNull($board->scenes[$i]->selected_take_id);
        }
        $original = Storyboards::read($this->brand, $this->project, 1);
        $this->assertSame($id, $original->id);
        $this->assertSame(2000, $original->scenes[1]->start_ms);
    }

    public function test_invalid_timing_metadata_and_forged_selections_write_nothing(): void
    {
        foreach ([
            [0 => ['start_ms' => 1]], [1 => ['start_ms' => 1999]], [1 => ['start_ms' => 2001]], [1 => ['end_ms' => 2000]],
            [4 => ['end_ms' => 11999]], [4 => ['end_ms' => 12001]], [2 => ['start_ms' => 5000.0]],
            [1 => ['transition' => 'dissolve']], [1 => ['start_ms' => 1800, 'transition' => 'dissolve', 'overlap_ms' => 100]],
            [1 => ['start_ms' => 1800, 'transition' => 'dissolve', 'overlap_ms' => 200], 2 => ['start_ms' => 1900, 'transition' => 'dissolve', 'overlap_ms' => 3100]],
            [2 => ['constraints' => []]], [3 => ['camera' => '']], [0 => ['selected_take_id' => (string) Str::uuid()]],
        ] as $changes) {
            $scenes = $this->scenes();
            foreach ($changes as $i => $values) {
                $scenes[$i] = [...$scenes[$i], ...$values];
            }
            try {
                Storyboards::save($this->brand, $this->project, 1, 0, $scenes);
                $this->fail(json_encode($changes));
            } catch (ValidationException $e) {
                $this->assertNotEmpty($e->errors());
            }
        }
        $this->assertDatabaseCount('storyboards', 0);
        $this->assertDatabaseCount('scenes', 0);
    }

    public function test_project_scope_and_revision_fences(): void
    {
        Storyboards::save($this->brand, $this->project, 1, 0, $this->scenes());
        $foreign = clone $this->brand;
        $foreign->id = (string) Str::uuid();
        foreach ([
            [404, fn () => Storyboards::read($foreign, $this->project)],
            [404, fn () => Storyboards::save($foreign, $this->project, 1, 1, $this->scenes())],
            [409, fn () => Storyboards::save($this->brand, $this->project, 1, 0, $this->scenes())],
            [409, fn () => Storyboards::save($this->brand, $this->project, 2, 1, $this->scenes())],
        ] as [$code,$work]) {
            try {
                $work();
                $this->fail('Expected rejection');
            } catch (HttpException $e) {
                $this->assertSame($code, $e->getStatusCode());
            }
        }
        $this->assertDatabaseCount('storyboards', 1);
    }
}
