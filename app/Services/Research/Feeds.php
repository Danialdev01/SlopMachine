<?php

namespace App\Services\Research;

use App\Services\RemoteReference;
use App\Support\UntrustedText;
use DOMDocument;
use DOMElement;
use DOMXPath;

/**
 * PLAN2-22 feed clients for topic discovery: RSS 2.0, Atom and JSON Feed for "rss" and "news"
 * sources, and headline extraction from an approved website page. Every fetch goes through
 * RemoteReference::document with the topic host allowlist. Parsing never touches the network,
 * expands entities or runs scripts. Output is a list of plain items; every field is untrusted data
 * and only title, url, published_at and summary survive (a feed cannot set state, kind or order).
 */
final class Feeds
{
    public const FEED_TYPES = ['application/rss+xml', 'application/atom+xml', 'application/xml', 'text/xml', 'application/feed+json', 'application/json'];

    public const PAGE_TYPES = ['text/html', 'application/xhtml+xml'];

    public const MAX_ITEMS = 100;

    /** @return list<array{title:string,url:string,published_at:string,summary:string}> */
    public static function read(RemoteReference $remote, string $kind, string $url, array $hosts): array
    {
        $document = $remote->document($url, $hosts, $kind === 'website' ? [...self::PAGE_TYPES, ...self::FEED_TYPES] : self::FEED_TYPES);

        return in_array($document['type'], self::PAGE_TYPES, true) ? self::page($document['body'], $document['url']) : self::feed($document['body']);
    }

    /** RSS 2.0, Atom or JSON Feed 1.x. */
    public static function feed(string $body): array
    {
        $trimmed = ltrim($body);
        if (str_starts_with($trimmed, '{')) {
            $json = json_decode($trimmed, true, 16);
            abort_unless(is_array($json) && is_array($json['items'] ?? null), 422, 'The feed is not valid JSON Feed.');

            return self::clip(array_map(fn ($i) => [
                'title' => (string) (is_string($i['title'] ?? null) ? $i['title'] : ''),
                'url' => (string) (is_string($i['url'] ?? null) ? $i['url'] : ''),
                'published_at' => (string) (is_string($i['date_published'] ?? null) ? $i['date_published'] : ''),
                'summary' => (string) (is_string($i['summary'] ?? null) ? $i['summary'] : (is_string($i['content_text'] ?? null) ? $i['content_text'] : '')),
            ], array_filter($json['items'], 'is_array')));
        }
        $previous = libxml_use_internal_errors(true);
        try {
            abort_if(preg_match('/<!DOCTYPE|<!ENTITY/i', $body), 422, 'Feeds with document types are refused.');
            $doc = simplexml_load_string($body, options: LIBXML_NONET | LIBXML_NOCDATA);
            abort_unless($doc !== false, 422, 'The feed is not valid XML.');
            $items = [];
            foreach ($doc->channel->item ?? [] as $item) {
                $items[] = ['title' => (string) $item->title, 'url' => (string) $item->link, 'published_at' => (string) $item->pubDate, 'summary' => (string) $item->description];
            }
            foreach ($doc->entry ?? [] as $entry) {
                $href = '';
                foreach ($entry->link as $link) {
                    if (in_array((string) ($link['rel'] ?? 'alternate'), ['', 'alternate'], true)) {
                        $href = (string) $link['href'];
                        break;
                    }
                }
                $items[] = ['title' => (string) $entry->title, 'url' => $href, 'published_at' => (string) ($entry->published ?: $entry->updated), 'summary' => (string) $entry->summary];
            }

            return self::clip($items);
        } finally {
            libxml_use_internal_errors($previous);
        }
    }

    /**
     * Headlines from an approved website page: each <article> with a heading link, its <time datetime>
     * and first paragraph. Scripts, styles, templates, hidden elements and comments are dropped before
     * reading, so text a person cannot see on the page never becomes a topic.
     */
    public static function page(string $html, string $base): array
    {
        $doc = new DOMDocument;
        $previous = libxml_use_internal_errors(true);
        try {
            $doc->loadHTML('<?xml encoding="utf-8"?>'.$html, LIBXML_NONET | LIBXML_NOERROR | LIBXML_NOWARNING);
        } finally {
            libxml_clear_errors();
            libxml_use_internal_errors($previous);
        }
        $xpath = new DOMXPath($doc);
        foreach (iterator_to_array($xpath->query('//script|//style|//template|//noscript|//iframe|//object|//comment()|//*[@hidden]|//*[@aria-hidden="true"]|//*[contains(translate(@style," ",""),"display:none")]|//*[contains(translate(@style," ",""),"visibility:hidden")]')) as $node) {
            $node->parentNode?->removeChild($node);
        }
        $items = [];
        foreach ($xpath->query('//article') as $article) {
            /** @var DOMElement $article */
            $link = $xpath->query('.//h1//a[@href]|.//h2//a[@href]|.//h3//a[@href]', $article)->item(0);
            $heading = $link ?? $xpath->query('.//h1|.//h2|.//h3', $article)->item(0);
            if (! $heading) {
                continue;
            }
            $time = $xpath->query('.//time[@datetime]', $article)->item(0);
            $paragraph = $xpath->query('.//p', $article)->item(0);
            $items[] = [
                'title' => $heading->textContent,
                'url' => $link instanceof DOMElement ? self::absolute($link->getAttribute('href'), $base) : $base,
                'published_at' => $time instanceof DOMElement ? $time->getAttribute('datetime') : '',
                'summary' => $paragraph?->textContent ?? '',
            ];
        }

        return self::clip($items);
    }

    /** Relative links resolve against the page; anything but https is returned as-is and later refused. */
    private static function absolute(string $href, string $base): string
    {
        $href = trim($href);
        if (str_starts_with($href, '/') && ! str_starts_with($href, '//')) {
            $parts = parse_url($base);

            return 'https://'.($parts['host'] ?? '').$href;
        }

        return $href;
    }

    private static function clip(array $items): array
    {
        return array_values(array_map(fn ($i) => [
            'title' => UntrustedText::clean((string) $i['title'], 400),
            'url' => trim((string) $i['url']),
            'published_at' => trim((string) $i['published_at']),
            'summary' => UntrustedText::clean((string) $i['summary'], 1000),
        ], array_slice($items, 0, self::MAX_ITEMS)));
    }
}
