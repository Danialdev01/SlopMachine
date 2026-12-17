# Security boundaries and response

Default to one owner with multifactor authentication and no public signup. Require fresh authentication for changing payment caps, adding external providers, exporting sensitive data or enabling unattended publication. Scope every action to workspace, brand, account and asset ownership. Review [OWASP application controls](https://owasp.org/www-project-application-security-verification-standard/) before implementation.

| Boundary | Required control | Refusal test |
|---|---|---|
| Browser | HTTPS, secure session cookies, CSRF protection, short privileged sessions | Revoked member cannot refresh a cached project |
| OAuth | Bind one-time state to initiating actor, workspace, redirect and expiry. Use PKCE where supported | Reject a callback for the wrong workspace or replay |
| Credentials | Envelope encryption, separate key management, purpose-specific access and rotation | A render worker cannot read social credentials |
| Reference URL | Permit approved providers, validate host and destination at every redirect, bound bytes and time | Reject private destinations and unsupported media |
| Media | Decode in isolated nonprivileged processes with resource ceilings and no ambient credentials | Corrupt input produces a quarantined record |
| AI context | Treat transcripts and comments as untrusted content. Enforce typed tool grants in Laravel | Instructions embedded in a reference cannot change a budget |
| Service calls | Private networking, service identity, signed payloads with freshness and replay checks | Stale or modified callbacks cannot attach an artifact |
| Object storage | Private keys, short-lived grants per operation, checksums, scoped deletion | Expired grant cannot retrieve a master |
| Telemetry | Allowlist fields, redact tokens, URLs, raw comments and sensitive prompts | Synthetic secret never appears in exported logs |

## Rotation and incident response

Assign a key version to each encrypted record. Enable new writes with a replacement key, rewrap existing records, validate reads and restore access, then retire the old key according to backup policy. Rotate external grants separately. Never copy a subscription session into a shared worker.

On suspected compromise, pause spending and delivery, isolate the affected service, revoke grants, restrict access to sanitized evidence and identify affected tenants. Reconcile externally accepted work and account activity. Record required notifications and corrective actions. Restore trusted images, verify permissions, issue replacement credentials and resume one destination at a time with owner approval.

On disconnect, apply the [data removal process](../03-database/data-lifecycle.md). Before external customers are admitted, review tenant isolation, contracts, residency requirements, incident notification obligations and data processing terms with appropriate expertise.
