# Keeping a recurring character recognizable

```mermaid
flowchart LR
  A[Original character brief] --> B[Approved reference sheet]
  B --> C[Versioned identity constraints]
  C --> D[Generate keyframes]
  D --> E{Identity check}
  E -->|Pass| F[Animate and inspect cuts]
  E -->|Mismatch| G[Repair affected frame]
  G --> E
```

## Oyen v1 continuity sheet

| Attribute | Locked identity | Permitted variation |
|---|---|---|
| Body | Orange domestic shorthair, compact build, four paws, rounded face | Seated or standing behind counter |
| Markings | Three dark forehead stripes and cream chin | Light changes with location |
| Clothing | Plain green apron with a single front pocket | A light flour smudge introduced in the script |
| Personality | Competent, impatient, deadpan | Small eye movements and slow head turns |
| Voice | Primarily silent, brief restrained Malay response if scripted | Approved licensed delivery only |
| Relationships | The regular customer tests Oyen's patience | Different requests each episode |
| Behaviour | Performs work seriously, responds without cruelty | Different everyday workplace tasks |

## Reference workflow

1. Approve original front, side, three-quarter and expression views. Preserve rights evidence, creator, checksum, consent, expiry and allowed uses for each reference.
2. Tag locked traits separately from temporary scene state. Store the initial and final position of props, paw touching the menu, stage direction, lighting and visible flour for each cut.
3. Attach the same reference version to eligible generation requests. Where conditioning is unavailable, test a keyframe first and require manual comparison before motion generation.
4. Inspect the first action, middle pose, closing frame and each cut against the sheet. Compare selected frames side-by-side. Automated similarity can flag drift. Human review resolves ambiguous cases.
5. Repair the shortest affected interval. A deliberate redesign starts a new character version and a continuity note.

## Worked defect

In scene two, the apron pocket disappears and the order slip reverses direction. Keep the accepted entrance and exit frames, restore the pocket in a replacement keyframe and lock the slip's motion from screen right. Generate just that shot if funds permit. Recheck the adjacent cuts before assembly.

**Release check** — Confirm the same identity throughout, anatomically coherent action, documented reference provenance and no newly visible logos. Revoke one reference and verify its dependent pending shots are blocked.
