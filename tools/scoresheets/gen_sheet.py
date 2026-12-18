"""Practice scoresheet photos for the table-line network (dev only).

  python gen_sheet.py <out.npz> <count> [--seed N] [--show dir]

Each sample: a grey photo (OH x OW) of a made-up scoresheet - two move
tables with random proportions, header lines, logos, handwritten moves in
script fonts and scribbles in blue / black / green ink, signatures over the
lines, crossed-out moves - bent and tilted on a random background, often on
top of other sheets, with shadows, blur and JPEG noise. Its label is two
masks: the printed horizontal and vertical rules of the move tables only
(not underlines, not handwriting, not the sheets underneath).
"""
import sys, os, glob, numpy as np, cv2
from PIL import Image, ImageDraw, ImageFont

OW, OH = 384, 704
FONTS = [f for f in glob.glob('C:/Windows/Fonts/*') if os.path.basename(f).lower() in {
    'bradhitc.ttf', 'brushsci.ttf', 'freescpt.ttf', 'frscript.ttf', 'gabriola.ttf', 'itckrist.ttf', 'inkfree.ttf',
    'juice___.ttf', 'kunstler.ttf', 'lhandw.ttf', 'mistral.ttf', 'pristina.ttf', 'rage.ttf', 'scriptbl.ttf',
    'tempsitc.ttf', 'vineritc.ttf', 'vivaldii.ttf', 'comic.ttf', 'comici.ttf', 'segoepr.ttf', 'segoeprb.ttf',
    'segoesc.ttf', 'segoescb.ttf', 'papyrus.ttf', 'chiller.ttf'}]
PRINT = [f for f in glob.glob('C:/Windows/Fonts/*') if os.path.basename(f).lower() in {'arial.ttf', 'arialbd.ttf', 'calibri.ttf', 'verdana.ttf', 'tahoma.ttf', 'segoeui.ttf'}]
FILES, RANKS, PIECES = 'abcdefgh', '12345678', ['', '', '', 'C', 'A', 'T', 'D', 'R', 'N', 'B', 'R', 'Q', 'K']
INKS = [(20, 20, 30), (25, 40, 150), (30, 60, 200), (20, 110, 40), (40, 40, 40), (60, 30, 120)]


def move(r):
    if r.random() < 0.05: return r.choice(['0-0', 'O-O', '0-0-0', 'o-o'])
    p = r.choice(PIECES)
    s = p + (r.choice(list(FILES)) if r.random() < 0.15 else '') + ('x' if r.random() < 0.25 else '')
    s += r.choice(list(FILES)) + r.choice(list(RANKS))
    if r.random() < 0.12: s += '+'
    return s


def font(path, size):
    try: return ImageFont.truetype(path, size)
    except Exception: return ImageFont.load_default()


def draw_form(r, W, H, write=True):
    """One sheet at W x H. Returns PIL image, hor mask, ver mask (uint8)."""
    bgc = int(r.integers(225, 256))
    img = Image.new('RGB', (W, H), (bgc, bgc, max(0, bgc - int(r.integers(0, 12)))))
    mh = Image.new('L', (W, H), 0); mv = Image.new('L', (W, H), 0)
    d, dh, dv = ImageDraw.Draw(img), ImageDraw.Draw(mh), ImageDraw.Draw(mv)
    lc = tuple(int(x) for x in r.integers(0, 90, 3))
    lw = int(r.integers(1, 4))
    pf = font(r.choice(PRINT), int(H * 0.012))
    # header: logos, titles, underlined fields
    top = int(H * r.uniform(0.12, 0.3))
    for _ in range(int(r.integers(1, 4))):
        x0 = int(r.integers(0, W * 0.8)); y0 = int(r.integers(5, top * 0.5)); s = int(r.integers(30, 90))
        col = tuple(int(x) for x in r.integers(0, 220, 3))
        if r.random() < 0.5: d.ellipse([x0, y0, x0 + s, y0 + s], fill=col)
        else: d.rectangle([x0, y0, x0 + s, y0 + int(s * 0.8)], fill=col)
    for k in range(int(r.integers(2, 5))):
        y = int(top * (0.5 + 0.12 * k))
        x0 = int(W * r.uniform(0.03, 0.2)); x1 = int(W * r.uniform(0.6, 0.97))
        d.text((x0 - 5, y - int(H * 0.015)), r.choice(['Fecha:', 'Blancas:', 'Negras:', 'White', 'Black', 'Event', 'Ronda']), fill=lc, font=pf)
        d.line([x0 + 60, y, x1, y], fill=lc, width=1)
        if write and r.random() < 0.8:
            d.text((x0 + 70, y - int(H * 0.025)), ''.join(r.choice(list('abcdefghijklmnoprstuvz ')) for _ in range(int(r.integers(5, 16)))).title(),
                   fill=INKS[int(r.integers(len(INKS)))], font=font(r.choice(FONTS), int(H * 0.022)))
    # tables
    ntab = 2 if r.random() < 0.85 else (1 if r.random() < 0.5 else 3)
    nrows = int(r.integers(25, 41))
    bottom = int(H * r.uniform(0.7, 0.92))
    rh = (bottom - top) / (nrows + 1)
    margin = W * r.uniform(0.03, 0.1); gapt = W * r.uniform(0.02, 0.08)
    tw = (W - 2 * margin - gapt * (ntab - 1)) / ntab
    noc = r.uniform(0.1, 0.22)
    ratios = [0, noc, noc + (1 - noc) / 2, 1]
    cell_boxes = []
    for t in range(ntab):
        x0 = margin + t * (tw + gapt); x1 = x0 + tw
        for k in range(nrows + 2):
            y = top + k * rh
            w = lw + (1 if k in (0, 1, nrows + 1) and r.random() < 0.5 else 0)
            d.line([x0, y, x1, y], fill=lc, width=w); dh.line([x0, y, x1, y], fill=255, width=3)
        for rr in ratios:
            x = x0 + rr * tw
            d.line([x, top, x, top + (nrows + 1) * rh], fill=lc, width=lw); dv.line([x, top, x, top + (nrows + 1) * rh], fill=255, width=3)
        hf = font(r.choice(PRINT), int(rh * 0.6))
        for c, txt in enumerate(['No.', 'Blancas', 'Negras']):
            d.text((x0 + ratios[c] * tw + 4, top + rh * 0.15), txt if r.random() < 0.7 else ['#', 'White', 'Black'][c], fill=lc, font=hf)
        nf = font(r.choice(PRINT), int(rh * 0.55))
        for k in range(nrows):
            d.text((x0 + 4, top + (k + 1.2) * rh), str(t * nrows + k + 1), fill=lc, font=nf)
            cell_boxes.append((x0 + ratios[1] * tw, x0 + ratios[2] * tw, x0 + ratios[3] * tw, top + (k + 1) * rh, rh, t, k))
    # handwriting
    if write:
        ink = INKS[int(r.integers(len(INKS)))]; hf = r.choice(FONTS)
        fill = int(r.integers(0, nrows * ntab)) if r.random() < 0.85 else len(cell_boxes)
        sz = rh * r.uniform(0.8, 1.6)
        fnt = font(hf, max(8, int(sz)))
        for (a, b, c, y, h, t, k) in cell_boxes:
            if t * nrows + k >= fill: continue
            for (u, v) in ((a, b), (b, c)):
                if r.random() < 0.04: continue
                txt = move(r)
                ox = u + r.uniform(0.0, 0.35) * (v - u); oy = y - sz * r.uniform(0.1, 0.45)
                d.text((ox, oy), txt, fill=ink, font=fnt)
                if r.random() < 0.03:
                    d.line([u + 5, y + h / 2, v - 5, y + h / 2 + r.uniform(-4, 4)], fill=ink, width=3)
        if fill < len(cell_boxes) and r.random() < 0.3:
            a, b, c, y, h, t, k = cell_boxes[min(fill + 2, len(cell_boxes) - 1)]
            d.text((a + 10, y), r.choice(['1/2', '1-0', '0-1', '½']), fill=ink, font=font(hf, int(rh * 2.5)))
    # signatures and result circles under / over the tables
    for _ in range(int(r.integers(2, 5))):
        ink = INKS[int(r.integers(len(INKS)))]
        x = r.uniform(0.05, 0.7) * W; y = r.uniform(bottom - rh * 2, H * 0.97)
        pts = np.cumsum(r.normal(0, W * 0.02, (int(r.integers(8, 25)), 2)), 0) + [x, y]
        d.line([tuple(p) for p in pts], fill=ink, width=int(r.integers(2, 5)))
        y2 = r.uniform(bottom + rh, H * 0.97)
        d.line([W * 0.1, y2, W * 0.5, y2], fill=lc, width=1)
    return img, np.array(mh), np.array(mv)


def bend(r, arrs, W, H):
    """Smooth bending: same remap for every array."""
    yy, xx = np.mgrid[0:H, 0:W].astype(np.float32)
    ax = r.uniform(0, 0.025) * W; ay = r.uniform(0, 0.015) * H
    fx = r.uniform(0.3, 1.5); fy = r.uniform(0.3, 1.5); px, py = r.uniform(0, 6.3, 2)
    mx = xx + ax * np.sin(yy / H * np.pi * fx + px)
    my = yy + ay * np.sin(xx / W * np.pi * fy + py)
    mx, my = mx.astype(np.float32), my.astype(np.float32)
    return [cv2.remap(a, mx, my, cv2.INTER_LINEAR, borderMode=cv2.BORDER_CONSTANT, borderValue=0) for a in arrs]


def background(r):
    c = r.integers(20, 240, 3)
    bg = np.ones((OH, OW, 3), np.float32) * c
    bg += r.normal(0, r.uniform(2, 15), (OH, OW, 1))
    if r.random() < 0.5:   # table edge / second surface
        y = int(r.integers(OH // 2, OH)); bg[y:] = r.integers(10, 120, 3)
    return np.clip(bg, 0, 255).astype(np.uint8)


def sample(r):
    W = 1000; H = int(W * r.uniform(1.9, 2.6))
    img, mh, mv = draw_form(r, W, H)
    src = np.array(img)
    alpha = np.full((H, W), 255, np.uint8)
    src, mh, mv, alpha = bend(r, [src, mh, mv, alpha], W, H)
    # where the sheet lands: mostly filling the frame, tilted, in perspective
    sc = r.uniform(0.75, 1.2) * OH / H
    cw, ch = W * sc, H * sc
    cx, cy = OW / 2 + r.uniform(-0.12, 0.12) * OW, OH / 2 + r.uniform(-0.12, 0.12) * OH
    ang = np.radians(r.uniform(-8, 8))
    pts = np.array([[-cw / 2, -ch / 2], [cw / 2, -ch / 2], [cw / 2, ch / 2], [-cw / 2, ch / 2]])
    R = np.array([[np.cos(ang), -np.sin(ang)], [np.sin(ang), np.cos(ang)]])
    pts = pts @ R.T + [cx, cy]
    pts += r.normal(0, OW * 0.035, pts.shape)
    k = r.uniform(0, 0.12)   # keystone: far edge smaller
    if r.random() < 0.5: pts[0, 0] += cw * k; pts[1, 0] -= cw * k
    else: pts[3, 0] += cw * k; pts[2, 0] -= cw * k
    M = cv2.getPerspectiveTransform(np.float32([[0, 0], [W, 0], [W, H], [0, H]]), np.float32(pts))
    out = background(r)
    # sheets underneath (same kind, plain or written) slightly offset
    for _ in range(int(r.integers(0, 3))):
        im2, _, _ = draw_form(r, W, H, write=r.random() < 0.4)
        off = r.normal(0, OW * 0.03, 2)
        M2 = M.copy(); M2[0, 2] += off[0]; M2[1, 2] += off[1]
        w2 = cv2.warpPerspective(np.array(im2), M2, (OW, OH))
        a2 = cv2.warpPerspective(np.full((H, W), 255, np.uint8), M2, (OW, OH)) > 0
        out[a2] = w2[a2]
    ws = cv2.warpPerspective(src, M, (OW, OH), flags=cv2.INTER_AREA)
    wa = cv2.warpPerspective(alpha, M, (OW, OH)) > 128
    out[wa] = ws[wa]
    mh = (cv2.warpPerspective(mh, M, (OW, OH), flags=cv2.INTER_AREA) > 60).astype(np.uint8)
    mv = (cv2.warpPerspective(mv, M, (OW, OH), flags=cv2.INTER_AREA) > 60).astype(np.uint8)
    # something lying on top (other paper, pen, cable)
    if r.random() < 0.3:
        x0, y0 = int(r.integers(-OW // 2, OW)), int(r.integers(-OH // 4, OH))
        cv2.rectangle(out, (x0, y0), (x0 + int(r.integers(60, 250)), y0 + int(r.integers(60, 300))), tuple(int(v) for v in r.integers(150, 255, 3)), -1)
        cov = np.zeros((OH, OW), bool); cov[max(0, y0):, max(0, x0):] = False
    if r.random() < 0.4:
        p = r.integers(0, [OW, OH], (2, 2))
        cv2.line(out, tuple(int(v) for v in p[0]), tuple(int(v) for v in p[1]), (10, 10, 10), int(r.integers(4, 12)))
    g = cv2.cvtColor(out, cv2.COLOR_RGB2GRAY).astype(np.float32)
    # shadow and uneven light
    yy, xx = np.mgrid[0:OH, 0:OW]
    if r.random() < 0.6:
        a, b, c = r.normal(0, 1, 3)
        sh = (a * (xx - OW / 2) + b * (yy - OH / 2) + c * 60) > 0
        sh = cv2.GaussianBlur(sh.astype(np.float32), (0, 0), r.uniform(2, 15))
        g *= 1 - sh * r.uniform(0.2, 0.55)
    g *= 1 + r.uniform(-0.25, 0.1) * ((xx - r.uniform(0, OW)) ** 2 + (yy - r.uniform(0, OH)) ** 2) / (OW * OH)
    g = cv2.GaussianBlur(g, (0, 0), r.uniform(0.3, 1.3))
    g += r.normal(0, r.uniform(1, 6), g.shape)
    g = np.clip(g, 0, 255).astype(np.uint8)
    q = int(r.integers(40, 95))
    g = cv2.imdecode(cv2.imencode('.jpg', g, [cv2.IMWRITE_JPEG_QUALITY, q])[1], 0)
    return g, np.stack([mh, mv])


if __name__ == '__main__':
    out, n = sys.argv[1], int(sys.argv[2])
    seed = int(sys.argv[sys.argv.index('--seed') + 1]) if '--seed' in sys.argv else 0
    show = sys.argv[sys.argv.index('--show') + 1] if '--show' in sys.argv else None
    r = np.random.default_rng(seed)
    X = np.zeros((n, OH, OW), np.uint8); Y = np.zeros((n, 2, OH, OW), np.uint8)
    for i in range(n):
        X[i], Y[i] = sample(r)
        if show and i < 8:
            os.makedirs(show, exist_ok=True)
            vis = cv2.cvtColor(X[i], cv2.COLOR_GRAY2BGR); vis[Y[i, 0] > 0] = (0, 0, 255); vis[Y[i, 1] > 0] = (255, 0, 0)
            cv2.imwrite(os.path.join(show, f'g{i}.jpg'), np.hstack([cv2.cvtColor(X[i], cv2.COLOR_GRAY2BGR), vis]))
    np.savez_compressed(out, X=X, Y=Y)
    print('wrote', n)
