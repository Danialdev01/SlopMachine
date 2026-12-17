# YouTube Shorts adapter

Use one Malaysian channel for the first controlled release. Confirm the channel using an authorized identity lookup and show its handle, avatar and ID before binding. Start with a private test using owned media. Keep public release off until the project, channel and visibility behaviour have been checked.

## Operations

| Intent | Minimum planned access and evidence |
|---|---|
| Identify channel and read metadata | Request youtube.readonly when needed, use [channels.list](https://developers.google.com/youtube/data/reference/rest/v3/channels/list) with mine |
| Deliver | Request youtube.upload for [videos.insert](https://developers.google.com/youtube/data/reference/rest/v3/videos/insert). Check current upload bucket and project audit restrictions in Console |
| Read performance | yt-analytics.readonly for compatible [channel reports](https://developers.google.com/youtube/analytics/channel_reports) |
| Read money | Separate yt-analytics-monetary.readonly grant only for eligible owner reports |
| Reply | Request youtube.force-ssl separately for [comments.insert](https://developers.google.com/youtube/data/reference/rest/v3/comments/insert). Pass the parent comment ID, not a thread ID |

Prefix Google scopes with https://www.googleapis.com/auth/ when constructing requests. Verify each endpoint accepts the selected scope. An unverified or restricted project may only produce private uploads. The current public status of a particular project cannot be established from documentation.

1. Validate title, audience designation, privacy, rights and [synthetic disclosure](https://support.google.com/youtube/answer/14328491?hl=en). A photorealistic invented restaurant scene should enter disclosure review.
2. Create a resumable upload, keep its session URI secret and record the external video ID. Check processing before claiming availability.
3. Use [status fields](https://developers.google.com/youtube/data/reference/rest/v3/videos) for containsSyntheticMedia and eligible future publishAt on private, never-published content. Do not auto-promote a private test.
4. Confirm actual visibility and timestamp. Record an unexpected private outcome as restricted. If API delivery is unavailable, hand off the master and metadata to Studio and bind the returned video ID.
5. Compare [engagedViews, averageViewPercentage and shares](https://developers.google.com/youtube/analytics/metrics) only in supported dimension combinations. Keep public starts separate from qualified views. Validate the first record against Studio for the same date range.

## Rights to metrics

The [derived metrics policy](https://developers.google.com/youtube/terms/derived-metrics-policy) describes a specific amendment and analytics use case. Default to permitted native displays. Before scoring, verify acceptance and allowed use, distinguish SlopMachine estimates and never imply endorsement. Apply [developer policies](https://developers.google.com/youtube/terms/developer-policies) to refresh, storage, revocation, aggregation and deletion. Classify data before retention, schedule required refresh or purge before applicable 30-day deadlines and handle shorter user-deletion deadlines separately. Block API-derived training, cross-service pooling and redistribution pending specific authorization. An export does not automatically remove restrictions.

## Commercial gate

[Malaysia is listed](https://support.google.com/youtube/answer/7101720?hl=en) for YPP. The [Shorts ad-revenue path](https://support.google.com/youtube/answer/72851?hl=en) includes 1,000 subscribers and 10 million qualifying public Shorts views in 90 days. Meeting numbers only permits the next eligibility step. Check Studio Earn, review status, applicable modules and payment setup. [Channel monetization policies](https://support.google.com/youtube/answer/1311392?hl=en) make mass-produced, minimally varied output a business risk. Require distinct narrative value across episodes.

Acceptance requires one confirmed private test or explicitly recorded hand-off, one matched snapshot and zero duplicate uploads after a simulated lost response. A manual demonstration leaves the live adapter unverified.
