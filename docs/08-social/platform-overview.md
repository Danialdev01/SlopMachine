# Account capabilities and launch decisions

Reviewed 2026-12-12. This is a design for one owner. No permissions, quota, creator eligibility or integration tests have been obtained. Follow the linked adapter notes for primary sources and scope names.

| Capability | [YouTube](youtube.md) | [Instagram](instagram.md) | [TikTok](tiktok.md) |
|---|---|---|---|
| Identity | Google OAuth, confirm channel | Instagram Login, professional account | Login Kit and approved scopes |
| Upload | Data API after access checks | Reels container and publish | Manual export first |
| Public release | Verify project restrictions and returned status | Publishing permission and eligible account | Personal uploader excluded from Direct Post design |
| Schedule | Private unpublished video with publishAt when supported | App timer and fresh container | Reminder to owner |
| Hand-off | Studio export | Native app export | File or approved inbox hand-off |
| Views | Data API and Analytics, different definitions | Media insights if available | Public video counts |
| Watch time and retention | Compatible owner reports only | Request supported Reel measures, no assumed retention curve | No Display API watch duration assumed |
| Shares and saves | Analytics shares, playlist adds differ from saves | Shares and saved where returned | Share count, saves unknown |
| Growth | Channel totals and eligible report attribution | Account insights where available | Account stats with permission, no post attribution assumed |
| Comments and replies | Threads, replies, separate write permission | Authorized owned media | Native app for personal workflow |
| Revenue | Eligible monetary reports | Owner statement | Owner statement |
| Competitors | Permitted public data subject to terms | Restricted discovery, curated links first | Curated links, no blanket research access |
| AI disclosure | Evaluate realistic synthetic content | Check native label before release | AI label, confirm in app |
| Review | Verify OAuth, quota and audit status | Verify app access level for each account | Approved product and creator consent required |
| Malaysian revenue | YPP country listed, channel review still needed | Product and account dependent, unverified | Rewards access unverified, assume RM0 |

## Capability contract

Persist one capability per connection and operation with status (unknown, pending, granted, denied, expired), scope evidence, API version, last probe, expiry, review link and fallback. Read access never implies write access. The effective permission is the intersection of platform rules, actual grants, owner policy, current approval and live account state. Unknown blocks external actions. A scheduler cannot grant permission.

```mermaid
sequenceDiagram
    participant Owner
    participant App
    participant Provider
    Owner->>App: Select brand and requested operation
    App->>Provider: Redirect with bound state and minimal scopes
    Provider-->>App: Short lived authorization code
    App->>App: Validate state and exchange server side
    App->>Provider: Read authorized account identity
    Provider-->>App: Stable external ID and permissions
    App-->>Owner: Confirm account and audience
    Owner->>App: Bind connection to brand
```

Bind state to a one-use nonce, session, redirect URI, workspace and expiry. Use PKCE where supported. Encrypt tokens outside logs, serialize refreshes and invalidate stale grants. A changed channel ID requires fresh selection. On disconnect stop queued actions, revoke where possible and trigger source-specific deletion. Test replayed callbacks, a creator with two channels, mismatched workspace, revoked tokens and an expired grant at publish time.

See [release procedure](publishing.md), [metric handling](analytics.md) and [comment review](community-management.md).
