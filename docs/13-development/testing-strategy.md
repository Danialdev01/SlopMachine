# Engineering test plan

Run future CI without live accounts, spend or public writes. Use a fake clock, deterministic provider adapters, synthetic metrics, two isolated workspaces and rights-cleared short clips. Run database concurrency cases against PostgreSQL. Record exact FFmpeg and provider fixture versions. A live smoke test is a separate, authorized exercise.

| Layer | Injection | Expected observable result |
|---|---|---|
| Unit | Denominator zero, unknown shares and mixed time windows | No fake zero, no invalid ratio |
| Financial | Two RM4 jobs race against RM5 balance | One reservation wins, RM1 remains |
| Financial | Paid failure followed by duplicate receipt | Charge once, no usable asset, fresh approval if cap reached |
| Contract | Invalid model JSON or invented tool request | No execution, bounded repair or hold |
| Contract | Old signed result arrives after a replacement worker | Ignore stale result for selection, reconcile costs |
| Integration | Worker crashes during encoding | Partial file inaccessible to publishing, replace only affected scene |
| Integration | Storage unavailable or expired signed URL | Preserve revisions, reacquire permitted access, verify digest |
| Feature | Revoke grant after approval | Reconnect required before any upload |
| Feature | Change caption or visibility after approval | Previous decision no longer authorizes release |
| Delivery | Provider quota exhausted or one destination rejected | Respect cooldown, preserve successful destinations |
| Delivery | Upload succeeded but response was lost | Reconcile existing ID before any new transfer |
| Media | Silence, frozen frames, unreadable subtitles or corrupt tail | Distinguish intentional quiet from errors, human review for ambiguity |
| Analytics | No observations and later a delayed burst | Missing state then revised evaluation, original timestamps retained |
| Statistics | One very large outlier and four ordinary posts | Preserve uncertainty, no automatic promotion |
| Regression | New strategy reduces quality | Freeze allocation and restore prior version |
| Operations | Pause between claim and submission | No unsent external request, accepted effects reconciled |
| Security | Foreign tenant ID, forged callback, untrusted URL or comment instruction | Deny access, reject callback or input, no credential exposure |
| Recovery | Restore backup with a pending publication | Disable outbound calls until reconciliation finishes |

## Pilot test data

Use two accounts with deliberately similar display names, a shared project with three destinations, one confirmed post, one delayed container and one owner hand-off. Simulate two workers, a repeated provider notification, currency rounding and a revocation. Count external submissions, accepted publications, charges, selected assets and deleted data. Test by injecting failure between each irreversible operation and its receipt.

For media, inspect the decoded stream and presentation timestamps. A 12-second target at 30 frames per second should contain 360 video frames for an exact constant-rate fixture. Check the first and last frames, speech synchronization, caption position and sound mix by eye and ear. Schema acceptance alone cannot establish creative quality.
