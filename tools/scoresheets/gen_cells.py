"""Synthetic move boxes for the handwriting reader (dev only).

Each box looks like a cells.py cut: 160x56 grey, the two printed rules at
y~11.5 and y~44.5, column rules at the sides, the move written in a script
font with per-letter wobble, bits of the rows above and below spilling in.
  python gen_cells.py <out.npz> <count> --seed N [--show file.jpg]
Labels are the text as written (Spanish or English letters, 0-0 castling).
"""
import sys, numpy as np, cv2
from PIL import Image, ImageDraw
from gen_sheet import FONTS, font, move

W, H = 160, 56
R0, R1 = 11.5, 44.5
ALPHA = 'abcdefgh12345678CATDRNBQKx+=-0'


def norm_label(s):
    s = s.replace('O', '0').replace('o', '0')
    return ''.join(c for c in s if c in ALPHA)


def write(r, text, fpath, size, ink, slant):
    """Letters one by one with jitter, on a transparent canvas. Returns L image (ink=255)."""
    cv = Image.new('L', (W * 3, H * 3), 0); d = ImageDraw.Draw(cv)
    x, base = 20, H * 1.6
    fnt = font(fpath, size)
    for ch in text:
        s = int(size * r.uniform(0.85, 1.15)); f = font(fpath, s) if s != size else fnt
        y = base + r.normal(0, size * 0.06)
        d.text((x, y), ch, font=f, fill=255, anchor='ls')
        w = d.textlength(ch, font=f)
        x += w * r.uniform(0.8, 1.15) + r.normal(0, 1.5)
    a = np.array(cv)
    ys, xs = np.where(a > 40)
    if not len(xs): return None
    a = a[max(0, ys.min() - 2):ys.max() + 3, max(0, xs.min() - 2):xs.max() + 3]
    sh = np.float32([[1, slant, -slant * a.shape[0] / 2], [0, 1, 0]])
    a = cv2.warpAffine(a, sh, (a.shape[1] + int(abs(slant) * a.shape[0]) + 4, a.shape[0]))
    k = int(r.integers(-1, 2))
    if k > 0: a = cv2.dilate(a, np.ones((2, 2), np.uint8))
    if k < 0 and a.shape[0] > 30: a = cv2.erode(a, np.ones((2, 2), np.uint8))
    return a


def place(r, canvas, a, cx, cy, h):
    sc = h / max(a.shape[0], 1)
    a = cv2.resize(a, (max(1, int(a.shape[1] * sc)), max(1, int(h))), interpolation=cv2.INTER_AREA)
    if a.shape[1] > W * 1.05:
        a = cv2.resize(a, (int(W * 1.05), a.shape[0]), interpolation=cv2.INTER_AREA)
    x0, y0 = int(cx - a.shape[1] / 2), int(cy - a.shape[0] / 2)
    xa, ya = max(0, x0), max(0, y0); xb, yb = min(W, x0 + a.shape[1]), min(H, y0 + a.shape[0])
    if xb <= xa or yb <= ya: return
    sub = a[ya - y0:yb - y0, xa - x0:xb - x0].astype(np.float32) / 255
    canvas[ya:yb, xa:xb] = np.maximum(canvas[ya:yb, xa:xb], sub)


def elastic(r, img, amt):
    dx = cv2.GaussianBlur(r.normal(0, 1, (H, W)).astype(np.float32), (0, 0), 6) * amt
    dy = cv2.GaussianBlur(r.normal(0, 1, (H, W)).astype(np.float32), (0, 0), 6) * amt
    gx, gy = np.meshgrid(np.arange(W, dtype=np.float32), np.arange(H, dtype=np.float32))
    return cv2.remap(img, gx + dx, gy + dy, cv2.INTER_LINEAR)


def sample(r):
    fp = FONTS[int(r.integers(len(FONTS)))]
    slant = r.uniform(-0.35, 0.25)
    empty = r.random() < 0.04
    text = '' if empty else move(r)
    if text.startswith('x'): text = 'abcdefgh'[int(r.integers(8))] + text
    if not empty and r.random() < 0.03: text = r.choice(['1-0', '0-1', '=', '1/2'])
    shown = text + ('.' if r.random() < 0.12 else '')
    ink = np.zeros((H, W), np.float32)
    rh = R1 - R0
    if shown:
        a = write(r, shown, fp, 48, 255, slant)
        if a is not None:
            h = rh * r.uniform(0.75, 1.5)
            place(r, ink, a, W * r.uniform(0.38, 0.62), R0 + rh * r.uniform(0.35, 0.6), h)
    for cy in (R0 - rh * 0.55, R1 + rh * 0.55):   # neighbours spilling in
        if r.random() < 0.75:
            a = write(r, move(r), fp, 48, 255, slant)
            if a is not None:
                place(r, ink, a, W * r.uniform(0.35, 0.65), cy + r.normal(0, 3), rh * r.uniform(0.6, 1.2))
    if r.random() < 0.08:   # crossed out scribble beside
        p = (r.uniform(0, W), r.uniform(R0, R1)); q = (r.uniform(0, W), r.uniform(R0, R1))
        cv2.line(ink, (int(p[0]), int(p[1])), (int(q[0]), int(q[1])), 1.0, int(r.integers(1, 3)))
    ink = elastic(r, ink, r.uniform(0, 2.5))
    paper = r.uniform(140, 235)
    img = np.full((H, W), paper, np.float32)
    img += cv2.GaussianBlur(r.normal(0, 1, (H, W)).astype(np.float32), (0, 0), 20) * r.uniform(0, 25)
    rule = paper * r.uniform(0.25, 0.7)
    for y in (R0, R1):
        yy = y + r.normal(0, 1.5); t = r.uniform(0.8, 2.2); tilt = r.normal(0, 1.5)
        cv2.line(img, (0, int(yy)), (W, int(yy + tilt)), rule, max(1, int(round(t))))
    for x in (r.uniform(0, 3), W - r.uniform(1, 4)):
        cv2.line(img, (int(x), 0), (int(x), H), rule, max(1, int(r.integers(1, 3))))
    inkv = paper * r.uniform(0.05, 0.45)
    img = img * (1 - ink) + inkv * ink
    img = cv2.GaussianBlur(img, (0, 0), r.uniform(0.3, 1.4))
    img += r.normal(0, r.uniform(1, 9), img.shape)
    img = np.clip(img, 0, 255).astype(np.uint8)
    q = int(r.integers(35, 95)); img = cv2.imdecode(cv2.imencode('.jpg', img, [cv2.IMWRITE_JPEG_QUALITY, q])[1], 0)
    lab = '' if empty or text in ('1-0', '0-1', '=', '1/2') else norm_label(text)
    if text in ('1-0', '0-1'): lab = ''
    return img, lab


if __name__ == '__main__':
    out, n = sys.argv[1], int(sys.argv[2])
    seed = int(sys.argv[sys.argv.index('--seed') + 1]) if '--seed' in sys.argv else 0
    r = np.random.default_rng(seed)
    X = np.zeros((n, H, W), np.uint8); L = []
    for i in range(n):
        X[i], l = sample(r); L.append(l)
    np.savez_compressed(out, x=X, y=np.array(L))
    if '--show' in sys.argv:
        m = np.vstack([np.hstack([X[i * 6 + j] for j in range(6)]) for i in range(8)])
        cv2.imwrite(sys.argv[sys.argv.index('--show') + 1], m)
        print(L[:48])
