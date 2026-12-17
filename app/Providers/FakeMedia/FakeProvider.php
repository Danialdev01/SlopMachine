<?php

namespace App\Providers\FakeMedia;

use DomainException;
use InvalidArgumentException;

/**
 * Deterministic provider simulation. One isolated state per instance. No
 * credentials, network or real costs. Requests are JSON naming a model and an
 * output schema. Plain text is treated as a fixture-1 storyboard request.
 */
final class FakeProvider implements Provider
{
    /** Simulated prices in sen per request: bound, success charge and billed failure charge. */
    public const MODELS = [
        'fixture-1' => ['maximum' => 0, 'success' => 0, 'failure' => 0],
        'fixture-priced' => ['maximum' => 400, 'success' => 300, 'failure' => 400],
    ];

    public const SCHEMAS = ['concept.v1', 'script.v1', 'storyboard.v1'];

    private array $operations = [];

    public function __construct(private readonly Fixture $fixture = Fixture::Success) {}

    public function capabilities(): array
    {
        return ['models' => array_keys(self::MODELS), 'schemas' => self::SCHEMAS,
            'billing_unit' => 'request', 'callbacks' => true, 'simulated' => true];
    }

    private function parse(string $request): array
    {
        if (trim($request) === '') {
            throw new InvalidArgumentException('Provide a request.');
        }
        $data = json_decode($request, true);
        $data = is_array($data) ? $data : ['prompt' => $request];
        $data['model'] ??= 'fixture-1';
        $data['schema'] ??= 'storyboard.v1';
        if (! isset(self::MODELS[$data['model']]) || ! in_array($data['schema'], self::SCHEMAS, true)) {
            throw new InvalidArgumentException('Unsupported model or schema.');
        }

        return $data;
    }

    public function quote(string $request): array
    {
        $data = $this->parse($request);

        return ['currency' => 'MYR', 'units' => 1, 'maximum_minor' => self::MODELS[$data['model']]['maximum'], 'simulated' => true];
    }

    public function submit(string $key, string $request): array
    {
        if (trim($key) === '') {
            throw new InvalidArgumentException('An operation key is required.');
        }
        $data = $this->parse($request);
        $digest = hash('sha256', $request);
        if (isset($this->operations[$key])) {
            if ($this->operations[$key]['digest'] !== $digest) {
                throw new DomainException('Operation key belongs to a different request.');
            }

            return $this->status($key);
        }

        $this->operations[$key] = ['digest' => $digest, 'request' => $data, 'state' => match ($this->fixture) {
            Fixture::Refusal => 'refused',
            Fixture::ChargedFailure => 'failed',
            Fixture::DelayedCallback => 'pending',
            default => 'succeeded',
        }];

        if ($this->fixture === Fixture::TimeoutAfterAcceptance) {
            throw new AcceptedTimeout('Submission timed out. Check status before retrying.');
        }

        return $this->status($key);
    }

    public function status(string $key): ?array
    {
        $state = $this->operations[$key]['state'] ?? null;
        if ($state === null) {
            return null;
        }

        return [
            'id' => 'fake-'.substr(hash('sha256', $key), 0, 40),
            'state' => $state,
            'output' => $state === 'succeeded' ? $this->output($this->operations[$key]['request']) : null,
        ];
    }

    public function receipt(string $key): ?array
    {
        $job = $this->status($key);
        if (! $job || $job['state'] === 'pending') {
            return null;
        }
        $price = self::MODELS[$this->operations[$key]['request']['model']];

        return [
            'id' => 'receipt-'.$job['id'],
            'currency' => 'MYR',
            'settled_minor' => match ($job['state']) {
                'succeeded' => $price['success'],
                'failed' => $price['failure'],
                default => 0,
            },
            'simulated' => true,
        ];
    }

    public function cancel(string $key): ?array
    {
        return $this->finishPending($key, 'cancelled');
    }

    /** Deliver explicitly so tests can control ordering without wall-clock sleeps. */
    public function deliverCallback(string $key): ?array
    {
        return $this->finishPending($key, 'succeeded');
    }

    private function finishPending(string $key, string $state): ?array
    {
        if (($this->operations[$key]['state'] ?? null) === 'pending') {
            $this->operations[$key]['state'] = $state;
        }

        return $this->status($key);
    }

    private function output(array $request): string
    {
        if ($this->fixture === Fixture::InvalidJson) {
            return '{"payload":{"shots":[';
        }
        $repair = isset($request['repair']);
        $payload = match ($request['schema']) {
            'concept.v1' => ['premise' => [
                'options' => [
                    ['id' => 'p1', 'premise' => 'Oyen runs a roti canai stall', 'conflict' => 'A customer reads out an impossibly long order', 'payoff' => 'Oyen slides the menu back and flips another roti'],
                    ['id' => 'p2', 'premise' => 'Oyen trains a new kitten at the stall', 'conflict' => 'The kitten copies every mistake', 'payoff' => 'Both cats stare at the customer'],
                ],
                'selected' => 'p1',
            ]],
            'script.v1' => ['hooks' => [
                ['id' => 'h1', 'text' => 'Oyen flips roti mid-air', 'duration_ms' => 1500],
                ['id' => 'h2', 'text' => $this->fixture === Fixture::DuplicateHooks ? 'Oyen flips roti mid-air' : 'A paw slaps dough on the griddle', 'duration_ms' => 1200],
                ['id' => 'h3', 'text' => 'The customer starts listing twelve items', 'duration_ms' => 1800],
            ], 'ending' => 'Oyen pushes the menu back and the loop restarts on the flip'],
            default => ['duration_ms' => 12000, 'shots' => [
                ['id' => 's1', 'start_ms' => 0, 'end_ms' => 2000, 'action' => 'Oyen flips roti'],
                ['id' => 's2', 'start_ms' => $this->fixture === Fixture::TimelineGap && ! $repair ? 2200 : 2000, 'end_ms' => 5000, 'action' => 'A long order arrives'],
                ['id' => 's3', 'start_ms' => 5000, 'end_ms' => 8000, 'action' => 'Oyen stares at the order'],
                ['id' => 's4', 'start_ms' => 8000, 'end_ms' => 10000, 'action' => 'Oyen pushes back the menu'],
                ['id' => 's5', 'start_ms' => 10000, 'end_ms' => 12000, 'action' => 'Oyen resumes the flip'],
            ]],
        };
        $output = ['source_ids' => array_values($request['sources'] ?? ['fixture:request']), 'payload' => $payload];
        if ($this->fixture === Fixture::InventedTool && $request['schema'] === 'concept.v1') {
            $output['tools'] = ['web_search'];
            $output['permissions'] = ['publish'];
        }

        return json_encode($output, JSON_THROW_ON_ERROR);
    }
}
