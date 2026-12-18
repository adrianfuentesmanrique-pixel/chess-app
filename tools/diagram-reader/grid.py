"""Find a flat diagram's 8x8 grid (dev mirror of what the app will do).

For a screenshot or a scanned page: the 9 vertical and 9 horizontal square
edges are evenly spaced and stronger than anything else, so the board is the
(start, step) whose 9 teeth sit on the most edge. Returns the corners
(a8 top-left, h8, h1, a1 clockwise) or None. cut() turns corners into 64
grey 32x32 squares, the same way gen.py cuts the practice boards.
"""
import numpy as np, cv2

def _comb(prof, lo, hi, smin, smax):
    best = (-1, 0, 0)
    n = len(prof)
    for step in np.arange(smin, smax, .25):
        for start in range(lo, int(hi - 8 * step)):
            idx = (start + np.arange(9) * step).round().astype(int)
            if idx[-1] >= n: break
            on = prof[idx].sum() + .5 * (prof[np.clip(idx - 1, 0, n - 1)].sum() + prof[np.clip(idx + 1, 0, n - 1)].sum())
            mid = (start + (np.arange(8) + .5) * step).round().astype(int)
            sc = on / 2 - prof[mid].sum()
            if sc > best[0]: best = (sc, start, step)
    return best

def find_grid(img):
    g = cv2.cvtColor(img, cv2.COLOR_BGR2GRAY).astype(np.float32) if img.ndim == 3 else img.astype(np.float32)
    H, W = g.shape
    dx = np.abs(np.diff(g, axis=1)); dy = np.abs(np.diff(g, axis=0))
    # only long edges: smooth along the edge direction so hatching and pieces count less
    dx = cv2.blur(dx, (1, 15)); dy = cv2.blur(dy, (15, 1))
    px = np.median(dx, axis=0); py = np.median(dy, axis=1)
    side = min(H, W)
    bx = _comb(px, 0, W, side / 8 * .55, side / 8 * 1.02)
    by = _comb(py, 0, H, max(bx[2] * .9, 4), bx[2] * 1.1 + .01)
    if bx[0] <= 0 or by[0] <= 0: return None
    x0, sx, y0, sy = bx[1] + .5, bx[2], by[1] + .5, by[2]
    return np.float32([[x0, y0], [x0 + 8 * sx, y0], [x0 + 8 * sx, y0 + 8 * sy], [x0, y0 + 8 * sy]])

def cut(img, corners, cell=32):
    B = 8 * cell
    M = cv2.getPerspectiveTransform(np.float32(corners), np.float32([[0, 0], [B, 0], [B, B], [0, B]]))
    gray = cv2.cvtColor(img, cv2.COLOR_BGR2GRAY) if img.ndim == 3 else img
    flat = cv2.warpPerspective(gray, M, (B, B), flags=cv2.INTER_AREA, borderMode=cv2.BORDER_REPLICATE)
    return flat.reshape(8, cell, 8, cell).transpose(0, 2, 1, 3)
