<?php

namespace App\Services\References;

/**
 * Recognizes one kind of reference link without fetching anything. Retrieval happens only in
 * RemoteReference, after permission is recorded, and only from an owner-approved export or host.
 */
interface SourceAdapter
{
    /** Platform vocabulary stored on research_sources: YouTube, TikTok, Instagram, Facebook or Other. */
    public function platform(): string;

    /** Social links need an approved export. Direct links go straight to the host allowlist. */
    public function social(): bool;

    /**
     * @param  string  $host  lower-case host without a leading www. or m.
     * @param  array<string,mixed>  $query
     * @return array{kind:string,id:string,canonical:string}|null null when the host is not this adapter's
     *
     * @throws ReferenceDenied when the host belongs to this adapter but the path is not a supported video
     */
    public function recognize(string $host, string $path, array $query): ?array;
}
