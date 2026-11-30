"""Step 1b: training squares from the videos in BoardPhotos\\videos.

Every STEP-th frame: find the board (detect.find_board), decide which side
White sits (the board finder only knows the grid up to a half turn, and the
camera walks round the board), cut the 64 squares and label them from the
video's known position (common.VIDEO_FEN). Writes out\\video_<name>.npz and
out\\video_<name>_check.jpg (a few frames with the labels drawn, for a look).

The half turn is decided by the pieces: under the right turn the squares
holding White's (light, boxwood) pieces are brighter than those holding
Black's. A frame where the two turns are too close to call is dropped, so a
wrong label never goes into training.
"""
import cv2, numpy as np, os, sys
from common import VIDEO_FEN, PHOTOS, CLS, grid_fen, out
from detect import find_board, to_img
from crops import square_crops, focal_estimate

STEP = 10          # every 10th frame: 3 a second
MIN_MARGIN = 12    # brightness gap (0-255) needed to trust the half turn

def body_light(c):
    """Mean grey of the part of each cut where a piece's body is."""
    g = c.mean(axis=-1)
    return g[:, :, 38:86, 12:36].mean(axis=(2, 3))   # 8x8

def pick_turn(c, g):
    L = body_light(c)
    def score(rot):
        w, b = [], []
        for i in range(8):
            for j in range(8):
                ch = g[7 - i][7 - j] if rot else g[i][j]
                if ch == '.': continue
                (w if ch.isupper() else b).append(L[i, j])
        return np.mean(w) - np.mean(b)
    a, b = score(False), score(True)
    return (a < b), abs(a - b)

MIN_CHECKER = 0.35   # cream share, light empty squares minus dark empty squares

def checker(f, H, g):
    """How well the grid sits on the board: on the empty squares, the light
    ones must be cream and the dark ones not. A grid one square off swaps them."""
    from detect import cream_mask
    m = cream_mask(f) > 0
    hh, ww = m.shape
    light, dark = [], []
    for i in range(8):
        for j in range(8):
            if g[i][j] != '.': continue
            pts = to_img(H, [[i + a, j + b] for a in (.3, .5, .7) for b in (.3, .5, .7)]).astype(int)
            vals = [m[y, x] for x, y in pts if 0 <= x < ww and 0 <= y < hh]
            if not vals: continue
            ((light if (i + j) % 2 else dark)).append(np.mean(vals))
    if len(light) < 3 or len(dark) < 3: return 0.0
    return float(np.mean(light) - np.mean(dark))

ROT = np.array([[-1, 0, 8], [0, -1, 8], [0, 0, 1]], np.float64)

names = sys.argv[1:] or sorted(VIDEO_FEN)
for v in names:
    path = os.path.join(PHOTOS, 'videos', v + '.mp4')
    if not os.path.exists(path): print(v, 'missing'); continue
    g = grid_fen(VIDEO_FEN[v])
    cap = cv2.VideoCapture(path)
    frames = []
    k = 0
    while True:
        ok = cap.grab()
        if not ok: break
        if k % STEP == 0:
            ok, f = cap.retrieve()
            if ok:
                s = 1600 / max(f.shape[:2])
                if s < 1: f = cv2.resize(f, None, fx=s, fy=s, interpolation=cv2.INTER_AREA)
                H, info = find_board(f)
                if H is not None: frames.append((f, H))
        k += 1
    if not frames: print(v, 'no board in any frame'); continue
    h, w = frames[0][0].shape[:2]
    fs = [x for x in (focal_estimate(H, w, h) for _, H in frames) if x]
    foc = float(np.median(fs)) if fs else 0.4 * max(w, h)
    X, Y, kept, unsure, badgrid, checks = [], [], 0, 0, 0, []
    for n, (f, H) in enumerate(frames):
        c, _ = square_crops(f, H, foc)
        rot, margin = pick_turn(c, g)
        if margin < MIN_MARGIN: unsure += 1; continue
        if rot:
            H = H @ ROT
            c, _ = square_crops(f, H, foc)
        if checker(f, H, g) < MIN_CHECKER: badgrid += 1; continue
        for i in range(8):
            for j in range(8):
                X.append(c[i, j]); Y.append(CLS.index(g[i][j]))
        kept += 1
        if len(checks) < 6 and n % max(1, len(frames) // 6) == 0:
            vis = f.copy()
            for i in range(8):
                for j in range(8):
                    x, y = to_img(H, [[i + .5, j + .5]])[0].astype(int)
                    ch = g[i][j]
                    if ch != '.': cv2.putText(vis, ch, (x - 8, y + 8), 0, 0.9, (0, 255, 0) if ch.isupper() else (255, 0, 255), 3)
            checks.append(cv2.resize(vis, (640, 360)))
    np.savez_compressed(out(f'video_{v}.npz'), X=np.array(X, np.uint8), Y=np.array(Y, np.uint8))
    if checks:
        while len(checks) % 2: checks.append(np.zeros_like(checks[0]))
        cv2.imwrite(out(f'video_{v}_check.jpg'), np.vstack([np.hstack(checks[i:i + 2]) for i in range(0, len(checks), 2)]))
    print(f'{v}: {k} frames, {len(frames)} with a board, {kept} kept, {unsure} dropped (turn unclear), {badgrid} dropped (grid off), focal {foc:.0f}', flush=True)
