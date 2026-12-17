# Editing the vertical master

```mermaid
flowchart LR
  A[Inspect accepted inputs] --> B[Normalize frame and time bases]
  B --> C[Trim and assemble]
  C --> D[Mix audio and captions]
  D --> E[Encode master]
  E --> F[Inspect decoded result]
  F --> G[Prepare account exports]
```

## Initial internal preset

Use a 1080 × 1920 vertical canvas, 30 constant frames per second and 48 kHz audio for the test master. Use a widely decodable H.264/AAC MP4 review copy. These are engineering defaults. Validate each destination's actual export profile separately and preserve the highest-quality usable source.

| Operation | Rule | Defect to catch |
|---|---|---|
| Inspect | Read orientation, duration, time base, colour and stream metadata | Rotation ignored or audio missing unexpectedly |
| Normalize | Apply orientation, scale proportionally, crop around approved focus or pad | Face cut off or text stretched |
| Trim | Convert shared beat boundaries to frame indices once | Duplicated or lost frames at cuts |
| Join | Match stream properties and account for any transition overlap | Final timeline shorter than expected |
| Mix | Preserve dialogue clarity, reduce music under speech, manage peaks and silence | Clipped bell or masked words |
| Caption | Align to speech, retain Unicode and manually verify Malay terms | Unreadable line breaks or interface overlap |
| Export | Derive from approved master, record encoder settings and checksum | Repeated quality loss from re-encoding prior exports |
| Inspect | Decode the complete output, extract representative thumbnails | Corrupt ending, black frame or desynchronization |

## Twelve-second edit decision list

At 30 fps the master has 360 frames. Use half-open frame ranges 0–60, 60–240 and 240–360. A bell at 2.2 s lands at frame 66. Preserve a deliberate pause before the reaction. Place the paper slide at the exact visible movement and match the last pose to the opening. A twelve-second stereo track contains 576,000 sample frames at 48 kHz before codec padding.

For dialogue-free comedy, evaluate once muted and once through a phone speaker. For ASMR compare the intended transient with the visible contact point. For spoken content retain a clean stem and editable timed captions. Check accented text, language switching and caption placement with account-specific interface masks.

## Reproducibility

Persist the edit decision list, asset hashes, trim windows, tool versions, preset revision, fonts, rights references, audio gains and final probe. Run FFmpeg with validated structured arguments and bounded temporary storage. No shell fragments from prompts may reach the worker. A failed export leaves the master intact and a new attempt writes a separate object.

**Test** — Rebuild from the same manifest. Require matching timing, stream properties and accepted cue locations. Check that a caption-only change reuses source clips and triggers destination reapproval.
