# Source map and recheck procedure

Prepared 2026-12-12. The linked design records explain how evidence changes a decision. Product manuals below are implementation references. A link alone does not certify an account, API version, model, package combination or commercial right.

## Operational evidence

| Decision | Primary evidence | Local record and next check |
|---|---|---|
| Agent access | [OpenAI authentication](https://developers.openai.com/codex/auth), [Anthropic commercial and OAuth guidance](https://code.claude.com/docs/en/legal-and-compliance) | [Provider comparison](provider-comparison.md). Confirm exact entitlement before unattended work |
| Media purchase | [Runway prices](https://docs.dev.runwayml.com/guides/pricing/), [models](https://docs.dev.runwayml.com/guides/models/), [terms](https://runwayml.com/terms-of-use) | Verify duration increments, regional quote, retention and licence per model |
| Upload and observation | [YouTube video fields](https://developers.google.com/youtube/data/reference/rest/v3/videos), [Analytics metrics](https://developers.google.com/youtube/analytics/metrics), [derived calculations](https://developers.google.com/youtube/terms/derived-metrics-policy) | [YouTube adapter](../08-social/youtube.md). Verify grants, project restrictions and permitted purposes |
| Creator income | [YPP overview](https://support.google.com/youtube/answer/72851?hl=en), [country list](https://support.google.com/youtube/answer/7101720?hl=en), [originality](https://support.google.com/youtube/answer/1311392?hl=en) | Check the actual Earn tab, legal account location and accepted modules |
| Professional account | [Instagram Login](https://developers.facebook.com/docs/instagram-platform/instagram-api-with-instagram-login/), [publishing](https://developers.facebook.com/docs/instagram-platform/content-publishing/), [insights](https://developers.facebook.com/docs/instagram-platform/insights/) | [Instagram adapter](../08-social/instagram.md). Pin version and test fields |
| Owner participation | [TikTok guidelines](https://developers.tiktok.com/doc/content-sharing-guidelines/), [upload](https://developers.tiktok.com/doc/content-posting-api-reference-upload-video/), [video fields](https://developers.tiktok.com/doc/tiktok-api-v2-video-object/) | [TikTok adapter](../08-social/tiktok.md). Recheck approval and interaction requirements |
| Hosting | [DigitalOcean](https://www.digitalocean.com/pricing/droplets), [Lightsail](https://aws.amazon.com/lightsail/pricing/), [R2](https://developers.cloudflare.com/r2/pricing/) | [Cloud comparison](../12-infrastructure/cloud-services.md). Confirm checkout, tax and egress before purchase |

## Implementation manuals

- Application team. Resolve supported versions together using [Laravel releases](https://laravel.com/docs/releases), [queues](https://laravel.com/docs/queues), [Horizon](https://laravel.com/docs/horizon), [Inertia](https://inertiajs.com/), [React](https://react.dev/learn), [TypeScript](https://www.typescriptlang.org/docs/) and [Tailwind](https://tailwindcss.com/docs/installation). Test form errors, server authorization and accessibility before selecting UI primitives.
- Data team. Check transaction isolation and indexing against [PostgreSQL](https://www.postgresql.org/docs/current/), extension compatibility in [pgvector](https://github.com/pgvector/pgvector) and queue persistence settings in [Redis](https://redis.io/docs/latest/). Test concurrent claims and rebuild from durable state.
- Worker team. Pin [Python](https://docs.python.org/3/), [FFmpeg](https://ffmpeg.org/ffmpeg.html) and [ffprobe](https://ffmpeg.org/ffprobe.html). Check codec availability and licensing in the actual image. Retain a deterministic fixture.
- Operations. Check [Compose](https://docs.docker.com/compose/), [Caddy](https://caddyserver.com/docs/) and [object storage signing](https://docs.aws.amazon.com/AmazonS3/latest/userguide/using-presigned-url.html). Confirm private network boundaries and signed read expiry.

Repeat checks before committing a provider, before enabling each new operation, on deprecation notices and during monthly review. Record owner, URL, date, affected account, effective version, decision, next check and fallback. If access is gated, mark the capability unknown and keep it off. See [research limits](research-assumptions.md) and [release policy](platform-policies.md).
