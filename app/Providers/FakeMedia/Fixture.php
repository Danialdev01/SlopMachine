<?php

namespace App\Providers\FakeMedia;

enum Fixture
{
    case Success;
    case InvalidJson;
    case Refusal;
    case TimeoutAfterAcceptance;
    case DelayedCallback;
    case ChargedFailure;
    // Storyboard leaves a gap on the first pass and is corrected by one repair.
    case TimelineGap;
    // Creative director output claims a tool and a permission it was never given.
    case InventedTool;
    // Scriptwriter returns the same hook twice.
    case DuplicateHooks;
}
