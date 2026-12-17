# Picture-based overlap audit

The numeric check (`overlap_check.ts`) samples a thin body outline. On one trench film it reported CLEAN while 38 spots clipped: it ignored arms and held props, never compared cards with each other, and tested poses from before the motion filter. This audit works from the rendered picture instead, so it sees exactly what the viewer sees.

## What it does

For every frame, at 432x768 resolution, it renders:

1. the world's depth, with every character card hidden and grass skipped;
2. each card alone, with everything it holds.

A painted card pixel is a **hit** when set geometry along the same ray is within T = 0.11·s m of the card. That distance is the body's half-thickness. Floor pixels at or below feet + 0.05 m don't count (+ 0.08 m for actors on open ground).

- **Buried** (red in the overlay): the set is in front of the card. The card is inside the object.
- **Touching** (cyan): the set is just behind the card.

Two cards are a **pair** when both paint a pixel within 0.1·(s1+s2) m of each other.

Each hit records:
- `id`, `n` (pixels), `nIn` (buried pixels) and `box`;
- `what`: the object hit. Unnamed meshes are named by geometry and colour, e.g. `Mesh:BoxGeometry:#ffffff:inst`;
- `at`: the world point;
- `grid`: 27x48 cells, where 1 = touching and 2 = buried;
- `dbg`: the list of objects along that ray.

## Wiring (once per project)

1. Copy `audit.tsx` to `src/`, and `audit.mjs`, `audit_overlay.py`, `render_ranges.mjs` and `cam_check.ts` to `tools/`. Copy `overlap_check.example.ts` to `tools/overlap_check.ts` and point its imports at your own ground, collision and prop-path modules.
2. In the light kit, the card's visible mesh carries `userData={{ cardVis: id }}`. The skill's `lightkit.tsx` already has it.
3. Mark set dressing that may overlap on purpose with `userData={{ auditSkip: true }}` (grass blades, fog volumes).
4. In `Scene.tsx`, add these lines:
   ```tsx
   import { getInputProps } from 'remotion';
   import { AuditPass, AUDIT } from './audit';
   const AUDIT_ON = !!(getInputProps() as any).audit;
   ```
   - Set `AUDIT.actors = actors` each frame.
   - Render `{AUDIT_ON ? <AuditPass frame={frame}/> : <LightPost .../>}`.

## Use

```
COMP=Film node tools/audit.mjs 0 1530                 # whole film (COMP = composition id, default Film), about 20 min; writes out/audit.jsonl
AUDIT_OUT=out/a_s4.jsonl node tools/audit.mjs 268 333 # one shot
node tools/stills.mjs chk 300 482                     # stills of flagged frames
python tools/audit_overlay.py out/a_s4.jsonl chk 300 482   # red and cyan cells over the stills
```

Look at every flag on the overlay. Fix it in the pose, the path, the prop or the camera, then re-audit until the frame count is 0. Then run the numeric check as well, which still catches unsupported feet.

Flags that are not clipping, but do need a deliberate decision:
- contact that's meant to happen (a hand on a shoulder);
- particles inside the body's thickness.

Record either kind in the brief.
