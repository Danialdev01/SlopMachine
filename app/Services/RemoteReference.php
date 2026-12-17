<?php

namespace App\Services;

use App\Services\References\ReferenceDenied;
use App\Support\Outbound;
use Closure;
use Illuminate\Support\Facades\Http;

/**
 * The only path for fetching reference media. Nothing is fetched unless the exact host is listed in
 * studio.research.remote_hosts. Every hop, including redirects, is checked for scheme, port, host and
 * public resolved address; the connection is pinned to the checked address. Bytes, time and redirects
 * are bounded and the file is parsed only by the sandboxed probe.
 */
final class RemoteReference
{
    private Closure $resolve;

    public function __construct(?Closure $resolve = null)
    {
        $this->resolve = $resolve ?? fn (string $host): array => array_merge(
            gethostbynamel($host) ?: [],
            array_column(@dns_get_record($host, DNS_AAAA) ?: [], 'ipv6'),
        );
    }

    /** @return array{path:string,media:array,url:string} The caller owns and must delete the temporary file. */
    public function fetch(string $url): array
    {
        Outbound::guard('research.fetch');
        $limits = config('studio.research');
        for ($hop = 0; $hop <= $limits['max_redirects']; $hop++) {
            [$host, $address] = $this->destination($url);
            $pin = str_contains($address, ':') ? "[$address]" : $address;
            $response = Http::withoutRedirecting()->timeout($limits['timeout_seconds'])->connectTimeout(5)
                ->withHeaders(['Accept' => 'video/mp4', 'Cookie' => ''])
                ->withOptions(['stream' => true, 'curl' => [CURLOPT_RESOLVE => ["$host:443:$pin"]]])
                ->get($url);
            if ($response->redirect()) {
                $url = $this->next($url, (string) $response->header('Location'));

                continue;
            }
            if (! $response->successful()) {
                throw self::deny('The reference host did not return media.', 'source_unavailable');
            }
            if (strtolower(trim(explode(';', $response->header('Content-Type'))[0])) !== 'video/mp4'
                || (int) $response->header('Content-Length') > $limits['max_bytes']) {
                throw self::deny('Only MP4 media under 20 MiB is accepted.', 'processing_limit');
            }

            return $this->store($response->toPsrResponse()->getBody(), $limits['max_bytes'], $url);
        }

        throw self::deny('Too many redirects.');
    }

    /**
     * PLAN2-22: a bounded text document (RSS, Atom, JSON Feed or an HTML page) from an approved topic host.
     * Same hop checks, address pinning and redirect bounds as media; the host list is the caller's
     * (studio.topics.hosts), so approving a feed never approves media and vice versa. The body is data.
     *
     * @param  list<string>  $hosts
     * @param  list<string>  $types  accepted Content-Type values
     * @return array{body:string,type:string,url:string}
     */
    public function document(string $url, array $hosts, array $types, int $maxBytes = 1_048_576): array
    {
        Outbound::guard('topics.fetch');
        $limits = config('studio.research');
        for ($hop = 0; $hop <= $limits['max_redirects']; $hop++) {
            [$host, $address] = $this->destination($url, $hosts);
            $pin = str_contains($address, ':') ? "[$address]" : $address;
            $response = Http::withoutRedirecting()->timeout($limits['timeout_seconds'])->connectTimeout(5)
                ->withHeaders(['Accept' => implode(', ', $types), 'Cookie' => ''])
                ->withOptions(['curl' => [CURLOPT_RESOLVE => ["$host:443:$pin"]]])
                ->get($url);
            if ($response->redirect()) {
                $url = $this->next($url, (string) $response->header('Location'));

                continue;
            }
            if (! $response->successful()) {
                throw self::deny('The topic source did not return a document.', 'source_unavailable');
            }
            $type = strtolower(trim(explode(';', $response->header('Content-Type'))[0]));
            if (! in_array($type, $types, true)) {
                throw self::deny('The topic source returned an unsupported document type.', 'processing_limit');
            }
            $body = $response->body();
            if (strlen($body) > $maxBytes || (int) $response->header('Content-Length') > $maxBytes) {
                throw self::deny('The topic document is larger than 1 MiB.', 'processing_limit');
            }

            return ['body' => $body, 'type' => $type, 'url' => $url];
        }

        throw self::deny('Too many redirects.');
    }

    /**
     * @param  list<string>|null  $hosts  approved hosts; defaults to the reference media allowlist
     * @return array{0:string,1:string} host and the checked public address
     */
    public function destination(string $url, ?array $hosts = null): array
    {
        $parts = parse_url($url);
        $host = strtolower($parts['host'] ?? '');
        if (($parts['scheme'] ?? '') !== 'https' || isset($parts['user']) || isset($parts['pass'])
            || (isset($parts['port']) && $parts['port'] !== 443) || filter_var(trim($host, '[]'), FILTER_VALIDATE_IP)) {
            throw self::deny('Use an HTTPS link without credentials, ports or raw addresses.');
        }
        // Reserved names (*.example.invalid and friends) exist only for fake transports in tests.
        if (app()->isProduction() && preg_match('/(^|\.)(invalid|test|example|localhost|local)$/D', $host)) {
            throw self::deny('Reserved test hosts are rejected in production.');
        }
        if (! in_array($host, $hosts ?? config('studio.research.remote_hosts', []), true)) {
            throw self::deny('This destination is not approved. Keep the bookmark or upload an authorized copy.');
        }
        $addresses = ($this->resolve)($host);
        foreach ($addresses as $address) {
            if (! filter_var($address, FILTER_VALIDATE_IP, FILTER_FLAG_NO_PRIV_RANGE | FILTER_FLAG_NO_RES_RANGE)) {
                throw self::deny('The destination resolves to a private or reserved address.');
            }
        }
        if (! $addresses) {
            throw self::deny('The destination did not resolve.');
        }

        return [$host, $addresses[0]];
    }

    private function next(string $from, string $location): string
    {
        if (str_starts_with($location, '/') && ! str_starts_with($location, '//')) {
            $parts = parse_url($from);

            return 'https://'.$parts['host'].$location;
        }
        if (! str_starts_with($location, 'https://')) {
            throw self::deny('Redirect to an unsupported destination.');
        }

        return $location;
    }

    private function store($body, int $max, string $url): array
    {
        $path = tempnam(storage_path('app/private'), 'ref');
        $out = fopen($path, 'wb');
        $size = 0;
        try {
            while (! $body->eof()) {
                $chunk = $body->read(65536);
                $size += strlen($chunk);
                if ($size > $max) {
                    throw self::deny('Only MP4 media under 20 MiB is accepted.', 'processing_limit');
                }
                fwrite($out, $chunk);
            }
            fclose($out);
            $out = null;
            $media = Research::probe($path, 'url');
        } catch (\Throwable $error) {
            if ($out) {
                fclose($out);
            }
            unlink($path);
            throw $error;
        }

        return ['path' => $path, 'media' => $media, 'url' => $url];
    }

    private static function deny(string $message, string $reason = 'blocked_host'): ReferenceDenied
    {
        return ReferenceDenied::because($reason, $message);
    }
}
