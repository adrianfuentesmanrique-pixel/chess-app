"""Practice diagrams for the general diagram reader (dev only, nothing ships).

Draws boards the way books, magazines, websites and chess apps draw them, in
many piece styles, then spoils them the way a screenshot or a phone photo of
a page does, cuts each board back into 64 squares exactly as the app will
(4 corners -> flat board -> 8x8), and saves the squares with their piece.

Piece styles: C:\\Users\\Adrian\\DiagramTrain\\png\\<set>\\wK.png ... (open
licences that allow commercial use, rasterised from SVG; never shipped) plus
the chess symbols of Windows' Segoe UI Symbol ('uni', the printed-book look).

  python gen.py <out.npz> <boards> [--sets a,b,c] [--seed N]
"""
import os, sys, glob, json, random, io
import numpy as np, cv2
from PIL import Image, ImageDraw, ImageFont, ImageFilter

ROOT = r'C:\Users\Adrian\DiagramTrain'
REPO = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..'))
CLS = '.PNBRQKpnbrqk'
CELL = 32                      # the square the reader looks at, in px
PIECES = 'KQRBNPkqrbnp'

def load_sets(names=None):
    sets = {}
    for d in sorted(glob.glob(os.path.join(ROOT, 'png', '*'))):
        n = os.path.basename(d)
        if names and n not in names: continue
        sets[n] = {p: Image.open(os.path.join(d, ('w' if p.isupper() else 'b') + p.upper() + '.png')).convert('RGBA') for p in PIECES}
    for uname, font in (('uni', 'seguisym.ttf'), ('uni2', 'msgothic.ttc')):
      if names and uname not in names: continue
      if True:
        f = ImageFont.truetype('C:\\Windows\\Fonts\\' + font, 112)
        u = {}
        for p, cp in zip(PIECES, [0x2654, 0x2655, 0x2656, 0x2657, 0x2658, 0x2659, 0x265A, 0x265B, 0x265C, 0x265D, 0x265E, 0x265F]):
            im = Image.new('RGBA', (128, 128), (0, 0, 0, 0)); d = ImageDraw.Draw(im)
            # white pieces are outlines: fill them white so they hide what is under them
            if p.isupper():
                m = Image.new('L', (128, 128), 0); ImageDraw.Draw(m).text((64, 70), chr(cp + 6), font=f, anchor='mm', fill=255)
                im.paste((255, 255, 255, 255), (0, 0), m)
            d.text((64, 70), chr(cp), font=f, anchor='mm', fill=(0, 0, 0, 255))
            u[p] = im
        sets[uname] = u
    return sets

def fens():
    out = []
    for f in sorted(glob.glob(os.path.join(REPO, 'puzzles', 'puzzles-*.json'))):
        for p in json.load(open(f, encoding='utf-8')): out.append(p['fen'].split()[0])
    return out

def grid_of(fen):
    g = [['.'] * 8 for _ in range(8)]
    for r, row in enumerate(fen.split('/')):
        c = 0
        for ch in row:
            if ch.isdigit(): c += int(ch)
            else: g[r][c] = ch; c += 1
    return g

def random_grid(rng):
    g = [['.'] * 8 for _ in range(8)]
    for _ in range(rng.randint(2, 30)):
        r, c = rng.randrange(8), rng.randrange(8)
        p = rng.choice(PIECES)
        if p in 'Pp' and r in (0, 7): continue
        g[r][c] = p
    return g

SCREEN = [((240, 217, 181), (181, 136, 99)), ((238, 238, 210), (118, 150, 86)), ((222, 227, 230), (140, 162, 173)),
          ((236, 218, 185), (174, 138, 104)), ((235, 236, 208), (115, 149, 82)), ((232, 235, 239), (125, 135, 150)),
          ((255, 255, 255), (200, 200, 200)), ((244, 241, 232), (184, 159, 122)), ((230, 220, 245), (150, 120, 180)),
          ((255, 206, 158), (209, 139, 71)), ((245, 245, 245), (160, 120, 80))]

def hatch(size, rng):
    t = Image.new('L', (size, size), 255); d = ImageDraw.Draw(t)
    gap = rng.choice([2, 3, 3, 4, 5]); w = rng.choice([1, 1, 2]) if gap > 2 else 1
    if rng.random() < 0.75:
        sgn = rng.choice([1, -1])
        for k in range(-size, size * 2, gap): d.line([(k, 0), (k - sgn * size, size)], fill=0, width=w)
    else:
        for k in range(0, size, gap): d.line([(0, k), (size, k)], fill=0, width=w)
    return t

# Piece styles with a strong outline: the only ones a black-and-white book
# could print (pale styles on a white page would be invisible, which no book is).
PRINT_OK = {'app', 'app2', 'cburnett', 'merida', 'uni', 'uni2', 'mpchess', 'fantasy', 'spatial', 'celtic', 'chessnut'}

def wood(size, base, rng):
    """A square of wood: streaks along one direction, a few knots of colour."""
    yy, xx = np.mgrid[0:size, 0:size].astype(np.float32)
    ang = rng.uniform(0, np.pi); u = xx * np.cos(ang) + yy * np.sin(ang)
    f1, f2 = rng.uniform(.15, .6), rng.uniform(.8, 2.2)
    v = .55 * np.sin(u * f1 + rng.uniform(0, 6)) + .3 * np.sin(u * f2 + 3 * np.sin(yy * .05 + xx * .03)) + .15 * np.random.randn(size, size)
    amp = rng.uniform(8, 26)
    a = np.clip(np.array(base, np.float32)[None, None, :] + amp * v[..., None], 0, 255).astype(np.uint8)
    return Image.fromarray(a)

WOOD = float(os.environ.get('WOOD', '.3'))   # share of screen boards drawn in wood

def draw_board(g, pieces, rng, print_ok=True):
    S = rng.randint(22, 76)                       # square size as drawn
    style = rng.random()
    flip = rng.random() < 0.15                     # Black at the bottom
    pad = rng.randint(0, int(S * 0.9))
    W = 8 * S + 2 * pad
    bg = tuple(int(v) for v in (rng.choice([(255, 255, 255), (250, 247, 238), (30, 30, 30), (48, 46, 43), (20, 28, 40)]) if rng.random() < .7 else (rng.randint(0, 255),) * 3))
    img = Image.new('RGB', (W, W), bg)
    print_style = print_ok and style < 0.55
    if print_style:
        light = (255, 255, 255) if rng.random() < .8 else (rng.randint(235, 255),) * 3
        kind = rng.random()
        dark_tex = hatch(S, rng) if kind < .55 else None
        dark = (rng.randint(140, 215),) * 3
    else:
        light, dark = rng.choice(SCREEN)
        j = lambda c: tuple(max(0, min(255, v + rng.randint(-12, 12))) for v in c)
        light, dark = j(light), j(dark); dark_tex = None
        woody = rng.random() < WOOD
    d = ImageDraw.Draw(img)
    for r in range(8):
        for c in range(8):
            x, y = pad + c * S, pad + r * S
            isdark = (r + c) % 2 == 1
            if isdark and dark_tex is not None:
                img.paste(dark_tex.convert('RGB'), (x, y))
            elif not print_style and woody:
                img.paste(wood(S, dark if isdark else light, rng), (x, y))
            else:
                d.rectangle([x, y, x + S - 1, y + S - 1], fill=dark if isdark else light)
    # highlights: last move, a selected square, check
    if not print_style and rng.random() < .4:
        for _ in range(rng.randint(1, 2)):
            r, c = rng.randrange(8), rng.randrange(8); x, y = pad + c * S, pad + r * S
            ov = Image.new('RGBA', (S, S), rng.choice([(255, 255, 0, 90), (155, 199, 0, 110), (20, 85, 30, 110), (244, 193, 93, 120), (70, 130, 220, 110)]))
            img.paste(ov, (x, y), ov)
    if print_style and rng.random() < .85:
        bw = rng.choice([1, 1, 2, 3, 4]); d.rectangle([pad - bw, pad - bw, pad + 8 * S + bw - 1, pad + 8 * S + bw - 1], outline=(0, 0, 0), width=bw)
    elif rng.random() < .3:
        bw = rng.randint(1, 6); col = tuple(rng.randint(40, 120) for _ in range(3)); d.rectangle([pad - bw, pad - bw, pad + 8 * S + bw - 1, pad + 8 * S + bw - 1], outline=col, width=bw)
    # coordinates: outside the board, or inside the edge squares (websites)
    if rng.random() < .55:
        fs = max(8, int(S * rng.uniform(.22, .36)))
        try: font = ImageFont.truetype(rng.choice([r'C:\Windows\Fonts\arial.ttf', r'C:\Windows\Fonts\segoeui.ttf', r'C:\Windows\Fonts\times.ttf']), fs)
        except Exception: font = ImageFont.load_default()
        inside = not print_style and rng.random() < .6
        for k in range(8):
            fl, rk = 'abcdefgh'[7 - k if flip else k], str(k + 1 if flip else 8 - k)
            if inside:
                d.text((pad + k * S + S - 3, pad + 8 * S - 2), fl, font=font, anchor='rd', fill=light if k % 2 == 0 else dark)
                d.text((pad + 2, pad + k * S + 2), rk, font=font, anchor='la', fill=dark if k % 2 == 0 else light)
            elif pad > fs + 2:
                col = (0, 0, 0) if sum(bg) > 380 else (210, 210, 210)
                d.text((pad + k * S + S // 2, pad + 8 * S + 3), fl, font=font, anchor='ma', fill=col)
                d.text((pad - 4, pad + k * S + S // 2), rk, font=font, anchor='rm', fill=col)
    # pieces
    sc = rng.uniform(.78, 1.0)
    # other fonts draw the same piece a little wider or bolder: stretch it, thicken or thin its lines
    stretch = rng.uniform(.86, 1.14) if rng.random() < .5 else 1
    thick = rng.choice([None, None, ImageFilter.MinFilter(3), ImageFilter.MaxFilter(3)]) if S > 34 else None
    for r in range(8):
        for c in range(8):
            p = g[r][c]
            if p == '.': continue
            ps = max(4, int(S * sc))
            im = pieces[p].resize((max(4, int(ps * stretch)), ps), Image.LANCZOS)
            if thick: im = im.filter(thick)
            ox = pad + c * S + (S - ps) // 2 + rng.randint(-1, 1); oy = pad + r * S + (S - ps) // 2 + rng.randint(-1, 1)
            img.paste(im, (ox, oy), im)
    # an arrow now and then (analysis boards)
    if not print_style and rng.random() < .15:
        a = (pad + rng.randrange(8) * S + S // 2, pad + rng.randrange(8) * S + S // 2); b = (pad + rng.randrange(8) * S + S // 2, pad + rng.randrange(8) * S + S // 2)
        ov = Image.new('RGBA', img.size, (0, 0, 0, 0)); ImageDraw.Draw(ov).line([a, b], fill=(21, 120, 27, 150), width=max(3, S // 6)); img.paste(ov, (0, 0), ov)
    corners = np.float32([[pad, pad], [pad + 8 * S, pad], [pad + 8 * S, pad + 8 * S], [pad, pad + 8 * S]])
    return img, corners, print_style, flip

def spoil(img, corners, print_style, rng):
    a = np.array(img).astype(np.float32)
    h, w = a.shape[:2]
    # a photo of a page or a screen: tilt, warp, uneven light
    if rng.random() < .45:
        m = w * rng.uniform(.02, .12)
        src = np.float32([[0, 0], [w, 0], [w, h], [0, h]])
        dst = src + np.float32([[rng.uniform(-m, m), rng.uniform(-m, m)] for _ in range(4)]) + m
        Hm = cv2.getPerspectiveTransform(src, dst)
        out = (int(w + 2 * m), int(h + 2 * m))
        a = cv2.warpPerspective(a, Hm, out, borderMode=cv2.BORDER_REPLICATE)
        corners = cv2.perspectiveTransform(corners.reshape(-1, 1, 2), Hm).reshape(-1, 2)
        if rng.random() < .7:
            yy, xx = np.mgrid[0:a.shape[0], 0:a.shape[1]].astype(np.float32)
            gx, gy = rng.uniform(-1, 1), rng.uniform(-1, 1)
            light = 1 + rng.uniform(.05, .35) * (gx * (xx / a.shape[1] - .5) + gy * (yy / a.shape[0] - .5))
            a = a * light[..., None]
        if rng.random() < .6:
            a = a * np.array([rng.uniform(.9, 1.05), rng.uniform(.88, 1.02), rng.uniform(.78, .98)], np.float32)   # warm paper / lamp
    if rng.random() < .5: a = cv2.GaussianBlur(a, (0, 0), rng.uniform(.3, 1.4))
    if rng.random() < .5: a = a + np.random.normal(0, rng.uniform(1, 9), a.shape).astype(np.float32)
    a = np.clip(a * rng.uniform(.8, 1.15) + rng.uniform(-20, 20), 0, 255).astype(np.uint8)
    # downscale (small screenshots) and JPEG
    if rng.random() < .5:
        k = rng.uniform(.45, 1)
        a = cv2.resize(a, None, fx=k, fy=k, interpolation=cv2.INTER_AREA); corners = corners * k
    if rng.random() < .7:
        ok, b = cv2.imencode('.jpg', a[..., ::-1], [cv2.IMWRITE_JPEG_QUALITY, rng.randint(25, 92)]); a = cv2.imdecode(b, 1)[..., ::-1]
    return a, corners

def cells(a, corners, rng, jitter=.06):
    """What the app does: corners -> flat 8x8 board -> squares. The corners are
    nudged as a real finder (or a finger) would leave them."""
    s = np.mean(np.linalg.norm(np.diff(np.vstack([corners, corners[:1]]), axis=0), axis=1)) / 8
    c = corners + np.float32([[rng.uniform(-jitter, jitter) * s, rng.uniform(-jitter, jitter) * s] for _ in range(4)])
    B = 8 * CELL
    M = cv2.getPerspectiveTransform(np.float32(c), np.float32([[0, 0], [B, 0], [B, B], [0, B]]))
    gray = cv2.cvtColor(a, cv2.COLOR_RGB2GRAY)
    flat = cv2.warpPerspective(gray, M, (B, B), flags=cv2.INTER_AREA, borderMode=cv2.BORDER_REPLICATE)
    return flat.reshape(8, CELL, 8, CELL).transpose(0, 2, 1, 3)

def main():
    out, n = sys.argv[1], int(sys.argv[2])
    names = sys.argv[sys.argv.index('--sets') + 1].split(',') if '--sets' in sys.argv else None
    seed = int(sys.argv[sys.argv.index('--seed') + 1]) if '--seed' in sys.argv else 0
    rng = random.Random(seed); np.random.seed(seed)
    sets = load_sets(names); keys = sorted(sets)
    pool = fens(); print('sets', keys, 'positions', len(pool), flush=True)
    X = np.zeros((n * 64, CELL, CELL), np.uint8); Y = np.zeros(n * 64, np.uint8); S = []
    for i in range(n):
        g = grid_of(rng.choice(pool)) if rng.random() < .8 else random_grid(rng)
        st = rng.choice(keys)
        img, corners, pr, flip = draw_board(g, sets[st], rng, print_ok=st in PRINT_OK)
        a, corners = spoil(img, corners, pr, rng)
        cs = cells(a, corners, rng)
        for r in range(8):
            for c in range(8):
                X[i * 64 + r * 8 + c] = cs[r, c]; Y[i * 64 + r * 8 + c] = CLS.index(g[r][c])
        S.append(st)
        if i < 24: Image.fromarray(a).save(os.path.join(os.path.dirname(os.path.abspath(out)), f'sample{i:02d}.jpg'))
        if i % 1000 == 0: print(i, flush=True)
    np.savez_compressed(out, X=X, Y=Y, S=np.repeat(np.array(S), 64))

if __name__ == '__main__': main()
