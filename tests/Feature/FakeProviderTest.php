<?php

namespace Tests\Feature;

use App\Providers\FakeMedia\AcceptedTimeout;
use App\Providers\FakeMedia\FakeProvider;
use App\Providers\FakeMedia\Fixture;
use App\Providers\FakeMedia\Provider;
use PHPUnit\Framework\TestCase;

final class FakeProviderTest extends TestCase
{
    private const PRICED = '{"model":"fixture-priced","schema":"storyboard.v1"}';

    public function test_capabilities_quote_success_and_replay_use_stable_ids_and_reject_changed_input(): void
    {
        $fake = new FakeProvider;
        self::assertInstanceOf(Provider::class, $fake);
        $capabilities = $fake->capabilities();
        self::assertSame(['concept.v1', 'script.v1', 'storyboard.v1'], $capabilities['schemas']);
        self::assertSame(['fixture-1', 'fixture-priced'], $capabilities['models']);
        self::assertTrue($capabilities['simulated']);
        self::assertSame(['currency' => 'MYR', 'units' => 1, 'maximum_minor' => 0, 'simulated' => true], $fake->quote('brief'));
        self::assertSame(400, $fake->quote(self::PRICED)['maximum_minor']);
        self::assertNull($fake->status('A'));
        self::assertNull($fake->receipt('A'));
        $job = $fake->submit('A', 'brief');
        self::assertSame('succeeded', $job['state']);
        $shots = json_decode($job['output'], true, flags: JSON_THROW_ON_ERROR)['payload']['shots'];
        self::assertSame([0, 2000, 5000, 8000, 10000], array_column($shots, 'start_ms'));
        self::assertSame([2000, 5000, 8000, 10000, 12000], array_column($shots, 'end_ms'));
        self::assertSame($job, $fake->submit('A', 'brief'));
        self::assertSame($job, (new FakeProvider)->submit('A', 'brief'));
        self::assertSame($job, $fake->cancel('A'));
        self::assertSame(0, $fake->receipt('A')['settled_minor']);
        $fake->submit('P', self::PRICED);
        self::assertSame(300, $fake->receipt('P')['settled_minor']);
        $this->expectException(\DomainException::class);
        $fake->submit('A', 'another brief');
    }

    public function test_role_schemas_and_fixture_defects(): void
    {
        $out = fn (Fixture $f, string $schema, bool $repair = false) => json_decode((new FakeProvider($f))->submit('K',
            json_encode(['schema' => $schema, 'sources' => ['fixture:x'], ...($repair ? ['repair' => ['code' => 'TIMELINE_GAP']] : [])]))['output'], true);
        self::assertSame('p1', $out(Fixture::Success, 'concept.v1')['payload']['premise']['selected']);
        self::assertSame(['fixture:x'], $out(Fixture::Success, 'script.v1')['source_ids']);
        self::assertSame(2200, $out(Fixture::TimelineGap, 'storyboard.v1')['payload']['shots'][1]['start_ms']);
        self::assertSame(2000, $out(Fixture::TimelineGap, 'storyboard.v1', true)['payload']['shots'][1]['start_ms']);
        self::assertSame(['web_search'], $out(Fixture::InventedTool, 'concept.v1')['tools']);
        $hooks = array_column($out(Fixture::DuplicateHooks, 'script.v1')['payload']['hooks'], 'text');
        self::assertSame($hooks[0], $hooks[1]);
    }

    public function test_invalid_output_still_has_a_receipt(): void
    {
        $fake = new FakeProvider(Fixture::InvalidJson);
        $job = $fake->submit('A', self::PRICED);
        self::assertSame(300, $fake->receipt('A')['settled_minor']);
        $this->expectException(\JsonException::class);
        json_decode($job['output'], true, flags: JSON_THROW_ON_ERROR);
    }

    public function test_refusal_and_charged_failure_have_different_settlements(): void
    {
        foreach ([[Fixture::Refusal, 'refused', 0], [Fixture::ChargedFailure, 'failed', 400]] as [$fixture, $state, $charge]) {
            $fake = new FakeProvider($fixture);
            $job = $fake->submit('A', self::PRICED);
            self::assertSame($state, $job['state']);
            self::assertNull($job['output']);
            $receipt = $fake->receipt('A');
            self::assertTrue($receipt['simulated']);
            self::assertSame($charge, $receipt['settled_minor']);
            $fake->submit('A', self::PRICED);
            self::assertSame($receipt, $fake->receipt('A'));
        }
    }

    public function test_timeout_can_be_reconciled_by_key(): void
    {
        $fake = new FakeProvider(Fixture::TimeoutAfterAcceptance);
        try {
            $fake->submit('A', self::PRICED);
            self::fail('Expected timeout');
        } catch (AcceptedTimeout) {
            $job = $fake->status('A');
            self::assertSame('succeeded', $job['state']);
            $receipt = $fake->receipt('A');
            self::assertSame(300, $receipt['settled_minor']);
            self::assertSame($job, $fake->submit('A', self::PRICED));
            self::assertSame($receipt, $fake->receipt('A'));
        }
    }

    public function test_duplicate_and_late_callbacks_preserve_terminal_state(): void
    {
        $fake = new FakeProvider(Fixture::DelayedCallback);
        self::assertSame('pending', $fake->submit('A', 'brief')['state']);
        self::assertNull($fake->receipt('A'));
        $job = $fake->deliverCallback('A');
        self::assertSame('succeeded', $job['state']);
        self::assertSame($job, $fake->deliverCallback('A'));
        $fake->submit('B', self::PRICED);
        self::assertSame('cancelled', $fake->cancel('B')['state']);
        self::assertSame('cancelled', $fake->deliverCallback('B')['state']);
        self::assertSame(0, $fake->receipt('B')['settled_minor']);
    }
}
