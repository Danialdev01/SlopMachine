<?php

namespace App\Services;

/**
 * Output envelope validation shared by generated role outputs, the assembled
 * brief and owner-imported briefs (docs/04-ai/output-contracts.md). Every
 * failure returns the documented error shape: code, field, expected, actual
 * and retry. Only structural errors may use the role's single repair.
 */
final class Contracts
{
    public const MAX_BYTES = 65536;

    /** Fields the model may supply for a role output. Laravel supplies everything else. */
    private const ROLE_OUTPUT = ['source_ids', 'payload'];

    private const ENVELOPE = ['schema', 'workspace', 'project', 'run', 'step', 'attempt', 'role', 'versions',
        'status', 'source_ids', 'payload', 'usage', 'error'];

    /** Fields a model might invent to claim capabilities. Never repairable. */
    private const AUTHORITY = ['tools', 'tool_calls', 'permissions', 'grants', 'scopes', 'credentials', 'actions'];

    private const PAYLOAD = [
        'concept.v1' => ['premise'],
        'script.v1' => ['hooks', 'ending'],
        'storyboard.v1' => ['duration_ms', 'shots'],
        'brief.v1' => ['premise', 'hooks', 'ending', 'duration_ms', 'shots'],
    ];

    public static function error(string $code, string $field, mixed $expected = null, mixed $actual = null, string $retry = 'repair_once'): array
    {
        return ['code' => $code, 'field' => $field, 'expected' => $expected, 'actual' => $actual, 'retry' => $retry];
    }

    /** @return array{0:?array,1:?array} decoded object or error */
    public static function decode(string $json): array
    {
        if (strlen($json) > self::MAX_BYTES) {
            return [null, self::error('TOO_LARGE', '$', self::MAX_BYTES, strlen($json), 'none')];
        }
        try {
            $data = json_decode($json, true, 16, JSON_THROW_ON_ERROR);
        } catch (\JsonException) {
            return [null, self::error('INVALID_JSON', '$')];
        }
        if (! is_array($data) || array_is_list($data)) {
            return [null, self::error('NOT_OBJECT', '$', 'object')];
        }

        return [$data, null];
    }

    /**
     * Validate one role's raw output and wrap it in the envelope.
     *
     * @param  array  $identity  schema, workspace, project, run, step, attempt, role, versions, usage
     * @return array{0:?array,1:?array} envelope or error
     */
    public static function role(string $output, array $identity, array $allowedSources, int $durationMs): array
    {
        [$data, $error] = self::decode($output);
        if ($error) {
            return [null, $error];
        }
        if ($error = self::fields($data, self::ROLE_OUTPUT, self::ROLE_OUTPUT, '')) {
            return [null, $error];
        }
        if ($error = self::sources($data['source_ids'], $allowedSources)) {
            return [null, $error];
        }
        if ($error = self::payload($identity['schema'], $data['payload'], $durationMs)) {
            return [null, $error];
        }

        return [[...$identity, 'status' => 'succeeded', 'source_ids' => array_values($data['source_ids']),
            'payload' => $data['payload'], 'error' => null], null];
    }

    /**
     * Validate a complete brief.v1 envelope, generated or pasted by the owner.
     * Identity fields are supplied by the server. A pasted document may omit
     * them, and any it includes must match exactly.
     *
     * @return array{0:?array,1:?array} envelope or error
     */
    public static function brief(array|string $document, array $identity, array $allowedSources, int $durationMs): array
    {
        if (is_string($document)) {
            [$document, $error] = self::decode($document);
            if ($error) {
                return [null, $error];
            }
        }
        if ($error = self::fields($document, self::ENVELOPE, ['schema', 'source_ids', 'payload'], '')) {
            return [null, $error];
        }
        if ($document['schema'] !== 'brief.v1') {
            return [null, self::error('SCHEMA_MISMATCH', 'schema', 'brief.v1', $document['schema'], 'none')];
        }
        foreach (['workspace', 'project', 'run', 'step', 'attempt', 'role', 'versions', 'usage'] as $field) {
            if (array_key_exists($field, $document) && $document[$field] !== $identity[$field]) {
                return [null, self::error('BINDING_MISMATCH', $field, $identity[$field], $document[$field], 'none')];
            }
        }
        if (($document['status'] ?? 'succeeded') !== 'succeeded') {
            return [null, self::error('UNKNOWN_ENUM', 'status', 'succeeded', $document['status'], 'none')];
        }
        if (($document['error'] ?? null) !== null) {
            return [null, self::error('UNEXPECTED_ERROR', 'error', null, 'object', 'none')];
        }
        if ($error = self::sources($document['source_ids'], $allowedSources)) {
            return [null, $error];
        }
        if ($error = self::payload('brief.v1', $document['payload'], $durationMs)) {
            return [null, $error];
        }

        return [[...$identity, 'schema' => 'brief.v1', 'status' => 'succeeded', 'source_ids' => $document['source_ids'],
            'payload' => $document['payload'], 'error' => null], null];
    }

    private static function fields(mixed $value, array $allowed, array $required, string $path): ?array
    {
        $at = fn ($key) => $path === '' ? $key : "$path.$key";
        if (! is_array($value) || ($value !== [] && array_is_list($value))) {
            return self::error('NOT_OBJECT', $path === '' ? '$' : $path, 'object');
        }
        foreach (array_keys($value) as $key) {
            if (in_array($key, self::AUTHORITY, true)) {
                return self::error('INVENTED_AUTHORITY', $at($key), null, $key, 'none');
            }
            if (! in_array($key, $allowed, true)) {
                return self::error('UNDOCUMENTED_FIELD', $at((string) $key), null, $key);
            }
        }
        foreach ($required as $key) {
            if (! array_key_exists($key, $value)) {
                return self::error('MISSING_FIELD', $at($key));
            }
        }

        return null;
    }

    private static function sources(mixed $ids, array $allowed): ?array
    {
        if (! is_array($ids) || ! array_is_list($ids) || $ids === []) {
            return self::error('MISSING_PROVENANCE', 'source_ids', 'non-empty list');
        }
        foreach ($ids as $i => $id) {
            if (! is_string($id) || ! in_array($id, $allowed, true)) {
                return self::error('SOURCE_OUT_OF_SCOPE', "source_ids[$i]", 'authorized input', is_string($id) ? $id : gettype($id), 'none');
            }
        }
        if (count(array_unique($ids)) !== count($ids)) {
            return self::error('DUPLICATE_SOURCE', 'source_ids');
        }

        return null;
    }

    private static function payload(string $schema, mixed $payload, int $durationMs): ?array
    {
        if ($error = self::fields($payload, self::PAYLOAD[$schema], self::PAYLOAD[$schema], 'payload')) {
            return $error;
        }
        if (in_array('premise', self::PAYLOAD[$schema], true) && ($error = self::premise($payload['premise']))) {
            return $error;
        }
        if (in_array('hooks', self::PAYLOAD[$schema], true) && ($error = self::hooks($payload['hooks'], $payload['ending']))) {
            return $error;
        }
        if (in_array('shots', self::PAYLOAD[$schema], true) && ($error = self::timeline($payload['duration_ms'], $payload['shots'], $durationMs))) {
            return $error;
        }

        return null;
    }

    private static function text(mixed $value, string $field, int $max = 300): ?array
    {
        if (! is_string($value) || trim($value) === '' || mb_strlen($value) > $max) {
            return self::error('INVALID_TEXT', $field, "1–$max characters");
        }

        return null;
    }

    private static function id(mixed $value, string $field): ?array
    {
        return is_string($value) && preg_match('/^[a-z0-9_-]{1,20}$/D', $value) ? null : self::error('INVALID_ID', $field);
    }

    private static function premise(mixed $premise): ?array
    {
        if ($error = self::fields($premise, ['options', 'selected'], ['options', 'selected'], 'payload.premise')) {
            return $error;
        }
        $options = $premise['options'];
        if (! is_array($options) || ! array_is_list($options) || count($options) < 1 || count($options) > 3) {
            return self::error('INVALID_COUNT', 'payload.premise.options', '1–3', is_array($options) ? count($options) : null);
        }
        $ids = [];
        foreach ($options as $i => $option) {
            $at = "payload.premise.options[$i]";
            if ($error = self::fields($option, ['id', 'premise', 'conflict', 'payoff'], ['id', 'premise', 'conflict', 'payoff'], $at)) {
                return $error;
            }
            foreach (['premise', 'conflict', 'payoff'] as $key) {
                if ($error = self::text($option[$key], "$at.$key")) {
                    return $error;
                }
            }
            if ($error = self::id($option['id'], "$at.id")) {
                return $error;
            }
            $ids[] = $option['id'];
        }
        if (count(array_unique($ids)) !== count($ids)) {
            return self::error('DUPLICATE_ID', 'payload.premise.options');
        }
        if (! in_array($premise['selected'], $ids, true)) {
            return self::error('UNSELECTED_PREMISE', 'payload.premise.selected', 'one of '.implode(', ', $ids), $premise['selected']);
        }

        return null;
    }

    private static function hooks(mixed $hooks, mixed $ending): ?array
    {
        if (! is_array($hooks) || ! array_is_list($hooks) || count($hooks) !== 3) {
            return self::error('INVALID_COUNT', 'payload.hooks', 3, is_array($hooks) ? count($hooks) : null);
        }
        $ids = $texts = [];
        foreach ($hooks as $i => $hook) {
            $at = "payload.hooks[$i]";
            if ($error = self::fields($hook, ['id', 'text', 'duration_ms'], ['id', 'text', 'duration_ms'], $at)) {
                return $error;
            }
            if ($error = self::id($hook['id'], "$at.id") ?? self::text($hook['text'], "$at.text", 200)) {
                return $error;
            }
            if (! is_int($hook['duration_ms']) || $hook['duration_ms'] < 1 || $hook['duration_ms'] >= 2000) {
                return self::error('WRONG_UNIT', "$at.duration_ms", 'integer milliseconds under 2000', $hook['duration_ms']);
            }
            $normal = preg_replace('/\s+/', ' ', mb_strtolower(trim($hook['text'])));
            if (in_array($hook['id'], $ids, true) || in_array($normal, $texts, true)) {
                return self::error('DUPLICATE_HOOK', $at, 'three distinct hooks');
            }
            $ids[] = $hook['id'];
            $texts[] = $normal;
        }

        return self::text($ending, 'payload.ending');
    }

    private static function timeline(mixed $duration, mixed $shots, int $expected): ?array
    {
        if (! is_int($duration) || $duration <= 0) {
            return self::error('WRONG_UNIT', 'payload.duration_ms', 'positive integer milliseconds', $duration);
        }
        if ($duration !== $expected) {
            return self::error('DURATION_MISMATCH', 'payload.duration_ms', $expected, $duration);
        }
        if (! is_array($shots) || ! array_is_list($shots) || $shots === [] || count($shots) > 20) {
            return self::error('INVALID_COUNT', 'payload.shots', '1–20', is_array($shots) ? count($shots) : null);
        }
        $ids = [];
        $end = 0;
        foreach ($shots as $i => $shot) {
            $at = "payload.shots[$i]";
            if ($error = self::fields($shot, ['id', 'start_ms', 'end_ms', 'action'], ['id', 'start_ms', 'end_ms', 'action'], $at)) {
                return $error;
            }
            if ($error = self::id($shot['id'], "$at.id") ?? self::text($shot['action'], "$at.action")) {
                return $error;
            }
            if (in_array($shot['id'], $ids, true)) {
                return self::error('DUPLICATE_ID', "$at.id", null, $shot['id']);
            }
            $ids[] = $shot['id'];
            foreach (['start_ms', 'end_ms'] as $key) {
                if (! is_int($shot[$key])) {
                    return self::error('WRONG_UNIT', "$at.$key", 'integer milliseconds', $shot[$key]);
                }
            }
            if ($shot['start_ms'] !== $end) {
                return self::error($i === 0 ? 'TIMELINE_START' : ($shot['start_ms'] > $end ? 'TIMELINE_GAP' : 'TIMELINE_OVERLAP'),
                    "$at.start_ms", $end, $shot['start_ms']);
            }
            if ($shot['end_ms'] <= $shot['start_ms']) {
                return self::error('EMPTY_SHOT', "$at.end_ms", '> '.$shot['start_ms'], $shot['end_ms']);
            }
            $end = $shot['end_ms'];
        }
        if ($end !== $duration) {
            return self::error('TIMELINE_COVERAGE', 'payload.shots['.(count($shots) - 1).'].end_ms', $duration, $end);
        }

        return null;
    }
}
