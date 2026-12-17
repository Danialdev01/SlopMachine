# Buying usable footage

Decision record prepared 2026-12-12. Start with owner-directed writing and a small image-to-video test. No subscription, available balance, API entitlement or model access was tested. Prices are public examples in USD before tax, not a promise of availability in Malaysia.

## Subscription boundaries

| Route | Useful work | Server decision |
|---|---|---|
| [Codex authentication](https://developers.openai.com/codex/auth) | Signed-in owner refines scripts, produces structured briefs or develops tooling | OpenAI recommends API keys for programmatic CLI use. Budget API usage separately. Never give a public input a shell |
| [Claude Code terms](https://code.claude.com/docs/en/legal-and-compliance) | Owner uses the first-party client for creative critique or code | Keep native login in its client. Do not extract OAuth tokens. Product integrations use Console keys or a supported cloud provider |
| [Claude billing](https://support.claude.com/en/articles/9876003-why-is-claude-api-usage-billed-separately-from-my-paid-claude-plan) | Check included credits and actual selected Opus model | Verify provider console and current price before estimating. A plan name does not establish unattended capacity |
| Hosted text API | Structured script or critique in a scheduled job | Set input and output token limits, include billed reasoning or cache charges, use exact model and currency |
| No usable grant | Owner imports a brief from a supported client | Validate against the same schema. Stop at the next paid step until explicitly funded |

Keep all application workers on the VPS. An owner can bring text to the web form without operating a local worker. Run one generation route per task. On 401 pause and reconnect, on throttling respect the provider interval. Never silently replace a subscription-limited step with a paid operation. Re-evaluate redistribution and hosting rights before any SaaS pilot.

## Media shortlist

[Runway’s API price card](https://docs.dev.runwayml.com/guides/pricing/) quotes USD 0.01 per credit. These rates refer to this distributor. Native vendor contracts, consumer plans and other regions may differ. See [model inventory](https://docs.dev.runwayml.com/guides/models/) and [task handling](https://docs.dev.runwayml.com/guides/using-the-api/).

| Candidate | Quoted unit | First trial | Failure to measure |
|---|---:|---|---|
| gen4_image | 5 credits per 720p image, 8 per 1080p | Three character keyframes | Fur pattern or costume shifts |
| gen4_turbo | 5 credits/s | Animate approved Oyen keyframes | Paw geometry and action continuity |
| gen4.5 | 12 credits/s | Controlled challenger on difficult motion | Higher cost without usable improvement |
| veo3.1_fast with audio | 15 credits/s | Compare integrated sound with edited track | Unwanted speech or timing |
| veo3.1 with audio | 40 credits/s | Exceptional shot only with approval | Premium retry cost |
| eleven_multilingual_v2 | 1 credit per 50 characters | Malaysian pronunciation test | Code-switching and pacing |
| eleven_text_to_sound_v2 | 1 credit per requested second | Short foley accents | Noise, poor synchronization |
| FFmpeg plus owner-recorded assets | VPS compute and asset costs | Assemble captions, loops and audio | Labour, missing rights, clipping |
| Self-hosted open weights | GPU billed time plus storage | Defer until repeatable demand | Check exact weight licence, model memory and queue delay |

For each endpoint capture the supported duration set, aspect ratios, resolutions, seed/reference options, concurrency, availability, safety settings, latency percentiles, task expiry, failed-task billing and output retrieval window before marking it ready. Unknown values block unattended use. Do not assume a 12-second story fits one request. Reserve the actual rounded provider units. Keep vendor task ID and retrieve output to authorized storage promptly. Runway is one dependency across several models, so a model switch there does not solve a distributor outage.

[Runway’s terms](https://runwayml.com/terms-of-use) allow commercial output use subject to terms and discuss use of submitted material for improvement. Check model-specific terms, rights, retention and client confidentiality before transfer. Avoid confidential sponsor assets without an acceptable agreement. Use original or appropriately licensed voices only.

## Worked cost test

Illustrative FX is RM4.50/USD. For three 720p keyframes and three hypothetical five-second Turbo requests, trim 15 generated seconds to a 12-second master. Confirm supported lengths before requesting.

| Charge | Calculation | Credits |
|---|---|---:|
| Stills | 3 × 5 | 15 |
| First motion pass | 15 × 5 | 75 |
| One five-second replacement | 5 × 5 | 25 |
| Four seconds of effects | 4 × 1 | 4 |
| Total | 119 × USD0.01 | 119 |

USD1.19 × 4.50 = RM5.355, displayed RM5.36. Thirty identical trials cost RM160.65 at full precision before writing, tax, hosting, storage, discarded projects and labour. A second replacement requires a further reservation. With 24 usable masters from those 30 trials, the media cost per usable master is RM6.69. Keep accounting precision through aggregation.

## Selection test

Use identical rights-cleared briefs across providers, blind the reviewer to price and log failed generations. Measure accepted seconds divided by generated seconds, time to approved master, cost per accepted master, pronunciation and recognizable identity. Reject a route failing commercial or safety checks irrespective of price. Start with the cheapest passing route, retain the higher-cost route for an approved matched test, and repeat after a model or price change.
