# Python media service

```mermaid
sequenceDiagram
  participant L as Laravel
  participant P as Python
  participant S as Object storage
  L->>P: Signed manifest with attempt and fence
  P-->>L: Accepted job ID
  P->>S: Fetch scoped inputs
  P->>P: Probe, render, verify
  P->>S: Write immutable output
  P-->>L: Signed completion and digest
  L->>S: Verify object before attachment
```

The media service works on one manifest at a time per slot. Laravel may poll by job ID if a callback is lost. A repeated request with identical digest returns the original job. A worker restarted without local state allows Laravel to inspect output and reconcile before a new attempt starts.

## Worker boundaries

- **media** verifies byte counts, hashes, stream count, container and decoded resource limits. Quarantine unsupported or oversized input.
- **analysis** extracts bounded frames, shot timing and embeddings from permitted media. Record model, frame timestamps and confidence.
- **audio** produces timed transcription, loudness readings and aligned speech segments. Preserve language and confidence for correction.
- **rendering** uses an allowlisted FFmpeg operation graph. Progress is measured against the approved timeline. Report output dimensions, duration, frame rate, streams, loudness and checksum.
- **learning** receives eligible pseudonymous feature rows and returns aggregate estimates with cohort definition and uncertainty. It cannot deploy a strategy.

## Resource contract

Each manifest declares maximum input bytes, decoded frames, pixel count, wall time, scratch bytes and output bytes. Reject absent ceilings. Use a private working directory per attempt. Disable arbitrary network input in decoders. Fetch approved objects through a separate restricted transfer step. Use short-lived read grants per input and one write grant for a new object key. Do not mount provider secrets or the database into a renderer.

Set an initial heartbeat of 15 seconds. After three missed beats mark work suspect, inspect job status and output, then fence any expired lease before reassigning. Cancellation terminates subprocesses and prevents attachment. Always clean up scratch data, with a separate abandoned-directory sweep after worker failure.

**Tests.** A corrupt stream fails before composition. Revoked access aborts input fetch. A valid render with a mismatched checksum remains quarantined. A late callback after replacement cannot overwrite a newer scene. See [message contracts](api-contracts.md).
