"""Cut each square of each photo, with the room above it a piece stands in."""
import cv2, numpy as np, json
from detect import to_img

def focal_estimate(H, w, h):
    """The focal length one board view implies (principal point at the centre),
    or None. Noisy on a single view: take the median over many (a video)."""
    cx, cy = w / 2, h / 2
    G = np.array([[1, 0, -cx], [0, 1, -cy], [0, 0, 1]]) @ H
    h1, h2 = G[:, 0], G[:, 1]
    fs = []
    d = h1[2] * h2[2]
    if abs(d) > 1e-12:
        v = -(h1[0] * h2[0] + h1[1] * h2[1]) / d
        if v > 0: fs.append(np.sqrt(v))
    d = h1[2] ** 2 - h2[2] ** 2
    if abs(d) > 1e-12:
        v = -(h1[0] ** 2 + h1[1] ** 2 - h2[0] ** 2 - h2[1] ** 2) / d
        if v > 0: fs.append(np.sqrt(v))
    fs = [f for f in fs if 0.3 * max(w, h) < f < 3 * max(w, h)]
    return float(np.median(fs)) if fs else None

def camera(H, w, h, f_fixed=None):
    """Rotation and translation from the board homography, for a focal length.
    The photos: one phone, one lens, and the board alone pins the focal length
    badly (p3-2 came out at 2x), so it defaults to the value the clear shots
    agree on. A video passes the median over its frames."""
    cx, cy = w / 2, h / 2
    f = f_fixed if f_fixed else 0.4 * max(w, h)
    K = np.array([[f, 0, cx], [0, f, cy], [0, 0, 1]])
    M = np.linalg.inv(K) @ H
    lam = 1 / np.linalg.norm(M[:, 0])
    r1, r2, t = M[:, 0] * lam, M[:, 1] * lam, M[:, 2] * lam
    if t[2] < 0: r1, r2, t = -r1, -r2, -t
    r3 = np.cross(r1, r2)
    R = np.stack([r1, r2, r3], 1)
    # the camera must be on the +z side of the board
    C = -R.T @ t
    if C[2] < 0: R[:, 2] = -R[:, 2]
    return K, R, t, f

def project(K, R, t, P):
    X = (R @ np.asarray(P, float).T).T + t
    x = (K @ X.T).T
    return x[:, :2] / x[:, 2:3]

TALL = 1.9   # piece box height, in square widths (this set's king is ~1.8)
CW, CH = 48, 96

def square_crops(img, H, f=None):
    h, w = img.shape[:2]
    K, R, t, f = camera(H, w, h, f)
    out = np.zeros((8, 8, CH, CW, 3), np.uint8)
    for i in range(8):
        for j in range(8):
            m = 0.08
            P = [[i + a, j + b, z] for a in (m, 1 - m) for b in (m, 1 - m) for z in (0, TALL)]
            pts = project(K, R, t, P)
            x0, y0 = pts.min(0); x1, y1 = pts.max(0)
            # the box's own outline, stretched to a fixed 1:2 cut
            src = np.float32([[x0, y0], [x1, y0], [x1, y1]])
            dst = np.float32([[0, 0], [CW, 0], [CW, CH]])
            A = cv2.getAffineTransform(src, dst)
            out[i, j] = cv2.warpAffine(img, A, (CW, CH), flags=cv2.INTER_AREA, borderMode=cv2.BORDER_REPLICATE)
    return out, f
