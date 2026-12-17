<?php

namespace App\Services\References;

use Illuminate\Http\UploadedFile;

/**
 * Recognizes reference links and decides what may be fetched. Nothing here performs network I/O.
 * A social post is retrievable only through an owner-reviewed export (studio.research.approved_exports,
 * canonical post link => authorized HTTPS MP4). Otherwise the owner can upload a copy or keep an
 * attribution-only bookmark, which can never complete video analysis.
 */
final class Catalog
{
    /** @return list<SourceAdapter> Order matters: social hosts first, any other host last. */
    public static function adapters(): array
    {
        return [new YouTube, new TikTok, new InstagramReels, new FacebookReels, new DirectHttps];
    }

    /** @return array{platform:string,kind:string,id:string,canonical:string,social:bool} */
    public static function detect(string $url): array
    {
        $parts = parse_url(trim($url));
        $host = strtolower($parts['host'] ?? '');
        if (! $parts || ($parts['scheme'] ?? '') !== 'https' || isset($parts['user']) || isset($parts['pass'])
            || (isset($parts['port']) && $parts['port'] !== 443) || $host === '' || filter_var(trim($host, '[]'), FILTER_VALIDATE_IP)) {
            throw ReferenceDenied::because('unsupported_source', 'Use an HTTPS link without credentials, ports or raw addresses.', ['upload']);
        }
        $host = preg_replace('/^(www|m)\./', '', $host);
        parse_str($parts['query'] ?? '', $query);
        foreach (self::adapters() as $adapter) {
            $match = $adapter->recognize($host, $parts['path'] ?? '', $query);
            if ($match) {
                return ['platform' => $adapter->platform(), ...$match, 'social' => $adapter->social()];
            }
        }

        throw ReferenceDenied::because('unsupported_source', 'Unsupported link.', ['upload']);
    }

    public static function unsupported(string $platform, string $message): ReferenceDenied
    {
        return ReferenceDenied::because('unsupported_source', $message.' Upload an authorized MP4 or save an attribution bookmark.',
            ['upload', 'bookmark'], ['platform' => $platform, 'kind' => $platform, 'canonical' => null]);
    }

    /** The only address RemoteReference may be asked to fetch for this reference. */
    public static function resolve(array $reference): string
    {
        $offers = $reference['social'] ? ['upload', 'bookmark'] : ['upload'];
        if (! config('studio.research.clone_remote')) {
            throw ReferenceDenied::because('remote_disabled', 'Remote import is switched off. Upload an authorized MP4'.($reference['social'] ? ' or save an attribution bookmark.' : '.'), $offers, $reference);
        }
        if (! $reference['social']) {
            return $reference['canonical'];
        }
        $export = config('studio.research.approved_exports')[$reference['canonical']] ?? null;
        if (! is_string($export) || ! str_starts_with($export, 'https://')) {
            throw ReferenceDenied::because('unsupported_source', "This {$reference['kind']} link has no approved export. Upload an authorized MP4 or save an attribution bookmark.", $offers, $reference);
        }

        return $export;
    }

    /** @return array{platform:string,kind:string,title:string} */
    public static function local(UploadedFile $clip): array
    {
        return (new LocalMp4)->recognize($clip);
    }
}
