from concurrent.futures import ThreadPoolExecutor

import pytest

import studio
from fakes import ID, OTHER, World


@pytest.fixture
def world(tmp_path):
    return World(tmp_path)


def fail(world, index, error="boom", **more):
    world.backend.results[str(index)] = {"ok": False, "seconds": 10.0, "error": error, **more}


def test_split_covers_every_frame_once():
    for count in (1, 4, 10, 100):
        ranges = studio.split(139, count)
        assert [f for a, b in ranges for f in range(a, b)] == list(range(139)) and len(ranges) == count


def test_whole_render(world):
    first = world.begin()
    assert (first["state"], first["hardware"], first["frames"], first["totalFrames"], first["seconds"]) == ("queued", "cpu", 0, 139, 0)
    assert len(first["parts"]) == 10 and world.backend.calls == [str(i) for i in range(10)]
    world.note(0, frames=3)
    world.now += 60
    running = world.status()
    assert (running["state"], running["frames"], running["seconds"]) == ("running", 3, 60)
    assert [p["state"] for p in running["parts"][:2]] == ["running", "queued"]
    world.finish_parts()
    joining = world.status()
    assert (joining["state"], joining["frames"], joining["seconds"]) == ("joining", 139, 1000)
    world.finish_last()
    done = world.status()
    assert (done["state"], done["seconds"], done["sizeBytes"], done["sha256"], done["error"]) == ("done", 1005, 4, "ab", None)
    assert world.studio.file("render", ID, "video.mp4") == b"film"


def test_a_graphics_card_draws_everything_when_there_is_one(tmp_path):
    for quality in studio.QUALITIES:
        assert World(tmp_path / quality, gpu=True).begin(quality=quality)["hardware"] == "T4"
        assert World(tmp_path / f"{quality}-cpu").begin(quality=quality)["hardware"] == "cpu"


def test_limits_grow_with_the_work_but_never_pass_a_day(world):
    assert studio.draw_limit("preview", "cpu", 10) < studio.draw_limit("balanced", "cpu", 10) < studio.draw_limit("final", "cpu", 10)
    with pytest.raises(studio.Unavailable, match="more parts"):
        world.begin(quality="final", parts=1)
    assert not world.backend.calls


def test_repeating_an_id_never_spawns_again(world):
    with ThreadPoolExecutor(8) as pool:
        list(pool.map(lambda _: world.another().submit("render", world.body()), range(8)))
    assert len(world.backend.calls) == 10
    world.finish_parts()
    world.status()
    world.finish_last()
    assert world.begin()["state"] == "done"
    world.store.data.clear()  # Modal drops unused entries after a week
    assert world.begin()["state"] == "done" and len(world.backend.calls) == 11


def test_same_id_with_other_body_conflicts(world):
    world.begin()
    with pytest.raises(studio.Conflict):
        world.begin(quality="final", parts=50)


def test_the_last_step_starts_once_with_simultaneous_polls(world):
    world.begin()
    world.finish_parts()
    with ThreadPoolExecutor(16) as pool:
        states = {s["state"] for s in pool.map(lambda _: world.another().status("render", ID), range(32))}
    assert states == {"joining"} and world.backend.calls.count("last") == 1


# --- second attempts

def test_only_the_failed_part_is_repeated_and_both_attempts_count(world):
    world.begin()
    world.finish_parts()
    fail(world, 2, "The container stopped early")
    with ThreadPoolExecutor(8) as pool:
        states = {s["state"] for s in pool.map(lambda _: world.another().status("render", ID), range(16))}
    assert states == {"running"} and world.backend.calls[10:] == ["2+1"] and not world.backend.cancelled
    world.note(2, frames=5, attempt=1)
    world.now += 30
    part = world.status()["parts"][2]
    assert (part["state"], part["frames"], part["seconds"]) == ("running", 5, 40)
    world.backend.results["2+1"] = {"ok": True, "seconds": 90.0}
    joining = world.status()
    assert (joining["state"], joining["seconds"]) == ("joining", 9 * 100 + 10 + 90)


def test_a_part_that_fails_twice_ends_the_render(world):
    world.begin()
    fail(world, 2)
    world.status()
    fail(world, "2+1", "again")
    failed = world.status()
    assert (failed["state"], failed["error"]) == ("failed", "Part 3 failed twice: again")
    assert failed["parts"][2]["seconds"] == 20 and world.backend.calls[10:] == ["2+1"]
    assert "2+1" not in world.backend.cancelled and len(world.backend.cancelled) == 9


def test_a_mistake_in_the_scene_is_not_repeated(world):
    world.begin()
    world.note(3)
    world.now += 30
    world.backend.results["0"] = {"ok": True, "seconds": 20}
    fail(world, 2, "Page errors: HTTP 404 /x.js", wrong=True)
    failed = world.status()
    assert (failed["state"], failed["error"], failed["seconds"]) == ("failed", "Part 3 failed: Page errors: HTTP 404 /x.js", 60)
    assert [p["state"] for p in failed["parts"][:4]] == ["done", "cancelled", "failed", "cancelled"]
    assert sorted(world.backend.cancelled) == ["1"] + [str(i) for i in range(3, 10)] and len(world.backend.calls) == 10
    world.now += 500
    assert world.status() == failed


def test_few_parts_may_be_repeated(world):
    world.begin(parts=20)
    assert studio.redo_limit(20) == 2
    for i in range(3):
        fail(world, i)
    failed = world.status()
    assert failed["state"] == "failed" and "Too many parts failed" in failed["error"]
    assert world.backend.calls[20:] == ["0+1", "1+1"] and {"0+1", "1+1"} <= set(world.backend.cancelled)


def test_cancel_reaches_a_second_attempt(world):
    world.begin()
    fail(world, 0)
    world.status()
    world.studio.cancel("render", ID)
    assert "0+1" in world.backend.cancelled


def test_an_interrupted_second_attempt_fails(world):
    world.begin()
    fail(world, 0)
    world.backend.on_spawn = die
    with pytest.raises(Killed):
        world.status()
    assert world.status()["state"] in ("queued", "running")
    world.now += 121
    assert world.status()["state"] == "failed" and len(world.backend.calls) == 10


# --- cancelling, limits and crashes

def test_last_step_failure_fails_the_render(world):
    world.begin()
    world.finish_parts()
    world.status()
    fail(world, "last", "wrong size")
    assert world.status()["error"] == "The last step failed: wrong size"


def test_cancel_is_repeatable(world):
    world.begin()
    world.note(0, frames=2)
    world.backend.results["1"] = {"ok": True, "seconds": 40}
    world.now += 50
    cancelled = world.studio.cancel("render", ID)
    assert (cancelled["state"], cancelled["error"], cancelled["seconds"], cancelled["frames"]) == ("cancelled", None, 90, 16)
    assert len(world.backend.cancelled) == 9
    world.now += 50
    assert world.studio.cancel("render", ID) == cancelled == world.status()
    with pytest.raises(studio.Conflict):
        world.studio.file("render", ID, "video.mp4")
    with pytest.raises(studio.Unknown):
        world.studio.cancel("render", OTHER)


def test_cancel_stops_the_last_step(world):
    world.begin()
    world.finish_parts()
    world.status()
    world.studio.cancel("render", ID)
    assert "last" in world.backend.cancelled


def test_cancel_after_done_changes_nothing(world):
    world.begin()
    world.finish_parts()
    world.status()
    world.finish_last()
    world.status()
    assert world.studio.cancel("render", ID)["state"] == "done" and not world.backend.cancelled


def test_cancel_while_starting_leaves_nothing_running(world):
    world.backend.on_spawn = lambda name: name == "4" and world.another().cancel("render", ID)
    assert world.begin()["state"] == "cancelled"
    assert len(world.backend.calls) == 5 and set(world.backend.cancelled) == set("01234")


def test_cancel_while_the_last_step_starts(world):
    world.begin()
    world.finish_parts()
    world.backend.on_spawn = lambda name: world.another().cancel("render", ID)
    assert world.status()["state"] == "cancelled" and "last" in world.backend.cancelled


def test_queue_timeout(world):
    world.begin()
    limit = studio.QUEUE_SECONDS + studio.draw_limit("preview", "cpu", 14)
    world.now += limit - 1
    assert world.status()["state"] == "queued"
    world.now += 2
    failed = world.status()
    assert (failed["state"], failed["error"], failed["seconds"]) == ("failed", "Modal had no free machine", 0)
    assert len(world.backend.cancelled) == 10


def test_an_overall_limit_once_a_part_runs(world):
    world.begin()
    world.note(5)
    longest = studio.draw_limit("preview", "cpu", 14)
    world.now += studio.QUEUE_SECONDS + longest + 10
    assert world.status()["state"] == "running"
    world.now += 2 * longest + 900
    assert world.status()["error"] == "The work took too long"


class Killed(BaseException):
    """The web container disappears."""


def die(name):
    raise Killed


def test_interrupted_spawn_fails_after_two_minutes(world):
    world.backend.on_spawn = lambda name: name == "3" and die(name)
    with pytest.raises(Killed):
        world.begin()
    world.now += 119
    assert world.begin()["state"] == "queued"
    world.now += 2
    failed = world.begin()
    assert (failed["state"], failed["error"]) == ("failed", "Starting the work was interrupted")
    assert sorted(world.backend.cancelled) == ["0", "1", "2"] and len(world.backend.calls) == 3


def test_spawn_error_fails_at_once(world):
    def refuse(name):
        if name == "2":
            raise RuntimeError("budget reached")
    world.backend.on_spawn = refuse
    assert world.begin()["error"] == "Modal could not start the work"
    assert set(world.backend.cancelled) == {"0", "1"}


def test_interrupted_last_step_fails(world):
    world.begin()
    world.finish_parts()
    world.backend.on_spawn = die
    with pytest.raises(Killed):
        world.status()
    assert world.status()["state"] == "joining"
    world.now += 121
    assert world.status()["error"] == "The last step was interrupted" and "last" not in world.backend.calls


def test_a_crash_counts_until_its_last_sign_of_life(world):
    world.begin()
    world.note(0)
    world.now += 500
    world.backend.results["0"] = {"ok": False, "error": "The container stopped early"}
    studio.write_json(world.folder / ID / studio.note_name(0, 0), {"started": world.now - 500, "at": world.now - 420, "spent": 20})
    assert world.status()["parts"][0]["seconds"] == 100


# --- jobs

def job(kind, bundle=None, id=ID, **input):
    return {"id": id, "kind": kind, "bundle": bundle, "input": input}


def test_a_job_with_one_task(world):
    body = job("voice", world.add_bundle(), lines=[{"id": "a", "text": "Hi"}], pauses=[], wordsPerMinute=240)
    first = world.studio.submit("job", body)
    assert first == {"id": ID, "state": "queued", "hardware": "small", "seconds": 0, "error": None, "kind": "voice", "result": None, "files": []}
    (world.folder / "jobs" / ID / "vo.wav").write_bytes(b"sound")
    world.backend.results["0"] = {"ok": True, "seconds": 7.5, "result": {"duration": 3}, "files": [{"name": "vo.wav", "sizeBytes": 5, "sha256": "ab"}]}
    done = world.studio.status("job", ID)
    assert (done["state"], done["seconds"], done["result"], done["files"][0]["name"]) == ("done", 7.5, {"duration": 3}, "vo.wav")
    assert world.studio.file("job", ID, "vo.wav") == b"sound" and world.backend.calls == ["0"]
    for name in ("status.json", "../../bundles", "task-0-0.json"):
        with pytest.raises(studio.Unknown):
            world.studio.file("job", ID, name)
    assert world.studio.submit("job", body) == done
    with pytest.raises(studio.Conflict):
        world.studio.submit("job", {**body, "kind": "mix"})


def test_stills_are_spread_over_containers_with_a_separate_check(world):
    body = job("stills", world.add_bundle(), times=[0.5, 1, 2, 3, 4], quality="preview", checks=True)
    assert world.studio.submit("job", body)["hardware"] == "cpu"
    tasks = world.store.data[f"request:job:{ID}"]["tasks"]
    assert [t.get("stills") for t in tasks] == [[(0, 0.5), (1, 1)], [(2, 2), (3, 3)], [(4, 4)], None] and tasks[3]["checks"]
    for i in range(4):
        world.backend.results[str(i)] = {"ok": True, "seconds": 100}
    assert world.studio.status("job", ID)["state"] == "running" and world.backend.calls[-1] == "last"
    world.backend.results["last"] = {"ok": True, "seconds": 3, "result": {"checks": []}, "files": []}
    done = world.studio.status("job", ID)
    assert (done["state"], done["seconds"]) == ("done", 403)


def test_work_needs_its_inputs(world):
    with pytest.raises(studio.Unavailable, match="bundle"):
        world.studio.submit("job", job("mix", "0" * 64, duration=3))
    with pytest.raises(studio.Unavailable, match="picture"):
        world.studio.submit("job", job("finish", id=OTHER, render=ID, mix=ID, thumbnailTime=0))
    assert not world.backend.calls and not world.store.data


def test_a_render_and_a_job_may_share_an_id(world):
    world.begin()
    world.studio.submit("job", job("mix", world.add_bundle(), duration=3))
    assert world.studio.cancel("job", ID)["state"] == "cancelled" and world.status()["state"] == "queued"


# --- upkeep

def test_clean_removes_only_old_files(world):
    world.begin()
    world.finish_parts()
    world.status()
    world.finish_last()
    world.status()
    world.studio.submit("job", job("mix", world.add_bundle(), duration=3))
    (world.folder / "jobs" / ID / "mix.wav").write_bytes(b"x")
    for path in (world.folder / "bundles").iterdir():
        world.studio.keep_bundle(path.name[:64], None)
    (world.folder / "keep-me").mkdir()
    world.now += studio.KEEP_SECONDS - 1
    assert world.studio.clean() == 0
    world.now += 2
    assert world.studio.clean() == 3
    assert [p.name for p in (world.folder / ID).iterdir()] == ["status.json"] == [p.name for p in (world.folder / "jobs" / ID).iterdir()]
    assert world.begin()["state"] == "done" and world.studio.file("render", ID, "video.mp4") is None


def test_unreadable_volume_does_not_break_status(world):
    world.begin()

    def broken():
        raise RuntimeError("there are open files")
    world.backend.refresh = broken
    assert world.status()["state"] == "queued"
