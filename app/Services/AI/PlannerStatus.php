<?php

namespace App\Services\AI;

/**
 * One planner profile's readiness for one task. The codes stay distinct because each needs a
 * different remedy: an absent CLI, a missing or expired sign-in, an unsupported capability, an
 * exhausted quota, an unknown quota and ready. A reset time is only present when it is known.
 */
final class PlannerStatus
{
    public const CODES = ['disabled', 'cli_absent', 'login_missing', 'unsupported_capability', 'quota_exhausted', 'quota_unknown', 'ready',
        'manual_import', 'paid_disabled', 'test_only'];

    public const LABELS = [
        'disabled' => 'AI analysis is switched off',
        'cli_absent' => 'CLI not installed',
        'login_missing' => 'Sign-in required',
        'unsupported_capability' => 'Unsupported capability',
        'quota_exhausted' => 'Usage limit reached',
        'quota_unknown' => 'Ready · usage limit unknown',
        'ready' => 'Ready',
        'manual_import' => 'Manual JSON import',
        'paid_disabled' => 'Paid API · disabled',
        'test_only' => 'Test fixture',
    ];

    /** Codes that may run an automatic analysis (still subject to transfer permission and owner confirmation). */
    public const RUNNABLE = ['ready', 'quota_unknown', 'test_only'];

    public function __construct(
        public readonly string $code,
        public readonly string $remedy,
        public readonly array $capabilities = ['text' => false, 'vision' => false],
        public readonly ?string $resetAt = null,
        public readonly ?string $checkedAt = null,
        public readonly ?string $detail = null,
    ) {}

    public function runnable(): bool
    {
        return in_array($this->code, self::RUNNABLE, true);
    }

    public function label(): string
    {
        return self::LABELS[$this->code];
    }

    public function toArray(): array
    {
        return ['code' => $this->code, 'label' => $this->label(), 'remedy' => $this->remedy, 'capabilities' => $this->capabilities,
            'reset_at' => $this->resetAt, 'checked_at' => $this->checkedAt, 'runnable' => $this->runnable(), 'detail' => $this->detail];
    }
}
