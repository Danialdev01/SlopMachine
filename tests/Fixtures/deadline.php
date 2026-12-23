<?php

$shot = fn ($i) => ['beat' => "Beat $i", 'line' => "The locksmith stops at tooth number $i.", 'direction' => 'amused', 'visual' => 'A key', 'set' => 'workshop', 'time' => 'day', 'light' => 'lamp',
    'camera' => ['framing' => 'medium', 'move' => 'push_in', 'focus' => 'hero'], 'actors' => [['id' => 'hero', 'at' => [0, 0], 'facing' => 'right', 'mood' => 'smug', 'action' => 'work', 'held' => 'none']],
    'props' => [['kind' => 'table', 'at' => [1, -1]], ['kind' => 'spaceship', 'at' => [0, 0]]], 'effect' => 'none', 'sound' => ''];

$plan = ['schema' => 'film.v1', 'title' => 'The spare key', 'titles' => ['A', 'B', 'C'], 'story' => 'method', 'idea' => ['summary' => 'A key', 'facts' => [['text' => 'Keys have teeth', 'source' => 'javascript:alert(1)']]],
    'hooks' => array_fill(0, 3, ['formula' => 'stakes', 'text' => 'This key is missing a tooth.']), 'hook' => 0, 'caption' => 'Keys.', 'hashtags' => ['keys', '#lock smith'],
    'cast' => [['id' => 'hero', 'name' => 'Lock', 'outfit' => 'apron']], 'objects' => [], 'shots' => array_map($shot, range(1, 6))];
$sets = [['room', 'night', 'screen'], ['room', 'night', 'window'], ['city', 'night', 'moon'], ['room', 'night', 'lamp'], ['city', 'overcast', 'sun'], ['workshop', 'day', 'window']];
$order = [0, 1, 2, 3, 2, 0, 0, 0, 4, 4, 4, 5, 2, 3, 0, 0];
$plan['cast'][] = ['id' => 'kid', 'name' => 'Kid', 'outfit' => 'plain'];
$plan['objects'] = [
    ['id' => 'handset', 'name' => 'Handset', 'parts' => [['shape' => 'box', 'size' => [0.07, 0.02, 0.15], 'at' => [0, 0.01, 0], 'turn' => [0, 0, 0], 'color' => '#222222', 'material' => 'glass']]],
    ['id' => 'bowl', 'name' => 'Enamel bowl', 'parts' => [['shape' => 'cylinder', 'size' => [0.14, 0.04, 0.14], 'at' => [0, 0.02, 0], 'turn' => [0, 0, 0], 'color' => '#DFDECD', 'material' => 'metal']]],
];
$plan['shots'] = array_map(function ($n, $i) use ($sets, $plan) {
    [$set, $time, $light] = $sets[$n];
    $shot = $plan['shots'][0];
    $shot['line'] = "Line number $i of the long film.";
    $shot['set'] = $set;
    $shot['time'] = $time;
    $shot['light'] = $light;
    $shot['actors'][0]['id'] = $i % 2 ? 'kid' : 'hero';
    $shot['props'] = [['kind' => $i % 3 ? 'handset' : 'bowl', 'at' => [0, 0]]];

    return $shot;
}, $order, array_keys($order));

return $plan;
