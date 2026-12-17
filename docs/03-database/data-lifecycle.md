# Collection, retention and removal

Each retained object has a purpose, source, owner, lawful access basis, review deadline and applicable destination restrictions. Apply the earliest required expiry. A business preference to retain history cannot extend a provider limit. Use the following as proposed local defaults pending platform review.

| Class | Default handling | Removal or renewal |
|---|---|---|
| A — ownership | Active workspace, brand or user configuration | Revoke promptly and erase identifiers on closure subject to required records |
| S — secret | Store secret references and grants only | Revoke on disconnect, rotate on compromise and invalidate cached grants |
| C — creative | Approved first-party versions while in use | Review annually, purge rejected drafts after 30 days unless held for active review |
| M — media | Scratch 24 hours, failed 7 days, intermediate 14 days, unused alternatives 30 days | Retain published masters and active identity references only while permitted and required |
| P — platform | Permission-bound observations and comments | Require source-specific expiry and refresh checks before any import, refresh, aggregation or reuse |
| X — execution | Sanitized diagnostics for 30 days | Retain compact operation identity while reconciliation or duplicate risk persists |
| L — learning | Derived evidence reviewed every 90 days | Inherit source restrictions, remove stale embeddings and recompute affected evidence |
| F — finance | Minimal ledger for the applicable accounting period | Verify local requirements before launch, segregate identity from financial facts |
| O — audit | Restricted events reviewed after 90 days | Extend only with documented necessity and release holds explicitly |

## Disconnect and erasure

1. Disable scheduled operations, revoke grants, invalidate caches and prevent new inference on the source.
2. Resolve outstanding side effects using permitted evidence. Unresolved charges remain visible as exceptions.
3. Traverse lineage to media, thumbnails, transcripts, calls, comments, metrics, embeddings, exported datasets and derived insights. Block affected outputs during review.
4. Purge restricted data and object versions. Recompute eligible aggregates and withdraw strategies that no longer have support. Exclude affected datasets from future use and review any trained model before reactivation.
5. Save minimal deletion receipts with counts and deadlines. Reapply erasure records before opening restored backups. Alert on incomplete deletes.

## Storage reconciliation

Use immutable opaque object keys with workspace prefix, asset ID and revision. Compare manifests, object byte counts and digests nightly. Quarantine an orphan until in-flight writes are excluded. Flag a missing master for restore and stop dependent publication. Require a signed rights record for every production input.

**Test.** Expire a reference used by two drafts and one experiment. Both drafts should lose access, the experiment should report reduced coverage and a subsequent restore should not resurrect the reference.
