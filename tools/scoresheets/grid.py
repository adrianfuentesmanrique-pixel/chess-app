"""Find the move tables of a scoresheet photo and cut every move box.

  python grid.py <photo> [<debug_dir>]

The form has two tables side by side (moves 1-35 and 36-70), each with
3 columns (No | White | Black) and 37 printed horizontal rules (top border,
header, 35 moves). Steps:
 1. long vertical rules (handwriting rarely hides a whole one);
 2. every pair of them that could be a table's outer border is a candidate;
 3. the strip between them is straightened and checked: it must show a run
    of evenly spaced horizontal rules (~37) and the inner column rules where
    the form puts them. The best two non-overlapping candidates win.
Result per table: the 37 rule positions and 4 column positions on a flat
W x H picture, plus the transform back to the photo.
"""
import sys, os, json, numpy as np, cv2

W = 360                      # flat width of one table
RATIO = np.array([0.0, 0.17, 0.585, 1.0])   # No | White | Black column rules
NRULES = 37


def binar(g):
    return cv2.adaptiveThreshold(g, 255, cv2.ADAPTIVE_THRESH_MEAN_C, cv2.THRESH_BINARY_INV, 31, 10)


def vlines(th):
    h, w = th.shape
    ver = cv2.morphologyEx(th, cv2.MORPH_OPEN, cv2.getStructuringElement(cv2.MORPH_RECT, (1, max(15, h // 45))))
    ver = cv2.morphologyEx(ver, cv2.MORPH_CLOSE, cv2.getStructuringElement(cv2.MORPH_RECT, (1, h // 30)))
    n, lab, st, _ = cv2.connectedComponentsWithStats(ver)
    out = []
    for i in range(1, n):
        x, y, ww, hh, ar = st[i]
        if hh < h * 0.15 or ww > w * 0.06: continue
        ys, xs = np.where(lab[y:y + hh, x:x + ww] == i)
        A = np.stack([ys + y, np.ones(len(ys))], 1)
        aa, bb = np.linalg.lstsq(A, xs + x, rcond=None)[0]
        if abs(aa) > 0.3: continue
        out.append([aa, bb, y, y + hh])
    out.sort(key=lambda L: L[0] * (L[2] + L[3]) / 2 + L[1])
    merged = []
    for L in out:
        ym = (L[2] + L[3]) / 2
        if merged:
            M = merged[-1]
            if abs((M[0] * ym + M[1]) - (L[0] * ym + L[1])) < w * 0.01:
                keep = M if (M[3] - M[2]) >= (L[3] - L[2]) else L
                merged[-1] = [keep[0], keep[1], min(M[2], L[2]), max(M[3], L[3])]
                continue
        merged.append(L)
    return merged


def hsegs(th):
    """Horizontal rule pieces (x0, y0, x1, y1)."""
    h, w = th.shape
    hor = cv2.morphologyEx(th, cv2.MORPH_OPEN, cv2.getStructuringElement(cv2.MORPH_RECT, (max(15, w // 35), 1)))
    hor = cv2.morphologyEx(hor, cv2.MORPH_CLOSE, cv2.getStructuringElement(cv2.MORPH_RECT, (w // 60, 1)))
    n, lab, st, _ = cv2.connectedComponentsWithStats(hor)
    segs = []
    for i in range(1, n):
        x, y, ww, hh, a = st[i]
        if ww < w * 0.08 or ww > w * 0.5 or hh > max(10, h * 0.015): continue
        ys, xs = np.where(lab[y:y + hh, x:x + ww] == i)
        k = max(3, ww // 10)
        segs.append((x, y + ys[xs < k].mean(), x + ww - 1, y + ys[xs >= ww - k].mean()))
    return np.array(segs, float)


def robust_fit(xv, yv, tol, rng):
    best, bi = None, -1
    for _ in range(200):
        i, j = rng.choice(len(xv), 2, replace=False)
        if abs(yv[i] - yv[j]) < 1: continue
        a = (xv[i] - xv[j]) / (yv[i] - yv[j]); b = xv[i] - a * yv[i]
        inl = np.abs(xv - (a * yv + b)) < tol
        if inl.sum() > bi: bi, best = inl.sum(), inl
    A = np.stack([yv[best], np.ones(best.sum())], 1)
    a, b = np.linalg.lstsq(A, xv[best], rcond=None)[0]
    return a, b, bi


def edge_pairs_from_rules(th):
    """Left/right table edges fitted through the ends of the horizontal rules."""
    h, w = th.shape
    S = hsegs(th)
    if len(S) < 10: return []
    rng = np.random.default_rng(0)
    cx = (S[:, 0] + S[:, 2]) / 2
    order = np.argsort(cx); groups = []; cur = [order[0]]
    for i in order[1:]:
        if cx[i] - cx[cur[-1]] > w * 0.05: groups.append(cur); cur = [i]
        else: cur.append(i)
    groups.append(cur)
    out = []
    for gi in groups:
        if len(gi) < 8: continue
        G = S[gi]; ym = (G[:, 1] + G[:, 3]) / 2
        aL, bL, nL = robust_fit(G[:, 0], ym, w * 0.015, rng)
        aR, bR, nR = robust_fit(G[:, 2], ym, w * 0.015, rng)
        if min(nL, nR) >= 8:
            out.append(([aL, bL, 0, h], [aR, bR, 0, h]))
    return out


def rule_chain(prof, min_gap):
    """Peaks of a row profile, then the longest run of evenly spaced ones.
    Returns (positions incl. filled-in gaps, n_filled)."""
    p = prof.copy()
    thr = max(p.max() * 0.25, 1)
    peaks = []
    i = 0
    while i < len(p):
        if p[i] >= thr:
            j = i
            while j + 1 < len(p) and p[j + 1] >= thr: j += 1
            seg = p[i:j + 1]
            peaks.append(i + int(np.argmax(seg)))
            i = j + 1
        else:
            i += 1
    peaks = [q for k, q in enumerate(peaks) if k == 0 or q - peaks[k - 1] >= min_gap]
    if len(peaks) < 10: return [], 0
    best = ([], 0)
    P = np.array(peaks)
    for s in range(len(P) - 5):
        g0 = np.median(np.diff(P[s:s + 6]))
        if g0 < min_gap: continue
        chain = [P[s]]; filled = 0; gap = g0
        for q in P[s + 1:]:
            d = q - chain[-1]
            k = round(d / gap)
            if k < 1 or abs(d - k * gap) > gap * 0.22 * k:
                if d < gap * 0.6: continue
                break
            if k > 2: break
            for m in range(1, k):
                chain.append(chain[-1] + d / k); filled += 1
            chain.append(q)
            gap = 0.7 * gap + 0.3 * (d / k)
        if len(chain) - filled * 0.5 > len(best[0]) - best[1] * 0.5:
            best = (chain, filled)
    return best


def check(img_g, th, L, R, h):
    """Straighten the strip between rules L and R; score it as a table."""
    y0, y1 = 0, h - 1
    q = np.float32([[L[0]*y0+L[1], y0], [R[0]*y0+R[1], y0], [R[0]*y1+R[1], y1], [L[0]*y1+L[1], y1]])
    width = np.linalg.norm(q[1] - q[0])
    Hs = int(round(W * (y1 - y0) / max(width, 1)))
    M = cv2.getPerspectiveTransform(q, np.float32([[0, 0], [W, 0], [W, Hs], [0, Hs]]))
    flat = cv2.warpPerspective(th, M, (W, Hs), flags=cv2.INTER_NEAREST)
    hor = cv2.morphologyEx(flat, cv2.MORPH_OPEN, cv2.getStructuringElement(cv2.MORPH_RECT, (W // 6, 1)))
    prof = hor[:, 8:W - 8].sum(1) / 255.0
    chain, filled = rule_chain(prof, 8)
    n = len(chain)
    if n < 20: return None
    # the table is where the inner column rules are: pick the 37-rule window
    # (or fewer) whose rows are crossed by them the most
    ver = cv2.morphologyEx(flat, cv2.MORPH_OPEN, cv2.getStructuringElement(cv2.MORPH_RECT, (1, 9)))
    cols = [ver[:, max(0, int(r * W) - 5):int(r * W) + 6].max(1) > 0 for r in RATIO[1:3]]
    cov = []
    for a, b in zip(chain[:-1], chain[1:]):
        a, b = int(a), int(b)
        cov.append(np.mean([c[a:b].mean() if b > a else 0 for c in cols]))
    cov = np.array(cov)
    k = min(NRULES - 1, len(cov))
    sums = np.convolve(cov, np.ones(k), 'valid')
    s0 = int(np.argmax(sums))
    chain = chain[s0:s0 + k + 1]
    inner_cov = sums[s0] / k
    n = len(chain)
    top, bot = chain[0], chain[-1]
    inner = int(inner_cov > 0.5) * 2
    score = n + inner_cov * 10 - filled * 0.3
    return dict(score=score, M=M, top=top, bot=bot, chain=chain, n=n, inner=inner, Hs=Hs)


def find_tables(img):
    g = cv2.cvtColor(img, cv2.COLOR_BGR2GRAY)
    th = binar(g)
    h, w = g.shape
    V = vlines(th)
    yref = h / 2
    xs = np.array([L[0] * yref + L[1] for L in V])
    cands = []
    for i in range(len(V)):
        for j in range(len(V)):
            d = xs[j] - xs[i]
            if d < w * 0.12 or d > w * 0.55: continue
            r = check(g, th, V[i], V[j], h)
            if r and r['inner'] >= 1 and r['n'] >= 25:
                r['x'] = (xs[i], xs[j]); cands.append(r)
    for L, R in edge_pairs_from_rules(th):
        r = check(g, th, L, R, h)
        if r and r['inner'] >= 1 and r['n'] >= 25:
            r['x'] = (L[0] * yref + L[1], R[0] * yref + R[1]); cands.append(r)
    cands.sort(key=lambda r: -r['score'])
    out = []
    for r in cands:
        if any(not (r['x'][1] <= o['x'][0] + w * 0.01 or r['x'][0] >= o['x'][1] - w * 0.01) for o in out): continue
        out.append(r)
        if len(out) == 2: break
    out.sort(key=lambda r: r['x'][0])
    return out


def table_cells(img, t):
    """Flat picture of one table (W x height) and its 37 rules."""
    Minv = np.linalg.inv(t['M'])
    chain = list(t['chain'])
    # keep exactly NRULES rules: drop extras at the top (titles), pad at the bottom
    while len(chain) > NRULES: chain.pop(0)
    gap = np.median(np.diff(chain))
    while len(chain) < NRULES: chain.append(chain[-1] + gap)
    top, bot = chain[0], chain[-1]
    H = int(round(bot - top))
    T = np.array([[1, 0, 0], [0, 1, top], [0, 0, 1]], float)
    M2 = np.linalg.inv(Minv @ T)
    flat = cv2.warpPerspective(img, M2, (W, H), flags=cv2.INTER_AREA, borderValue=(255, 255, 255))
    rows = [c - top for c in chain]
    return flat, rows, M2


def run(path, dbg=None):
    img = cv2.imread(path)
    ts = find_tables(img)
    res = []
    for k, t in enumerate(ts):
        flat, rows, M2 = table_cells(img, t)
        cols = [int(r * W) for r in RATIO]
        res.append(dict(flat=flat, rows=rows, cols=cols, M=M2, n=t['n'], score=t['score']))
        if dbg:
            f2 = flat.copy()
            for r in rows: cv2.line(f2, (0, int(r)), (W, int(r)), (0, 0, 255), 1)
            for c in cols: cv2.line(f2, (c, 0), (c, flat.shape[0]), (255, 0, 0), 1)
            cv2.imwrite(os.path.join(dbg, f'{os.path.basename(path)[:-4]}-t{k}.png'), f2)
    return res


if __name__ == '__main__':
    o = sys.argv[2] if len(sys.argv) > 2 else None
    if o: os.makedirs(o, exist_ok=True)
    r = run(sys.argv[1], o)
    print(json.dumps([{'n': t['n'], 'score': round(t['score'], 1), 'h': t['flat'].shape[0]} for t in r]))
