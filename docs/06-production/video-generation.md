# Selecting and generating a scene

Use the least expensive eligible method that can convey the intended beat. Compare current [provider capabilities](../14-references/provider-comparison.md) before choosing a route. A scene's narrative duration and provider billing duration may differ.

| Method | Use | First validation |
|---|---|---|
| Text to video | A one-off imaginary material | First frame communicates the premise |
| Image to video | Oyen's recurring appearance | Keyframe passes continuity review |
| Multiple references | A recurring set and cast | References stay distinct and are permitted |
| Start and end frames | A loop or controlled reveal | End pose can return to first pose |
| Audio-driven animation | Talking laptop | Mouth timing matches a licensed line |
| Independent scenes | Longer dramatic episode | Adjacent positions and screen direction match |
| Deterministic composition | Titles, overlays and reframing | No need to regenerate source footage |

## Shot request fixture

```json
{
  "project":"P12",
  "scene":"s3",
  "attempt":1,
  "intent":"return the menu with deadpan timing",
  "start_ms":8000,
  "end_ms":12000,
  "references":["oyen.v1","counter.v2","end-s2"],
  "aspect":"9:16",
  "camera":"eye-level locked medium shot",
  "lighting":"morning daylight from left",
  "action":"slide menu to screen right, resume roti flip",
  "delivery":"silent, deliberate glance",
  "audio":"paper slide and room tone in separate stems",
  "provider":"fixture",
  "model":"fixture-v1",
  "parameters":{"requested_seconds":5,"seed":44},
  "quote":{"currency":"MYR","maximum_minor":200},
  "reservation":"B12"
}
```

Only include a seed where supported. It helps track an attempt and does not guarantee identical results. The five-second source yields a four-second edit with one second available for handles. Quote all five seconds plus applicable inputs and minimums.

## Worker result

Record provider request ID, effective model and settings, source and accepted intervals, actual dimensions, time base, checksum, storage key, cost receipt, attempt number, predecessor, rejection reason and quality status. Preserve source clips until the configured review window ends.

Allow one active request per scene and attempt. On timeout, poll the existing job under a bounded deadline. If no result can be confirmed, keep spend reserved and hold. For a technical failure, request a targeted change with a fresh quote. If the model cannot keep identity stable, compare a conditioned alternative against the same rubric.

**Acceptance** — Trim a five-second fixture to the correct interval, reject missing frames and record the complete charge. A second callback with the same request ID cannot create another billable attempt.
