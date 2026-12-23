# Preview timing and Modal authentication

On 2026-12-22 the three local proxy failures followed writer calls of 549, 526 and 507 seconds. Each Modal reservation was released within two seconds. The failure happened at submission. The saved error grouped 401 and 403, so the records cannot determine which response occurred.

FilmTest covers the slow CLI writer, reusing its caption fallback for redraw and video, rejected health checks before reservation, and a waiting preview that expires even while the lane is locked. These four tests passed locally (84 assertions). The build passed. Browser fixture stills are flat red test images and cannot measure visual fidelity. No live provider calls or deployment.

The final Create browser run passed through download. The focused PHP suite passed 56 tests with two skips. Modal health, upload, poll, backoff and download use the preview time remaining. A 403 reports workspace access separately from a 401. Deploy the updated Modal worker before using video splitting.

One shared-CPU 1080x1920 5 fps fixture took 94.37 seconds before and 72.28 seconds after (1.31x). Its still went from 36.04 to 42.69 seconds with identical JPEG output. The separate animated caption fixture took 5.859 seconds for stills and 212.988 seconds for 903 video frames. These results do not establish 10x or production service latency.
Full Laravel suite passed 291 tests (7869 assertions), 8 skipped.
