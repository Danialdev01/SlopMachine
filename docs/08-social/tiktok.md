# TikTok delivery and monitoring

**Ship a manual package first.** The [Content Sharing Guidelines](https://developers.tiktok.com/doc/content-sharing-guidelines/) exclude a private utility for uploading to accounts managed by the developer or team from the intended Direct Post use case. An audit is not a guaranteed path around this restriction.

## Personal workflow

1. Prepare a clean vertical file, editable caption, cover suggestion, rights notes, required AI and commercial disclosure checklist and intended account.
2. Notify the owner at the approved slot. They select the audience, native sound and interaction settings, verify labels and complete the post in TikTok.
3. Record the actual post URL, public video ID, account and publication time. Verify ownership before attaching analytics. If verification is unavailable, retain owner-reported provenance.
4. Where separately approved, the [inbox upload](https://developers.tiktok.com/doc/content-posting-api-reference-upload-video/) uses video.upload and requires the user to finish in TikTok. An inbox receipt is a hand-off, never a publication.

## Future eligible product

Only revisit [Direct Post](https://developers.tiktok.com/doc/content-posting-api-reference-direct-post/) for an eligible reviewed product. Require video.publish, current creator info, supported privacy choices without preselection, editable metadata, interaction choices, explicit consent and required commercial declarations. Use is_aigc for generated video and verify [AI labelling](https://support.tiktok.com/en/using-tiktok/creating-videos/ai-generated-content). Respect unaudited visibility restrictions. A scheduled task must stop wherever a user action is required.

## Measurement and revenue

With [Display API](https://developers.tiktok.com/doc/display-api-overview/) approval and video.list, query owned public videos and supported [video fields](https://developers.tiktok.com/doc/tiktok-api-v2-video-object/). Record views, likes, shares and comment counts when returned. A count conveys no right to read or reply to comments. Treat watch curves and payouts as unavailable through this route. Use native moderation.

Check [Creator Rewards](https://support.tiktok.com/en/business-and-creator/creator-rewards-program/creator-rewards-program) in the actual account. Region, account type, duration, originality and qualifying-view rules must all pass. The regional eligibility text could not be independently confirmed in this review. Forecast RM0 for the short pilot clips. Do not change declared residence to target an audience.

Acceptance requires a missing grant to yield an export, a cancelled hand-off to produce no publication and a second submission of the same video ID to resolve to the existing record.
