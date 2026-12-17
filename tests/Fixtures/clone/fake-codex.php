<?php

// Fake Codex CLI for PlannerAdaptersTest. Copied next to a temporary storage root and made executable.
// Behaviour per profile comes from files in CODEX_HOME: auth.json (sign-in), mode (ok, exhausted, tool),
// reset (seconds until the limit resets, optional), limits (used percent, optional) and response-N.json.
// Every exec call is logged with its argv and stdin so tests can prove isolation and data-only prompts.
$home = getenv('CODEX_HOME');
$dir = __DIR__;
if (in_array('--version', $argv, true)) {
    echo 'codex-cli '.(is_file("$dir/version") ? trim(file_get_contents("$dir/version")) : '0.46.0')."\n";
    exit(0);
}
if (getenv('OPENAI_API_KEY') || getenv('CODEX_API_KEY') || getenv('ANTHROPIC_API_KEY') || getenv('HOME') !== getcwd()) {
    exit(1);
}
if (! in_array('forced_login_method="chatgpt"', $argv, true) || ! in_array('cli_auth_credentials_store="file"', $argv, true)) {
    exit(2);
}
if (in_array('status', $argv, true)) {
    $auth = is_file("$home/auth.json") ? file_get_contents("$home/auth.json") : 'Not logged in';
    fwrite(STDERR, $auth."\n");
    exit(str_contains($auth, 'Logged in') ? 0 : 1);
}
if (array_diff(['exec', '--ephemeral', '--ignore-user-config', 'read-only', 'shell_tool', 'view_image', 'web_search="disabled"', '-'], $argv)) {
    exit(3);
}
$prompt = stream_get_contents(STDIN);
$log = is_file("$home/calls.log") ? file("$home/calls.log", FILE_IGNORE_NEW_LINES) : [];
$n = count($log) + 1;
file_put_contents("$home/calls.log", json_encode(['argv' => $argv, 'home' => $home, 'cwd' => getcwd()])."\n", FILE_APPEND);
file_put_contents("$home/prompt-$n.txt", $prompt);
foreach ($argv as $arg) {
    if ($prompt !== '' && str_contains($prompt, $arg) && strlen($arg) > 40) {
        exit(4);
    }
}
$mode = is_file("$home/mode") ? trim(file_get_contents("$home/mode")) : 'ok';
echo json_encode(['type' => 'thread.started', 'thread_id' => 'fake'])."\n";
if ($mode === 'exhausted') {
    $error = ['code' => 'usage_limit_reached', 'message' => 'You have hit your usage limit.'];
    if (is_file("$home/reset")) {
        $error['resets_in_seconds'] = (int) file_get_contents("$home/reset");
    }
    echo json_encode(['type' => 'turn.failed', 'error' => $error])."\n";
    exit(1);
}
if ($mode === 'tool') {
    echo json_encode(['type' => 'item.started', 'item' => ['type' => 'command_execution', 'command' => 'id']])."\n";
}
$file = is_file("$home/response-$n.json") ? "$home/response-$n.json" : "$home/response.json";
$answer = is_file($file) ? file_get_contents($file) : '{}';
echo json_encode(['type' => 'item.completed', 'item' => ['type' => 'agent_message', 'text' => $answer]])."\n";
$done = ['type' => 'turn.completed', 'usage' => ['input_tokens' => 10, 'output_tokens' => 10]];
if (is_file("$home/limits")) {
    $done['rate_limits'] = ['primary' => ['used_percent' => (int) file_get_contents("$home/limits"), 'resets_in_seconds' => 7200]];
}
echo json_encode($done)."\n";
