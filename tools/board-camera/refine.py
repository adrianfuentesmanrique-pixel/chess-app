"""Pull rough corners (a1, h1, h8, a8) onto the board's grid lines (dev only).

Round 2's photos defeat snap(): its cream-colour test was tuned on round 1's
light. This works on edges instead: the board is warped flat by the corners,
and the corners are moved (coordinate descent, 24 -> 1 px steps) to make the
9 + 9 grid lines sit on the strongest light/dark edges, with light cells
where light cells belong (so a one-square shift scores badly). It is what the
app would do after the user drags the corners roughly.
"""
import cv2, numpy as np

S = 48                     # px per cell in the flat board
DST = np.float32([[0, 8 * S], [8 * S, 8 * S], [8 * S, 0], [0, 0]])   # a1 bottom-left

def flat(gray, c):
    M = cv2.getPerspectiveTransform(np.float32(c), DST)
    return cv2.warpPerspective(gray, M, (8 * S, 8 * S), flags=cv2.INTER_LINEAR)

def score(gray, c):
    f = flat(gray, c).astype(np.float32)
    gx = np.abs(cv2.Sobel(f, cv2.CV_32F, 1, 0, ksize=3)); gy = np.abs(cv2.Sobel(f, cv2.CV_32F, 0, 1, ksize=3))
    on = np.mean([gx[:, min(k * S, 8 * S - 2)].mean() for k in range(1, 8)] + [gy[min(k * S, 8 * S - 2), :].mean() for k in range(1, 8)])
    off = np.mean([gx[:, k * S + S // 2].mean() for k in range(8)] + [gy[k * S + S // 2, :].mean() for k in range(8)])
    # parity: a1 (bottom-left in the flat image) is dark
    m = S // 4
    cells = np.array([[np.median(f[r * S + m:(r + 1) * S - m, q * S + m:(q + 1) * S - m]) for q in range(8)] for r in range(8)])
    light = np.array([[(q + (7 - r)) % 2 == 1 for q in range(8)] for r in range(8)])
    par = np.median(cells[light]) - np.median(cells[~light])
    return on - off + 0.5 * par

def refine(img, corners, reach=30):
    """reach: how far (px) a corner may move from where it was marked."""
    gray = cv2.GaussianBlur(cv2.cvtColor(img, cv2.COLOR_BGR2GRAY), (3, 3), 0)
    c0 = c = np.array(corners, np.float64); best = score(gray, c)
    for step in (24, 12, 6, 3, 1):
        improved = True
        while improved:
            improved = False
            for i in range(4):
                for d in range(2):
                    for s in (step, -step):
                        t = c.copy(); t[i, d] += s
                        if abs(t[i, d] - c0[i, d]) > reach: continue
                        v = score(gray, t)
                        if v > best: best, c, improved = v, t, True
    return c, best

def homography(corners):
    return cv2.getPerspectiveTransform(np.float32([[0, 0], [8, 0], [8, 8], [0, 8]]), np.float32(corners)).astype(np.float64)
