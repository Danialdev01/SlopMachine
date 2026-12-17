<?php

namespace App\Services\References;

use Illuminate\Validation\ValidationException;

/**
 * A reference that cannot be retrieved or accepted, with a safe error code and the permitted
 * alternatives. Still a ValidationException, so callers that only expect field errors keep working.
 */
class ReferenceDenied extends ValidationException
{
    /** blocked_host, unsupported_source, processing_limit or remote_disabled */
    public string $reason = 'blocked_host';

    /** @var list<string> upload and/or bookmark */
    public array $offers = ['upload'];

    /** Detected platform and canonical link, for an attribution-only bookmark. */
    public ?array $reference = null;

    public static function because(string $reason, string $message, array $offers = ['upload'], ?array $reference = null, string $field = 'url'): self
    {
        $error = static::withMessages([$field => $message]);
        $error->reason = $reason;
        $error->offers = $offers;
        $error->reference = $reference;

        return $error;
    }

    public function payload(): array
    {
        return ['message' => $this->getMessage(), 'errors' => $this->errors(), 'code' => $this->reason, 'offers' => $this->offers,
            'reference' => $this->reference ? array_intersect_key($this->reference, array_flip(['platform', 'kind', 'canonical'])) : null];
    }
}
