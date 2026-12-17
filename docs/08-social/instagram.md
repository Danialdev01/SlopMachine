# Instagram Reels adapter

Choose [Instagram Login for professionals](https://developers.facebook.com/docs/instagram-platform/instagram-api-with-instagram-login/). It supports creator and business accounts without requiring a linked Facebook Page. Keep Facebook Login and its Page tokens separate. For a personal consumer account offer native export until the owner chooses an eligible configuration.

## Permissions and checks

Request instagram_business_basic for identity and add instagram_business_content_publish for posting. Request instagram_business_manage_comments only when enabling moderation. Use [instagram_business_manage_insights](https://developers.facebook.com/docs/instagram-platform/insights/) for insights and verify supported fields against the selected API version before requesting access. Confirm tester role versus access for outside accounts, review requirements, rate limits and token expiry in the Meta app dashboard. Store granted permissions individually.

## Reels delivery

Follow [Meta’s publishing reference](https://developers.facebook.com/docs/instagram-platform/content-publishing/) and [content publishing guide](https://developers.facebook.com/docs/instagram-platform/instagram-api-with-instagram-login/content-publishing/).

1. Preflight the current media specifications, account status, publishing limit, caption, sponsorship and AI labels. Route to the native app if a required label or licensed audio selection cannot be applied through this API.
2. Generate a short-lived fetchable HTTPS asset URL valid for ingestion. Do not expose directory listings or long-lived storage credentials.
3. Create a REELS media container against the authorized user ID. Persist its ID before polling.
4. Check status with bounded backoff. Wait for FINISHED. On ERROR inspect the cause. On expiry check publication history before replacing the container.
5. Publish with the creation ID once. The returned media ID becomes the analytics key. Verify ownership and permalink. A container alone is insufficient proof.
6. At collection time request compatible media and account metrics separately. Record the aggregation period, unavailable fields and current version. Never infer follows from a simultaneous account increase.

## Acceptance cases

Exercise a revoked token, expired asset URL, unsupported music, delayed container, missing insight and ambiguous publish response. The first four must leave an actionable reason. A missing metric remains null. An ambiguous response enters reconciliation. Verify disclosure and branded-content requirements in the native composer for the account. No Malaysian payout is budgeted without a current professional-dashboard offer and settled evidence.
