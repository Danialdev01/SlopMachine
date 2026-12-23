# Spec
Bound film previews and reuse deterministic Explainer scenes in FilmWorker, Writers, config and tests.
# Todo
- [x] Inspect cache and worker
- [x] Implement budget and fallback
- [x] Test offline
44 tests passed. Strengthened slow CLI regression separately passed. Local Chromium fallback stills 5.859 s, MP4 212.988 s (903 frames). Modal blocking HTTP may overrun. No speedup baseline.
