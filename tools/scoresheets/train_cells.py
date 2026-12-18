"""Handwriting reader for move boxes: small conv net + CTC (dev only).

  python train_cells.py <data_dir> <model_dir> [--epochs N] [--real]
data_dir: c*.npz from gen_cells.py, truth.json from dump_legal.mjs,
boxes/sheet-NN.npz from cells.py. The score that matters: for each checked
ply, is the played move the best-scoring legal move?
"""
import sys, os, glob, json, time, numpy as np, torch, torch.nn as nn, torch.nn.functional as F
from gen_cells import ALPHA, H, W

NC = len(ALPHA) + 1
IDX = {c: i + 1 for i, c in enumerate(ALPHA)}
ES = {'N': 'C', 'B': 'A', 'R': 'T', 'Q': 'D', 'K': 'R'}


def variants(san):
    """Ways a writer may put this move on the sheet, in ALPHA letters."""
    s = san.replace('#', '+')
    if s.startswith('O-O'):
        b = '0-0-0' if s.startswith('O-O-O') else '0-0'
        return {b, b + '+'}
    chk = ['', '+'] if s.endswith('+') else ['']
    s = s.rstrip('+')
    out = set()
    if s[0] in 'NBRQK':
        p, rest = s[0], s[1:]
        dis = [rest]
        if len(rest.replace('x', '')) == 3: dis.append(rest[1:] if rest[0] != 'x' else rest)
        for L in (ES[p], p):
            for r in dis:
                for x in ({r, r.replace('x', '')}):
                    for c in chk: out.add(L + x + c)
    else:
        promo = ''
        if '=' in s: s, promo = s.split('='); 
        pr = [''] if not promo else ['=' + ES[promo], ES[promo], '=' + promo, promo]
        base = [s] if 'x' not in s else [s, s.replace('x', '')]
        for b in base:
            for q in pr:
                for c in chk: out.add(b + q + c)
    return {v for v in out if all(ch in IDX for ch in v)}


def cb(i, o):
    return nn.Sequential(nn.Conv2d(i, o, 3, padding=1, bias=False), nn.BatchNorm2d(o), nn.ReLU(inplace=True))


# Channel widths. SHEET_NET=small: the phone-sized reader (js/sheet-net.js).
WID = [16, 32, 48, 48, 64, 64] if os.environ.get('SHEET_NET') == 'small' else [32, 64, 96, 96, 128, 128]


class Net(nn.Module):
    def __init__(self):
        super().__init__()
        a, b, c, d, e, f = WID
        self.f = nn.Sequential(cb(1, a), nn.MaxPool2d(2), cb(a, b), nn.MaxPool2d(2),
                               cb(b, c), cb(c, d), nn.MaxPool2d((2, 1)), cb(d, e), cb(e, f))
        self.s1 = nn.Conv1d(f, f, 3, padding=1); self.s2 = nn.Conv1d(f, f, 3, padding=1)
        self.s3 = nn.Conv1d(f, f, 5, padding=2)
        self.o = nn.Conv1d(f, NC, 1)

    def forward(self, x):            # x: B,1,56,160 normalised
        h = self.f(x).amax(2)          # B,128,40
        h = h + F.relu(self.s1(h)); h = h + F.relu(self.s2(h)); h = h + F.relu(self.s3(h))
        return self.o(h).log_softmax(1)   # B,NC,40


def norm(x):
    x = x.float() / 255
    m = x.mean((2, 3), keepdim=True); s = x.std((2, 3), keepdim=True) + 0.05
    return (m - x) / s                  # ink positive


def enc(s): return [IDX[c] for c in s]


def ctc_scores(lp, strings):
    """lp: T,NC log-probs (one box). Returns -CTC loss for each string."""
    T = lp.shape[0]
    tg = [torch.tensor(enc(s) or [1]) for s in strings]
    L = torch.tensor([len(enc(s)) for s in strings])
    lpb = lp[:, None, :].expand(T, len(strings), NC)
    tgt = torch.cat([t if l > 0 else t[:0] for t, l in zip(tg, L)])
    return -F.ctc_loss(lpb, tgt, torch.full((len(strings),), T, dtype=torch.long), L, reduction='none', zero_infinity=True)


def real_set(data):
    T = json.load(open(os.path.join(data, 'truth.json')))
    X, P = [], []
    for name, plies in T.items():
        f = os.path.join(data, 'boxes', name + '.npz')
        if not os.path.exists(f): continue
        B = np.load(f)['boxes']
        for i, p in enumerate(plies):
            m = i // 2 + 1; t, k = (m - 1) // 35, (m - 1) % 35
            if t >= len(B): break
            if p.get('skip'): continue   # a box the player crossed out or left empty
            X.append(B[t, k, i % 2]); P.append((name, p))
    return np.array(X), P


@torch.no_grad()
def evaluate(net, X, P, dev):
    net.eval(); ok = 0; per = {}
    lp = net(norm(torch.from_numpy(X)[:, None]).to(dev)).cpu()
    for j, (name, p) in enumerate(P):
        cand = p['legal']; vs = [sorted(variants(m)) for m in cand]
        flat = [v for vv in vs for v in vv]
        sc = ctc_scores(lp[j].T, flat); k = 0; best = []
        for m, vv in zip(cand, vs):
            best.append(sc[k:k + len(vv)].max().item() if vv else -1e9); k += len(vv)
        hit = cand[int(np.argmax(best))] == p['san']; ok += hit
        a = per.setdefault(name, [0, 0]); a[0] += hit; a[1] += 1
    net.train()
    return ok / max(1, len(P)), {k: f'{v[0]}/{v[1]}' for k, v in per.items()}


if __name__ == '__main__':
    data, md = sys.argv[1], sys.argv[2]; os.makedirs(md, exist_ok=True)
    ep = int(sys.argv[sys.argv.index('--epochs') + 1]) if '--epochs' in sys.argv else 12
    dev = 'cuda' if torch.cuda.is_available() else 'cpu'
    Xs, Ys = [], []
    for f in sorted(glob.glob(os.path.join(data, 'c[0-9]*.npz'))):
        z = np.load(f); Xs.append(z['x']); Ys += list(z['y'])
    X = torch.from_numpy(np.concatenate(Xs)); n = len(X)
    Yt = [torch.tensor(enc(s), dtype=torch.long) for s in Ys]
    RX, RP = real_set(data)
    print('synthetic', n, 'real plies', len(RP), flush=True)
    net = Net().to(dev)
    print('params', sum(p.numel() for p in net.parameters()))
    opt = torch.optim.AdamW(net.parameters(), 2e-3, weight_decay=1e-4)
    bs = 256; steps = ep * (n // bs)
    sch = torch.optim.lr_scheduler.OneCycleLR(opt, 2e-3, total_steps=steps, pct_start=0.1)
    ctc = nn.CTCLoss(blank=0, zero_infinity=True)
    log = open(os.path.join(md, 'train.log'), 'a')
    for e in range(ep):
        t0 = time.time(); perm = torch.randperm(n); tot = 0
        for b in range(n // bs):
            idx = perm[b * bs:(b + 1) * bs]
            x = norm(X[idx][:, None].to(dev))
            if torch.rand(1) < 0.5: x = x * (0.7 + 0.6 * torch.rand(len(x), 1, 1, 1, device=dev))
            lp = net(x).permute(2, 0, 1)        # T,B,C
            tg = [Yt[i] for i in idx.tolist()]
            L = torch.tensor([len(t) for t in tg])
            loss = ctc(lp, torch.cat(tg).to(dev), torch.full((len(idx),), lp.shape[0], dtype=torch.long), L)
            opt.zero_grad(); loss.backward(); opt.step(); sch.step(); tot += loss.item()
        acc, per = evaluate(net, RX, RP, dev)
        msg = f'epoch {e + 1} loss {tot / (n // bs):.3f} real-move acc {acc:.3f} {per} {time.time() - t0:.0f}s'
        print(msg, flush=True); log.write(msg + '\n'); log.flush()
        torch.save(net.state_dict(), os.path.join(md, 'cells.pt'))
