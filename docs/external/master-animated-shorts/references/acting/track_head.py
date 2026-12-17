# Measure head travel per frame, in head diameters, to compare our motion with a reference clip (LOOK_MOTION.md, step 7).
# Tracks the largest bright, low-saturation blob (an off-white head) near a start point.
#
#   python track_head.py <video> <start_s> <frames> <x> <y> [label]
#   e.g. python track_head.py out/film_v3.mp4 12.4 45 560 700 walk
#
# Run it on the same kind of action in your render and in a reference clip you have the rights to study.
# Between accents, the head should move as little in ours as in the reference.
import sys, json
import cv2, numpy as np

def frames(vid, t0, n):
    cap = cv2.VideoCapture(vid); cap.set(cv2.CAP_PROP_POS_MSEC, t0 * 1000)
    out = []
    for _ in range(n):
        ok, f = cap.read()
        if not ok: break
        out.append(f)
    return out

def track(vid, t0, n, c0):
    c = np.array(c0, float); rows = []; prevA = None
    for f in frames(vid, t0, n):
        hsv = cv2.cvtColor(f, cv2.COLOR_BGR2HSV)
        m = ((hsv[..., 2] > 200) & (hsv[..., 1] < 40)).astype(np.uint8)
        k, lab, st, cen = cv2.connectedComponentsWithStats(m, 8)
        best = None; bd = 1e9
        for j in range(1, k):
            a = st[j, 4]
            if a < 800: continue
            d = np.hypot(*(cen[j] - c))
            if prevA: d += abs(np.log(a / prevA)) * 80
            if d < bd: bd = d; best = j
        if best is None or bd > 250: rows.append(None); continue
        c = cen[best]; prevA = st[best, 4]
        rows.append((float(c[0]), float(c[1]), float(2 * np.sqrt(st[best, 4] / np.pi))))
    return rows

if __name__ == '__main__':
    vid, t0, n, x, y = sys.argv[1], float(sys.argv[2]), int(sys.argv[3]), float(sys.argv[4]), float(sys.argv[5])
    label = sys.argv[6] if len(sys.argv) > 6 else 'track'
    r = track(vid, t0, n, (x, y))
    json.dump({label: r}, open(label + '_track.json', 'w'))
    ok = [p for p in r if p]
    if not ok: print(label, 'lost'); sys.exit(1)
    D = np.median([p[2] for p in ok])
    print(f'{label}: head diam ~{D:.0f}px, tracked {len(ok)}/{len(r)}')
    print(' f:  dx/D  dy/D  size  speed(D/f)')
    prev = None
    for i, p in enumerate(r):
        if not p: print(f'{i:3d}  --'); continue
        sp = 0 if prev is None else np.hypot(p[0] - prev[0], p[1] - prev[1]) / D
        print(f'{i:3d} {(p[0]-ok[0][0])/D:+.2f} {(p[1]-ok[0][1])/D:+.2f} {p[2]/D:.2f} {sp:.3f}'); prev = p
