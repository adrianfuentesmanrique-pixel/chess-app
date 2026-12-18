"""Photo -> move boxes, using the table-line network's masks (dev only).

  python cells.py <model_dir> <out_dir> <photo> [...]
Writes per photo a montage of the cut boxes (to check) and boxes.npz.
"""
import sys, os, numpy as np, cv2, torch, grid
from train_lines import Net
from predict_lines import predict
from gen_sheet import OW, OH

def tables_from_mask(p):
    """Tables from the clean rule masks: each horizontal rule is one segment;
    segments are grouped into tables by their x span; per table the left and
    right borders are fitted through the segment ends. Returns dicts with M
    (mask -> flat W-wide strip) and chain (rule positions on the strip)."""
    hor = (p[0] > 0.5).astype(np.uint8) * 255
    h, w = hor.shape
    hor = cv2.morphologyEx(hor, cv2.MORPH_CLOSE, cv2.getStructuringElement(cv2.MORPH_RECT, (7, 1)))
    n, lab, st, _ = cv2.connectedComponentsWithStats(hor)
    segs = []
    for i in range(1, n):
        x, y, ww, hh, ar = st[i]
        if ww < w * 0.1 or ww > w * 0.6: continue
        ys, xs = np.where(lab[y:y + hh, x:x + ww] == i)
        k = max(2, ww // 12)
        segs.append((x, y + ys[xs < k].mean(), x + ww - 1, y + ys[xs >= ww - k].mean()))
    S = np.array(segs, float)
    if len(S) < 20: return []
    cx = (S[:, 0] + S[:, 2]) / 2
    order = np.argsort(cx); groups = []; cur = [order[0]]
    for i in order[1:]:
        if cx[i] - cx[cur[-1]] > w * 0.06: groups.append(cur); cur = [i]
        else: cur.append(i)
    groups.append(cur)
    rng = np.random.default_rng(0)
    out = []
    for gi in groups:
        if len(gi) < 20: continue
        G = S[gi]; ym = (G[:, 1] + G[:, 3]) / 2
        aL, bL, nL = grid.robust_fit(G[:, 0], ym, w * 0.012, rng)
        aR, bR, nR = grid.robust_fit(G[:, 2], ym, w * 0.012, rng)
        good = (np.abs(G[:, 0] - (aL * ym + bL)) < w * 0.02) & (np.abs(G[:, 2] - (aR * ym + bR)) < w * 0.02)
        G = G[good]
        if len(G) < 20: continue
        L = [aL, bL]; R = [aR, bR]
        y0, y1 = 0, h - 1
        q = np.float32([[L[0]*y0+L[1], y0], [R[0]*y0+R[1], y0], [R[0]*y1+R[1], y1], [L[0]*y1+L[1], y1]])
        width = np.linalg.norm(q[1] - q[0]); Hs = int(round(grid.W * h / max(width, 1)))
        M = cv2.getPerspectiveTransform(q, np.float32([[0, 0], [grid.W, 0], [grid.W, Hs], [0, Hs]]))
        mid = cv2.perspectiveTransform(np.float32([[[(g[0] + g[2]) / 2, (g[1] + g[3]) / 2]] for g in G]), M)[:, 0, 1]
        ys = np.sort(mid)
        # merge rules closer than a third of the usual gap
        gap0 = np.median(np.diff(ys))
        chain = [ys[0]]
        for v in ys[1:]:
            if v - chain[-1] < gap0 * 0.4: chain[-1] = (chain[-1] + v) / 2
            else: chain.append(v)
        # fill single missing rules
        gap = np.median(np.diff(chain)); full = [chain[0]]
        for v in chain[1:]:
            k = int(round((v - full[-1]) / gap))
            for m in range(1, k): full.append(full[-1] + (v - full[-1]) / (k - m + 1))
            full.append(v)
        # complete to 37 rules on the side where the vertical rules go on
        ver = (p[1] > 0.5).astype(np.uint8) * 255
        vs = cv2.warpPerspective(ver, M, (grid.W, Hs), flags=cv2.INTER_NEAREST)
        rowcov = (vs[:, 10:grid.W - 10] > 0).sum(1)
        on = np.where(rowcov >= 2)[0]
        vtop, vbot = (on.min(), on.max()) if len(on) else (full[0], full[-1])
        while len(full) < grid.NRULES:
            if full[0] - vtop > gap * 0.6 or (vbot - full[-1] <= gap * 0.6 and full[0] - vtop > vbot - full[-1]):
                full.insert(0, full[0] - gap)
            else:
                full.append(full[-1] + gap)
        while len(full) > grid.NRULES:   # extra rule: drop the end farther outside the vertical rules
            if vtop - full[0] > full[-1] - vbot: full.pop(0)
            else: full.pop()
        out.append(dict(M=M, chain=full, n=len(full), x=(G[:, 0].mean(), G[:, 2].mean())))
    out.sort(key=lambda r: r['x'][0])
    return out[:2] if len(out) <= 2 else sorted(sorted(out, key=lambda r: -r['n'])[:2], key=lambda r: r['x'][0])

def cut(img, p):
    """Returns list of tables: each a list of 35 rows of (white_box, black_box) grey images."""
    H0, W0 = img.shape[:2]
    S = np.diag([W0 / OW, H0 / OH, 1.0])
    res = []
    for t in tables_from_mask(p):
        # t['M'] maps mask coords -> flat strip; compose with photo->mask scaling
        M = t['M'] @ np.linalg.inv(S)
        chain = list(t['chain'])
        Minv = np.linalg.inv(M)
        rows = []
        for k in range(1, grid.NRULES - 1):
            y0, y1 = chain[k], chain[k + 1]
            boxes = []
            for c0, c1 in ((grid.RATIO[1], grid.RATIO[2]), (grid.RATIO[2], grid.RATIO[3])):
                x0, x1 = c0 * grid.W, c1 * grid.W
                hh = y1 - y0
                # a little above / below: writing spills over the rules
                src = np.float32([[x0, y0 - hh * 0.35], [x1, y0 - hh * 0.35], [x1, y1 + hh * 0.35], [x0, y1 + hh * 0.35]])
                q = cv2.perspectiveTransform(src[None], Minv)[0]
                Mb = cv2.getPerspectiveTransform(q, np.float32([[0, 0], [160, 0], [160, 56], [0, 56]]))
                boxes.append(cv2.warpPerspective(img, Mb, (160, 56), flags=cv2.INTER_AREA, borderValue=(255, 255, 255)))
            rows.append(boxes)
        res.append(rows)
    return res

if __name__ == '__main__':
    md, out = sys.argv[1], sys.argv[2]; os.makedirs(out, exist_ok=True)
    net = Net(); net.load_state_dict(torch.load(os.path.join(md, 'net.pt'), map_location='cpu')); net.eval()
    for f in sys.argv[3:]:
        img = cv2.imread(f)
        _, p = predict(net, img)
        T = cut(img, p)
        name = os.path.basename(f)[:-4]
        if T: np.savez_compressed(os.path.join(out, name + '.npz'), boxes=np.array([[[cv2.cvtColor(b, cv2.COLOR_BGR2GRAY) for b in r] for r in rows] for rows in T]))
        cols = []
        for rows in T:
            col = np.vstack([np.hstack([cv2.copyMakeBorder(b, 1, 1, 1, 1, cv2.BORDER_CONSTANT, value=(0, 200, 0)) for b in r]) for r in rows])
            cols.append(col)
        if cols:
            hmax = max(c.shape[0] for c in cols)
            cols = [cv2.copyMakeBorder(c, 0, hmax - c.shape[0], 0, 10, cv2.BORDER_CONSTANT, value=(255, 255, 255)) for c in cols]
            cv2.imwrite(os.path.join(out, name + '-cells.jpg'), np.hstack(cols))
        print(name, [len(x) for x in T], [t['n'] for t in tables_from_mask(p)])
