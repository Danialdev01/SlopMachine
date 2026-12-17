<?php

namespace App\Providers\FakeMedia;

/**
 * Provider driver contract used by App\Services\Gateway. Prices come from the
 * provider_price_versions registry, never from the driver alone.
 */
interface Provider
{
    /** @return array{models:list<string>, schemas:list<string>, billing_unit:string, callbacks:bool, simulated:bool} */
    public function capabilities(): array;

    /** @return array{currency:string, units:int, maximum_minor:int, simulated:bool} */
    public function quote(string $request): array;

    /** Submit immutable request bytes. After a timeout reconcile by operation key. */
    public function submit(string $key, string $request): array;

    /** @return array{id:string,state:string,output:?string}|null */
    public function status(string $key): ?array;

    public function cancel(string $key): ?array;

    /** @return array{id:string,currency:string,settled_minor:int,simulated:bool}|null */
    public function receipt(string $key): ?array;
}
