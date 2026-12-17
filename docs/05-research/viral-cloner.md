# ViralCloner

ViralCloner converts an eligible reference into a reusable creative hypothesis, an independently authored template and a set of proposed experiments. Its first output explains what the evidence actually permits.

```mermaid
flowchart TD
  A[URL or supplied media] --> B{Authorized evidence}
  B -->|Metadata only| C[Describe known fields and gaps]
  B -->|Licensed media| D[Inspect frames and audio]
  B -->|Unavailable| E[Request creator notes or authorized upload]
  C --> F[Creative hypotheses]
  D --> F
  F --> G[Abstract reusable structure]
  G --> H[Original concepts]
  H --> I{Originality review}
  I -->|Accepted| J[Versioned draft template]
  I -->|Too similar| H
  I -->|Unclear rights| K[Hold]
```

## Intake

Accept YouTube, Instagram, TikTok and Facebook references through enabled adapters. Other sources start as owner-entered notes or authorized media. Normalize known links into platform and content identifier. Allow only supported public destinations, reject arbitrary fetches and revalidate redirects. Never collect session cookies. An inaccessible link may remain an attribution record.

Record requester, purpose, source, retrieval time, allowed analysis, storage and training uses, evidence expiry, licence basis and whether any third-party asset is usable. Analysis permission alone grants no production or training permission. Confirm audiovisual streams are inspectable in an isolated worker within configured size and duration limits. Deduplicate by allowed source identifier or checksum.

## Analysis pass

| Dimension | Evidence | Derived description |
|---|---|---|
| Visual | Keyframes, transitions, frame dimensions | Framing, character placement, camera motion, light, contrast, colour, rendering style, subject visibility and movement intensity |
| Temporal | Presentation timestamps and cut candidates | Opening frame, first action, hook duration, shot lengths, speed changes, reveal, climax, closure and loop |
| Narrative | Observed action and permitted transcript | Premise, protagonist, conflict, escalation, surprise, payoff and unresolved questions |
| Audio | Licensed audio timing and speech events | Silence, delivery, speech speed, rhythmic cues, effect timing, music role |
| Audience | Dated permitted performance and viewer comments | Possible motivations to share, replay or follow, cultural fit and dialogue dependence |

Inspect opening and closing frames plus likely cuts. Sample intermediate frames more densely around action changes. Use presentation timestamps for variable-rate material. Store time-coded evidence IDs with confidence and alternate interpretations. If only a caption is available, leave cut count, sound and timing unknown. A high view count alone cannot establish why viewers watched.

## Worked transformation

Suppose an authorized café sketch shows a pet doing an ordinary job. The reusable device is the contrast between a serious worker and an absurd request. Discard its exact wording, shot order, recognizable visual elements and soundtrack. Keep a reference to the observation for audit. Build three new situations with independent art direction.

| New character and role | Escalation | Payoff |
|---|---|---|
| Oyen at a mamak counter | A receipt reaches the floor | The cat quietly slides back the menu |
| Rabbit running a produce stall | The display loses one carrot after each sale | A camera turn reveals a mountain of carrot tops |
| Capybara chairing a meeting | The presentation has a hundred slides | The chair closes the laptop and hands out pillows |

The first direction becomes the [worked template](../06-production/template-system.md). The proposed experiment tests opening on motion versus a customer cue. A change in the original reference's performance must never be recorded as an outcome for the new creative.

## Review and release

Compare independently authored concepts against the source and the brand catalogue for shared exact lines, logos, music, distinctive character design, scene order and highly similar visuals. Similarity scores route review and cannot establish rights. A reviewer records the differences, remaining concerns and permitted use. Regenerate within the attempt limit or hold. Preserve provenance through the final asset.

**Acceptance** — A metadata-only URL produces a qualified hypothesis without invented shot timings. An inaccessible reference requests authorized evidence. An expired licence blocks reuse. A copied sequence is rejected. An approved template retains source IDs and can generate a new story without passing reference footage to a generator.
